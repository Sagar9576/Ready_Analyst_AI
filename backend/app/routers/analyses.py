from typing import List
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.database import get_db
from app.models import AgentExecutionLog, AnalysisRun, Dataset, User
from app.schemas import AgentLogOut, AnalysisSummaryOut
from app.security import get_current_user

router = APIRouter(prefix="/api/analyses", tags=["Analyses"])


@router.get("", response_model=List[AnalysisSummaryOut])
def list_analyses(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    runs = (
        db.query(AnalysisRun, Dataset.name)
        .join(Dataset, AnalysisRun.dataset_id == Dataset.id)
        .filter(AnalysisRun.user_id == current_user.id)
        .order_by(AnalysisRun.created_at.desc())
        .all()
    )
    return [
        AnalysisSummaryOut(
            id=run.id,
            dataset_id=run.dataset_id,
            dataset_name=ds_name,
            status=run.status,
            current_step=run.current_step,
            progress_percent=run.progress_percent,
            data_quality_score=run.data_quality_score,
            detected_domain=run.detected_domain,
            error_message=run.error_message,
            started_at=run.started_at,
            completed_at=run.completed_at,
            created_at=run.created_at,
        )
        for run, ds_name in runs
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
