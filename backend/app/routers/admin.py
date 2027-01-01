"""Private Administrator API endpoints (strictly ADMIN-only RBAC)."""

from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    AlertRecord,
    AnalysisRun,
    CleaningSession,
    Dashboard,
    DashboardVersion,
    DataRelationship,
    Dataset,
    FeedbackItem,
    MultiDatasetWorkspace,
    Project,
    RevokedToken,
    SavedMeasure,
    ScheduledJob,
    User,
)
from app.routers import automation
from app.routers.feedback import (
    FeedbackAdminResponse,
    FeedbackAdminUpdateRequest,
    VALID_CATEGORIES,
    VALID_PRIORITIES,
    VALID_STATUSES,
    _serialize_admin,
)
from app.security import get_redis_client, require_admin

router = APIRouter(
    prefix="/api/admin",
    tags=["Admin"],
    dependencies=[Depends(require_admin)],
)

ALLOWED_MANAGED_ROLES = {"user", "analyst", "viewer", "admin"}


class AdminUserSummary(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    is_active: bool
    dataset_count: int
    analysis_count: int
    feedback_count: int
    created_at: Optional[datetime] = None


class AdminUserUpdateRequest(BaseModel):
    role: Optional[str] = Field(default=None)
    is_active: Optional[bool] = Field(default=None)


@router.get("/overview")
def get_admin_overview(
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Platform-wide KPIs and feedback/service health summary for administrators."""
    total_users = db.query(func.count(User.id)).scalar() or 0
    active_users = db.query(func.count(User.id)).filter(User.is_active.is_(True)).scalar() or 0
    admin_users = (
        db.query(func.count(User.id))
        .filter(func.lower(User.role) == "admin", User.is_active.is_(True))
        .scalar()
        or 0
    )
    total_datasets = db.query(func.count(Dataset.id)).scalar() or 0
    total_analyses = db.query(func.count(AnalysisRun.id)).scalar() or 0
    completed_analyses = (
        db.query(func.count(AnalysisRun.id)).filter(AnalysisRun.status == "completed").scalar() or 0
    )
    failed_analyses = (
        db.query(func.count(AnalysisRun.id)).filter(AnalysisRun.status == "failed").scalar() or 0
    )
    running_analyses = (
        db.query(func.count(AnalysisRun.id))
        .filter(AnalysisRun.status.in_(["pending", "running"]))
        .scalar()
        or 0
    )
    total_dashboards = db.query(func.count(Dashboard.id)).scalar() or 0
    total_feedback = db.query(func.count(FeedbackItem.id)).scalar() or 0

    status_rows = (
        db.query(FeedbackItem.status, func.count(FeedbackItem.id))
        .group_by(FeedbackItem.status)
        .all()
    )
    feedback_by_status: Dict[str, int] = {row[0]: int(row[1]) for row in status_rows}

    priority_rows = (
        db.query(FeedbackItem.priority, func.count(FeedbackItem.id))
        .group_by(FeedbackItem.priority)
        .all()
    )
    feedback_by_priority: Dict[str, int] = {row[0]: int(row[1]) for row in priority_rows}

    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False

    redis_ok = False
    r_client = get_redis_client()
    if r_client is not None:
        try:
            redis_ok = bool(r_client.ping())
        except Exception:
            redis_ok = False

    scheduler_ok = automation.is_scheduler_healthy(db)

    return {
        "users": {
            "total": int(total_users),
            "active": int(active_users),
            "admins": int(admin_users),
        },
        "analytics": {
            "datasets": int(total_datasets),
            "analyses_total": int(total_analyses),
            "analyses_completed": int(completed_analyses),
            "analyses_failed": int(failed_analyses),
            "analyses_running": int(running_analyses),
            "dashboards": int(total_dashboards),
        },
        "feedback": {
            "total": int(total_feedback),
            "open": int(
                feedback_by_status.get("submitted", 0)
                + feedback_by_status.get("under_review", 0)
                + feedback_by_status.get("planned", 0)
                + feedback_by_status.get("in_progress", 0)
            ),
            "by_status": feedback_by_status,
            "by_priority": feedback_by_priority,
        },
        "health": {
            "database": "connected" if db_ok else "unavailable",
            "redis": "connected" if redis_ok else "fallback_db",
            "scheduler": "active" if scheduler_ok else "no_recent_heartbeat",
        },
    }


@router.get("/users", response_model=List[AdminUserSummary])
def list_users_admin(
    search: Optional[str] = Query(default=None),
    role: Optional[str] = Query(default=None),
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """List platform accounts for administrator management (password hashes excluded)."""
    q = db.query(User)
    if role and role.strip().lower() in ALLOWED_MANAGED_ROLES:
        q = q.filter(func.lower(User.role) == role.strip().lower())
    if search and search.strip():
        needle = f"%{search.strip().lower()}%"
        q = q.filter(
            func.lower(User.email).like(needle) | func.lower(User.full_name).like(needle)
        )
    users = q.order_by(User.created_at.desc()).limit(250).all()

    dataset_counts = dict(
        db.query(Dataset.user_id, func.count(Dataset.id)).group_by(Dataset.user_id).all()
    )
    analysis_counts = dict(
        db.query(AnalysisRun.user_id, func.count(AnalysisRun.id))
        .group_by(AnalysisRun.user_id)
        .all()
    )
    feedback_counts = dict(
        db.query(FeedbackItem.user_id, func.count(FeedbackItem.id))
        .group_by(FeedbackItem.user_id)
        .all()
    )

    return [
        AdminUserSummary(
            id=u.id,
            email=u.email,
            full_name=u.full_name,
            role=(u.role or "analyst").lower(),
            is_active=bool(u.is_active),
            dataset_count=int(dataset_counts.get(u.id, 0)),
            analysis_count=int(analysis_counts.get(u.id, 0)),
            feedback_count=int(feedback_counts.get(u.id, 0)),
            created_at=u.created_at,
        )
        for u in users
    ]


@router.patch("/users/{user_id}", response_model=AdminUserSummary)
def update_user_admin(
    user_id: str,
    payload: AdminUserUpdateRequest,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Update a user's role or active status (server-side RBAC, self-lockout prevented)."""
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    changed_security_state = False

    if payload.role is not None:
        new_role = payload.role.strip().lower()
        if new_role not in ALLOWED_MANAGED_ROLES:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid role. Allowed: {', '.join(sorted(ALLOWED_MANAGED_ROLES))}.",
            )
        if target.id == current_admin.id and new_role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot demote their own account.",
            )
        if (target.role or "").lower() != new_role:
            target.role = new_role
            changed_security_state = True

    if payload.is_active is not None:
        if target.id == current_admin.id and payload.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Administrators cannot deactivate their own account.",
            )
        if bool(target.is_active) != bool(payload.is_active):
            target.is_active = bool(payload.is_active)
            changed_security_state = True

    if changed_security_state:
        # Immediately invalidate existing JWTs for the modified user
        target.token_version = int(target.token_version or 1) + 1

    db.commit()
    db.refresh(target)

    ds_count = db.query(func.count(Dataset.id)).filter(Dataset.user_id == target.id).scalar() or 0
    an_count = db.query(func.count(AnalysisRun.id)).filter(AnalysisRun.user_id == target.id).scalar() or 0
    fb_count = db.query(func.count(FeedbackItem.id)).filter(FeedbackItem.user_id == target.id).scalar() or 0

    return AdminUserSummary(
        id=target.id,
        email=target.email,
        full_name=target.full_name,
        role=(target.role or "analyst").lower(),
        is_active=bool(target.is_active),
        dataset_count=int(ds_count),
        analysis_count=int(an_count),
        feedback_count=int(fb_count),
        created_at=target.created_at,
    )


