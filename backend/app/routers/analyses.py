from typing import List
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.database import get_db
from app.models import AgentExecutionLog, AnalysisRun, Dataset, User
from app.schemas import AgentLogOut, AnalysisSummaryOut
from app.security import get_current_user

router = APIRouter(prefix="/api/analyses", tags=["Analyses"])


class RenameAnalysisRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)


@router.get("", response_model=List[AnalysisSummaryOut])
def list_analyses(
    limit: int = Query(default=100, ge=1, le=250),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return lightweight paginated analysis summaries without fetching large JSON output blobs."""
    rows = (
        db.query(
            AnalysisRun.id,
            AnalysisRun.dataset_id,
            Dataset.name.label("dataset_name"),
            AnalysisRun.status,
            AnalysisRun.current_step,
            AnalysisRun.progress_percent,
            AnalysisRun.data_quality_score,
            AnalysisRun.detected_domain,
            AnalysisRun.error_message,
            AnalysisRun.started_at,
            AnalysisRun.completed_at,
            AnalysisRun.created_at,
        )
        .join(Dataset, AnalysisRun.dataset_id == Dataset.id)
        .filter(AnalysisRun.user_id == current_user.id)
        .order_by(AnalysisRun.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [
        AnalysisSummaryOut(
            id=row.id,
            dataset_id=row.dataset_id,
            dataset_name=row.dataset_name,
            status=row.status,
            current_step=row.current_step,
            progress_percent=row.progress_percent,
            data_quality_score=row.data_quality_score,
            detected_domain=row.detected_domain,
            error_message=row.error_message,
            started_at=row.started_at,
            completed_at=row.completed_at,
            created_at=row.created_at,
        )
        for row in rows
    ]


@router.get("/{analysis_id}")
def get_analysis_dashboard(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis run not found.")
    dataset = db.query(Dataset).filter(Dataset.id == run.dataset_id).first()
    logs = (
        db.query(AgentExecutionLog)
        .filter(AgentExecutionLog.analysis_id == run.id)
        .order_by(AgentExecutionLog.step_number.asc())
        .all()
    )

    understanding = run.understanding_output or {}
    cleaning = run.cleaning_output or {}

    return {
        "id": run.id,
        "dataset_id": run.dataset_id,
        "dataset_name": dataset.name if dataset else "Dataset",
        "original_filename": dataset.original_filename if dataset else "",
        "status": run.status,
        "current_step": run.current_step,
        "progress_percent": run.progress_percent,
        "detected_domain": run.detected_domain,
        "data_quality_score": run.data_quality_score,
        "error_message": run.error_message,
        "started_at": run.started_at,
        "completed_at": run.completed_at,
        "kpis": {
            "total_records": understanding.get("row_count", dataset.row_count if dataset else 0),
            "cleaned_records": cleaning.get("rows_after", dataset.row_count if dataset else 0),
            "total_columns": understanding.get("column_count", dataset.column_count if dataset else 0),
            "missing_values": cleaning.get("total_missing_before", 0),
            "duplicate_records": cleaning.get("duplicate_count", 0),
            "data_quality_score": run.data_quality_score,
            "completion_status": run.status,
        },
        "understanding": run.understanding_output,
        "cleaning": run.cleaning_output,
        "transformation": run.transformation_output,
        "eda": run.eda_output,
        "statistical": run.statistical_output,
        "visualization": run.visualization_output,
        "insights": run.insights_output,
        "agents": [AgentLogOut.model_validate(l) for l in logs],
    }


@router.post("/{analysis_id}/resume")
def resume_analysis(
    analysis_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis run not found.")
    run.status = "pending"
    run.error_message = None
    db.commit()
    background_tasks.add_task(orchestrator.run_workflow, run.id)
    return {"id": run.id, "status": "resumed"}


@router.get("/compare/sessions")
def compare_analyses(
    left_id: str = Query(...),
    right_id: str = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Compare two user-owned analysis sessions: schema diff, record/metric deltas, quality delta."""
    left = db.query(AnalysisRun).filter(AnalysisRun.id == left_id, AnalysisRun.user_id == current_user.id).first()
    right = db.query(AnalysisRun).filter(AnalysisRun.id == right_id, AnalysisRun.user_id == current_user.id).first()
    if not left or not right:
        raise HTTPException(status_code=404, detail="One or both analysis runs were not found.")

    left_ds = db.query(Dataset).filter(Dataset.id == left.dataset_id).first()
    right_ds = db.query(Dataset).filter(Dataset.id == right.dataset_id).first()

    def _cols(run: AnalysisRun, ds: Dataset | None) -> List[str]:
        u = run.understanding_output or {}
        if isinstance(u.get("columns"), list):
            return [str(c.get("name") if isinstance(c, dict) else c) for c in u["columns"]]
        if ds and isinstance(ds.schema_info, dict) and isinstance(ds.schema_info.get("columns"), list):
            return [str(c.get("name") if isinstance(c, dict) else c) for c in ds.schema_info["columns"]]
        return []

    left_cols = set(_cols(left, left_ds))
    right_cols = set(_cols(right, right_ds))

    left_clean = left.cleaning_output or {}
    right_clean = right.cleaning_output or {}
    left_rows = int(left_clean.get("rows_after") or (left_ds.row_count if left_ds else 0))
    right_rows = int(right_clean.get("rows_after") or (right_ds.row_count if right_ds else 0))
    left_raw_rows = int(left_clean.get("rows_before") or (left_ds.row_count if left_ds else left_rows))
    right_raw_rows = int(right_clean.get("rows_before") or (right_ds.row_count if right_ds else right_rows))

    left_col_count = len(left_cols) or (left_ds.column_count if left_ds else 0)
    right_col_count = len(right_cols) or (right_ds.column_count if right_ds else 0)

    left_missing = int(left_clean.get("total_missing_before") or 0)
    right_missing = int(right_clean.get("total_missing_before") or 0)
    left_missing_after = int(left_clean.get("total_missing_after") or 0)
    right_missing_after = int(right_clean.get("total_missing_after") or 0)
    left_dups = int(left_clean.get("duplicate_count") or 0)
    right_dups = int(right_clean.get("duplicate_count") or 0)

    left_stats = (left.eda_output or {}).get("descriptive_stats") or {}
    right_stats = (right.eda_output or {}).get("descriptive_stats") or {}
    left_corrs = len((left.statistical_output or {}).get("correlations") or [])
    right_corrs = len((right.statistical_output or {}).get("correlations") or [])
    left_findings = len((left.insights_output or {}).get("key_findings") or [])
    right_findings = len((right.insights_output or {}).get("key_findings") or [])

    common_sorted = sorted(left_cols & right_cols)
    added_sorted = sorted(right_cols - left_cols)
    removed_sorted = sorted(left_cols - right_cols)
    union_count = len(left_cols | right_cols)
    schema_overlap_pct = round((len(common_sorted) / union_count) * 100.0, 1) if union_count > 0 else 0.0

    # Compute exact numeric distribution drift across shared numeric columns
    numeric_drift = []
    for col in common_sorted:
        ls = left_stats.get(col)
        rs = right_stats.get(col)
        if isinstance(ls, dict) and isinstance(rs, dict) and ls.get("mean") is not None and rs.get("mean") is not None:
            l_mean = float(ls.get("mean") or 0.0)
            r_mean = float(rs.get("mean") or 0.0)
            mean_delta = round(r_mean - l_mean, 4)
            mean_pct = round(((r_mean - l_mean) / abs(l_mean)) * 100.0, 2) if abs(l_mean) > 1e-9 else None
            numeric_drift.append(
                {
                    "column": col,
                    "left_mean": round(l_mean, 4),
                    "right_mean": round(r_mean, 4),
                    "mean_delta": mean_delta,
                    "mean_pct_change": mean_pct,
                    "left_median": round(float(ls.get("median") or 0.0), 4),
                    "right_median": round(float(rs.get("median") or 0.0), 4),
                    "left_min": round(float(ls.get("min") or 0.0), 4),
                    "right_min": round(float(rs.get("min") or 0.0), 4),
                    "left_max": round(float(ls.get("max") or 0.0), 4),
                    "right_max": round(float(rs.get("max") or 0.0), 4),
                    "left_std": round(float(ls.get("std") or 0.0), 4),
                    "right_std": round(float(rs.get("std") or 0.0), 4),
                }
            )
    numeric_drift.sort(key=lambda item: abs(item["mean_pct_change"] or 0.0), reverse=True)

    rows_delta = right_rows - left_rows
    rows_pct = round((rows_delta / left_rows) * 100.0, 1) if left_rows > 0 else None
    quality_delta = round(float(right.data_quality_score or 0) - float(left.data_quality_score or 0), 2)
    missing_delta = right_missing - left_missing
    dups_delta = right_dups - left_dups

    left_name = left_ds.name if left_ds else "Left Dataset"
    right_name = right_ds.name if right_ds else "Right Dataset"

    summary_insights = [
        f"Volume changed by {rows_delta:+,} cleaned records"
        + (f" ({rows_pct:+.1f}%)" if rows_pct is not None else "")
        + f" from {left_rows:,} ({left_name}) to {right_rows:,} ({right_name}).",
        f"Data Quality Score shifted by {quality_delta:+.2f} pts ({float(left.data_quality_score or 0):.1f} → {float(right.data_quality_score or 0):.1f}), "
        f"with missing values changing by {missing_delta:+,} ({left_missing:,} → {right_missing:,}) and duplicates by {dups_delta:+,} ({left_dups:,} → {right_dups:,}).",
        f"Schema overlap is {schema_overlap_pct:.1f}% ({len(common_sorted)} common, {len(added_sorted)} added, {len(removed_sorted)} removed).",
    ]
    if numeric_drift:
        top_drift = numeric_drift[0]
        pct_str = f" ({top_drift['mean_pct_change']:+.1f}%)" if top_drift["mean_pct_change"] is not None else ""
        summary_insights.append(
            f"Largest shared numeric shift is in '{top_drift['column']}': mean moved from {top_drift['left_mean']:,.2f} to {top_drift['right_mean']:,.2f}{pct_str}."
        )

    return {
        "left": {
            "id": left.id,
            "name": left_name,
            "domain": left.detected_domain,
            "raw_rows": left_raw_rows,
            "rows": left_rows,
            "columns": left_col_count,
            "quality_score": float(left.data_quality_score or 0),
            "missing_values": left_missing,
            "missing_after": left_missing_after,
            "duplicates": left_dups,
            "correlations_count": left_corrs,
            "findings_count": left_findings,
        },
        "right": {
            "id": right.id,
            "name": right_name,
            "domain": right.detected_domain,
            "raw_rows": right_raw_rows,
            "rows": right_rows,
            "columns": right_col_count,
            "quality_score": float(right.data_quality_score or 0),
            "missing_values": right_missing,
            "missing_after": right_missing_after,
            "duplicates": right_dups,
            "correlations_count": right_corrs,
            "findings_count": right_findings,
        },
        "deltas": {
            "rows_delta": rows_delta,
            "rows_pct_change": rows_pct,
            "columns_delta": right_col_count - left_col_count,
            "quality_score_delta": quality_delta,
            "missing_delta": missing_delta,
            "duplicates_delta": dups_delta,
            "schema_overlap_pct": schema_overlap_pct,
        },
        "schema_diff": {
            "common_columns": common_sorted,
            "added_in_right": added_sorted,
            "removed_from_left": removed_sorted,
        },
        "numeric_drift": numeric_drift,
        "summary_insights": summary_insights,
    }


@router.patch("/{analysis_id}/rename")
def rename_analysis_project(
    analysis_id: str,
    payload: RenameAnalysisRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Rename a user-owned dataset/project cleanly."""
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis run not found.")
    dataset = db.query(Dataset).filter(Dataset.id == run.dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    clean_name = payload.name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Project name must be at least 2 characters.")
    dataset.name = clean_name
    db.commit()
    return {"id": run.id, "dataset_id": dataset.id, "dataset_name": dataset.name}


@router.post("/{analysis_id}/duplicate")
def duplicate_analysis_session(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Duplicate an existing analysis session snapshot without re-running expensive AI agents."""
    src = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Analysis run not found.")
    clone = AnalysisRun(
        user_id=current_user.id,
        dataset_id=src.dataset_id,
        status=src.status,
        current_step=src.current_step,
        progress_percent=src.progress_percent,
        data_quality_score=src.data_quality_score,
        detected_domain=src.detected_domain,
        understanding_output=src.understanding_output,
        cleaning_output=src.cleaning_output,
        transformation_output=src.transformation_output,
        eda_output=src.eda_output,
        statistical_output=src.statistical_output,
        visualization_output=src.visualization_output,
        insights_output=src.insights_output,
        started_at=src.started_at,
        completed_at=src.completed_at,
    )
    db.add(clone)
    db.commit()
    db.refresh(clone)
    return {"id": clone.id, "source_id": analysis_id, "status": clone.status}
