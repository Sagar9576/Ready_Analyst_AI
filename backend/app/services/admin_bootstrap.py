"""Controlled server-side administrator provisioning (no default credentials)."""

import logging
from typing import Optional

from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import SessionLocal
from app.models import User
from app.security import hash_password, validate_strong_password

logger = logging.getLogger(__name__)


def provision_admin_account(
    db: Session,
    email: str,
    password: str,
    full_name: str = "Platform Administrator",
    reset_password_if_exists: bool = False,
) -> User:
    """Create or promote an administrator account server-side with strong password enforcement."""
    clean_email = email.strip().lower()
    if not clean_email or "@" not in clean_email:
        raise ValueError("A valid administrator email address is required.")

    validate_strong_password(password)

    existing = db.query(User).filter(User.email == clean_email).first()
    if existing:
        existing.role = "admin"
        existing.is_active = True
        if full_name.strip():
            existing.full_name = full_name.strip()
        if reset_password_if_exists:
            existing.hashed_password = hash_password(password)
            existing.token_version = int(existing.token_version or 1) + 1
        db.commit()
        db.refresh(existing)
        return existing

    admin_user = User(
        email=clean_email,
        full_name=full_name.strip() or "Platform Administrator",
        hashed_password=hash_password(password),
        role="admin",
        is_active=True,
    )
    db.add(admin_user)
    db.commit()
    db.refresh(admin_user)
    return admin_user


def bootstrap_admin_from_env() -> Optional[str]:
    """Optional server-side bootstrap ONLY when BOTH BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD are set.

    Never creates an insecure default admin account when environment variables are unset.
    """
    settings = get_settings()
    email = (settings.bootstrap_admin_email or "").strip().lower()
    password = settings.bootstrap_admin_password or ""
    if not email or not password:
        return None

    db = SessionLocal()
    try:
        user = provision_admin_account(
            db=db,
            email=email,
            password=password,
            full_name=settings.bootstrap_admin_name or "Platform Administrator",
            reset_password_if_exists=False,
        )
        logger.info("Server-side administrator account ensured for %s.", user.email)
        return user.email
    except Exception as exc:
        logger.error("Server-side admin bootstrap failed (check password policy/email): %s", exc)
        return None
    finally:
        db.close()
