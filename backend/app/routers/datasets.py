from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.config import get_settings
from app.database import get_db
from app.models import (
    AlertRecord,
    AnalysisRun,
    CleaningSession,
    Dashboard,
    DashboardVersion,
    DataRelationship,
    Dataset,
    MultiDatasetWorkspace,
    SavedMeasure,
    ScheduledJob,
    User,
)
from app.schemas import DatasetOut
from app.security import get_current_user, require_roles, sanitize_filename, validate_file_content, validate_upload_file
from app.services.connectors import extract_sqlite_table_dataframe, fetch_rest_json_dataframe
from app.services.file_processor import load_dataset, query_dataframe_page, save_dataframe

router = APIRouter(prefix="/api/datasets", tags=["Datasets"])
settings = get_settings()
STREAM_CHUNK_BYTES = 1024 * 1024  # 1 MB bounded chunks


class RestImportRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2000)
    name: Optional[str] = None
    auto_analyze: bool = True


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    name: Optional[str] = Form(default=None),
    auto_analyze: bool = Form(default=True),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    # Bounded streaming upload (prevents unbounded RAM exhaustion) + content signature validation
    safe_name = sanitize_filename(file.filename or "dataset.csv")
    ext_type = validate_upload_file(safe_name, 1)  # validate extension early
    max_bytes = settings.max_upload_size_mb * 1024 * 1024

    dataset = Dataset(
        user_id=current_user.id,
        name=(name.strip() if name and name.strip() else Path(safe_name).stem),
        original_filename=safe_name,
        file_type=ext_type,
        file_size_bytes=0,
        original_path="",
    )
    db.add(dataset)
    db.flush()

    upload_path = settings.storage_path / "uploads" / f"{dataset.id}_{safe_name}"
    total_written = 0
    first_chunk = b""
    try:
        with open(upload_path, "wb") as out_f:
            while True:
                chunk = await file.read(STREAM_CHUNK_BYTES)
                if not chunk:
                    break
                if total_written == 0:
                    first_chunk = chunk[:4096]
                total_written += len(chunk)
                if total_written > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
                    )
                out_f.write(chunk)
        file_type = validate_upload_file(safe_name, total_written)
        validate_file_content(file_type, first_chunk)
        dataset.file_size_bytes = total_written
    except HTTPException:
        upload_path.unlink(missing_ok=True)
        db.rollback()
        raise

    try:
        df = load_dataset(str(upload_path), file_type)
    except Exception as exc:
        upload_path.unlink(missing_ok=True)
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to parse uploaded dataset: {exc}",
        )

    if df.empty or len(df.columns) == 0:
        upload_path.unlink(missing_ok=True)
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded dataset contains no rows or columns.",
        )

    dataset.original_path = str(upload_path)
    dataset.row_count = int(len(df))
    dataset.column_count = int(len(df.columns))
    db.commit()
    db.refresh(dataset)

    analysis_id = None
    if auto_analyze:
        analysis = AnalysisRun(
            dataset_id=dataset.id,
            user_id=current_user.id,
            status="pending",
            progress_percent=0,
        )
        db.add(analysis)
        db.commit()
        db.refresh(analysis)
        orchestrator.initialize_logs(db, analysis)
        analysis_id = analysis.id
        background_tasks.add_task(orchestrator.run_workflow, analysis.id)

    return {
        "dataset": DatasetOut.model_validate(dataset),
        "analysis_id": analysis_id,
    }


