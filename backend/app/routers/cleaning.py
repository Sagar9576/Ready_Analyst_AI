"""Authenticated Advanced Manual & AI-Assisted Data Cleaning API."""

from __future__ import annotations

import io
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.config import get_settings
from app.database import get_db
from app.models import AnalysisRun, CleaningSession, Dataset, MultiDatasetWorkspace, User
from app.security import get_current_user, require_roles
from app.services.cleaning_service import (
    ALLOWED_OPS,
    execute_operation,
    inspect_duplicates,
    inspect_outliers,
    profile_dataframe,
    query_cleaning_table,
    suggest_ai_cleaning_operations,
)
from app.services.file_processor import load_dataset, save_dataframe

router = APIRouter(prefix="/api/cleaning", tags=["Data Cleaning"])
settings = get_settings()
VALID_MODES = {"automatic", "manual", "ai_assisted"}


class ModeUpdateRequest(BaseModel):
    mode: str = Field(..., description="automatic | manual | ai_assisted")


class OperationRequest(BaseModel):
    op_type: str
    params: Dict[str, Any] = Field(default_factory=dict)
    label: Optional[str] = Field(default=None, max_length=200)


class DuplicateInspectRequest(BaseModel):
    columns: Optional[List[str]] = None


class OutlierInspectRequest(BaseModel):
    column: str
    method: str = Field(default="iqr")  # iqr | zscore
    threshold: Optional[float] = None


class SaveConfigRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)


class AiSuggestRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=1000)


class CommitCleanedRequest(BaseModel):
    rerun_pipeline: bool = False


def _get_owned_dataset(db: Session, user_id: str, dataset_id: str) -> Dataset:
    ds = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == user_id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return ds


def _session_dir(session_id: str) -> Path:
    d = settings.storage_path / "cleaning" / session_id
    d.mkdir(parents=True, exist_ok=True)
    return d


def _get_or_create_session(db: Session, user_id: str, dataset: Dataset) -> CleaningSession:
    cs = (
        db.query(CleaningSession)
        .filter(CleaningSession.user_id == user_id, CleaningSession.dataset_id == dataset.id)
        .first()
    )
    if cs:
        return cs
    cs = CleaningSession(
        user_id=user_id,
        dataset_id=dataset.id,
        mode="automatic",
        working_path=None,
        operations=[],
        cursor=0,
        saved_configs=[],
    )
    db.add(cs)
    db.commit()
    db.refresh(cs)
    return cs


def _load_original_df(dataset: Dataset) -> pd.DataFrame:
    if not dataset.original_path or not Path(dataset.original_path).exists():
        raise HTTPException(status_code=404, detail="Original dataset file is unavailable on disk.")
    return load_dataset(dataset.original_path, dataset.file_type)


def _load_working_df(dataset: Dataset, session: CleaningSession) -> pd.DataFrame:
    """Return the active manual working DataFrame at session.cursor without touching original_path."""
    ops = session.operations or []
    cursor = max(0, min(int(session.cursor or 0), len(ops)))
    if cursor == 0:
        return _load_original_df(dataset)

    step_entry = ops[cursor - 1]
    snap = step_entry.get("snapshot_path") if isinstance(step_entry, dict) else None
    if snap and Path(snap).exists():
        return load_dataset(snap, "csv")

    if session.working_path and Path(session.working_path).exists() and cursor == len(ops):
        return load_dataset(session.working_path, "csv")

    # Deterministic replay fallback from original_path
    df = _load_original_df(dataset)
    for step in ops[:cursor]:
        df, _ = execute_operation(df, step["op_type"], step.get("params") or {})
    return df


def _save_working_snapshot(session: CleaningSession, step_idx: int, df: pd.DataFrame) -> str:
    sdir = _session_dir(session.id)
    snap_path = sdir / f"step_{step_idx}_{uuid.uuid4().hex[:6]}.csv"
    save_dataframe(df, snap_path)
    working_path = sdir / "working_current.csv"
    save_dataframe(df, working_path)
    session.working_path = str(working_path)
    return str(snap_path)


