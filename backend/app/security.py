import hashlib
import hmac
import re
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.config import get_settings
from app.database import SessionLocal, get_db
from app.models import AuthRateLimitEvent, RevokedToken, User

settings = get_settings()
ALGORITHM = "HS256"
ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".xls", ".json"}
ACCESS_COOKIE_NAME = "ra_access_token"
REFRESH_COOKIE_NAME = "ra_refresh_token"
bearer_scheme = HTTPBearer(auto_error=False)


def _cookie_security_flags() -> dict:
    is_prod = settings.effective_env == "production"
    return {
        "httponly": True,
        "secure": is_prod,
        "samesite": "none" if is_prod else "lax",
        "path": "/api",
    }


def set_auth_cookies(response: Response, access_token: str, refresh_token: Optional[str] = None) -> None:
    """Set HttpOnly session-only cookies (no max_age/expires so browser close terminates session)."""
    flags = _cookie_security_flags()
    response.set_cookie(key=ACCESS_COOKIE_NAME, value=access_token, **flags)
    if refresh_token:
        response.set_cookie(key=REFRESH_COOKIE_NAME, value=refresh_token, **flags)


def clear_auth_cookies(response: Response) -> None:
    """Explicitly expire and clear HttpOnly auth cookies on logout."""
    flags = _cookie_security_flags()
    response.delete_cookie(
        key=ACCESS_COOKIE_NAME,
        path=flags["path"],
        secure=flags["secure"],
        samesite=flags["samesite"],
        httponly=True,
    )
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=flags["path"],
        secure=flags["secure"],
        samesite=flags["samesite"],
        httponly=True,
    )

