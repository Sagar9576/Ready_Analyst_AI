from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import RevokedToken, User
from app.schemas import AuthResponse, UserLogin, UserOut, UserRegister
from app.security import (
    ACCESS_COOKIE_NAME,
    ALGORITHM,
    REFRESH_COOKIE_NAME,
    bearer_scheme,
    clear_auth_cookies,
    consume_refresh_token_once,
    create_access_token,
    create_refresh_token,
    enforce_auth_rate_limit,
    get_current_user,
    hash_password,
    revoke_token,
    set_auth_cookies,
    settings,
    validate_strong_password,
    verify_password,
)
from jose import JWTError, jwt

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = Field(default=None, min_length=10, max_length=2000)


class LogoutRequest(BaseModel):
    refresh_token: Optional[str] = Field(default=None, min_length=10, max_length=2000)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegister, request: Request, response: Response, db: Session = Depends(get_db)):
    enforce_auth_rate_limit(request, db=db)
    normalized_email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email already exists.",
        )
    validate_strong_password(payload.password)
    user = User(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role="analyst",  # Always server-assigned; public registration can never grant admin
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email already exists.",
        )
    db.refresh(user)
    token = create_access_token(user.id, user.email, token_version=user.token_version or 1, role=user.role or "analyst")
    refresh = create_refresh_token(user.id, user.email, token_version=user.token_version or 1)
    set_auth_cookies(response, token, refresh)
    return AuthResponse(access_token=token, refresh_token=refresh, user=UserOut.model_validate(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: UserLogin, request: Request, response: Response, db: Session = Depends(get_db)):
    enforce_auth_rate_limit(request, db=db)
    normalized_email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == normalized_email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    token = create_access_token(user.id, user.email, token_version=user.token_version or 1, role=user.role or "analyst")
    refresh = create_refresh_token(user.id, user.email, token_version=user.token_version or 1)
    set_auth_cookies(response, token, refresh)
    return AuthResponse(access_token=token, refresh_token=refresh, user=UserOut.model_validate(user))


@router.post("/refresh", response_model=AuthResponse)
def refresh_session(
    request: Request,
    response: Response,
    payload: Optional[RefreshRequest] = Body(default=None),
    db: Session = Depends(get_db),
):
    """Atomically rotate one-time refresh token via PK insert (supports JSON body or HttpOnly cookie)."""
    raw_refresh = (payload.refresh_token if payload and payload.refresh_token else None) or request.cookies.get(
        REFRESH_COOKIE_NAME
    )
    if not raw_refresh:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token required.")
    try:
        decoded = jwt.decode(raw_refresh, settings.secret_key, algorithms=[ALGORITHM])
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh token.")
    if decoded.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token is not a refresh token.")
    jti = decoded.get("jti")
    user_id = decoded.get("sub")
    tv = int(decoded.get("tv", 1))
    exp = decoded.get("exp")
    if not jti or not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed refresh token.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active or int(user.token_version or 1) != tv:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User session invalid.")

    # Atomic one-time consumption: only ONE concurrent request can insert jti into revoked_tokens!
    exp_dt = datetime.fromtimestamp(exp, tz=timezone.utc) if exp else (datetime.now(timezone.utc) + timedelta(days=7))
    if not consume_refresh_token_once(jti, user.id, exp_dt, db):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token already used or revoked.")

    new_access = create_access_token(user.id, user.email, token_version=user.token_version or 1, role=user.role or "analyst")
    new_refresh = create_refresh_token(user.id, user.email, token_version=user.token_version or 1)
    set_auth_cookies(response, new_access, new_refresh)
    return AuthResponse(access_token=new_access, refresh_token=new_refresh, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    payload: Optional[LogoutRequest] = Body(default=None),
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    """Revoke any active access/refresh tokens (header, body, or cookies) and always clear HttpOnly cookies."""
    access_tok = (credentials.credentials if credentials and credentials.credentials else None) or request.cookies.get(
        ACCESS_COOKIE_NAME
    )
    if access_tok:
        revoke_token(access_tok, db=db)

    refresh_tok = (payload.refresh_token if payload and payload.refresh_token else None) or request.cookies.get(
        REFRESH_COOKIE_NAME
    )
    if refresh_tok:
        revoke_token(refresh_tok, db=db)

    clear_auth_cookies(response)
    return {"status": "ok", "message": "Signed out and session tokens permanently revoked."}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if payload.current_password == payload.new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from current password.",
        )
    validate_strong_password(payload.new_password)
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.token_version = int(current_user.token_version or 1) + 1
    db.commit()
    new_token = create_access_token(
        current_user.id,
        current_user.email,
        token_version=current_user.token_version,
        role=current_user.role or "analyst",
    )
    new_refresh = create_refresh_token(current_user.id, current_user.email, token_version=current_user.token_version)
    set_auth_cookies(response, new_token, new_refresh)
    return {"status": "ok", "message": "Password updated and previous sessions invalidated.", "access_token": new_token}
