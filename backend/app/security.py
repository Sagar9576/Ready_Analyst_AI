import hashlib
import hmac
import re
import secrets
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Deque, Dict, Optional, Set
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session
from app.config import get_settings
from app.database import get_db
from app.models import RevokedToken, User

settings = get_settings()
ALGORITHM = "HS256"
ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls", ".json"}
bearer_scheme = HTTPBearer(auto_error=False)

# In-memory JWT revocation blocklist (jti) and sliding-window auth rate limiter
REVOKED_JTIS: Set[str] = set()
_AUTH_ATTEMPTS: Dict[str, Deque[float]] = defaultdict(deque)
AUTH_RATE_LIMIT = 30
AUTH_RATE_WINDOW_SEC = 60.0


def enforce_auth_rate_limit(request: Request) -> None:
    """Sliding-window rate limiter on authentication endpoints (per client IP)."""
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    bucket = _AUTH_ATTEMPTS[client_ip]
    while bucket and (now - bucket[0]) > AUTH_RATE_WINDOW_SEC:
        bucket.popleft()
    if len(bucket) >= AUTH_RATE_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please wait a minute and try again.",
        )
    bucket.append(now)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 390000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def validate_strong_password(password: str) -> None:
    """Enforce strong password: min 8 chars, uppercase, lowercase, number, and special symbol."""
    if (
        len(password) < 8
        or not re.search(r"[A-Z]", password)
        or not re.search(r"[a-z]", password)
        or not re.search(r"[0-9]", password)
        or not re.search(r"[^A-Za-z0-9]", password)
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 8 characters and include uppercase, lowercase, a number, and a special symbol.",
        )


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt, hex_hash = stored_hash.split("$", 2)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 390000)
        return hmac.compare_digest(dk.hex(), hex_hash)
    except Exception:
        return False


def create_access_token(
    user_id: str,
    email: str,
    token_version: int = 1,
    expires_delta: Optional[timedelta] = None,
) -> str:
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload = {
        "sub": user_id,
        "email": email,
        "tv": int(token_version),
        "jti": str(uuid.uuid4()),
        "exp": expire,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def purge_expired_revoked_tokens(db: Session) -> int:
    """Delete expired rows from revoked_tokens to keep the blocklist table bounded."""
    now = datetime.now(timezone.utc)
    deleted = (
        db.query(RevokedToken)
        .filter(RevokedToken.expires_at.isnot(None), RevokedToken.expires_at < now)
        .delete(synchronize_session=False)
    )
    db.commit()
    return int(deleted)


def revoke_token(token: str, db: Optional[Session] = None) -> None:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
        jti = payload.get("jti")
        sub = payload.get("sub")
        exp = payload.get("exp")
        exp_dt = datetime.fromtimestamp(exp, tz=timezone.utc) if exp else (datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_expire_minutes))
        if jti:
            REVOKED_JTIS.add(jti)
            if db is not None and sub:
                purge_expired_revoked_tokens(db)
                existing = db.query(RevokedToken).filter(RevokedToken.jti == jti).first()
                if not existing:
                    db.add(RevokedToken(jti=jti, user_id=sub, expires_at=exp_dt))
                    db.commit()
    except JWTError:
        pass


def sanitize_filename(filename: str) -> str:
    base = Path(filename).name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base)
    return cleaned[:180] or "dataset.csv"


def validate_upload_file(filename: str, size_bytes: int) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{ext}'. Allowed types: CSV, XLSX, XLS, JSON.",
        )
    max_bytes = settings.max_upload_size_mb * 1024 * 1024
    if size_bytes <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if size_bytes > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
        )
    return ext.lstrip(".")


def validate_file_content(file_type: str, header_bytes: bytes) -> None:
    """Validate actual file magic bytes / content structure, not just filename extension."""
    if not header_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if file_type == "xlsx":
        if not header_bytes.startswith(b"PK\x03\x04"):
            raise HTTPException(status_code=400, detail="Invalid XLSX file content (missing ZIP/OOXML signature).")
    elif file_type == "xls":
        if not header_bytes.startswith(b"\xd0\xcf\x11\xe0"):
            raise HTTPException(status_code=400, detail="Invalid XLS file content (missing OLE2 signature).")
    elif file_type == "json":
        stripped = header_bytes.lstrip()
        if not (stripped.startswith(b"{") or stripped.startswith(b"[")):
            raise HTTPException(status_code=400, detail="Invalid JSON file content (must start with '{' or '[').")
    elif file_type == "csv":
        if b"\x00" in header_bytes[:1024]:
            raise HTTPException(status_code=400, detail="Invalid CSV file content (binary null bytes detected).")


def neutralize_formula_cell(value):
    """Prevent CSV / Excel formula injection even with leading spaces or control chars (=, +, -, @)."""
    if isinstance(value, str) and value:
        stripped = value.lstrip(" \t\r\n\x00\x0b\x0c")
        if (stripped and stripped[0] in ("=", "+", "-", "@")) or value[0] in ("\t", "\r", "\n"):
            return f"'{value}"
    return value


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )
    token = credentials.credentials
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
        user_id: Optional[str] = payload.get("sub")
        jti: Optional[str] = payload.get("jti")
        token_tv: int = int(payload.get("tv", 1))
        if not user_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token invalid.")
        if jti and (jti in REVOKED_JTIS or db.query(RevokedToken).filter(RevokedToken.jti == jti).first() is not None):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token revoked.")
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive.")
    if int(user.token_version or 1) != token_tv:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired due to password change.")
    return user
