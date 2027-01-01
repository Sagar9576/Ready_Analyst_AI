"""Authenticated Multi-Dataset Analysis Mode Selection API (Separate vs Combined/Union)."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.config import get_settings
from app.database import get_db
from app.models import AnalysisRun, DataRelationship, Dataset, MultiDatasetWorkspace, User
from app.schemas import DatasetOut
from app.security import get_current_user, require_roles
from app.services.file_processor import ensure_dataset_file_on_disk, persist_dataset_file_blob, save_dataframe
from app.services.multi_dataset_service import (
    build_combined_dataframe,
    inspect_datasets,
    preview_combined_datasets,
)

router = APIRouter(prefix="/api/multi-dataset", tags=["Multi-Dataset Analysis"])
settings = get_settings()


class CreateWorkspaceRequest(BaseModel):
    dataset_ids: List[str] = Field(..., min_length=2, max_length=10)
    name: Optional[str] = Field(default=None, max_length=200)


class InspectRequest(BaseModel):
    dataset_ids: List[str] = Field(..., min_length=2, max_length=10)


class JoinStepConfig(BaseModel):
    left_dataset_id: Optional[str] = None
    right_dataset_id: str
    left_key: str
    right_key: str
    join_type: str = Field(default="inner")  # inner, left, right, outer


class PreviewCombineRequest(BaseModel):
    dataset_ids: List[str] = Field(..., min_length=2, max_length=10)
    operation: str = Field(default="join")  # join | union
    join_steps: Optional[List[JoinStepConfig]] = None
    union_common_only: bool = False
    add_source_column: bool = True


class ExecuteSeparateRequest(BaseModel):
    workspace_id: Optional[str] = None
    dataset_ids: List[str] = Field(..., min_length=2, max_length=10)
    force_rerun: bool = False


class ExecuteCombinedRequest(BaseModel):
    workspace_id: Optional[str] = None
    dataset_ids: List[str] = Field(..., min_length=2, max_length=10)
    combined_name: Optional[str] = Field(default=None, max_length=200)
    operation: str = Field(default="join")  # join | union
    join_steps: Optional[List[JoinStepConfig]] = None
    union_common_only: bool = False
    add_source_column: bool = True


def _load_owned_datasets(db: Session, user_id: str, dataset_ids: List[str]) -> List[Dataset]:
    """Strictly verify every requested dataset belongs to the authenticated user (IDOR-safe)."""
    ordered_unique = list(dict.fromkeys(dataset_ids))
    if len(ordered_unique) < 2:
        raise HTTPException(status_code=400, detail="Select at least two distinct datasets.")
    rows = (
        db.query(Dataset)
        .filter(Dataset.id.in_(ordered_unique), Dataset.user_id == user_id)
        .all()
    )
    by_id = {d.id: d for d in rows}
    if len(by_id) != len(ordered_unique):
        raise HTTPException(status_code=404, detail="One or more datasets were not found.")
    ordered = [by_id[did] for did in ordered_unique]
    for ds in ordered:
        ensure_dataset_file_on_disk(db, ds, "original", settings.storage_path)
    return ordered


def _serialize_workspace(db: Session, ws: MultiDatasetWorkspace) -> Dict[str, Any]:
    links = ws.analysis_links or []
    analysis_ids = [l.get("analysis_id") for l in links if l.get("analysis_id")]
    status_map: Dict[str, Dict[str, Any]] = {}
    if analysis_ids:
        runs = (
            db.query(
                AnalysisRun.id,
                AnalysisRun.status,
                AnalysisRun.progress_percent,
                AnalysisRun.data_quality_score,
                AnalysisRun.detected_domain,
                AnalysisRun.error_message,
            )
            .filter(AnalysisRun.id.in_(analysis_ids), AnalysisRun.user_id == ws.user_id)
            .all()
        )
        for r in runs:
            status_map[r.id] = {
                "status": r.status,
                "progress_percent": r.progress_percent,
                "data_quality_score": float(r.data_quality_score or 0),
                "detected_domain": r.detected_domain,
                "error_message": r.error_message,
            }

    enriched_links = []
    for l in links:
        aid = l.get("analysis_id")
        st = status_map.get(aid, {})
        enriched_links.append(
            {
                "dataset_id": l.get("dataset_id"),
                "dataset_name": l.get("dataset_name"),
                "analysis_id": aid,
                "is_combined": bool(l.get("is_combined", False)),
                "reused_existing": bool(l.get("reused_existing", False)),
                "status": st.get("status", "pending"),
                "progress_percent": st.get("progress_percent", 0),
                "data_quality_score": st.get("data_quality_score", 0.0),
                "detected_domain": st.get("detected_domain", "General"),
                "error_message": st.get("error_message"),
            }
        )

    source_ds = (
        db.query(Dataset.id, Dataset.name, Dataset.row_count, Dataset.column_count)
        .filter(Dataset.id.in_(ws.source_dataset_ids or []), Dataset.user_id == ws.user_id)
        .all()
    )
    return {
        "id": ws.id,
        "name": ws.name,
        "mode": ws.mode,
        "source_dataset_ids": ws.source_dataset_ids or [],
        "source_datasets": [
            {"id": d.id, "name": d.name, "row_count": d.row_count, "column_count": d.column_count}
            for d in source_ds
        ],
        "combined_dataset_id": ws.combined_dataset_id,
        "join_config": ws.join_config,
        "analyses": enriched_links,
        "created_at": ws.created_at.isoformat() if ws.created_at else None,
        "updated_at": ws.updated_at.isoformat() if ws.updated_at else None,
    }


@router.post("/workspaces", status_code=status.HTTP_201_CREATED)
def create_multi_dataset_workspace(
    payload: CreateWorkspaceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    datasets = _load_owned_datasets(db, current_user.id, payload.dataset_ids)
    default_name = " + ".join(d.name for d in datasets[:3])
    if len(datasets) > 3:
        default_name += f" (+{len(datasets) - 3} more)"

    ws = MultiDatasetWorkspace(
        user_id=current_user.id,
        name=(payload.name.strip() if payload.name and payload.name.strip() else default_name[:200]),
        mode="pending",
        source_dataset_ids=[d.id for d in datasets],
        analysis_links=[],
    )
    db.add(ws)
    db.commit()
    db.refresh(ws)
    return _serialize_workspace(db, ws)


@router.get("/workspaces")
def list_multi_dataset_workspaces(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(MultiDatasetWorkspace)
        .filter(MultiDatasetWorkspace.user_id == current_user.id)
        .order_by(MultiDatasetWorkspace.updated_at.desc())
        .limit(50)
        .all()
    )
    return [_serialize_workspace(db, w) for w in rows]


@router.get("/workspaces/{workspace_id}")
def get_multi_dataset_workspace(
    workspace_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ws = (
        db.query(MultiDatasetWorkspace)
        .filter(MultiDatasetWorkspace.id == workspace_id, MultiDatasetWorkspace.user_id == current_user.id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=404, detail="Multi-dataset workspace not found.")
    return _serialize_workspace(db, ws)


@router.post("/inspect")
def inspect_multi_datasets(
    payload: InspectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Inspect 2+ user-owned datasets for matching columns, join keys, duplicates, nulls & union compatibility."""
    datasets = _load_owned_datasets(db, current_user.id, payload.dataset_ids)
    try:
        return inspect_datasets(datasets)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/preview")
