from datetime import datetime, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.database import get_db
from app.models import AnalysisRun, Dataset, ScheduledJob, User
from app.security import get_current_user

router = APIRouter(prefix="/api/automation", tags=["Automation & Monitoring"])


class ScheduleCreate(BaseModel):
    dataset_id: str
    name: str = Field(min_length=2, max_length=200)
    cadence: str = Field(default="daily", pattern="^(daily|weekly|monthly)$")
    quality_alert_threshold: float = Field(default=80.0, ge=0.0, le=100.0)


@router.get("/schedules")
def list_schedules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    jobs = (
        db.query(ScheduledJob, Dataset.name)
        .join(Dataset, ScheduledJob.dataset_id == Dataset.id)
        .filter(ScheduledJob.user_id == current_user.id)
        .order_by(ScheduledJob.created_at.desc())
        .all()
    )
    return [
        {
            "id": j.id,
            "dataset_id": j.dataset_id,
            "dataset_name": ds_name,
            "name": j.name,
            "cadence": j.cadence,
            "quality_alert_threshold": j.quality_alert_threshold,
            "is_active": j.is_active,
            "last_status": j.last_status,
            "last_run_at": j.last_run_at,
            "run_count": j.run_count,
        }
        for j, ds_name in jobs
    ]


@router.post("/schedules", status_code=status.HTTP_201_CREATED)
def create_schedule(
    payload: ScheduleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ds = db.query(Dataset).filter(Dataset.id == payload.dataset_id, Dataset.user_id == current_user.id).first()
    if not ds:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    job = ScheduledJob(
        user_id=current_user.id,
        dataset_id=ds.id,
        name=payload.name.strip(),
        cadence=payload.cadence,
        quality_alert_threshold=payload.quality_alert_threshold,
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return {"id": job.id, "name": job.name, "cadence": job.cadence}


@router.post("/schedules/{job_id}/run")
def trigger_schedule_now(
    job_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(ScheduledJob).filter(ScheduledJob.id == job_id, ScheduledJob.user_id == current_user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Schedule not found.")
    run = AnalysisRun(dataset_id=job.dataset_id, user_id=current_user.id, status="pending", progress_percent=0)
    db.add(run)
    db.flush()
    orchestrator.initialize_logs(db, run)
    job.last_status = "triggered"
    job.last_run_at = datetime.now(timezone.utc)
    job.run_count = (job.run_count or 0) + 1
    db.commit()
    background_tasks.add_task(orchestrator.run_workflow, run.id)
    return {"job_id": job.id, "analysis_id": run.id, "status": "triggered"}


@router.delete("/schedules/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_schedule(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(ScheduledJob).filter(ScheduledJob.id == job_id, ScheduledJob.user_id == current_user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Schedule not found.")
    db.delete(job)
    db.commit()
