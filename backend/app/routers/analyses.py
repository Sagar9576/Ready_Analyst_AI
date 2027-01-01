from typing import List
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.database import get_db
from app.models import AgentExecutionLog, AnalysisRun, Dataset, User
from app.schemas import AgentLogOut, AnalysisSummaryOut
from app.security import get_current_user
from app.services.dataset_metrics import compute_dataset_comparison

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
    """Compare two user-owned analysis sessions directly from actual uploaded datasets with full reconciliation."""
    left = db.query(AnalysisRun).filter(AnalysisRun.id == left_id, AnalysisRun.user_id == current_user.id).first()
    right = db.query(AnalysisRun).filter(AnalysisRun.id == right_id, AnalysisRun.user_id == current_user.id).first()
    if not left or not right:
        raise HTTPException(status_code=404, detail="One or both analysis runs were not found.")

    left_ds = db.query(Dataset).filter(Dataset.id == left.dataset_id).first()
    right_ds = db.query(Dataset).filter(Dataset.id == right.dataset_id).first()

    try:
        return compute_dataset_comparison(left, right, left_ds, right_ds)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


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
