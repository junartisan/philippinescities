from fastapi import Depends, Header, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import User, UserRole
from app.roles import has_any_role
from app.security import (
    decode_access_token,
    decode_profile_confirmation_token,
    password_fingerprint,
)

_token_url = f"{settings.api_prefix}/auth/login"

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=_token_url)
optional_oauth2_scheme = OAuth2PasswordBearer(tokenUrl=_token_url, auto_error=False)


def _credentials_error(detail: str = "Could not validate credentials") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    payload = decode_access_token(token)
    subject = payload.get("sub")
    if subject is None:
        raise _credentials_error()
    try:
        user = db.get(User, int(subject))
    except (TypeError, ValueError) as exc:
        raise _credentials_error() from exc
    if user is None:
        raise _credentials_error("User not found")
    return user


def get_current_active_user(user: User = Depends(get_current_user)) -> User:
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user account"
        )
    if user.email_verified_at is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please confirm your email address before logging in.",
        )
    return user


PHONE_PROFILE_FIELDS = frozenset({"phone", "phone_e164", "additional_phones"})


def phone_fields_changed(user: User, updates: dict) -> bool:
    for field in PHONE_PROFILE_FIELDS & updates.keys():
        current = user.additional_phones or [] if field == "additional_phones" else getattr(user, field)
        if updates[field] != current:
            return True
    return False


def check_profile_confirmation(user: User, confirmation_token: str | None) -> None:
    if not user.has_usable_password:
        return
    if not confirmation_token:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="Profile confirmation required. Please enter your password.",
        )
    payload = decode_profile_confirmation_token(confirmation_token)
    try:
        subject = int(payload.get("sub"))
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="Profile confirmation is invalid. Please enter your password again.",
        ) from exc
    if subject != user.id:
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="Profile confirmation does not match this account.",
        )
    if payload.get("pwd") != password_fingerprint(user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_428_PRECONDITION_REQUIRED,
            detail="Profile confirmation expired. Please enter your password again.",
        )


def get_profile_confirmation(
    confirmation_token: str | None = Header(
        default=None, alias="X-Profile-Confirmation"
    ),
    user: User = Depends(get_current_active_user),
) -> User:
    check_profile_confirmation(user, confirmation_token)
    return user


def get_current_admin(user: User = Depends(get_current_active_user)) -> User:
    if not has_any_role(user, (UserRole.admin,)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Admin privileges required"
        )
    return user


def get_current_editor(user: User = Depends(get_current_active_user)) -> User:
    if not has_any_role(user, (UserRole.admin, UserRole.editor)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Editor privileges required"
        )
    return user


def get_current_moderator(user: User = Depends(get_current_active_user)) -> User:
    if not has_any_role(user, (UserRole.admin, UserRole.editor, UserRole.supervisor)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Moderator privileges required"
        )
    return user


def get_optional_user(
    token: str | None = Depends(optional_oauth2_scheme),
    db: Session = Depends(get_db),
) -> User | None:
    if not token:
        return None
    try:
        payload = decode_access_token(token)
        user = db.get(User, int(payload["sub"]))
    except (KeyError, TypeError, ValueError, HTTPException):
        return None
    if user is None or not user.is_active or user.email_verified_at is None:
        return None
    return user
