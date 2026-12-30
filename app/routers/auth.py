from datetime import timedelta
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth_guard import (
    client_ip,
    enforce_auth_rate_limit,
    guard_email_request,
    guard_login,
    guard_registration,
)
from app.config import settings
from app.database import get_db
from app.deps import check_profile_confirmation, get_current_active_user, phone_fields_changed
from app.models import User
from app.oauth import (
    OAuthFlowError,
    authorization_url,
    create_oauth_code,
    create_oauth_phone_token,
    create_oauth_state,
    enabled_providers,
    fetch_oauth_profile,
    provider_configured,
    read_oauth_code,
    read_oauth_phone_token,
    read_oauth_state,
    resolve_oauth_user,
    safe_next_path,
)
from app.email import send_password_reset_email, send_verification_email
from app.models import utcnow
from app.rate_limit import limiter
from app.schemas import (
    EmailVerificationRequest,
    ForgotPasswordRequest,
    LoginResponse,
    MessageOut,
    OAuthExchangeRequest,
    OAuthPhoneCompleteRequest,
    OAuthProviders,
    PasswordChangeRequest,
    ProfileConfirmationOut,
    ProfileConfirmationRequest,
    RegisterResponse,
    ResendVerificationRequest,
    ResetPasswordRequest,
    Token,
    TwoFactorCodeRequest,
    TwoFactorDisableRequest,
    TwoFactorEnableOut,
    TwoFactorSetupOut,
    TwoFactorVerifyRequest,
    UserOut,
    UserRegister,
    UserUpdate,
)
from app.security import (
    create_access_token,
    create_email_verification_token,
    create_password_reset_token,
    create_profile_confirmation_token,
    create_two_factor_challenge_token,
    decode_email_verification_token,
    decode_password_reset_token,
    decode_two_factor_challenge_token,
    hash_password,
    verify_password,
)
from app.utils import normalize_additional_phones, normalize_ph_mobile_e164
from app.two_factor import (
    consume_recovery_code,
    decrypt_totp_secret,
    encode_recovery_codes,
    encrypt_totp_secret,
    generate_recovery_codes,
    new_totp_secret,
    provisioning_qr_data_url,
    provisioning_uri,
    verify_totp_code,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _login_response(user: User) -> LoginResponse:
    if user.two_factor_enabled:
        return LoginResponse(
            mfa_required=True,
            challenge_token=create_two_factor_challenge_token(user.id),
        )
    return LoginResponse(access_token=create_access_token(str(user.id)))


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(lambda: settings.auth_register_rate_limit)
def register(
    payload: UserRegister,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    email = payload.email.strip().lower()
    guard_registration(db, request, email, payload.turnstile_token)
    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    user = User(
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        phone_e164=payload.phone,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_email_verification_token(user.id)
    try:
        sent = send_verification_email(user.email, user.full_name, token)
    except Exception:
        db.delete(user)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to send confirmation email. Please try again later.",
        )

    if not sent and settings.environment != "production":
        user.email_verified_at = utcnow()
        db.add(user)
        db.commit()

    return RegisterResponse(
        message=(
            "Account created. You can now log in."
            if user.email_verified_at is not None
            else "Account created. Please check your email to confirm your account. Unverified accounts are removed after 24 hours."
        ),
        email=user.email,
    )


@router.post("/login", response_model=LoginResponse)
def login(
    request: Request,
    form: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    email = form.username.strip().lower()
    guard_login(db, request, email)
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(form.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user account")
    if user.email_verified_at is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please confirm your email address before logging in.",
        )
    return _login_response(user)


@router.post("/confirm-password", response_model=ProfileConfirmationOut)
def confirm_password(
    payload: ProfileConfirmationRequest,
    request: Request,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(
        db, "profile-confirm:ip", client_ip(request), settings.auth_login_ip_limit
    )
    enforce_auth_rate_limit(
        db, "profile-confirm:user", str(user.id), settings.auth_login_email_limit
    )
    if not user.has_usable_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account uses social sign-in and has no password.",
        )
    if not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password",
        )
    token = create_profile_confirmation_token(user.id, user.hashed_password)
    return ProfileConfirmationOut(
        token=token,
        expires_at=utcnow()
        + timedelta(minutes=settings.profile_confirmation_expire_minutes),
    )


@router.post("/change-password", response_model=MessageOut)
def change_password(
    payload: PasswordChangeRequest,
    request: Request,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    enforce_auth_rate_limit(
        db, "change-password:ip", client_ip(request), settings.auth_login_ip_limit
    )
    enforce_auth_rate_limit(
        db, "change-password:user", str(user.id), settings.auth_login_email_limit
    )
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    if verify_password(payload.new_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from your current password",
        )
    user.hashed_password = hash_password(payload.new_password)
    user.has_password = True
    db.add(user)
    db.commit()
    return MessageOut(message="Password updated.")


@router.post("/verify-email", response_model=MessageOut)
def verify_email(payload: EmailVerificationRequest, db: Session = Depends(get_db)):
    user_id = decode_email_verification_token(payload.token)
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.email_verified_at is None:
        user.email_verified_at = utcnow()
        db.add(user)
        db.commit()
    return MessageOut(message="Email confirmed. You can now log in.")


@router.post("/resend-verification", response_model=MessageOut)
def resend_verification(
    payload: ResendVerificationRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    email = payload.email.strip().lower()
    guard_email_request(db, request, email, "resend-verification")
    user = db.scalar(select(User).where(User.email == email))
    if user is None or user.email_verified_at is not None or not user.is_active:
        return MessageOut(message="If an unconfirmed account exists, a confirmation email has been sent.")
    token = create_email_verification_token(user.id)
    try:
        send_verification_email(user.email, user.full_name, token)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to send confirmation email. Please try again later.",
        )
    return MessageOut(message="If an unconfirmed account exists, a confirmation email has been sent.")


@router.post("/2fa/setup", response_model=TwoFactorSetupOut)
def setup_two_factor(
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    if user.two_factor_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Two-step verification is already enabled",
        )
    secret = new_totp_secret()
    uri = provisioning_uri(secret, user.email)
    user.totp_secret_encrypted = encrypt_totp_secret(secret)
    user.totp_enabled_at = None
    user.totp_recovery_codes = None
    db.add(user)
    db.commit()
    return TwoFactorSetupOut(
        secret=secret,
        otpauth_url=uri,
        qr_data_url=provisioning_qr_data_url(uri),
    )


@router.post("/2fa/enable", response_model=TwoFactorEnableOut)
def enable_two_factor(
    payload: TwoFactorCodeRequest,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    if user.two_factor_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Two-step verification is already enabled",
        )
    secret = decrypt_totp_secret(user.totp_secret_encrypted)
    if not secret:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Start two-step verification setup first",
        )
    if not verify_totp_code(secret, payload.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That authentication code is not valid. Try the current code from your app.",
        )
    recovery_codes = generate_recovery_codes()
    user.totp_enabled_at = utcnow()
    user.totp_recovery_codes = encode_recovery_codes(recovery_codes)
    db.add(user)
    db.commit()
    return TwoFactorEnableOut(
        message="Two-step verification enabled.",
        recovery_codes=recovery_codes,
    )


@router.post("/2fa/disable", response_model=MessageOut)
def disable_two_factor(
    payload: TwoFactorDisableRequest,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    if not user.two_factor_enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Two-step verification is not enabled",
        )
    if not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password is incorrect",
        )
    secret = decrypt_totp_secret(user.totp_secret_encrypted)
    valid_code = bool(secret) and verify_totp_code(secret, payload.code)
    if not valid_code:
        valid_code, remaining_codes = consume_recovery_code(
            user.totp_recovery_codes, payload.code
        )
        if valid_code:
            user.totp_recovery_codes = remaining_codes
    if not valid_code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That authentication code is not valid",
        )
    user.totp_secret_encrypted = None
    user.totp_enabled_at = None
    user.totp_recovery_codes = None
    db.add(user)
    db.commit()
    return MessageOut(message="Two-step verification disabled.")