AUTH_RATE_LIMIT = 40
AUTH_RATE_WINDOW_SEC = 60
_REDIS_CLIENT = None
_LUA_RATE_LIMIT = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return current
"""


def get_redis_client():
    """Reusable Redis client backed by a shared connection pool."""
    global _REDIS_CLIENT
    if _REDIS_CLIENT is None:
        try:
            import redis

            _REDIS_CLIENT = redis.Redis.from_url(
                settings.redis_url,
                socket_connect_timeout=0.3,
                socket_timeout=0.3,
                max_connections=20,
                decode_responses=True,
            )
        except Exception:
            return None
    return _REDIS_CLIENT


def _try_redis_rate_limit(client_ip: str, scope: str = "auth", limit: int = AUTH_RATE_LIMIT) -> Optional[bool]:
    """Atomic Redis rate limiting via Lua script (INCR + EXPIRE in one atomic operation)."""
    client = get_redis_client()
    if client is None:
        return None
    try:
        key = f"ra:ratelimit:{scope}:{client_ip}"
        count = int(client.eval(_LUA_RATE_LIMIT, 1, key, AUTH_RATE_WINDOW_SEC))
        return count <= limit
    except Exception:
        return None


def enforce_auth_rate_limit(
    request: Request,
    db: Optional[Session] = None,
    limit: int = AUTH_RATE_LIMIT,
    scope: str = "auth",
) -> None:
    """Atomic multi-worker rate limiter (Redis Lua primary, atomic SQL UPSERT fallback; 503 if both fail)."""
    client_ip = request.client.host if request.client else "unknown"

    redis_ok = _try_redis_rate_limit(client_ip, scope=scope, limit=limit)
    if redis_ok is not None:
        if not redis_ok:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please wait a minute and try again.",
            )
        return

    # Atomic SQL fixed-window UPSERT (works identically on SQLite 3.24+ and PostgreSQL)
    own_session = db is None
    sess = db or SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        window_epoch = int(now.timestamp()) // AUTH_RATE_WINDOW_SEC
        bucket_key = f"{scope}:{client_ip}:{window_epoch}" if scope != "auth" else f"{client_ip}:{window_epoch}"
        expires_at = datetime.fromtimestamp((window_epoch + 1) * AUTH_RATE_WINDOW_SEC, tz=timezone.utc)

        # Clean expired windows opportunistically
        sess.execute(text("DELETE FROM auth_rate_limit_windows WHERE expires_at < :now"), {"now": now})
        row = sess.execute(
            text(
                "INSERT INTO auth_rate_limit_windows (bucket_key, count, expires_at) "
                "VALUES (:bk, 1, :exp) "
                "ON CONFLICT(bucket_key) DO UPDATE SET count = auth_rate_limit_windows.count + 1 "
                "RETURNING count"
            ),
            {"bk": bucket_key, "exp": expires_at},
        ).fetchone()
        sess.commit()
        current_count = int(row[0]) if row else 1
        if current_count > limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many authentication attempts. Please wait a minute and try again.",
            )
    except HTTPException:
        raise
    except Exception:
        sess.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Rate limiting service temporarily unavailable.",
        )
    finally:
        if own_session:
            sess.close()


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
    role: str = "analyst",
    expires_delta: Optional[timedelta] = None,
) -> str:
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "type": "access",
        "tv": int(token_version),
        "jti": str(uuid.uuid4()),
        "exp": expire,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def create_refresh_token(user_id: str, email: str, token_version: int = 1) -> str:
    expire = datetime.now(timezone.utc) + timedelta(days=7)
    payload = {
        "sub": user_id,
        "email": email,
        "type": "refresh",
        "tv": int(token_version),
        "jti": str(uuid.uuid4()),
        "exp": expire,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def is_admin_user(user: Optional[User]) -> bool:
    """Return True strictly when the DB-backed user record has an active ADMIN role."""
    return bool(user and user.is_active and (user.role or "").strip().lower() == "admin")


def require_roles(*allowed_roles: str):
    """Backend RBAC dependency enforcing allowed user roles (admin, analyst, user, viewer)."""
    allowed = {r.strip().lower() for r in allowed_roles}

    def _checker(current_user: User = Depends(get_current_user)) -> User:
        current_role = (current_user.role or "analyst").strip().lower()
        if current_role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role}' is not authorized for this action.",
            )
        return current_user
    return _checker


def purge_expired_revoked_tokens(db: Session) -> int:
    """Delete expired rows from revoked_tokens to keep the persistent blocklist bounded."""
    now = datetime.now(timezone.utc)
    deleted = (
        db.query(RevokedToken)
        .filter(RevokedToken.expires_at.isnot(None), RevokedToken.expires_at < now)
        .delete(synchronize_session=False)
    )
    db.commit()
    return int(deleted)


def consume_refresh_token_once(jti: str, user_id: str, exp_dt: datetime, db: Session) -> bool:
    """Atomically consume a one-time refresh token via PRIMARY KEY insert; returns False on concurrent replay."""
    try:
        db.add(RevokedToken(jti=jti, user_id=user_id, expires_at=exp_dt))
        db.commit()
        return True
    except IntegrityError:
        db.rollback()
        return False


def revoke_token(token: str, db: Session) -> None:
    """Persistently revoke a JWT in the database (zero in-memory state)."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
        jti = payload.get("jti")
        sub = payload.get("sub")
        exp = payload.get("exp")
        exp_dt = (
            datetime.fromtimestamp(exp, tz=timezone.utc)
            if exp
            else (datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_expire_minutes))
        )
        if jti and sub:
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
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    token: Optional[str] = None
    if credentials is not None and credentials.credentials:
        token = credentials.credentials
    else:
        token = request.cookies.get(ACCESS_COOKIE_NAME)

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
        if payload.get("type") == "refresh":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token type.")
        user_id: Optional[str] = payload.get("sub")
        jti: Optional[str] = payload.get("jti")
        token_tv: int = int(payload.get("tv", 1))
        if not user_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token invalid.")
        if jti and db.query(RevokedToken).filter(RevokedToken.jti == jti).first() is not None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token revoked.")
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found or inactive.")
    if int(user.token_version or 1) != token_tv:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired due to password change.")
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Strict backend RBAC dependency enforcing verified ADMIN role from the database."""
    if not is_admin_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access required.",
        )
    return current_user
