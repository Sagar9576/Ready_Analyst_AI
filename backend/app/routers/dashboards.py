from pathlib import Path
from typing import Any, Dict, List, Optional
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AnalysisRun, Dashboard, DashboardVersion, DataRelationship, Dataset, SavedMeasure, User
from app.security import get_current_user
from app.services.dashboard_engine import (
    _clean_numeric_series,
    _select_primary_metric,
    aggregate_visual_data,
    apply_filters,
    build_executive_dashboard_payload,
    export_filtered_csv_bytes,
    load_active_dataframe,
    load_cached_dataset_bundle,
)
from app.services.dynamic_dashboard_generator import generate_dynamic_dashboard
from app.services.file_processor import ensure_dataset_file_on_disk, safe_to_python
from app.services.formula_engine import evaluate_metric_expression, suggest_formula_from_nl

router = APIRouter(tags=["Ready Dash Studio, Measures & Data Modelling"])


# ---------- Schemas ----------
class DashboardCreate(BaseModel):
    dataset_id: str
    analysis_id: Optional[str] = None
    name: str = Field(min_length=1, max_length=200)
    description: str = ""
    template_domain: str = "General"
    theme_config: Optional[Dict[str, Any]] = None
    filter_config: Optional[Dict[str, Any]] = None
    visuals: List[Dict[str, Any]] = Field(default_factory=list)


class DashboardUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    theme_config: Optional[Dict[str, Any]] = None
    filter_config: Optional[Dict[str, Any]] = None
    visuals: Optional[List[Dict[str, Any]]] = None


class DashboardQueryRequest(BaseModel):
    dataset_id: str
    filters: Optional[Dict[str, Any]] = None
    visuals: List[Dict[str, Any]] = Field(default_factory=list)
    primary_metric: Optional[str] = None
    max_slicers: int = Field(default=6, ge=1, le=20)
    max_options: int = Field(default=50, ge=5, le=200)


class DynamicGenerateRequest(BaseModel):
    analysis_id: str
    requirement: str = ""
    preferred_mode: Optional[str] = None


class MeasureCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    expression: str = Field(min_length=3, max_length=500)
    description: str = ""
    format_type: str = "number"


class MeasureSuggestRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=300)


class RelationshipCreate(BaseModel):
    source_dataset_id: str
    source_column: str
    target_dataset_id: str
    target_column: str
    cardinality: str = "many_to_one"


def _get_user_dataset(dataset_id: str, db: Session, user: User) -> Dataset:
    ds = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == user.id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return ds


# ---------- Dashboards CRUD ----------
@router.get("/api/dashboards")
def list_dashboards(
    dataset_id: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Dashboard).filter(Dashboard.user_id == current_user.id)
    if dataset_id:
        q = q.filter(Dashboard.dataset_id == dataset_id)
    items = q.order_by(Dashboard.updated_at.desc()).all()
    return [
        {
            "id": d.id,
            "dataset_id": d.dataset_id,
            "analysis_id": d.analysis_id,
            "name": d.name,
            "description": d.description,
            "template_domain": d.template_domain,
            "theme_config": d.theme_config,
            "filter_config": d.filter_config,
            "visuals": d.visuals,
            "version": d.version,
            "created_at": d.created_at,
            "updated_at": d.updated_at,
        }
        for d in items
    ]