@router.post("/2fa/verify", response_model=Token)
def verify_two_factor_login(
    payload: TwoFactorVerifyRequest,
    db: Session = Depends(get_db),
):
    user_id = decode_two_factor_challenge_token(payload.challenge_token)
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired verification code. Please log in again.",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user account")
    if not user.two_factor_enabled:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Two-step verification is not enabled. Please log in again.",
        )
    secret = decrypt_totp_secret(user.totp_secret_encrypted)
    valid_code = bool(secret) and verify_totp_code(secret, payload.code)
    if not valid_code:
        valid_code, remaining_codes = consume_recovery_code(
            user.totp_recovery_codes, payload.code
        )
        if valid_code:
            user.totp_recovery_codes = remaining_codes
            db.add(user)
            db.commit()
    if not valid_code:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication code",
        )
    return Token(access_token=create_access_token(str(user.id)))


@router.post("/forgot-password", response_model=MessageOut)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    email = payload.email.strip().lower()
    guard_email_request(db, request, email, "forgot-password")
    user = db.scalar(select(User).where(User.email == email))
    generic = MessageOut(message="If an account exists for that email, a password reset link has been sent.")
    if user is None or not user.is_active:
        return generic
    token = create_password_reset_token(user.id)
    try:
        sent = send_password_reset_email(user.email, user.full_name, token)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to send password reset email. Please try again later.",
        )
    if not sent and settings.environment != "production":
        return MessageOut(message="SMTP is not configured. Password reset email was not sent in this environment.")
    return generic


