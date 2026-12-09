from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Dict

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from app.api.deps import bearer_scheme, get_current_user
from app.core.config import get_settings
from app.core.rate_limit import auth_rate_limit_dependency
from app.core.security import (
    create_access_token,
    decode_access_token,
    generate_reset_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.core.storage import delete_file_safely
from app.db.models import Document, PasswordResetToken, RevokedToken, User
from app.db.session import get_db
from app.schemas.auth import (
    AuthTokenResponse,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    UserLoginRequest,
    UserProfileResponse,
    UserProfileUpdateRequest,
    UserRegisterRequest,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register_user(
    payload: UserRegisterRequest,
    db: Session = Depends(get_db),
    _: None = Depends(auth_rate_limit_dependency),
):
    existing = db.query(User).filter(User.email == payload.email.lower()).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    settings = get_settings()
    user = User(
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        organization=payload.organization.strip() if payload.organization else None,
        role=payload.role.strip() or "researcher",
        hashed_password=hash_password(payload.password),
        retention_days=settings.default_retention_days,
        monthly_document_limit=settings.monthly_document_limit,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=user.id)
    return AuthTokenResponse(access_token=token, user=UserProfileResponse.model_validate(user))


@router.post("/login", response_model=AuthTokenResponse)
def login_user(
    payload: UserLoginRequest,
    db: Session = Depends(get_db),
    _: None = Depends(auth_rate_limit_dependency),
):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is deactivated.",
        )

    token = create_access_token(subject=user.id)
    return AuthTokenResponse(access_token=token, user=UserProfileResponse.model_validate(user))


@router.post("/logout", status_code=status.HTTP_200_OK)
def logout_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    if credentials:
        decoded = decode_access_token(credentials.credentials)
        jti = decoded.get("jti") if decoded else None
        if jti and not db.query(RevokedToken).filter(RevokedToken.jti == jti).first():
            db.add(RevokedToken(jti=jti))
            db.commit()
    return {"message": f"Signed out {current_user.email}."}


@router.get("/me", response_model=UserProfileResponse)
def get_profile(current_user: User = Depends(get_current_user)):
    return UserProfileResponse.model_validate(current_user)


@router.patch("/me", response_model=UserProfileResponse)
def update_profile(
    payload: UserProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.organization is not None:
        current_user.organization = payload.organization.strip() or None
    if payload.role is not None:
        current_user.role = payload.role.strip()
    if payload.retention_days is not None:
        current_user.retention_days = payload.retention_days
    if payload.allow_corpus_indexing is not None:
        current_user.allow_corpus_indexing = payload.allow_corpus_indexing
    db.commit()
    db.refresh(current_user)
    return UserProfileResponse.model_validate(current_user)


@router.post("/password-reset/request")
def request_password_reset(
    payload: PasswordResetRequest,
    db: Session = Depends(get_db),
    _: None = Depends(auth_rate_limit_dependency),
) -> Dict[str, str]:
    """Generate a single-use password reset token. In development, returns a preview token."""
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    settings = get_settings()
    resp: Dict[str, str] = {
        "message": "If an account exists for that email, a password reset link has been issued."
    }
    if user:
        raw_token = generate_reset_token()
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
            )
        )
        db.commit()
        if settings.app_env == "development":
            resp["dev_reset_token"] = raw_token
    return resp


@router.post("/password-reset/confirm")
def confirm_password_reset(
    payload: PasswordResetConfirmRequest,
    db: Session = Depends(get_db),
    _: None = Depends(auth_rate_limit_dependency),
) -> Dict[str, str]:
    token_row = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.token_hash == hash_token(payload.token),
            PasswordResetToken.used.is_(False),
        )
        .first()
    )
    now = datetime.now(timezone.utc)
    if not token_row:
        raise HTTPException(status_code=400, detail="Invalid or already used reset token.")
    exp = token_row.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < now:
        raise HTTPException(status_code=400, detail="Reset token has expired.")

    user = db.get(User, token_row.user_id)
    if not user:
        raise HTTPException(status_code=400, detail="Associated user account not found.")

    user.hashed_password = hash_password(payload.new_password)
    token_row.used = True
    db.commit()
    return {"message": "Password updated successfully. You may now sign in."}


@router.delete("/me/data", status_code=status.HTTP_200_OK)
def delete_all_user_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, int]:
    """Delete all uploaded files, documents, analyses, and reports belonging to the current user."""
    docs = db.query(Document).filter(Document.user_id == current_user.id).all()
    count = len(docs)
    for d in docs:
        delete_file_safely(d.storage_path)
        db.delete(d)
    db.commit()
    return {"deleted_documents": count}