@router.post("/api/dashboards", status_code=status.HTTP_201_CREATED)
def create_dashboard(
    payload: DashboardCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_user_dataset(payload.dataset_id, db, current_user)
    dash = Dashboard(
        user_id=current_user.id,
        dataset_id=payload.dataset_id,
        analysis_id=payload.analysis_id,
        name=payload.name.strip(),
        description=payload.description,
        template_domain=payload.template_domain,
        theme_config=payload.theme_config,
        filter_config=payload.filter_config,
        visuals=payload.visuals,
        version=1,
    )
    db.add(dash)
    db.flush()
    # Save immutable Version 1 snapshot (AI Original)
    db.add(
        DashboardVersion(
            dashboard_id=dash.id,
            user_id=current_user.id,
            version_number=1,
            label="Original AI Snapshot",
            is_ai_original=True,
            theme_config=dash.theme_config,
            filter_config=dash.filter_config,
            visuals=dash.visuals,
        )
    )
    db.commit()
    db.refresh(dash)
    return {"id": dash.id, "name": dash.name, "version": dash.version}


@router.put("/api/dashboards/{dashboard_id}")
def update_dashboard(
    dashboard_id: str,
    payload: DashboardUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    dash = db.query(Dashboard).filter(Dashboard.id == dashboard_id, Dashboard.user_id == current_user.id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found.")
    if payload.name is not None:
        dash.name = payload.name.strip()
    if payload.description is not None:
        dash.description = payload.description
    if payload.theme_config is not None:
        dash.theme_config = payload.theme_config
    if payload.filter_config is not None:
        dash.filter_config = payload.filter_config
    if payload.visuals is not None:
        dash.visuals = payload.visuals
    dash.version = (dash.version or 1) + 1
    db.add(
        DashboardVersion(
            dashboard_id=dash.id,
            user_id=current_user.id,
            version_number=dash.version,
            label=f"Version {dash.version}",
            is_ai_original=False,
            theme_config=dash.theme_config,
            filter_config=dash.filter_config,
            visuals=dash.visuals,
        )
    )
    db.commit()
    db.refresh(dash)
    return {"id": dash.id, "name": dash.name, "version": dash.version}


@router.post("/api/dashboards/{dashboard_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_dashboard(
    dashboard_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    src = db.query(Dashboard).filter(Dashboard.id == dashboard_id, Dashboard.user_id == current_user.id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Dashboard not found.")
    copy_dash = Dashboard(
        user_id=current_user.id,
        dataset_id=src.dataset_id,
        analysis_id=src.analysis_id,
        name=f"{src.name} (Copy)",
        description=src.description,
        template_domain=src.template_domain,
        theme_config=src.theme_config,
        filter_config=src.filter_config,
        visuals=src.visuals,
        version=1,
    )
    db.add(copy_dash)
    db.flush()
    db.add(
        DashboardVersion(
            dashboard_id=copy_dash.id,
            user_id=current_user.id,
            version_number=1,
            label="Duplicated Snapshot",
            is_ai_original=True,
            theme_config=copy_dash.theme_config,
            filter_config=copy_dash.filter_config,
            visuals=copy_dash.visuals,
        )
    )
    db.commit()
    db.refresh(copy_dash)
    return {"id": copy_dash.id, "name": copy_dash.name, "version": copy_dash.version}


@router.get("/api/dashboards/{dashboard_id}/versions")
def list_dashboard_versions(
    dashboard_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    dash = db.query(Dashboard).filter(Dashboard.id == dashboard_id, Dashboard.user_id == current_user.id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found.")
    versions = (
        db.query(DashboardVersion)
        .filter(DashboardVersion.dashboard_id == dashboard_id, DashboardVersion.user_id == current_user.id)
        .order_by(DashboardVersion.version_number.desc())
        .all()
    )
    return [
        {
            "id": v.id,
            "version_number": v.version_number,
            "label": v.label,
            "is_ai_original": v.is_ai_original,
            "created_at": v.created_at,
        }
        for v in versions
    ]


@router.post("/api/dashboards/{dashboard_id}/restore/{version_id}")
def restore_dashboard_version(
    dashboard_id: str,
    version_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    dash = db.query(Dashboard).filter(Dashboard.id == dashboard_id, Dashboard.user_id == current_user.id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found.")
    ver = (
        db.query(DashboardVersion)
        .filter(
            DashboardVersion.id == version_id,
            DashboardVersion.dashboard_id == dashboard_id,
            DashboardVersion.user_id == current_user.id,
        )
        .first()
    )
    if not ver:
        raise HTTPException(status_code=404, detail="Version not found.")
    dash.theme_config = ver.theme_config
    dash.filter_config = ver.filter_config
    dash.visuals = ver.visuals
    dash.version = (dash.version or 1) + 1
    db.commit()
    db.refresh(dash)
    return {
        "id": dash.id,
        "name": dash.name,
        "version": dash.version,
        "theme_config": dash.theme_config,
        "filter_config": dash.filter_config,
        "visuals": dash.visuals,
    }


@router.delete("/api/dashboards/{dashboard_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dashboard(
    dashboard_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    dash = db.query(Dashboard).filter(Dashboard.id == dashboard_id, Dashboard.user_id == current_user.id).first()
    if not dash:
        raise HTTPException(status_code=404, detail="Dashboard not found.")
    db.delete(dash)
    db.commit()


def _fallback_query_from_analysis(
    db: Session,
    ds: Dataset,
    payload: DashboardQueryRequest,
) -> Dict[str, Any]:
    """Hydrate Dashboard Builder KPIs, slicers, and charts from persisted PostgreSQL AnalysisRun when ephemeral CSV files are absent."""
    run = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.dataset_id == ds.id, AnalysisRun.status == "completed")
        .order_by(AnalysisRun.created_at.desc())
        .first()
    )
    eda = (run.eda_output if run else None) or {}
    cleaning = (run.cleaning_output if run else None) or {}
    understanding = (run.understanding_output if run else None) or {}
    viz = (run.visualization_output if run else None) or {}

    total_records = int(cleaning.get("rows_after") or ds.row_count or 0)
    desc_stats: Dict[str, Any] = eda.get("descriptive_stats") or {}
    cat_dists: Dict[str, Any] = eda.get("categorical_summary") or eda.get("categorical_distributions") or {}
    charts: List[Dict[str, Any]] = viz.get("charts") or []
    time_trends: Dict[str, Any] = eda.get("time_trends") or {}

    metric = payload.primary_metric if payload.primary_metric in desc_stats else (next(iter(desc_stats.keys()), None))
    kpi_summary: Dict[str, Any] = {
        "total_records": total_records,
        "filtered_records": total_records,
        "total": 0,
        "average": 0,
        "max": 0,
    }
    if metric and isinstance(desc_stats.get(metric), dict):
        st = desc_stats[metric]
        mean_val = float(st.get("mean") or 0)
        count_val = float(st.get("count") or total_records or 0)
        exact_sum = st.get("sum")
        kpi_summary.update({
            "total": safe_to_python(exact_sum) if exact_sum is not None else round(mean_val * count_val, 2),
            "average": round(mean_val, 2),
            "max": safe_to_python(st.get("max")) or 0,
        })

    # Reconstruct slicer options from persisted categorical distributions
    filter_options: Dict[str, List[str]] = {}
    for col, dist in list(cat_dists.items())[: payload.max_slicers]:
        if isinstance(dist, list):
            vals = [str(item.get("label") or item.get("name") or "") for item in dist if isinstance(item, dict)]
            vals = [v for v in vals if v][: payload.max_options]
            if vals:
                filter_options[col] = vals
        elif isinstance(dist, dict):
            vals = [str(k) for k in list(dist.keys())[: payload.max_options]]
            if vals:
                filter_options[col] = vals

    cat_cols = understanding.get("categorical_columns") or list(filter_options.keys())
    hierarchies = [cat_cols[:3]] if len(cat_cols) >= 2 else []

    # Reconstruct visual data from persisted analysis charts, time trends, and categorical distributions
    visual_results: Dict[str, List[Dict[str, Any]]] = {}
    for v in payload.visuals:
        vid = v.get("id")
        dim = v.get("dimension") or ""
        meas = v.get("measure") or metric or ""
        vtype = v.get("type") or "bar"
        if not vid:
            continue

        matched_rows: List[Dict[str, Any]] = []

        # 1. Exact/near match in persisted visualization charts
        for ch in charts:
            ch_data = ch.get("data")
            if not isinstance(ch_data, list) or not ch_data:
                continue
            x_key = ch.get("x_key") or "name"
            y_key = ch.get("y_key") or "value"
            title_low = str(ch.get("title") or "").lower()
            if (dim and (dim.lower() in title_low or str(x_key).lower() == dim.lower())) and (
                not meas or meas.lower() in title_low or str(y_key).lower() == meas.lower()
            ):
                for row in ch_data[:12]:
                    if isinstance(row, dict):
                        lbl = row.get(x_key) if x_key in row else (row.get("name") or row.get("label") or "")
                        val = row.get(y_key) if y_key in row else (row.get("value") or row.get("count") or 0)
                        try:
                            val_num = round(float(val), 2)
                        except (TypeError, ValueError):
                            val_num = 0
                        matched_rows.append({"name": str(lbl), "value": val_num})
                if matched_rows:
                    break

        # 2. Time trend fallback for line/area visuals
        if not matched_rows and vtype in ("line", "area") and isinstance(time_trends.get("points"), list):
            for pt in time_trends["points"][:20]:
                if isinstance(pt, dict):
                    matched_rows.append({
                        "name": str(pt.get("period") or pt.get("date") or pt.get("label") or ""),
                        "value": round(float(pt.get("value") or 0), 2),
                    })

        # 3. Categorical distribution fallback
        if not matched_rows and dim in cat_dists:
            dist = cat_dists[dim]
            if isinstance(dist, list):
                for item in dist[:12]:
                    if isinstance(item, dict):
                        matched_rows.append({
                            "name": str(item.get("label") or item.get("name") or ""),
                            "value": int(item.get("count") or item.get("value") or 0),
                        })
            elif isinstance(dist, dict):
                for k, val in list(dist.items())[:12]:
                    matched_rows.append({"name": str(k), "value": int(val or 0)})

        # 4. Any available chart fallback so visuals never stay blank
        if not matched_rows:
            for ch in charts:
                ch_data = ch.get("data")
                if isinstance(ch_data, list) and ch_data and ch.get("type") in ("bar", "line", "area", "pie", "donut"):
                    x_key = ch.get("x_key") or "name"
                    y_key = ch.get("y_key") or "value"
                    for row in ch_data[:12]:
                        if isinstance(row, dict):
                            lbl = row.get(x_key) if x_key in row else (row.get("name") or row.get("label") or "")
                            val = row.get(y_key) if y_key in row else (row.get("value") or row.get("count") or 0)
                            try:
                                val_num = round(float(val), 2)
                            except (TypeError, ValueError):
                                val_num = 0
                            matched_rows.append({"name": str(lbl), "value": val_num})
                    if matched_rows:
                        break

        visual_results[vid] = matched_rows

    # Build persisted executive summary fallback so every enterprise dashboard band still renders real data
    insights_out = (run.insights_output if run else None) or {}
    key_findings = insights_out.get("key_findings") or []
    fallback_insights = [
        {
            "id": f"cached_ins_{idx}",
            "category": str(kf.get("category") or "Insight"),
            "title": str(kf.get("title") or "Key Finding"),
            "detail": str(kf.get("detail") or ""),
            "metric_badge": "Verified",
            "tone": "info",
        }
        for idx, kf in enumerate(key_findings[:5])
        if isinstance(kf, dict)
    ]

    first_cat = next(iter(filter_options.keys()), "")
    second_cat = next((k for k in filter_options.keys() if k != first_cat), first_cat)
    first_visual_rows = next((rows for rows in visual_results.values() if rows), [])
    first_total = sum(max(float(r.get("value") or 0), 0.0) for r in first_visual_rows) or 1.0
    fallback_dist = [
        {
            "name": str(r.get("name") or ""),
            "value": r.get("value") or 0,
            "share_pct": round((max(float(r.get("value") or 0), 0.0) / first_total) * 100.0, 1),
        }
        for r in first_visual_rows[:6]
    ]
    fallback_trend = [
        {"name": str(pt.get("period") or pt.get("date") or pt.get("label") or ""), "value": round(float(pt.get("value") or 0), 2)}
        for pt in (time_trends.get("points") or [])[:18]
        if isinstance(pt, dict)
    ] or first_visual_rows[:10]

    fallback_kpis = [
        {
            "id": "kpi_primary_total",
            "title": f"Total {metric.replace('_', ' ').title()}" if metric else "Total Records",
            "icon": "dollar",
            "value": kpi_summary["total"] if metric else total_records,
            "formatted_value": f"{kpi_summary['total']:,}" if metric else f"{total_records:,}",
            "change_pct": None,
            "change_label": "Persisted snapshot",
            "direction": "neutral",
            "description": f"Across {total_records:,} cleaned records",
        },
        {
            "id": "kpi_record_volume",
            "title": "Total Records",
            "icon": "shopping",
            "value": total_records,
            "formatted_value": f"{total_records:,}",
            "change_pct": None,
            "change_label": "Cleaned rows",
            "direction": "neutral",
            "description": f"{ds.column_count or 0} dataset columns",
        },
        {
            "id": "kpi_primary_avg",
            "title": f"Avg {metric.replace('_', ' ').title()}" if metric else "Columns",
            "icon": "trending",
            "value": kpi_summary["average"] if metric else (ds.column_count or 0),
            "formatted_value": f"{kpi_summary['average']:,}" if metric else f"{ds.column_count or 0:,}",
            "change_pct": None,
            "change_label": "Mean value",
            "direction": "neutral",
            "description": f"Peak: {kpi_summary['max']:,}" if metric else "Profiled features",
        },
        {
            "id": "kpi_peak_val",
            "title": f"Peak {metric.replace('_', ' ').title()}" if metric else "Categories",
            "icon": "award",
            "value": kpi_summary["max"] if metric else len(filter_options),
            "formatted_value": f"{kpi_summary['max']:,}" if metric else f"{len(filter_options):,}",
            "change_pct": None,
            "change_label": "Max observed",
            "direction": "up",
            "description": "Highest single record",
        },
        {
            "id": "kpi_quality",
            "title": "Quality Score",
            "icon": "check",
            "value": round(float(run.data_quality_score or 0), 1) if run else 0,
            "formatted_value": f"{round(float(run.data_quality_score or 0), 1)}/100" if run else "—",
            "change_pct": None,
            "change_label": "Verified hygiene",
            "direction": "up",
            "description": "Automated cleaning score",
        },
    ]

    fallback_executive = {
        "header": {
            "date_column": None,
            "reporting_period": "All Available Records",
            "last_updated": ds.created_at.isoformat() if ds.created_at else None,
            "month_options": [],
        },
        "kpi_cards": fallback_kpis,
        "row2": {
            "trend_chart": {
                "available": len(fallback_trend) > 0,
                "title": f"{metric.replace('_', ' ').title()} Trend" if metric else "Record Trend",
                "subtitle": "Persisted analysis trend snapshot",
                "chart_type": "area",
                "x_label": "Period",
                "y_label": metric or "Records",
                "series_name": metric or "Records",
                "secondary_name": None,
                "data": fallback_trend,
                "empty_reason": None if fallback_trend else "No trend series available.",
            },
            "performance_chart": {
                "available": len(first_visual_rows) > 0,
                "title": f"Performance by {first_cat.replace('_', ' ').title()}" if first_cat else "Category Performance",
                "subtitle": "Persisted segment summary",
                "dimension": first_cat,
                "measure": metric or "Records",
                "data": first_visual_rows[:8],
                "empty_reason": None if first_visual_rows else "No segment chart available.",
            },
            "distribution_chart": {
                "available": len(fallback_dist) > 0,
                "title": f"Contribution by {second_cat.replace('_', ' ').title()}" if second_cat else "Share Distribution",
                "subtitle": "Percentage share across top segments",
                "dimension": second_cat,
                "measure": metric or "Records",
                "total": round(first_total, 2),
                "data": fallback_dist,
                "empty_reason": None if fallback_dist else "No distribution data available.",
            },
        },
        "row3": {
            "comparison_panel": {
                "available": False,
                "mode": "unavailable",
                "title": "Comparative Performance",
                "subtitle": "Live comparison requires active dataset file",
                "dimension": first_cat,
                "series1_label": metric or "",
                "series2_label": "",
                "data": [],
                "empty_reason": "Re-upload dataset to enable live comparative metrics.",
            },
            "performance_table": {
                "available": len(fallback_dist) > 0,
                "title": f"{first_cat.replace('_', ' ').title()} Performance Breakdown" if first_cat else "Performance Table",
                "dimension": first_cat.replace("_", " ").title() if first_cat else "Segment",
                "measure": metric.replace("_", " ").title() if metric else "Records",
                "secondary_measure": None,
                "has_margin": False,
                "rows": [
                    {"segment": d["name"], "count": 0, "total": d["value"], "avg": 0, "share_pct": d["share_pct"]}
                    for d in fallback_dist
                ],
                "empty_reason": None if fallback_dist else "No tabular breakdown available.",
            },
            "top_performers": {
                "available": len(fallback_dist) > 0,
                "title": f"Top 5 {first_cat.replace('_', ' ').title()}" if first_cat else "Top 5 Performers",
                "subtitle": "Leading contributors from analysis snapshot",
                "dimension": first_cat,
                "measure": metric or "Records",
                "top": [{"name": d["name"], "value": d["value"], "share_pct": d["share_pct"], "count": 0} for d in fallback_dist[:5]],
                "bottom": [],
                "empty_reason": None if fallback_dist else "No contributor ranking available.",
            },
        },
        "key_trends": [],
        "business_insights": fallback_insights,
    }

    return {
        "dataset_id": ds.id,
        "kpis": kpi_summary,
        "filter_options": filter_options,
        "hierarchies": hierarchies,
        "visual_data": visual_results,
        "executive": fallback_executive,
        "source_mode": "cached_analysis",
    }


# ---------- Requirement-Driven Dynamic Dashboard Generator ----------
@router.post("/api/dashboards/generate")
def generate_requirement_dashboard(
    payload: DynamicGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == payload.analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    ds = _get_user_dataset(run.dataset_id, db, current_user)
    try:
        df = load_active_dataframe(ds)
    except FileNotFoundError:
        raise HTTPException(
            status_code=409,
            detail="The raw dataset file was cleared on server restart. Re-upload the dataset to generate a new live custom dashboard.",
        )
    return generate_dynamic_dashboard(
        df=df,
        understanding=run.understanding_output or {},
        requirement=payload.requirement,
        preferred_mode=payload.preferred_mode,
    )


# ---------- Server-Side Filtered Query & CSV Export ----------
@router.post("/api/dashboards/query")
def query_dashboard_data(
    payload: DashboardQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_user_dataset(payload.dataset_id, db, current_user)
    try:
        df, meta = load_cached_dataset_bundle(ds)
    except FileNotFoundError:
        # Attempt automatic hydration from persistent DB blobs into canonical runtime storage
        from app.config import get_settings
        st_root = get_settings().storage_path
        restored = bool(
            ensure_dataset_file_on_disk(db, ds, "cleaned", st_root)
            or ensure_dataset_file_on_disk(db, ds, "original", st_root)
        )
        if restored:
            df, meta = load_cached_dataset_bundle(ds)
        else:
            return _fallback_query_from_analysis(db, ds, payload)

    # Inject detected primary_date_col into filters when month filter is active
    effective_filters = dict(payload.filters or {})
    if effective_filters.get("month") and not effective_filters.get("date_column") and meta.get("primary_date_col"):
        effective_filters["date_column"] = meta["primary_date_col"]

    filtered = apply_filters(df, effective_filters)

    num_cols = meta["num_cols"]
    non_id_num_cols = [c for c in num_cols if not c.lower().endswith("_id") and c.lower() != "id" and c.lower() != "year"]
    metric = _select_primary_metric(non_id_num_cols or num_cols, payload.primary_metric if payload.primary_metric in num_cols else None)

    kpi_summary = {"total_records": meta["total_records"], "filtered_records": len(filtered), "total": 0, "average": 0, "max": 0}
    if metric and len(filtered) > 0:
        s = _clean_numeric_series(filtered, metric)
        if len(s) > 0:
            total_v = float(s.sum())
            kpi_summary.update({
                "total": safe_to_python(total_v),
                "average": safe_to_python(total_v / len(s)),
                "max": safe_to_python(s.max()),
            })

    # Slice precomputed slicer options directly from cache (zero full-dataset re-scans!)
    ordered_slicer_cols = meta["ordered_slicer_cols"]
    all_slicers = meta["all_slicer_options"]
    filter_options = {
        c: all_slicers[c][: payload.max_options]
        for c in ordered_slicer_cols[: payload.max_slicers]
        if c in all_slicers
    }
    hierarchies = meta["hierarchies"]

    visual_results = {}
    for v in payload.visuals:
        vid = v.get("id")
        dim = v.get("dimension")
        meas = v.get("measure") or metric
        agg = v.get("agg", "sum")
        sec = v.get("secondary_measure")
        if vid and dim:
            visual_results[vid] = aggregate_visual_data(filtered, dim, meas or "", agg, sec)

    executive = build_executive_dashboard_payload(
        full_df=df,
        filtered_df=filtered,
        meta=meta,
        primary_metric=metric,
        dataset_updated_at=ds.created_at.isoformat() if ds.created_at else None,
    )

    return {
        "dataset_id": ds.id,
        "kpis": kpi_summary,
        "filter_options": filter_options,
        "hierarchies": hierarchies,
        "visual_data": visual_results,
        "executive": executive,
    }


@router.post("/api/dashboards/export-csv")
def export_filtered_csv(
    payload: DashboardQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_user_dataset(payload.dataset_id, db, current_user)
    try:
        csv_bytes = export_filtered_csv_bytes(ds, payload.filters)
    except FileNotFoundError:
        raise HTTPException(
            status_code=409,
            detail="Dataset CSV file is no longer on temporary server disk. Please re-upload the dataset to export filtered CSV.",
        )
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{ds.name}_filtered.csv"'},
    )


# ---------- Formula Studio (Saved Measures) ----------
@router.get("/api/measures/{dataset_id}")
def list_measures(
    dataset_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_user_dataset(dataset_id, db, current_user)
    try:
        df = load_active_dataframe(ds)
    except FileNotFoundError:
        df = None
    items = (
        db.query(SavedMeasure)
        .filter(SavedMeasure.dataset_id == dataset_id, SavedMeasure.user_id == current_user.id)
        .order_by(SavedMeasure.created_at.desc())
        .all()
    )
    out = []
    for m in items:
        if df is not None:
            try:
                val = evaluate_metric_expression(m.expression, df)
            except Exception:
                val = m.last_value
        else:
            val = m.last_value
        out.append({
            "id": m.id,
            "name": m.name,
            "expression": m.expression,
            "description": m.description,
            "format_type": m.format_type,
            "value": val,
            "created_at": m.created_at,
        })
    return out


@router.post("/api/measures/{dataset_id}", status_code=status.HTTP_201_CREATED)
def create_measure(
    dataset_id: str,
    payload: MeasureCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_user_dataset(dataset_id, db, current_user)
    df = load_active_dataframe(ds)
    try:
        val = evaluate_metric_expression(payload.expression, df)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    measure = SavedMeasure(
        user_id=current_user.id,
        dataset_id=dataset_id,
        name=payload.name.strip(),
        expression=payload.expression.strip(),
        description=payload.description,
        format_type=payload.format_type,
        last_value=val,
    )
    db.add(measure)
    db.commit()
    db.refresh(measure)
    return {"id": measure.id, "name": measure.name, "expression": measure.expression, "value": val, "format_type": measure.format_type}


@router.post("/api/measures/{dataset_id}/suggest")
def suggest_measure(
    dataset_id: str,
    payload: MeasureSuggestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_user_dataset(dataset_id, db, current_user)
    df = load_active_dataframe(ds)
    return suggest_formula_from_nl(payload.prompt, df)


@router.delete("/api/measures/{measure_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_measure(
    measure_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    m = db.query(SavedMeasure).filter(SavedMeasure.id == measure_id, SavedMeasure.user_id == current_user.id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Measure not found.")
    db.delete(m)
    db.commit()


# ---------- Data Modelling Studio ----------
@router.get("/api/models/schema")
def get_data_model_schema(
    dataset_id: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return lightweight table schemas from persisted DB metadata (zero disk I/O unless metadata is missing)."""
    ds_q = db.query(Dataset).filter(Dataset.user_id == current_user.id)
    if dataset_id:
        ds_q = ds_q.filter(Dataset.id == dataset_id)
    datasets = ds_q.order_by(Dataset.created_at.desc()).limit(30).all()

    ds_ids = [d.id for d in datasets]
    understanding_by_ds: Dict[str, Dict[str, Any]] = {}
    if ds_ids:
        runs = (
            db.query(AnalysisRun.dataset_id, AnalysisRun.understanding_output)
            .filter(
                AnalysisRun.user_id == current_user.id,
                AnalysisRun.dataset_id.in_(ds_ids),
                AnalysisRun.understanding_output.isnot(None),
            )
            .order_by(AnalysisRun.created_at.desc())
            .all()
        )
        for did, u_out in runs:
            if did not in understanding_by_ds and isinstance(u_out, dict):
                understanding_by_ds[did] = u_out

    tables = []
    for ds in datasets:
        u_meta = understanding_by_ds.get(ds.id)
        u_cols = u_meta.get("columns") if isinstance(u_meta, dict) else None

        if isinstance(u_cols, list) and len(u_cols) > 0:
            cols = []
            num_count = 0
            row_count = int(u_meta.get("row_count") or ds.row_count or 0)
            for c in u_cols:
                if not isinstance(c, dict):
                    continue
                sem = str(c.get("semantic_type") or "").lower()
                dtype_str = str(c.get("dtype") or "object")
                if sem == "numerical" or any(k in dtype_str.lower() for k in ("int", "float")):
                    num_count += 1
                uniq = int(c.get("unique_count") or 0)
                cname = str(c.get("name") or "")
                is_pk = bool(c.get("is_identifier") or (row_count > 0 and uniq == row_count and "id" in cname.lower()))
                cols.append({"name": cname, "dtype": dtype_str, "is_pk": is_pk, "unique_count": uniq})
            tables.append({
                "id": ds.id,
                "name": ds.name,
                "row_count": row_count,
                "table_role": "Fact Table" if num_count >= 2 else "Dimension Table",
                "columns": cols,
            })
            continue

        # Fallback to bounded cached DataFrame only when DB schema metadata is unavailable
        try:
            df, _ = load_cached_dataset_bundle(ds)
            cols = []
            num_count = 0
            n_rows = len(df)
            for c in df.columns:
                is_num = bool(pd.api.types.is_numeric_dtype(df[c]))
                if is_num:
                    num_count += 1
                uniq = int(df[c].nunique(dropna=True))
                is_pk = bool(uniq == n_rows and n_rows > 0 and ("id" in str(c).lower() or df[c].dtype == object))
                cols.append({"name": str(c), "dtype": str(df[c].dtype), "is_pk": is_pk, "unique_count": uniq})
            tables.append({
                "id": ds.id,
                "name": ds.name,
                "row_count": n_rows,
                "table_role": "Fact Table" if num_count >= 2 else "Dimension Table",
                "columns": cols,
            })
        except Exception:
            continue

    rel_q = db.query(DataRelationship).filter(DataRelationship.user_id == current_user.id)
    if dataset_id:
        rel_q = rel_q.filter(
            (DataRelationship.source_dataset_id == dataset_id) | (DataRelationship.target_dataset_id == dataset_id)
        )
    rels = rel_q.all()
    return {
        "tables": tables,
        "relationships": [
            {
                "id": r.id,
                "source_dataset_id": r.source_dataset_id,
                "source_column": r.source_column,
                "target_dataset_id": r.target_dataset_id,
                "target_column": r.target_column,
                "cardinality": r.cardinality,
                "is_active": r.is_active,
            }
            for r in rels
        ],
    }


@router.post("/api/models/relationships", status_code=status.HTTP_201_CREATED)
def create_relationship(
    payload: RelationshipCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    src = _get_user_dataset(payload.source_dataset_id, db, current_user)
    tgt = _get_user_dataset(payload.target_dataset_id, db, current_user)
    src_df = load_active_dataframe(src)
    tgt_df = load_active_dataframe(tgt)

    if payload.source_column not in src_df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{payload.source_column}' not found in '{src.name}'.")
    if payload.target_column not in tgt_df.columns:
        raise HTTPException(status_code=400, detail=f"Column '{payload.target_column}' not found in '{tgt.name}'.")

    # Data type compatibility check
    src_num = pd.api.types.is_numeric_dtype(src_df[payload.source_column])
    tgt_num = pd.api.types.is_numeric_dtype(tgt_df[payload.target_column])
    if src_num != tgt_num:
        raise HTTPException(
            status_code=400,
            detail=f"Incompatible data types between {src.name}.{payload.source_column} and {tgt.name}.{payload.target_column}.",
        )

    rel = DataRelationship(
        user_id=current_user.id,
        source_dataset_id=payload.source_dataset_id,
        source_column=payload.source_column,
        target_dataset_id=payload.target_dataset_id,
        target_column=payload.target_column,
        cardinality=payload.cardinality,
        is_active=True,
    )
    db.add(rel)
    db.commit()
    db.refresh(rel)
    return {"id": rel.id, "cardinality": rel.cardinality, "is_active": rel.is_active}


@router.delete("/api/models/relationships/{rel_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_relationship(
    rel_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rel = db.query(DataRelationship).filter(DataRelationship.id == rel_id, DataRelationship.user_id == current_user.id).first()
    if not rel:
        raise HTTPException(status_code=404, detail="Relationship not found.")
    db.delete(rel)
    db.commit()


class RelationshipJoinRequest(BaseModel):
    join_type: str = Field(default="inner", pattern="^(inner|left)$")
    group_by: Optional[str] = None
    measure: Optional[str] = None
    agg: str = Field(default="sum", pattern="^(sum|mean|count|min|max)$")
    limit: int = Field(default=50, ge=1, le=500)


@router.post("/api/models/relationships/{rel_id}/query")
def query_related_tables(
    rel_id: str,
    payload: RelationshipJoinRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Execute a safe, cardinality-validated multi-table JOIN that prevents accidental row multiplication."""
    rel = db.query(DataRelationship).filter(DataRelationship.id == rel_id, DataRelationship.user_id == current_user.id).first()
    if not rel or not rel.is_active:
        raise HTTPException(status_code=404, detail="Active relationship not found.")

    src_ds = _get_user_dataset(rel.source_dataset_id, db, current_user)
    tgt_ds = _get_user_dataset(rel.target_dataset_id, db, current_user)
    src_df = load_active_dataframe(src_ds)
    tgt_df = load_active_dataframe(tgt_ds)

    s_col, t_col = rel.source_column, rel.target_column
    if s_col not in src_df.columns or t_col not in tgt_df.columns:
        raise HTTPException(status_code=400, detail="Join key column no longer exists in one of the tables.")

    # Cardinality validation prevents unintended Cartesian row multiplication
    card = rel.cardinality
    if card == "one_to_one":
        if not src_df[s_col].is_unique or not tgt_df[t_col].is_unique:
            raise HTTPException(status_code=400, detail="One-to-one cardinality violated: duplicate join keys detected.")
        validate_arg = "one_to_one"
    elif card == "many_to_one":
        if not tgt_df[t_col].is_unique:
            raise HTTPException(status_code=400, detail="Many-to-one cardinality violated: target join key has duplicates (would multiply rows).")
        validate_arg = "many_to_one"
    elif card == "one_to_many":
        if not src_df[s_col].is_unique:
            raise HTTPException(status_code=400, detail="One-to-many cardinality violated: source join key has duplicates (would multiply rows).")
        validate_arg = "one_to_many"
    else:
        validate_arg = "many_to_many"

    joined = pd.merge(
        src_df,
        tgt_df,
        left_on=s_col,
        right_on=t_col,
        how=payload.join_type,
        suffixes=("_src", "_tgt"),
        validate=validate_arg,
    )
    if card == "many_to_many" and len(joined) > max(len(src_df), len(tgt_df)) * 20:
        raise HTTPException(status_code=400, detail="Many-to-many join exceeded 20x row expansion safety limit.")

    if payload.group_by and payload.group_by in joined.columns:
        agg_rows = aggregate_visual_data(joined, payload.group_by, payload.measure or "", payload.agg, limit=payload.limit)
        return {
            "relationship_id": rel.id,
            "cardinality": card,
            "source_rows": len(src_df),
            "target_rows": len(tgt_df),
            "joined_rows": len(joined),
            "aggregated": agg_rows,
        }

    preview_df = joined.head(payload.limit)
    rows = [
        {str(c): None if pd.isna(r[c]) else safe_to_python(r[c]) for c in preview_df.columns}
        for _, r in preview_df.iterrows()
    ]
    return {
        "relationship_id": rel.id,
        "cardinality": card,
        "source_rows": len(src_df),
        "target_rows": len(tgt_df),
        "joined_rows": len(joined),
        "columns": [str(c) for c in preview_df.columns],
        "rows": rows,
    }