@router.post("/import-url", status_code=status.HTTP_201_CREATED)
def import_from_rest_url(
    payload: RestImportRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Authenticated, SSRF-hardened REST JSON API dataset connector."""
    try:
        df = fetch_rest_json_dataframe(payload.url)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    ds = Dataset(
        user_id=current_user.id,
        name=(payload.name.strip() if payload.name and payload.name.strip() else "REST API Dataset"),
        original_filename="rest_import.csv",
        file_type="csv",
        file_size_bytes=0,
        original_path="",
        row_count=int(len(df)),
        column_count=int(len(df.columns)),
    )
    db.add(ds)
    db.flush()

    upload_path = settings.storage_path / "uploads" / f"{ds.id}_rest_import.csv"
    save_dataframe(df, upload_path)
    ds.original_path = str(upload_path)
    ds.file_size_bytes = upload_path.stat().st_size
    db.commit()
    db.refresh(ds)

    analysis_id = None
    if payload.auto_analyze:
        run = AnalysisRun(dataset_id=ds.id, user_id=current_user.id, status="pending", progress_percent=0)
        db.add(run)
        db.commit()
        db.refresh(run)
        orchestrator.initialize_logs(db, run)
        analysis_id = run.id
        background_tasks.add_task(orchestrator.run_workflow, run.id)

    return {"dataset": DatasetOut.model_validate(ds), "analysis_id": analysis_id}


@router.post("/import-sqlite", status_code=status.HTTP_201_CREATED)
async def import_from_sqlite_upload(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    table_name: str = Form(...),
    name: Optional[str] = Form(default=None),
    auto_analyze: bool = Form(default=True),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    """Authenticated SQLite file upload connector (validates SQLite magic header; no local path traversal)."""
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    temp_path = settings.storage_path / "uploads" / f"tmp_{current_user.id}_{sanitize_filename(file.filename or 'db.sqlite')}"
    total = 0
    first_chunk = b""
    try:
        with open(temp_path, "wb") as out_f:
            while True:
                chunk = await file.read(STREAM_CHUNK_BYTES)
                if not chunk:
                    break
                if total == 0:
                    first_chunk = chunk[:32]
                total += len(chunk)
                if total > max_bytes:
                    raise HTTPException(status_code=413, detail="SQLite file exceeds size limit.")
                out_f.write(chunk)
        if not first_chunk.startswith(b"SQLite format 3\x00"):
            raise HTTPException(status_code=400, detail="Invalid SQLite file content (missing SQLite 3 header).")
        df = extract_sqlite_table_dataframe(str(temp_path), table_name.strip())
    except HTTPException:
        temp_path.unlink(missing_ok=True)
        raise
    except Exception as exc:
        temp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=str(exc))
    finally:
        temp_path.unlink(missing_ok=True)

    ds = Dataset(
        user_id=current_user.id,
        name=(name.strip() if name and name.strip() else f"SQLite: {table_name}"),
        original_filename=f"{sanitize_filename(table_name)}.csv",
        file_type="csv",
        file_size_bytes=0,
        original_path="",
        row_count=int(len(df)),
        column_count=int(len(df.columns)),
    )
    db.add(ds)
    db.flush()
    upload_path = settings.storage_path / "uploads" / f"{ds.id}_{sanitize_filename(table_name)}.csv"
    save_dataframe(df, upload_path)
    ds.original_path = str(upload_path)
    ds.file_size_bytes = upload_path.stat().st_size
    db.commit()
    db.refresh(ds)

    analysis_id = None
    if auto_analyze:
        run = AnalysisRun(dataset_id=ds.id, user_id=current_user.id, status="pending", progress_percent=0)
        db.add(run)
        db.commit()
        db.refresh(run)
        orchestrator.initialize_logs(db, run)
        analysis_id = run.id
        background_tasks.add_task(orchestrator.run_workflow, run.id)

    return {"dataset": DatasetOut.model_validate(ds), "analysis_id": analysis_id}


@router.get("", response_model=List[DatasetOut])
def list_datasets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    items = (
        db.query(Dataset)
        .filter(Dataset.user_id == current_user.id)
        .order_by(Dataset.created_at.desc())
        .all()
    )
    return [DatasetOut.model_validate(d) for d in items]


@router.get("/{dataset_id}/preview")
def preview_dataset(
    dataset_id: str,
    version: str = Query(default="cleaned", pattern="^(original|cleaned)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=5, le=100),
    search: Optional[str] = Query(default=None),
    sort_by: Optional[str] = Query(default=None),
    sort_dir: str = Query(default="asc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    if version == "cleaned" and dataset.cleaned_path and Path(dataset.cleaned_path).exists():
        df = load_dataset(dataset.cleaned_path, "csv")
    else:
        df = load_dataset(dataset.original_path, dataset.file_type)
        version = "original"

    rows, total, columns = query_dataframe_page(
        df, page=page, page_size=page_size, search=search, sort_by=sort_by, sort_dir=sort_dir
    )
    return {
        "dataset_id": dataset.id,
        "version": version,
        "columns": columns,
        "rows": rows,
        "total": total,
        "page": page,
        "page_size": page_size,
    }


@router.delete("/{dataset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dataset(
    dataset_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "analyst", "user")),
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    # Clean up generated PDF/Excel report files attached to this dataset's analyses
    analysis_ids = [
        r.id for r in db.query(AnalysisRun.id).filter(AnalysisRun.dataset_id == dataset.id).all()
    ]
    for run in db.query(AnalysisRun).filter(AnalysisRun.dataset_id == dataset.id).all():
        for rp in (run.pdf_report_path, run.excel_report_path):
            if rp:
                Path(rp).unlink(missing_ok=True)

    # Clean up dependent relational rows to avoid FK violations on PostgreSQL/SQLite
    if analysis_ids:
        db.query(AlertRecord).filter(AlertRecord.analysis_id.in_(analysis_ids)).delete(synchronize_session=False)
    job_ids = [j.id for j in db.query(ScheduledJob.id).filter(ScheduledJob.dataset_id == dataset.id).all()]
    if job_ids:
        db.query(AlertRecord).filter(AlertRecord.job_id.in_(job_ids)).delete(synchronize_session=False)
        db.query(ScheduledJob).filter(ScheduledJob.id.in_(job_ids)).delete(synchronize_session=False)

    dash_ids = [d.id for d in db.query(Dashboard.id).filter(Dashboard.dataset_id == dataset.id).all()]
    if dash_ids:
        db.query(DashboardVersion).filter(DashboardVersion.dashboard_id.in_(dash_ids)).delete(synchronize_session=False)
        db.query(Dashboard).filter(Dashboard.id.in_(dash_ids)).delete(synchronize_session=False)

    db.query(SavedMeasure).filter(SavedMeasure.dataset_id == dataset.id).delete(synchronize_session=False)
    db.query(DataRelationship).filter(
        (DataRelationship.source_dataset_id == dataset.id) | (DataRelationship.target_dataset_id == dataset.id)
    ).delete(synchronize_session=False)

    # Clear references in MultiDatasetWorkspace so deleting a combined or source dataset never breaks FKs
    workspaces = (
        db.query(MultiDatasetWorkspace)
        .filter(MultiDatasetWorkspace.user_id == current_user.id)
        .all()
    )
    for ws in workspaces:
        changed = False
        if ws.combined_dataset_id == dataset.id:
            ws.combined_dataset_id = None
            changed = True
        if ws.source_dataset_ids and dataset.id in ws.source_dataset_ids:
            ws.source_dataset_ids = [did for did in ws.source_dataset_ids if did != dataset.id]
            changed = True
        if ws.analysis_links:
            filtered_links = [
                lnk for lnk in ws.analysis_links
                if lnk.get("dataset_id") != dataset.id and lnk.get("analysis_id") not in analysis_ids
            ]
            if len(filtered_links) != len(ws.analysis_links):
                ws.analysis_links = filtered_links
                changed = True
        if changed:
            if not ws.source_dataset_ids and not ws.analysis_links:
                db.delete(ws)
            else:
                db.add(ws)

    for p in (dataset.original_path, dataset.cleaned_path, dataset.transformed_path):
        if p:
            Path(p).unlink(missing_ok=True)

    # Clean up manual cleaning sessions & snapshot files for this dataset
    cleaning_sessions = (
        db.query(CleaningSession)
        .filter(CleaningSession.dataset_id == dataset.id, CleaningSession.user_id == current_user.id)
        .all()
    )
    for cs in cleaning_sessions:
        if cs.working_path:
            Path(cs.working_path).unlink(missing_ok=True)
        for op_entry in (cs.operations or []):
            sp = op_entry.get("snapshot_path") if isinstance(op_entry, dict) else None
            if sp:
                Path(sp).unlink(missing_ok=True)
        db.delete(cs)

    db.delete(dataset)
    db.commit()
