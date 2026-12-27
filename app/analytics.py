from __future__ import annotations

import hashlib
import re
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from fastapi import Request
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import VisitEvent

BOT_RE = re.compile(
    r"bot|spider|crawl|slurp|bingpreview|facebookexternalhit|headless|lighthouse|pingdom|uptime|preview",
    re.I,
)
EXCLUDED_PREFIXES = (
    "/api/auth",
    "/api/admin",
    "/api/uploads",
    "/api/notifications",
    "/api/track",
    "/docs",
    "/openapi.json",
    "/redoc",
    "/uploads",
    "/_next",
    "/favicon",
    "/robots.txt",
    "/sitemap",
)


def _hash(value: str) -> str:
    secret = settings.secret_key or "visitor-salt"
    return hashlib.sha256(f"{secret}:{value}".encode("utf-8")).hexdigest()


def _client_ip(request: Request) -> str:
    for header in ("cf-connecting-ip", "x-real-ip", "x-forwarded-for"):
        raw = request.headers.get(header)
        if raw:
            return raw.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _device_type(ua: str) -> str:
    s = ua.lower()
    if "ipad" in s or "tablet" in s:
        return "tablet"
    if "mobi" in s or "iphone" in s or "android" in s:
        return "mobile"
    return "desktop"


def _browser(ua: str) -> str:
    s = ua.lower()
    for name, token in (
        ("Edge", "edg/"),
        ("Opera", "opr/"),
        ("Chrome", "chrome/"),
        ("Firefox", "firefox/"),
        ("Safari", "safari/"),
    ):
        if token in s:
            # safari token appears in chrome too; chrome handled above
            if name == "Safari" and "chrome/" in s:
                continue
            return name
    return "Other"


def _os_name(ua: str) -> str:
    s = ua.lower()
    if "windows" in s:
        return "Windows"
    if "iphone" in s or "ipad" in s or "ios" in s:
        return "iOS"
    if "mac os" in s or "macintosh" in s:
        return "macOS"
    if "android" in s:
        return "Android"
    if "linux" in s:
        return "Linux"
    return "Other"


def _referrer_host(request: Request) -> str | None:
    ref = (request.headers.get("referer") or "").strip()
    if not ref:
        return None
    try:
        host = (urlparse(ref).hostname or "").lower()
    except ValueError:
        return None
    if not host:
        return None
    req_host = (request.url.hostname or "").lower()
    if host == req_host:
        return None
    return host[:255]


def _utm(request: Request) -> tuple[str | None, str | None, str | None]:
    qp = request.query_params
    def clean(key: str) -> str | None:
        v = (qp.get(key) or "").strip()
        return v[:120] or None
    return clean("utm_source"), clean("utm_medium"), clean("utm_campaign")


def should_track(request: Request) -> bool:
    if request.method not in {"GET", "POST"}:
        return False
    if request.headers.get("dnt") == "1":
        return False
    path = request.url.path or "/"
    if any(path == p or path.startswith(p + "/") or (p.endswith(("/", ".txt")) and path.startswith(p)) for p in EXCLUDED_PREFIXES):
        # allow plain "/" and normal pages
        pass
    for prefix in EXCLUDED_PREFIXES:
        if path == prefix or path.startswith(prefix):
            return False
    # skip obvious static assets
    if re.search(r"\.(?:css|js|map|png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf)$", path, re.I):
        return False
    return True


def track_request(
    db: Session,
    request: Request,
    *,
    status_code: int,
    duration_ms: int,
) -> None:
    if not should_track(request):
        return
    ua = (request.headers.get("user-agent") or "")[:500]
    if not ua:
        return
    is_bot = bool(BOT_RE.search(ua))
    ip = _client_ip(request)
    path = (request.url.path or "/")[:500]
    kind = "api" if path.startswith("/api") else "page"
    # Only count successful/redirect page views and meaningful API calls
    if kind == "page" and status_code >= 400:
        return
    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    visitor_hash = _hash(f"v:{ip}:{ua}") if not is_bot else None
    session_hash = _hash(f"s:{ip}:{ua}:{day}") if not is_bot else None
    utm_source, utm_medium, utm_campaign = _utm(request)
    country = (request.headers.get("cf-ipcountry") or "").strip().upper()[:10] or None
    event = VisitEvent(
        kind=kind,
        method=request.method,
        path=path,
        referrer_host=_referrer_host(request),
        utm_source=utm_source,
        utm_medium=utm_medium,
        utm_campaign=utm_campaign,
        status_code=status_code,
        duration_ms=max(duration_ms, 0),
        device_type=_device_type(ua),
        browser=_browser(ua),
        os=_os_name(ua),
        country=country,
        is_bot=is_bot,
        visitor_hash=visitor_hash,
        session_hash=session_hash,
    )
    db.add(event)
    db.commit()


