from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.agents.orchestrator import orchestrator
from app.database import SessionLocal, get_db
from app.models import AlertRecord, AnalysisRun, Dataset, ScheduledJob, User
from app.security import get_current_user

router = APIRouter(prefix="/api/automation", tags=["Automation & Monitoring"])

CADENCE_DELTA = {
    "daily": timedelta(days=1),
    "weekly": timedelta(days=7),
    "monthly": timedelta(days=30),
}


def compute_next_run(cadence: str, base_time: datetime | None = None) -> datetime:
    now = base_time or datetime.now(timezone.utc)
    return now + CADENCE_DELTA.get(cadence, timedelta(days=1))


def execute_scheduled_job_sync(db: Session, job: ScheduledJob) -> dict:
    """Execute a scheduled job with atomic SQL DB lock, due-time advance, and quality threshold alert."""
    lock_res = db.execute(
        text("UPDATE scheduled_jobs SET is_running = 1, last_status = 'running', last_error = NULL WHERE id = :jid AND is_running = 0"),
        {"jid": job.id},
    )
    db.commit()
    if lock_res.rowcount != 1:
        return {"job_id": job.id, "status": "skipped_already_running"}
    db.refresh(job)

    run = AnalysisRun(dataset_id=job.dataset_id, user_id=job.user_id, status="pending", progress_percent=0)
    db.add(run)
    db.commit()
    db.refresh(run)
    orchestrator.initialize_logs(db, run)

    try:
        orchestrator.run_workflow(run.id)
        db.refresh(run)
        now = datetime.now(timezone.utc)
        job.last_run_at = now
        job.next_run_at = compute_next_run(job.cadence, now)
        job.run_count = (job.run_count or 0) + 1
        job.last_status = run.status

        if run.status == "failed":
            job.last_error = run.error_message
            db.add(AlertRecord(
                user_id=job.user_id,
                job_id=job.id,
                analysis_id=run.id,
                severity="critical",
                message=f"Scheduled job '{job.name}' failed: {run.error_message}",
            ))
        elif (run.data_quality_score or 0.0) < (job.quality_alert_threshold or 80.0):
            db.add(AlertRecord(
                user_id=job.user_id,
                job_id=job.id,
                analysis_id=run.id,
                severity="warning",
                message=(
                    f"Quality alert for '{job.name}': Data Quality Score {run.data_quality_score}/100 "
                    f"is below threshold {job.quality_alert_threshold}/100."
                ),
            ))
        return {"job_id": job.id, "analysis_id": run.id, "status": run.status, "quality_score": run.data_quality_score}
    except Exception as exc:
        job.last_status = "failed"
        job.last_error = str(exc)
        db.add(AlertRecord(
            user_id=job.user_id,
            job_id=job.id,
            analysis_id=run.id,
            severity="critical",
            message=f"Scheduled job '{job.name}' crashed: {exc}",
        ))
        return {"job_id": job.id, "analysis_id": run.id, "status": "failed", "error": str(exc)}
    finally:
        job.is_running = False
        db.commit()


def run_all_due_jobs_global() -> int:
    """Background worker sweep: recovers and executes all due active jobs across all users."""
    db = SessionLocal()
    executed = 0
    try:
        now = datetime.now(timezone.utc)
        due_jobs = (
            db.query(ScheduledJob)
            .filter(
                ScheduledJob.is_active.is_(True),
                ScheduledJob.is_running.is_(False),
                ScheduledJob.next_run_at <= now,
            )
            .all()
        )
        for job in due_jobs:
            res = execute_scheduled_job_sync(db, job)
            if res.get("status") != "skipped_already_running":
                executed += 1
        return executed
    finally:
        db.close()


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
            "is_running": j.is_running,
            "last_status": j.last_status,
            "last_error": j.last_error,
            "last_run_at": j.last_run_at,
            "next_run_at": j.next_run_at,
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
        next_run_at=compute_next_run(payload.cadence),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return {"id": job.id, "name": job.name, "cadence": job.cadence, "next_run_at": job.next_run_at}


@router.post("/schedules/{job_id}/run")
def trigger_schedule_now(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    job = db.query(ScheduledJob).filter(ScheduledJob.id == job_id, ScheduledJob.user_id == current_user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Schedule not found.")
    return execute_scheduled_job_sync(db, job)


@router.post("/run-due")
def run_due_schedules(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Recover and execute all missed/due scheduled jobs for the authenticated user (survives restarts)."""
    now = datetime.now(timezone.utc)
    due_jobs = (
        db.query(ScheduledJob)
        .filter(
            ScheduledJob.user_id == current_user.id,
            ScheduledJob.is_active.is_(True),
            ScheduledJob.is_running.is_(False),
            ScheduledJob.next_run_at <= now,
        )
        .all()
    )
    results = [execute_scheduled_job_sync(db, j) for j in due_jobs]
    return {"executed_count": len(results), "results": results}


@router.get("/alerts")
def list_alerts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alerts = (
        db.query(AlertRecord)
        .filter(AlertRecord.user_id == current_user.id)
        .order_by(AlertRecord.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": a.id,
            "job_id": a.job_id,
            "analysis_id": a.analysis_id,
            "severity": a.severity,
            "message": a.message,
            "is_acknowledged": a.is_acknowledged,
            "created_at": a.created_at,
        }
        for a in alerts
    ]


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
