"""Secure Feedback & Feature Request Centre API endpoints."""

from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import FeedbackItem, User
from app.security import enforce_auth_rate_limit, get_current_user, is_admin_user, require_admin

router = APIRouter(prefix="/api/feedback", tags=["feedback"])
settings = get_settings()

VALID_CATEGORIES = {
    "feature_request",
    "bug_report",
    "ui_ux",
    "performance",
    "general",
}

VALID_STATUSES = {
    "submitted",
    "under_review",
    "planned",
    "in_progress",
    "completed",
    "declined",
}

VALID_PRIORITIES = {
    "low",
    "medium",
    "high",
    "critical",
}

ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024  # 5 MB strict cap
FEEDBACK_RATE_LIMIT = 20  # max 20 submissions per minute per IP


class FeedbackUserResponse(BaseModel):
    id: str
    category: str
    title: str
    description: str
    page_reference: Optional[str] = None
    status: str
    priority: str = "medium"
    has_screenshot: bool
    screenshot_filename: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class FeedbackAdminResponse(FeedbackUserResponse):
    user_id: str
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    internal_notes: str = ""


class FeedbackAdminUpdateRequest(BaseModel):
    status: Optional[str] = Field(default=None)
    priority: Optional[str] = Field(default=None)
    internal_notes: Optional[str] = Field(default=None, max_length=4000)