def _since(days: int) -> datetime:
    return datetime.now(timezone.utc) - timedelta(days=days)


def overview(db: Session, *, days: int = 30) -> dict:
    days = max(1, min(days, 365))
    since = _since(days)
    base = select(VisitEvent).where(VisitEvent.created_at >= since, VisitEvent.is_bot.is_(False))
    # totals
    totals = db.execute(
        select(
            func.count(VisitEvent.id),
            func.count(func.distinct(VisitEvent.visitor_hash)),
            func.count(func.distinct(VisitEvent.session_hash)),
            func.sum(case((VisitEvent.kind == "page", 1), else_=0)),
            func.sum(case((VisitEvent.kind == "api", 1), else_=0)),
        ).where(VisitEvent.created_at >= since, VisitEvent.is_bot.is_(False))
    ).one()

    def top(column, *, kind: str | None = None, limit: int = 10):
        stmt = (
            select(column.label("value"), func.count(VisitEvent.id).label("count"))
            .where(VisitEvent.created_at >= since, VisitEvent.is_bot.is_(False), column.is_not(None))
            .group_by(column)
            .order_by(func.count(VisitEvent.id).desc())
            .limit(limit)
        )
        if kind:
            stmt = stmt.where(VisitEvent.kind == kind)
        return [{"value": v, "count": int(c)} for v, c in db.execute(stmt).all() if v]

    # daily series
    day_expr = func.date(VisitEvent.created_at)
    daily_rows = db.execute(
        select(
            day_expr.label("day"),
            func.count(VisitEvent.id).label("events"),
            func.count(func.distinct(VisitEvent.visitor_hash)).label("visitors"),
            func.count(func.distinct(VisitEvent.session_hash)).label("sessions"),
            func.sum(case((VisitEvent.kind == "page", 1), else_=0)).label("pageviews"),
            func.sum(case((VisitEvent.kind == "api", 1), else_=0)).label("api_hits"),
        )
        .where(VisitEvent.created_at >= since, VisitEvent.is_bot.is_(False))
        .group_by(day_expr)
        .order_by(day_expr)
    ).all()
    row_map = {str(r.day): r for r in daily_rows}
    today = datetime.now(timezone.utc).date()
    daily = []
    for offset in range(days - 1, -1, -1):
        day = (today - timedelta(days=offset)).isoformat()
        r = row_map.get(day)
        daily.append(
            {
                "day": day,
                "events": int(r.events or 0) if r is not None else 0,
                "visitors": int(r.visitors or 0) if r is not None else 0,
                "sessions": int(r.sessions or 0) if r is not None else 0,
                "pageviews": int(r.pageviews or 0) if r is not None else 0,
                "api_hits": int(r.api_hits or 0) if r is not None else 0,
            }
        )

    def change(current: int, previous: int) -> float:
        if previous <= 0:
            return 0.0 if current == 0 else 100.0
        return round(((current - previous) / previous) * 100, 1)

    current = daily[-1]
    previous = daily[-2] if len(daily) > 1 else {
        "events": 0,
        "visitors": 0,
        "sessions": 0,
        "pageviews": 0,
        "api_hits": 0,
    }
    today_stats = {
        "day": current["day"],
        **{key: current[key] for key in ("events", "visitors", "sessions", "pageviews", "api_hits")},
        "change": {
            key: change(current[key], previous[key])
            for key in ("events", "visitors", "sessions", "pageviews", "api_hits")
        },
    }

    return {
        "days": days,
        "totals": {
            "events": int(totals[0] or 0),
            "unique_visitors": int(totals[1] or 0),
            "sessions": int(totals[2] or 0),
            "pageviews": int(totals[3] or 0),
            "api_hits": int(totals[4] or 0),
        },
        "today": today_stats,
        "daily": daily,
        "top_pages": top(VisitEvent.path, kind="page"),
        "top_referrers": top(VisitEvent.referrer_host, kind="page"),
        "top_countries": top(VisitEvent.country),
        "devices": top(VisitEvent.device_type),
        "browsers": top(VisitEvent.browser),
        "top_api_paths": top(VisitEvent.path, kind="api"),
    }