def _delete_user_and_data(db: Session, target: User) -> None:
    """Safely cascade-delete a user account and all owned relational records and files."""
    uid = target.id

    # Clean up manual cleaning sessions & snapshots on disk
    for cs in db.query(CleaningSession).filter(CleaningSession.user_id == uid).all():
        if cs.working_path:
            Path(cs.working_path).unlink(missing_ok=True)
        for op_entry in (cs.operations or []):
            sp = op_entry.get("snapshot_path") if isinstance(op_entry, dict) else None
            if sp:
                Path(sp).unlink(missing_ok=True)
    db.query(CleaningSession).filter(CleaningSession.user_id == uid).delete(synchronize_session=False)

    # Clean up feedback screenshots on disk
    for fb in db.query(FeedbackItem).filter(FeedbackItem.user_id == uid).all():
        if fb.screenshot_path:
            Path(fb.screenshot_path).unlink(missing_ok=True)
    db.query(FeedbackItem).filter(FeedbackItem.user_id == uid).delete(synchronize_session=False)

    # Clean up report files on disk
    for run in db.query(AnalysisRun).filter(AnalysisRun.user_id == uid).all():
        for rp in (run.pdf_report_path, run.excel_report_path):
            if rp:
                Path(rp).unlink(missing_ok=True)

    # Clean up alerts, scheduled jobs, dashboards, measures, relationships, revoked tokens
    db.query(AlertRecord).filter(AlertRecord.user_id == uid).delete(synchronize_session=False)
    db.query(ScheduledJob).filter(ScheduledJob.user_id == uid).delete(synchronize_session=False)
    db.query(DashboardVersion).filter(DashboardVersion.user_id == uid).delete(synchronize_session=False)
    db.query(Dashboard).filter(Dashboard.user_id == uid).delete(synchronize_session=False)
    db.query(SavedMeasure).filter(SavedMeasure.user_id == uid).delete(synchronize_session=False)
    db.query(DataRelationship).filter(DataRelationship.user_id == uid).delete(synchronize_session=False)
    db.query(MultiDatasetWorkspace).filter(MultiDatasetWorkspace.user_id == uid).delete(synchronize_session=False)
    db.query(RevokedToken).filter(RevokedToken.user_id == uid).delete(synchronize_session=False)

    # Clean up dataset files on disk
    for ds in db.query(Dataset).filter(Dataset.user_id == uid).all():
        for p in (ds.original_path, ds.cleaned_path, ds.transformed_path):
            if p:
                Path(p).unlink(missing_ok=True)

    # Delete user (cascades projects, datasets, analyses, agent logs, chat messages)
    db.delete(target)