def preview_combined_dataset(
    payload: PreviewCombineRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Non-destructive preview of an explicit JOIN or UNION before creating the combined dataset."""
    datasets = _load_owned_datasets(db, current_user.id, payload.dataset_ids)
    by_id = {d.id: d for d in datasets}
    steps = [s.model_dump() for s in payload.join_steps] if payload.join_steps else None
    try:
        return preview_combined_datasets(
            datasets_by_id=by_id,
            dataset_ids=[d.id for d in datasets],
            operation=payload.operation,
            join_steps=steps,
            union_common_only=payload.union_common_only,
            add_source_column=payload.add_source_column,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/execute-separate", status_code=status.HTTP_201_CREATED)
def execute_separate_analysis(
    payload: ExecuteSeparateRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """OPTION A: Run independent analytics pipelines & dashboards for every uploaded dataset (reusing completed runs)."""
    datasets = _load_owned_datasets(db, current_user.id, payload.dataset_ids)

    ws: Optional[MultiDatasetWorkspace] = None
    if payload.workspace_id:
        ws = (
            db.query(MultiDatasetWorkspace)
            .filter(MultiDatasetWorkspace.id == payload.workspace_id, MultiDatasetWorkspace.user_id == current_user.id)
            .first()
        )
        if not ws:
            raise HTTPException(status_code=404, detail="Multi-dataset workspace not found.")
    else:
        ws = MultiDatasetWorkspace(
            user_id=current_user.id,
            name=" + ".join(d.name for d in datasets[:3])[:200],
            mode="separate",
            source_dataset_ids=[d.id for d in datasets],
            analysis_links=[],
        )
        db.add(ws)
        db.flush()

    existing_links = [l for l in (ws.analysis_links or []) if l.get("is_combined")]
    new_links = list(existing_links)

    for ds in datasets:
        reused = False
        existing_run = None
        if not payload.force_rerun:
            existing_run = (
                db.query(AnalysisRun)
                .filter(
                    AnalysisRun.dataset_id == ds.id,
                    AnalysisRun.user_id == current_user.id,
                    AnalysisRun.status.in_(["completed", "running", "pending"]),
                )
                .order_by(AnalysisRun.created_at.desc())
                .first()
            )
        if existing_run is not None:
            run_id = existing_run.id
            reused = True
        else:
            run = AnalysisRun(
                dataset_id=ds.id,
                user_id=current_user.id,
                status="pending",
                progress_percent=0,
            )
            db.add(run)
            db.flush()
            orchestrator.initialize_logs(db, run)
            run_id = run.id
            background_tasks.add_task(orchestrator.run_workflow, run.id)

        new_links.append(
            {
                "dataset_id": ds.id,
                "dataset_name": ds.name,
                "analysis_id": run_id,
                "is_combined": False,
                "reused_existing": reused,
            }
        )

    ws.mode = "separate"
    ws.source_dataset_ids = [d.id for d in datasets]
    ws.analysis_links = new_links
    ws.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(ws)
    return _serialize_workspace(db, ws)


@router.post("/execute-combined", status_code=status.HTTP_201_CREATED)
def execute_combined_analysis(
    payload: ExecuteCombinedRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """OPTION B: Create a combined dataset (preserving originals), persist join/union config, and run pipeline."""
    datasets = _load_owned_datasets(db, current_user.id, payload.dataset_ids)
    by_id = {d.id: d for d in datasets}
    steps = [s.model_dump() for s in payload.join_steps] if payload.join_steps else None

    try:
        combined_df, summary = build_combined_dataframe(
            datasets_by_id=by_id,
            dataset_ids=[d.id for d in datasets],
            operation=payload.operation,
            join_steps=steps,
            union_common_only=payload.union_common_only,
            add_source_column=payload.add_source_column,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if combined_df.empty or len(combined_df.columns) == 0:
        raise HTTPException(
            status_code=400,
            detail="Combined result contains 0 rows. Choose a different join type (e.g. LEFT or FULL OUTER) or verify join keys.",
        )

    op_label = "Union" if payload.operation.lower() == "union" else "Combined"
    default_combined_name = f"{op_label}: {' + '.join(d.name for d in datasets[:3])}"
    final_name = (
        payload.combined_name.strip()
        if payload.combined_name and payload.combined_name.strip()
        else default_combined_name[:200]
    )

    combined_ds = Dataset(
        user_id=current_user.id,
        name=final_name,
        original_filename=f"{op_label.lower()}_dataset.csv",
        file_type="csv",
        file_size_bytes=0,
        original_path="",
        row_count=int(len(combined_df)),
        column_count=int(len(combined_df.columns)),
    )
    db.add(combined_ds)
    db.flush()

    upload_path = settings.storage_path / "uploads" / f"{combined_ds.id}_combined.csv"
    save_dataframe(combined_df, upload_path)
    combined_ds.original_path = str(upload_path)
    combined_ds.file_size_bytes = int(upload_path.stat().st_size)
    persist_dataset_file_blob(db, combined_ds.id, "original", upload_path, "csv")

    # Persist validated DataRelationship rows for JOIN steps
    if payload.operation.lower() == "join":
        for step_meta in summary.get("step_summaries", []):
            rel = DataRelationship(
                user_id=current_user.id,
                source_dataset_id=step_meta.get("left_dataset_id") or datasets[0].id,
                source_column=step_meta["left_key"],
                target_dataset_id=step_meta["right_dataset_id"],
                target_column=step_meta["right_key"],
                cardinality=step_meta.get("cardinality", "many_to_one"),
                is_active=True,
            )
            db.add(rel)

    analysis = AnalysisRun(
        dataset_id=combined_ds.id,
        user_id=current_user.id,
        status="pending",
        progress_percent=0,
    )
    db.add(analysis)
    db.flush()
    orchestrator.initialize_logs(db, analysis)

    ws: Optional[MultiDatasetWorkspace] = None
    if payload.workspace_id:
        ws = (
            db.query(MultiDatasetWorkspace)
            .filter(MultiDatasetWorkspace.id == payload.workspace_id, MultiDatasetWorkspace.user_id == current_user.id)
            .first()
        )
    if ws is None:
        ws = MultiDatasetWorkspace(
            user_id=current_user.id,
            name=final_name,
            mode=payload.operation.lower(),
            source_dataset_ids=[d.id for d in datasets],
            analysis_links=[],
        )
        db.add(ws)
        db.flush()

    existing_individual = [l for l in (ws.analysis_links or []) if not l.get("is_combined")]
    ws.mode = "union" if payload.operation.lower() == "union" else "combined"
    ws.combined_dataset_id = combined_ds.id
    ws.join_config = {
        "operation": payload.operation.lower(),
        "join_steps": steps or [],
        "union_common_only": payload.union_common_only,
        "add_source_column": payload.add_source_column,
        "warnings": summary.get("warnings", []),
        "step_summaries": summary.get("step_summaries", []),
    }
    ws.analysis_links = [
        {
            "dataset_id": combined_ds.id,
            "dataset_name": combined_ds.name,
            "analysis_id": analysis.id,
            "is_combined": True,
            "reused_existing": False,
        },
        *existing_individual,
    ]
    ws.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(ws)

    background_tasks.add_task(orchestrator.run_workflow, analysis.id)

    return {
        "workspace": _serialize_workspace(db, ws),
        "combined_dataset": DatasetOut.model_validate(combined_ds),
        "analysis_id": analysis.id,
        "summary": summary,
    }


@router.post("/workspaces/{workspace_id}/retry/{analysis_id}")
def retry_workspace_analysis(
    workspace_id: str,
    analysis_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Retry an individual failed or cancelled analysis inside a multi-dataset workspace."""
    ws = (
        db.query(MultiDatasetWorkspace)
        .filter(MultiDatasetWorkspace.id == workspace_id, MultiDatasetWorkspace.user_id == current_user.id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=404, detail="Multi-dataset workspace not found.")
    run = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id)
        .first()
    )
    if not run:
        raise HTTPException(status_code=404, detail="Analysis run not found.")

    run.status = "pending"
    run.progress_percent = 0
    run.error_message = None
    db.commit()
    background_tasks.add_task(orchestrator.run_workflow, run.id)
    return _serialize_workspace(db, ws)


@router.post("/workspaces/{workspace_id}/cancel/{analysis_id}")
def cancel_workspace_analysis(
    workspace_id: str,
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Mark a pending/running analysis as cancelled without affecting sibling dataset analyses."""
    ws = (
        db.query(MultiDatasetWorkspace)
        .filter(MultiDatasetWorkspace.id == workspace_id, MultiDatasetWorkspace.user_id == current_user.id)
        .first()
    )
    if not ws:
        raise HTTPException(status_code=404, detail="Multi-dataset workspace not found.")
    run = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id)
        .first()
    )
    if not run:
        raise HTTPException(status_code=404, detail="Analysis run not found.")
    if run.status in ("pending", "running"):
        run.status = "failed"
        run.error_message = "Cancelled by user."
        db.commit()
    return _serialize_workspace(db, ws)