@router.post("/reset-password", response_model=MessageOut)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    user_id = decode_password_reset_token(payload.token)
    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired password reset link")
    user.hashed_password = hash_password(payload.password)
    user.has_password = True
    db.add(user)
    db.commit()
    return MessageOut(message="Password reset successful. You can now log in.")


def _frontend_redirect(**params: str) -> RedirectResponse:
    base = settings.frontend_url.rstrip("/")
    return RedirectResponse(f"{base}/auth/callback?{urlencode(params)}")


@router.get("/oauth/providers", response_model=OAuthProviders)
def oauth_providers(db: Session = Depends(get_db)):
    return enabled_providers(db)


@router.get("/oauth/{provider}/start")
def oauth_start(
    provider: str,
    next: str = Query(default="/dashboard", max_length=500),
    db: Session = Depends(get_db),
):
    if provider not in {"google", "facebook"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown provider")
    if not provider_configured(provider, db):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="This sign-in provider is not configured",
        )
    state = create_oauth_state(provider, safe_next_path(next))
    try:
        url = authorization_url(provider, state, db)
    except OAuthFlowError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="This sign-in provider is not configured",
        ) from exc
    return RedirectResponse(url)


@router.get("/oauth/{provider}/callback")
def oauth_callback(
    provider: str,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    if provider not in {"google", "facebook"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unknown provider")
    if not provider_configured(provider, db):
        return _frontend_redirect(error="provider_unavailable")
    if error:
        return _frontend_redirect(
            error="cancelled" if error == "access_denied" else "oauth_failed"
        )
    if not code or not state:
        return _frontend_redirect(error="oauth_failed")
    try:
        next_path = read_oauth_state(state, provider)
    except HTTPException:
        return _frontend_redirect(error="invalid_state")
    try:
        profile = fetch_oauth_profile(provider, code, db)
        user = resolve_oauth_user(db, provider, profile)
    except OAuthFlowError as exc:
        return _frontend_redirect(error=exc.code)
    exchange_code = create_oauth_code(user.id)
    return _frontend_redirect(code=exchange_code, next=next_path)


@router.post("/oauth/exchange", response_model=LoginResponse)
def oauth_exchange(
    payload: OAuthExchangeRequest,
    db: Session = Depends(get_db),
):
    user = db.get(User, read_oauth_code(payload.code))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired sign-in code",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user account")
    if not user.phone_e164:
        return LoginResponse(
            phone_required=True,
            phone_token=create_oauth_phone_token(user.id),
        )
    return _login_response(user)


@router.post("/oauth/complete-phone", response_model=LoginResponse)
def oauth_complete_phone(
    payload: OAuthPhoneCompleteRequest,
    db: Session = Depends(get_db),
):
    user = db.get(User, read_oauth_phone_token(payload.phone_token))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired mobile number request",
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Inactive user account")
    if user.phone_e164:
        return _login_response(user)
    user.phone = payload.phone
    user.phone_e164 = payload.phone
    db.add(user)
    db.commit()
    db.refresh(user)
    return _login_response(user)


@router.get("/me", response_model=UserOut)
def read_me(user: User = Depends(get_current_active_user)):
    return user


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: UserUpdate,
    confirmation_token: str | None = Header(default=None, alias="X-Profile-Confirmation"),
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    data = payload.model_dump(exclude_unset=True)
    if phone_fields_changed(user, data):
        check_profile_confirmation(user, confirmation_token)
    if "full_name" in data and data["full_name"] is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="full_name cannot be null"
        )
    if "full_name" in data:
        data["full_name"] = data["full_name"].strip()
    if "phone" in data or "additional_phones" in data:
        primary = data.get("phone", user.phone)
        try:
            data["additional_phones"] = normalize_additional_phones(
                data.get("additional_phones", user.additional_phones or []),
                primary,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc
    for field, value in data.items():
        setattr(user, field, value)
    if "phone" in data:
        user.phone_e164 = normalize_ph_mobile_e164(data["phone"])
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
