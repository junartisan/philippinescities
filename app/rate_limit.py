from fastapi import Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded

from app.auth_guard import client_ip
from app.config import settings

limiter = Limiter(
    key_func=client_ip,
    storage_uri=settings.rate_limit_storage_uri,
    headers_enabled=True,
    strategy="fixed-window",
    enabled=settings.auth_rate_limit_enabled,
    key_prefix="philippines-api",
)


def rate_limit_exceeded_handler(
    request: Request, exc: RateLimitExceeded
) -> JSONResponse:
    limit_item = getattr(getattr(exc, "limit", None), "limit", None)
    retry_after = int(limit_item.get_expiry()) if limit_item is not None else 60
    return JSONResponse(
        status_code=429,
        content={"detail": "Too many requests. Please wait and try again."},
        headers={"Retry-After": str(max(retry_after, 1))},
    )