def _get_dataset_lineage(db: Session, user_id: str, dataset_id: str) -> Dict[str, Any]:
    """Identify whether this dataset is a combined dataset and return its preserved original source datasets."""
    ws = (
        db.query(MultiDatasetWorkspace)
        .filter(
            MultiDatasetWorkspace.user_id == user_id,
            MultiDatasetWorkspace.combined_dataset_id == dataset_id,
        )
        .first()
    )
    if not ws:
        return {"is_combined": False, "workspace_id": None, "source_datasets": []}
    sources = (
        db.query(Dataset.id, Dataset.name, Dataset.row_count, Dataset.column_count)
        .filter(Dataset.id.in_(ws.source_dataset_ids or []), Dataset.user_id == user_id)
        .all()
    )
    return {
        "is_combined": True,
        "workspace_id": ws.id,
        "workspace_name": ws.name,
        "source_datasets": [
            {"id": s.id, "name": s.name, "row_count": s.row_count, "column_count": s.column_count}
            for s in sources
        ],
    }


def _serialize_history(session: CleaningSession) -> Dict[str, Any]:
    ops = session.operations or []
    cursor = max(0, min(int(session.cursor or 0), len(ops)))
    safe_ops = []
    for idx, op in enumerate(ops):
        safe_ops.append(
            {
                "id": op.get("id"),
                "step_index": idx + 1,
                "active": idx < cursor,
                "op_type": op.get("op_type"),
                "label": op.get("label") or op.get("summary"),
                "summary": op.get("summary"),
                "params": op.get("params") or {},
                "affected_rows": op.get("affected_rows", 0),
                "affected_columns": op.get("affected_columns") or [],
                "rows_before": op.get("rows_before"),
                "rows_after": op.get("rows_after"),
                "timestamp": op.get("timestamp"),
            }
        )
    return {
        "cursor": cursor,
        "total_steps": len(ops),
        "can_undo": cursor > 0,
        "can_redo": cursor < len(ops),
        "operations": safe_ops,
    }


def _latest_auto_cleaning(db: Session, user_id: str, dataset_id: str) -> Optional[Dict[str, Any]]:
    run = (
        db.query(AnalysisRun)
        .filter(AnalysisRun.user_id == user_id, AnalysisRun.dataset_id == dataset_id)
        .order_by(AnalysisRun.created_at.desc())
        .first()
    )
    if not run:
        return None
    return {
        "analysis_id": run.id,
        "status": run.status,
        "data_quality_score": float(run.data_quality_score or 0),
        "cleaning_output": run.cleaning_output,
        "completed_at": run.completed_at.isoformat() if run.completed_at else None,
    }


