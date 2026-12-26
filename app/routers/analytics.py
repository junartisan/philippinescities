from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.analytics import _browser, _client_ip, _device_type, _hash, _os_name, overview, BOT_RE
from app.database import get_db
from app.deps import get_current_admin
from app.models import User, VisitEvent
from datetime import datetime, timezone
from urllib.parse import urlparse

router = APIRouter(tags=["Analytics"])


class PageViewIn(BaseModel):
    path: str = Field(min_length=1, max_length=500)
    referrer: str | None = Field(default=None, max_length=1000)
    utm_source: str | None = Field(default=None, max_length=120)
    utm_medium: str | None = Field(default=None, max_length=120)
    utm_campaign: str | None = Field(default=None, max_length=120)
    screen: str | None = Field(default=None, max_length=50)


@router.post("/track/pageview", status_code=status.HTTP_204_NO_CONTENT)
def track_pageview(
    payload: PageViewIn,
    request: Request,
    db: Session = Depends(get_db),
):
    ua = (request.headers.get("user-agent") or "")[:500]
    if not ua or BOT_RE.search(ua) or request.headers.get("dnt") == "1":
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    path = payload.path if payload.path.startswith("/") else f"/{payload.path}"
    path = path[:500]
    # only track public pages
    if path.startswith("/api") or path.startswith("/_next") or path.startswith("/admin") or path.startswith("/dashboard"):
        return Response(status_code=status.HTTP_204_NO_CONTENT)

    ip = _client_ip(request)
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    ref_host = None
    if payload.referrer:
        try:
            host = (urlparse(payload.referrer).hostname or "").lower()
            req_host = (request.url.hostname or "").lower()
            if host and host != req_host:
                ref_host = host[:255]
        except ValueError:
            ref_host = None

    event = VisitEvent(
        kind="page",
        method="GET",
        path=path,
        referrer_host=ref_host,
        utm_source=(payload.utm_source or None),
        utm_medium=(payload.utm_medium or None),
        utm_campaign=(payload.utm_campaign or None),
        status_code=200,
        duration_ms=None,
        device_type=_device_type(ua),
        browser=_browser(ua),
        os=_os_name(ua),
        country=(request.headers.get("cf-ipcountry") or "").strip().upper()[:10] or None,
        is_bot=False,
        visitor_hash=_hash(f"v:{ip}:{ua}"),
        session_hash=_hash(f"s:{ip}:{ua}:{day}"),
    )
    db.add(event)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/admin/analytics/overview")
def admin_analytics_overview(
    days: int = Query(default=30, ge=1, le=365),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return overview(db, days=days)