@router.delete("/users/{user_id}", status_code=status.HTTP_200_OK)
def delete_user_admin(
    user_id: str,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Delete a single non-admin user account and all of their owned data."""
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == current_admin.id:
        raise HTTPException(status_code=400, detail="Administrators cannot delete their own account.")
    if (target.role or "").strip().lower() == "admin":
        raise HTTPException(status_code=400, detail="Cannot delete an administrator account directly.")

    email = target.email
    _delete_user_and_data(db, target)
    db.commit()
    return {"status": "ok", "deleted_email": email}


@router.post("/users/purge-non-admins", status_code=status.HTTP_200_OK)
def purge_non_admin_users(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Delete ALL non-admin user accounts while strictly preserving all administrator accounts."""
    targets = (
        db.query(User)
        .filter(func.lower(User.role) != "admin", User.id != current_admin.id)
        .all()
    )
    deleted_count = 0
    for target in targets:
        _delete_user_and_data(db, target)
        deleted_count += 1
    db.commit()

    remaining_admins = (
        db.query(func.count(User.id)).filter(func.lower(User.role) == "admin").scalar() or 0
    )
    return {
        "status": "ok",
        "deleted_users": deleted_count,
        "preserved_admins": int(remaining_admins),
    }


@router.get("/feedback", response_model=List[FeedbackAdminResponse])
def list_feedback_admin_centre(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin Feedback Management Centre listing with status, priority, and internal notes."""
    q = db.query(FeedbackItem)
    if status_filter and status_filter in VALID_STATUSES:
        q = q.filter(FeedbackItem.status == status_filter)
    if priority and priority in VALID_PRIORITIES:
        q = q.filter(FeedbackItem.priority == priority)
    if category and category in VALID_CATEGORIES:
        q = q.filter(FeedbackItem.category == category)
    if search and search.strip():
        needle = f"%{search.strip().lower()}%"
        q = q.filter(
            func.lower(FeedbackItem.title).like(needle)
            | func.lower(FeedbackItem.description).like(needle)
        )
    items = q.order_by(FeedbackItem.created_at.desc()).limit(250).all()
    return [_serialize_admin(i) for i in items]


@router.patch("/feedback/{feedback_id}", response_model=FeedbackAdminResponse)
def update_feedback_admin_centre(
    feedback_id: str,
    payload: FeedbackAdminUpdateRequest,
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin-only feedback triage: update status, priority, and internal notes."""
    item = db.query(FeedbackItem).filter(FeedbackItem.id == feedback_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Feedback item not found.")

    if payload.status is not None:
        new_status = payload.status.strip().lower()
        if new_status not in VALID_STATUSES:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid status. Allowed: {', '.join(sorted(VALID_STATUSES))}.",
            )
        item.status = new_status

    if payload.priority is not None:
        new_priority = payload.priority.strip().lower()
        if new_priority not in VALID_PRIORITIES:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid priority. Allowed: {', '.join(sorted(VALID_PRIORITIES))}.",
            )
        item.priority = new_priority

    if payload.internal_notes is not None:
        item.internal_notes = payload.internal_notes.strip()

    item.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(item)
    return _serialize_admin(item)


@router.get("/monitoring")
def get_application_monitoring(
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Recent pipeline executions, scheduled jobs, and security telemetry for administrators."""
    recent_runs = (
        db.query(
            AnalysisRun.id,
            AnalysisRun.user_id,
            AnalysisRun.status,
            AnalysisRun.detected_domain,
            AnalysisRun.data_quality_score,
            AnalysisRun.error_message,
            AnalysisRun.created_at,
            AnalysisRun.completed_at,
        )
        .order_by(AnalysisRun.created_at.desc())
        .limit(20)
        .all()
    )
    user_map = {
        u.id: u.email
        for u in db.query(User.id, User.email)
        .filter(User.id.in_({r.user_id for r in recent_runs}))
        .all()
    } if recent_runs else {}

    recent_jobs = (
        db.query(ScheduledJob)
        .order_by(ScheduledJob.created_at.desc())
        .limit(20)
        .all()
    )
    revoked_count = db.query(func.count(RevokedToken.jti)).scalar() or 0

    return {
        "recent_analyses": [
            {
                "id": r.id,
                "user_email": user_map.get(r.user_id, "unknown"),
                "status": r.status,
                "detected_domain": r.detected_domain,
                "data_quality_score": r.data_quality_score,
                "error_message": r.error_message,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "completed_at": r.completed_at.isoformat() if r.completed_at else None,
            }
            for r in recent_runs
        ],
        "scheduled_jobs": [
            {
                "id": j.id,
                "name": j.name,
                "cadence": j.cadence,
                "is_active": bool(j.is_active),
                "is_running": bool(j.is_running),
                "last_status": j.last_status,
                "retry_count": int(j.retry_count or 0),
                "last_error": j.last_error,
                "last_run_at": j.last_run_at.isoformat() if j.last_run_at else None,
                "next_run_at": j.next_run_at.isoformat() if j.next_run_at else None,
            }
            for j in recent_jobs
        ],
        "security": {
            "revoked_tokens_count": int(revoked_count),
            "scheduler_healthy": automation.is_scheduler_healthy(db),
        },
    }
