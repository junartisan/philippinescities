from datetime import timedelta

import httpx
from fastapi import HTTPException, Request, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import AuthRateLimit, User, utcnow

TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

DISPOSABLE_DOMAINS = {
    "10minutemail.com",
    "20minutemail.com",
    "33mail.com",
    "anonbox.net",
    "binkmail.com",
    "bobmail.info",
    "burnermail.io",
    "discard.email",
    "discardmail.com",
    "dispostable.com",
    "dropmail.me",
    "emailondeck.com",
    "emailfake.com",
    "fakeinbox.com",
    "getnada.com",
    "guerrillamail.biz",
    "guerrillamail.com",
    "guerrillamail.de",
    "guerrillamail.info",
    "guerrillamail.net",
    "guerrillamail.org",
    "harakirimail.com",
    "inboxkitten.com",
    "jetable.org",
    "mailcatch.com",
    "maildrop.cc",
    "mailforspam.com",
    "mailinator.com",
    "mailnesia.com",
    "mailsac.com",
    "mailslurp.com",
    "mail-temporaire.fr",
    "mintemail.com",
    "moakt.com",
    "mohmal.com",
    "mytemp.email",
    "sharklasers.com",
    "spam4.me",
    "spambog.com",
    "spamex.com",
    "spamgourmet.com",
    "spam.la",
    "tempail.com",
    "tempinbox.com",
    "tempmail.com",
    "tempmail.net",
    "tempr.email",
    "throwawaymail.com",
    "trashmail.com",
    "trashmail.de",
    "wegwerfemail.de",
    "yopmail.com",
}

DISPOSABLE_PATTERNS = (
    "10minutemail",
    "20minutemail",
    "burnermail",
    "discard.email",
    "disposable",
    "dropmail",
    "emailondeck",
    "fakeinbox",
    "getnada",
    "guerrillamail",
    "inboxkitten",
    "mailinator",
    "mailnesia",
    "mailsac",
    "mailslurp",
    "moakt",
    "mohmal",
    "sharklasers",
    "spamgourmet",
    "temp-mail",
    "tempail",
    "tempemail",
    "tempmail",
    "tempr.email",
    "throwaway",
    "trashmail",
    "yopmail",
)


def client_ip(request: Request) -> str:
    for header in ("cf-connecting-ip", "x-real-ip", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()[:100]
    if request.client and request.client.host:
        return request.client.host[:100]
    return "unknown"


def is_disposable_email(email: str) -> bool:
    domain = email.rsplit("@", 1)[-1].strip().lower()
    if not domain:
        return False
    return domain in DISPOSABLE_DOMAINS or any(
        pattern in domain for pattern in DISPOSABLE_PATTERNS
    )


def verify_turnstile(token: str | None, remote_ip: str | None = None) -> bool:
    if not settings.turnstile_secret_key:
        return True
    if not token:
        return False
    data = {
        "secret": settings.turnstile_secret_key,
        "response": token,
    }
    if remote_ip and remote_ip != "unknown":
        data["remoteip"] = remote_ip
    try:
        response = httpx.post(TURNSTILE_VERIFY_URL, data=data, timeout=5.0)
        response.raise_for_status()
        payload = response.json()
    except (httpx.HTTPError, ValueError):
        return False
    return bool(payload.get("success"))


def enforce_auth_rate_limit(
    db: Session,
    scope: str,
    key: str,
    limit: int,
) -> None:
    if not settings.auth_rate_limit_enabled or limit <= 0:
        return
    now = utcnow()
    window = now - timedelta(minutes=max(settings.auth_rate_limit_window_minutes, 1))
    retention = now - timedelta(hours=max(settings.auth_rate_limit_retention_hours, 1))
    db.execute(delete(AuthRateLimit).where(AuthRateLimit.created_at < retention))
    count = db.scalar(
        select(func.count(AuthRateLimit.id)).where(
            AuthRateLimit.scope == scope,
            AuthRateLimit.key == key,
            AuthRateLimit.created_at >= window,
        )
    )
    if (count or 0) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Please wait and try again.",
            headers={"Retry-After": str(max(settings.auth_rate_limit_window_minutes, 1) * 60)},
        )
    db.add(AuthRateLimit(scope=scope, key=key, created_at=now))
    db.commit()


def cleanup_unverified_users(db: Session) -> None:
    cutoff = utcnow() - timedelta(
        hours=max(settings.unverified_account_retention_hours, 1)
    )
    stale_users = db.scalars(
        select(User)
        .where(User.email_verified_at.is_(None), User.created_at < cutoff)
        .limit(max(settings.unverified_cleanup_batch_size, 1))
    ).all()
    if not stale_users:
        return
    for user in stale_users:
        db.delete(user)
    db.commit()


def guard_registration(
    db: Session,
    request: Request,
    email: str,
    turnstile_token: str | None,
) -> None:
    cleanup_unverified_users(db)
    ip = client_ip(request)
    enforce_auth_rate_limit(db, "register:ip", ip, settings.auth_register_ip_limit)
    enforce_auth_rate_limit(
        db, "register:email", email, settings.auth_register_email_limit
    )
    if is_disposable_email(email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please use a permanent email address to register.",
        )
    if not verify_turnstile(turnstile_token, ip):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete the verification challenge.",
        )


def guard_login(db: Session, request: Request, email: str) -> None:
    ip = client_ip(request)
    enforce_auth_rate_limit(db, "login:ip", ip, settings.auth_login_ip_limit)
    enforce_auth_rate_limit(db, "login:email", email, settings.auth_login_email_limit)


def guard_email_request(db: Session, request: Request, email: str, scope: str) -> None:
    ip = client_ip(request)
    enforce_auth_rate_limit(db, f"{scope}:ip", ip, settings.auth_email_ip_limit)
    enforce_auth_rate_limit(
        db, f"{scope}:email", email, settings.auth_email_email_limit
    )