@router.get("/datasets")
def list_cleanable_datasets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all user-owned individual & combined datasets with their current cleaning mode & step counts."""
    datasets = (
        db.query(Dataset)
        .filter(Dataset.user_id == current_user.id)
        .order_by(Dataset.created_at.desc())
        .all()
    )
    sessions = (
        db.query(CleaningSession)
        .filter(CleaningSession.user_id == current_user.id)
        .all()
    )
    sess_by_ds = {s.dataset_id: s for s in sessions}

    combined_ids = {
        w.combined_dataset_id
        for w in db.query(MultiDatasetWorkspace.combined_dataset_id)
        .filter(
            MultiDatasetWorkspace.user_id == current_user.id,
            MultiDatasetWorkspace.combined_dataset_id.isnot(None),
        )
        .all()
    }

    return [
        {
            "id": d.id,
            "name": d.name,
            "original_filename": d.original_filename,
            "row_count": d.row_count,
            "column_count": d.column_count,
            "is_combined": d.id in combined_ids,
            "cleaning_mode": sess_by_ds[d.id].mode if d.id in sess_by_ds else "automatic",
            "applied_steps": int(sess_by_ds[d.id].cursor or 0) if d.id in sess_by_ds else 0,
            "created_at": d.created_at.isoformat() if d.created_at else None,
        }
        for d in datasets
    ]


@router.get("/{dataset_id}/state")
def get_cleaning_state(
    dataset_id: str,
    version: str = Query(default="working", pattern="^(working|original)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=5, le=100),
    search: Optional[str] = Query(default=None),
    filter_column: Optional[str] = Query(default=None),
    filter_operator: Optional[str] = Query(default=None),
    filter_value: Optional[str] = Query(default=None),
    sort_by: Optional[str] = Query(default=None),
    sort_dir: str = Query(default="asc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    orig_df = _load_original_df(ds)
    work_df = _load_working_df(ds, session)

    active_df = orig_df if version == "original" else work_df
    profile = profile_dataframe(work_df, original_df=orig_df)
    table = query_cleaning_table(
        active_df,
        page=page,
        page_size=page_size,
        search=search,
        filter_column=filter_column,
        filter_operator=filter_operator,
        filter_value=filter_value,
        sort_by=sort_by,
        sort_dir=sort_dir,
    )

    return {
        "dataset": {
            "id": ds.id,
            "name": ds.name,
            "original_filename": ds.original_filename,
            "original_preserved": True,
        },
        "mode": session.mode,
        "version": version,
        "lineage": _get_dataset_lineage(db, current_user.id, ds.id),
        "automatic_cleaning": _latest_auto_cleaning(db, current_user.id, ds.id),
        "profile": profile,
        "table": table,
        "history": _serialize_history(session),
        "saved_configs": session.saved_configs or [],
    }


@router.patch("/{dataset_id}/mode")
def update_cleaning_mode(
    dataset_id: str,
    payload: ModeUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    mode = payload.mode.strip().lower()
    if mode not in VALID_MODES:
        raise HTTPException(status_code=400, detail=f"Invalid mode. Allowed: {', '.join(sorted(VALID_MODES))}.")
    session = _get_or_create_session(db, current_user.id, ds)
    session.mode = mode
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"dataset_id": ds.id, "mode": session.mode}


@router.post("/{dataset_id}/inspect-duplicates")
def inspect_dataset_duplicates(
    dataset_id: str,
    payload: DuplicateInspectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    work_df = _load_working_df(ds, session)
    return inspect_duplicates(work_df, subset_columns=payload.columns)


@router.post("/{dataset_id}/inspect-outliers")
def inspect_dataset_outliers(
    dataset_id: str,
    payload: OutlierInspectRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    work_df = _load_working_df(ds, session)
    try:
        return inspect_outliers(work_df, column=payload.column, method=payload.method, threshold=payload.threshold)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/{dataset_id}/preview")
def preview_cleaning_operation(
    dataset_id: str,
    payload: OperationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Non-destructive live preview: returns original vs proposed values, affected rows & result preview."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    work_df = _load_working_df(ds, session)
    try:
        _, preview_meta = execute_operation(work_df, payload.op_type, payload.params)
        return preview_meta
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/{dataset_id}/apply")
def apply_cleaning_operation(
    dataset_id: str,
    payload: OperationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Explicitly apply a confirmed cleaning operation onto the working copy (original file untouched)."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    orig_df = _load_original_df(ds)
    work_df = _load_working_df(ds, session)

    try:
        new_df, meta = execute_operation(work_df, payload.op_type, payload.params)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    # Truncate any abandoned redo branch before appending the new step
    ops = list(session.operations or [])
    cursor = max(0, min(int(session.cursor or 0), len(ops)))
    for discarded in ops[cursor:]:
        sp = discarded.get("snapshot_path") if isinstance(discarded, dict) else None
        if sp:
            Path(sp).unlink(missing_ok=True)
    ops = ops[:cursor]

    snap_path = _save_working_snapshot(session, cursor + 1, new_df)
    ops.append(
        {
            "id": str(uuid.uuid4()),
            "op_type": payload.op_type,
            "label": (payload.label or meta["summary"])[:200],
            "summary": meta["summary"],
            "params": payload.params,
            "affected_rows": meta["affected_rows"],
            "affected_columns": meta["affected_columns"],
            "rows_before": meta["rows_before"],
            "rows_after": meta["rows_after"],
            "cols_before": meta["cols_before"],
            "cols_after": meta["cols_after"],
            "snapshot_path": snap_path,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    session.operations = ops
    session.cursor = len(ops)
    if session.mode == "automatic":
        session.mode = "manual"
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(session)

    return {
        "applied": meta,
        "profile": profile_dataframe(new_df, original_df=orig_df),
        "table": query_cleaning_table(new_df, page=1, page_size=25),
        "history": _serialize_history(session),
    }


@router.post("/{dataset_id}/undo")
def undo_cleaning_operation(
    dataset_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    cursor = int(session.cursor or 0)
    if cursor <= 0:
        raise HTTPException(status_code=400, detail="Nothing to undo — dataset is already at original state.")

    session.cursor = cursor - 1
    orig_df = _load_original_df(ds)
    work_df = _load_working_df(ds, session)
    sdir = _session_dir(session.id)
    working_path = sdir / "working_current.csv"
    save_dataframe(work_df, working_path)
    session.working_path = str(working_path)
    session.updated_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "profile": profile_dataframe(work_df, original_df=orig_df),
        "table": query_cleaning_table(work_df, page=1, page_size=25),
        "history": _serialize_history(session),
    }


@router.post("/{dataset_id}/redo")
def redo_cleaning_operation(
    dataset_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    ops = session.operations or []
    cursor = int(session.cursor or 0)
    if cursor >= len(ops):
        raise HTTPException(status_code=400, detail="Nothing to redo.")

    session.cursor = cursor + 1
    orig_df = _load_original_df(ds)
    work_df = _load_working_df(ds, session)
    sdir = _session_dir(session.id)
    working_path = sdir / "working_current.csv"
    save_dataframe(work_df, working_path)
    session.working_path = str(working_path)
    session.updated_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "profile": profile_dataframe(work_df, original_df=orig_df),
        "table": query_cleaning_table(work_df, page=1, page_size=25),
        "history": _serialize_history(session),
    }


@router.post("/{dataset_id}/reset")
def reset_cleaning_to_original(
    dataset_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Restore working copy to the untouched original dataset and clear active steps."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    for op_entry in (session.operations or []):
        sp = op_entry.get("snapshot_path") if isinstance(op_entry, dict) else None
        if sp:
            Path(sp).unlink(missing_ok=True)
    if session.working_path:
        Path(session.working_path).unlink(missing_ok=True)

    session.operations = []
    session.cursor = 0
    session.working_path = None
    session.updated_at = datetime.now(timezone.utc)
    db.commit()

    orig_df = _load_original_df(ds)
    return {
        "profile": profile_dataframe(orig_df, original_df=orig_df),
        "table": query_cleaning_table(orig_df, page=1, page_size=25),
        "history": _serialize_history(session),
    }


@router.post("/{dataset_id}/configs", status_code=status.HTTP_201_CREATED)
def save_cleaning_config(
    dataset_id: str,
    payload: SaveConfigRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Persist the currently applied sequence of operations as a named reusable cleaning configuration."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    active_ops = (session.operations or [])[: int(session.cursor or 0)]
    if not active_ops:
        raise HTTPException(status_code=400, detail="Apply at least one cleaning operation before saving a configuration.")

    configs = list(session.saved_configs or [])
    new_cfg = {
        "id": str(uuid.uuid4()),
        "name": payload.name.strip(),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "step_count": len(active_ops),
        "operations": [
            {"op_type": op["op_type"], "params": op.get("params") or {}, "label": op.get("label")}
            for op in active_ops
        ],
    }
    configs.insert(0, new_cfg)
    session.saved_configs = configs[:25]
    session.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"config": new_cfg, "saved_configs": session.saved_configs}


@router.post("/{dataset_id}/configs/{config_id}/apply")
def apply_saved_cleaning_config(
    dataset_id: str,
    config_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Replay a previously saved cleaning configuration onto the working dataset."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    cfg = next((c for c in (session.saved_configs or []) if c.get("id") == config_id), None)
    if not cfg:
        raise HTTPException(status_code=404, detail="Saved cleaning configuration not found.")

    orig_df = _load_original_df(ds)
    work_df = _load_working_df(ds, session)
    ops = list(session.operations or [])[: int(session.cursor or 0)]

    applied_count = 0
    for step in cfg.get("operations") or []:
        op_type = step.get("op_type")
        if op_type not in ALLOWED_OPS:
            continue
        try:
            work_df, meta = execute_operation(work_df, op_type, step.get("params") or {})
        except ValueError:
            continue
        snap_path = _save_working_snapshot(session, len(ops) + 1, work_df)
        ops.append(
            {
                "id": str(uuid.uuid4()),
                "op_type": op_type,
                "label": step.get("label") or meta["summary"],
                "summary": meta["summary"],
                "params": step.get("params") or {},
                "affected_rows": meta["affected_rows"],
                "affected_columns": meta["affected_columns"],
                "rows_before": meta["rows_before"],
                "rows_after": meta["rows_after"],
                "cols_before": meta["cols_before"],
                "cols_after": meta["cols_after"],
                "snapshot_path": snap_path,
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )
        applied_count += 1

    session.operations = ops
    session.cursor = len(ops)
    session.updated_at = datetime.now(timezone.utc)
    db.commit()

    return {
        "applied_count": applied_count,
        "profile": profile_dataframe(work_df, original_df=orig_df),
        "table": query_cleaning_table(work_df, page=1, page_size=25),
        "history": _serialize_history(session),
    }


@router.post("/{dataset_id}/ai-suggest")
def ai_suggest_cleaning(
    dataset_id: str,
    payload: AiSuggestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mode C (AI-Assisted Manual Cleaning): Propose cleaning steps from natural language — requires user approval."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    work_df = _load_working_df(ds, session)
    profile = profile_dataframe(work_df)
    return suggest_ai_cleaning_operations(work_df, payload.prompt, profile)


@router.get("/{dataset_id}/export")
def export_cleaned_dataset(
    dataset_id: str,
    fmt: str = Query(default="csv", alias="format", pattern="^(csv|xlsx)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Export the current manually cleaned dataset as CSV or Excel without altering the original file."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    work_df = _load_working_df(ds, session)
    safe_base = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in ds.name)[:60] or "dataset"

    if fmt == "xlsx":
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine="openpyxl") as writer:
            work_df.to_excel(writer, index=False, sheet_name="Cleaned_Data")
        buf.seek(0)
        return StreamingResponse(
            buf,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="{safe_base}_cleaned.xlsx"'},
        )

    csv_buf = io.StringIO()
    work_df.to_csv(csv_buf, index=False)
    csv_bytes = io.BytesIO(csv_buf.getvalue().encode("utf-8"))
    return StreamingResponse(
        csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_base}_cleaned.csv"'},
    )


@router.post("/{dataset_id}/commit-to-analytics")
def commit_cleaned_to_analytics(
    dataset_id: str,
    payload: CommitCleanedRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Save working manual-cleaned CSV to dataset.cleaned_path; optionally re-run AI pipeline on demand."""
    ds = _get_owned_dataset(db, current_user.id, dataset_id)
    session = _get_or_create_session(db, current_user.id, ds)
    work_df = _load_working_df(ds, session)

    cleaned_path = settings.storage_path / "cleaned" / f"{ds.id}_manual_cleaned.csv"
    save_dataframe(work_df, cleaned_path)
    ds.cleaned_path = str(cleaned_path)
    db.commit()

    analysis_id = None
    if payload.rerun_pipeline:
        run = AnalysisRun(dataset_id=ds.id, user_id=current_user.id, status="pending", progress_percent=0)
        db.add(run)
        db.commit()
        db.refresh(run)
        orchestrator.initialize_logs(db, run)
        analysis_id = run.id
        background_tasks.add_task(orchestrator.run_workflow, run.id)

    return {
        "status": "committed",
        "dataset_id": ds.id,
        "cleaned_path_saved": True,
        "original_preserved": True,
        "row_count": int(len(work_df)),
        "column_count": int(len(work_df.columns)),
        "analysis_id": analysis_id,
    }
