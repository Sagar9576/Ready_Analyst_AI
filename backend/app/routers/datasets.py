from pathlib import Path
from typing import List, Optional
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.config import get_settings
from app.database import get_db
from app.models import AnalysisRun, Dataset, User
from app.schemas import DatasetOut
from app.security import get_current_user, sanitize_filename, validate_upload_file
from app.services.file_processor import load_dataset, query_dataframe_page

router = APIRouter(prefix="/api/datasets", tags=["Datasets"])
settings = get_settings()


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_dataset(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    name: Optional[str] = Form(default=None),
    auto_analyze: bool = Form(default=True),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    content = await file.read()
    file_type = validate_upload_file(file.filename or "dataset.csv", len(content))
    safe_name = sanitize_filename(file.filename or "dataset.csv")

    dataset = Dataset(
        user_id=current_user.id,
        name=(name.strip() if name and name.strip() else Path(safe_name).stem),
        original_filename=safe_name,
        file_type=file_type,
        file_size_bytes=len(content),
        original_path="",
    )
    db.add(dataset)
    db.flush()

    upload_path = settings.storage_path / "uploads" / f"{dataset.id}_{safe_name}"
    with open(upload_path, "wb") as f:
        f.write(content)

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
    current_user: User = Depends(get_current_user),
):
    dataset = db.query(Dataset).filter(Dataset.id == dataset_id, Dataset.user_id == current_user.id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    for p in (dataset.original_path, dataset.cleaned_path, dataset.transformed_path):
        if p:
            Path(p).unlink(missing_ok=True)
    db.delete(dataset)
    db.commit()
