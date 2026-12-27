import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi.errors import RateLimitExceeded
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.cache import ResponseCacheMiddleware
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.middleware import (
    RequestGuardMiddleware,
    SecurityHeadersMiddleware,
    TrustedClientIPMiddleware,
    UnverifiedCleanupMiddleware,
    VisitorTrackingMiddleware,
)
from app.migrations import ensure_schema
from app.rate_limit import limiter, rate_limit_exceeded_handler
from app.routers import (
    admin,
    analytics,
    articles,
    auth,
    billing,
    blog_categories,
    businesses,
    categories,
    cities,
    city_posts,
    claims,
    contributors,
    featured,
    invitations,
    notifications,
    redirects,
    reviews,
    services,
    service_admin,
    settings as site_settings,
    uploads,
)
from app.seed import bootstrap_admin, seed_directory
from app.service_seed import seed_services

logger = logging.getLogger("app.errors")

if settings.environment == "production" and "*" in settings.cors_origin_list:
    raise RuntimeError("CORS_ORIGINS must not contain '*' in production")
if settings.environment == "production" and "*" in settings.allowed_host_list:
    raise RuntimeError("ALLOWED_HOSTS must not contain '*' in production")
if (
    settings.environment == "production"
    and settings.secret_key == "change-this-secret-key-in-production"
):
    raise RuntimeError("SECRET_KEY must be changed in production")

Base.metadata.create_all(bind=engine)
ensure_schema(engine)
with SessionLocal() as db:
    seed_directory(db)
    seed_services(db)
    bootstrap_admin(db)


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_schema(engine)
    with SessionLocal() as db:
        seed_directory(db)
        seed_services(db)
        bootstrap_admin(db)
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Business directory API for the Philippines. Users can register, browse listings "
        "by category and city, submit businesses, claim existing listings (admin approved), "
        "and leave reviews."
    ),
    lifespan=lifespan,
    openapi_tags=[
        {"name": "Authentication", "description": "Registration, login, and profile updates"},
        {"name": "Categories", "description": "Directory categories"},
        {"name": "Cities", "description": "Cities where listings are located"},
        {"name": "Businesses", "description": "Listings, ownership, and directory browsing"},
        {"name": "Claims", "description": "Claim ownership of existing listings"},
        {"name": "Business invitations", "description": "Brand and branch team invitations"},
        {"name": "Reviews", "description": "Reviews from registered users"},
        {"name": "Articles", "description": "Business updates, products, promos, and events"},
        {"name": "City blog", "description": "Admin-published city articles and events"},
        {"name": "Contributors", "description": "Approved blog contributors and their submissions"},
        {"name": "Uploads", "description": "Cover image uploads for articles and city blog posts"},
        {"name": "Featured listings", "description": "Paid featured placements for approved business listings"},
        {"name": "Billing", "description": "Paid listing subscriptions via Stripe, cash, bank transfer, or GCash"},
        {"name": "Admin", "description": "Moderation and approval workflows"},
        {"name": "Service marketplace", "description": "Local service discovery, provider cards, bookings, and reviews"},
        {"name": "Health", "description": "Service health checks"},
    ],
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_exceeded_handler)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    detail = [
        {key: error[key] for key in ("type", "loc", "msg") if key in error}
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": detail})


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
    )

upload_directory = Path(settings.upload_dir)
upload_directory.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=upload_directory), name="uploads")

app.add_middleware(
    UnverifiedCleanupMiddleware,
    interval_minutes=settings.unverified_cleanup_interval_minutes,
)
app.add_middleware(
    RequestGuardMiddleware,
    json_limit=settings.max_json_body_bytes,
    multipart_limit=settings.max_multipart_body_bytes,
)

app.add_middleware(VisitorTrackingMiddleware)
app.add_middleware(
    ResponseCacheMiddleware,
    enabled=settings.cache_enabled,
    api_prefix=settings.api_prefix,
    ttl_seconds=settings.cache_ttl_seconds,
    max_entries=settings.cache_max_entries,
    max_item_bytes=settings.cache_max_item_bytes,
    excluded_prefixes=(
        "/auth",
        "/admin",
        "/billing",
        "/uploads",
        "/invitations",
    ),
)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=settings.allowed_host_list,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Stripe-Signature",
        "X-Profile-Confirmation",
    ],
    max_age=600,
)
app.add_middleware(
    SecurityHeadersMiddleware,
    api_prefix=settings.api_prefix,
    hsts=settings.environment == "production",
)
app.add_middleware(
    TrustedClientIPMiddleware,
    allowed_ips=settings.trusted_client_ip_list,
)

for router in (
    analytics,
    auth,
    categories,
    cities,
    businesses,
    claims,
    invitations,
    redirects,
    reviews,
    articles,
    blog_categories,
    city_posts,
    contributors,
    featured,
    uploads,
    billing,
    services,
    service_admin,
    site_settings,
    notifications,
    admin,
):
    app.include_router(router.router, prefix=settings.api_prefix)
app.include_router(blog_categories.admin_router, prefix=settings.api_prefix)


@app.get("/", tags=["Health"])
def root():
    return {
        "name": settings.app_name,
        "version": settings.app_version,
        "docs": "/docs",
        "health": f"{settings.api_prefix}/health",
    }


@app.get(f"{settings.api_prefix}/health", tags=["Health"])
def health():
    return {"status": "ok"}