def _validate_screenshot_magic(ext: str, header: bytes) -> None:
    if not header:
        raise HTTPException(status_code=400, detail="Uploaded screenshot is empty.")
    if ext == ".png":
        if not header.startswith(b"\x89PNG\r\n\x1a\n"):
            raise HTTPException(status_code=400, detail="Invalid PNG image file.")
    elif ext in {".jpg", ".jpeg"}:
        if not header.startswith(b"\xff\xd8\xff"):
            raise HTTPException(status_code=400, detail="Invalid JPEG image file.")
    elif ext == ".webp":
        if not (len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"):
            raise HTTPException(status_code=400, detail="Invalid WEBP image file.")


def _serialize_user(item: FeedbackItem) -> FeedbackUserResponse:
    return FeedbackUserResponse(
        id=item.id,
        category=item.category,
        title=item.title,
        description=item.description,
        page_reference=item.page_reference,
        status=item.status,
        priority=getattr(item, "priority", None) or "medium",
        has_screenshot=bool(item.screenshot_path),
        screenshot_filename=item.screenshot_filename,
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


def _serialize_admin(item: FeedbackItem) -> FeedbackAdminResponse:
    return FeedbackAdminResponse(
        id=item.id,
        user_id=item.user_id,
        user_email=item.user.email if item.user else None,
        user_name=item.user.full_name if item.user else None,
        category=item.category,
        title=item.title,
        description=item.description,
        page_reference=item.page_reference,
        status=item.status,
        priority=getattr(item, "priority", None) or "medium",
        has_screenshot=bool(item.screenshot_path),
        screenshot_filename=item.screenshot_filename,
        internal_notes=item.internal_notes or "",
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


@router.post("", response_model=FeedbackUserResponse, status_code=status.HTTP_201_CREATED)
async def create_feedback(
    request: Request,
    category: str = Form(...),
    title: str = Form(...),
    description: str = Form(...),
    page_reference: Optional[str] = Form(default=None),
    screenshot: Optional[UploadFile] = File(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Submit a new feedback item, feature request, or bug report (authenticated + rate-limited)."""
    enforce_auth_rate_limit(request, db=db, limit=FEEDBACK_RATE_LIMIT, scope="feedback")

    cat = category.strip().lower()
    if cat not in VALID_CATEGORIES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid category. Choose one of: {', '.join(sorted(VALID_CATEGORIES))}.",
        )

    clean_title = title.strip()
    clean_desc = description.strip()
    clean_page = page_reference.strip()[:128] if page_reference and page_reference.strip() else None

    if len(clean_title) < 4 or len(clean_title) > 200:
        raise HTTPException(status_code=400, detail="Title must be between 4 and 200 characters.")
    if len(clean_desc) < 10 or len(clean_desc) > 5000:
        raise HTTPException(status_code=400, detail="Description must be between 10 and 5,000 characters.")

    saved_path: Optional[str] = None
    safe_filename: Optional[str] = None

    if screenshot is not None and screenshot.filename:
        raw_name = Path(screenshot.filename).name
        ext = Path(raw_name).suffix.lower()
        if ext not in ALLOWED_IMAGE_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail="Unsupported screenshot format. Allowed: PNG, JPG, JPEG, WEBP.",
            )

        # Bounded streaming read (max 5 MB)
        chunks: List[bytes] = []
        total = 0
        while True:
            chunk = await screenshot.read(65536)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_SCREENSHOT_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Screenshot exceeds maximum allowed size of 5 MB.",
                )
            chunks.append(chunk)

        content = b"".join(chunks)
        _validate_screenshot_magic(ext, content[:32])

        target_dir = Path(settings.storage_dir) / "uploads" / "feedback" / current_user.id
        target_dir.mkdir(parents=True, exist_ok=True)
        dest = target_dir / f"{uuid.uuid4().hex}{ext}"
        dest.write_bytes(content)
        saved_path = str(dest.resolve())
        safe_filename = raw_name[:255]

    item = FeedbackItem(
        user_id=current_user.id,
        category=cat,
        title=clean_title,
        description=clean_desc,
        page_reference=clean_page,
        status="submitted",
        screenshot_path=saved_path,
        screenshot_filename=safe_filename,
        internal_notes="",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _serialize_user(item)


@router.get("", response_model=List[FeedbackUserResponse])
def list_my_feedback(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    category: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List only the authenticated user's own feedback submissions (internal notes excluded)."""
    q = db.query(FeedbackItem).filter(FeedbackItem.user_id == current_user.id)
    if status_filter and status_filter in VALID_STATUSES:
        q = q.filter(FeedbackItem.status == status_filter)
    if category and category in VALID_CATEGORIES:
        q = q.filter(FeedbackItem.category == category)
    items = q.order_by(FeedbackItem.created_at.desc()).all()
    return [_serialize_user(i) for i in items]


@router.get("/admin/all", response_model=List[FeedbackAdminResponse])
def list_all_feedback_admin(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin-only view of all feedback submissions with internal notes."""
    q = db.query(FeedbackItem)
    if status_filter and status_filter in VALID_STATUSES:
        q = q.filter(FeedbackItem.status == status_filter)
    if priority and priority in VALID_PRIORITIES:
        q = q.filter(FeedbackItem.priority == priority)
    if category and category in VALID_CATEGORIES:
        q = q.filter(FeedbackItem.category == category)
    items = q.order_by(FeedbackItem.created_at.desc()).all()
    return [_serialize_admin(i) for i in items]


@router.patch("/admin/{feedback_id}", response_model=FeedbackAdminResponse)
def update_feedback_admin(
    feedback_id: str,
    payload: FeedbackAdminUpdateRequest,
    _current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin-only status, priority, and internal notes update."""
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


@router.get("/{feedback_id}")
def get_feedback_detail(
    feedback_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve details for a feedback item. Strictly enforces owner or admin access."""
    item = db.query(FeedbackItem).filter(FeedbackItem.id == feedback_id).first()
    is_admin = is_admin_user(current_user)
    if not item or (item.user_id != current_user.id and not is_admin):
        raise HTTPException(status_code=404, detail="Feedback item not found.")
    if is_admin:
        return _serialize_admin(item)
    return _serialize_user(item)


@router.get("/{feedback_id}/screenshot")
def get_feedback_screenshot(
    feedback_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Serve attached screenshot strictly to the submitting user or an administrator."""
    item = db.query(FeedbackItem).filter(FeedbackItem.id == feedback_id).first()
    is_admin = is_admin_user(current_user)
    if not item or (item.user_id != current_user.id and not is_admin):
        raise HTTPException(status_code=404, detail="Feedback item not found.")
    if not item.screenshot_path:
        raise HTTPException(status_code=404, detail="No screenshot attached.")

    file_path = Path(item.screenshot_path).resolve()
    uploads_root = (Path(settings.storage_dir) / "uploads" / "feedback").resolve()
    if uploads_root not in file_path.parents or not file_path.exists():
        raise HTTPException(status_code=404, detail="Screenshot file not found.")

    return FileResponse(path=str(file_path), filename=item.screenshot_filename or file_path.name)
