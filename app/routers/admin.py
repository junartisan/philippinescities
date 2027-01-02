import csv
import io
from datetime import timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from app.config import settings
from pydantic import ValidationError
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session, joinedload, selectinload

from app.database import get_db
from app.deps import get_current_admin, get_current_editor, get_current_moderator
from app.models import (
    Article,
    ArticleAccessOverride,
    ArticleType,
    BillingInterval,
    BlogCategory,
    BlogContributorProfile,
    BlogContributorStatus,
    Business,
    BusinessStatus,
    BusinessVerification,
    BusinessVerificationMethod,
    BusinessVerificationStatus,
    Category,
    City,
    CityPost,
    CityPostReviewStatus,
    CityPostType,
    Claim,
    ClaimStatus,
    FeaturedPaymentMethod,
    FeaturedPaymentStatus,
    FeaturedRequest,
    FeaturedRequestStatus,
    FeaturedPlan,
    ManualPayment,
    PaymentStatus,
    Review,
    SiteSetting,
    SubscriptionPlan,
    User,
    UserRole,
    UserRoleAssignment,
    utcnow,
)
from app.queries import business_query, paginate_businesses, serialize_business
from app.notifications import business_recipient_ids, notify_users
from app.service_models import NotificationType
from app.roles import effective_roles, has_role, set_roles
from app.schemas import (
    AccountBillingBusinessOut,
    AccountBillingOut,
    AccountingInvoiceOut,
    AccountingSummaryOut,
    AdminReviewOut,
    AdminStats,
    AdminSiteSettingOut,
    AdminSiteSettingUpdate,
    SiteSettingOut,
    SiteSettingUpdate,
    AdminUserUpdate,
    ArticleList,
    BusinessBrief,
    BusinessCreate,
    BusinessList,
    BusinessUpdate,
    BusinessOut,
    BlogContributorCitiesUpdate,
    BlogContributorDecision,
    BlogContributorOut,
    BusinessCsvImportOut,
    BusinessReject,
    BusinessVerificationDecision,
    BusinessVerificationOut,
    BillingStatusOut,
    CityPostCreate,
    CityPostList,
    CityPostOut,
    CityPostReviewDecision,
    CityPostUpdate,
    ClaimDecision,
    ClaimOut,
    FeaturedStatusOut,
    FeaturedRequestDecision,
    FeaturedRequestOut,
    FeaturedRequestReject,
    ManualPaymentDecision,
    ManualPaymentOut,
    ManualPaymentReject,
    RoleUpdate,
    SubscriptionApprove,
    SubscriptionDisapprove,
    SubscriptionPlanOut,
    SubscriptionPlanUpdate,
    FeaturedPlanOut,
    FeaturedPlanUpdate,
    UserOut,
)
from app.utils import (
    normalize_phone_e164,
    plain_text_length,
    sanitize_post_body,
    slugify,
    unique_slug,
    validate_business_parent,
    validate_city_post_parent,
)

router = APIRouter(prefix="/admin", tags=["Admin"])

SITE_SETTING_KEYS = {
    "google_analytics_id",
    "google_adsense_enabled",
    "google_adsense_client",
    "google_adsense_slot",
    "google_adsense_header_slot",
    "google_adsense_in_article_slot",
    "google_adsense_sidebar_slot",
    "google_adsense_auto_ads",
    "site_logo_url",
    "site_favicon_url",
    "landing_banner_url",
    "facebook_app_id",
    "facebook_app_secret",
    "facebook_graph_version",
    "social_login_enabled",
    "google_login_enabled",
    "facebook_login_enabled",
}


def _site_settings_map(db: Session) -> dict[str, str | None]:
    rows = db.scalars(select(SiteSetting).where(SiteSetting.key.in_(SITE_SETTING_KEYS))).all()
    data = {row.key: row.value for row in rows}
    return {key: data.get(key) for key in SITE_SETTING_KEYS}


def _coerce_bool(value: str | None) -> bool | None:
    if value is None:
        return None
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    return None


def _site_settings_response(db: Session) -> AdminSiteSettingOut:
    data = _site_settings_map(db)
    data["google_adsense_enabled"] = _coerce_bool(data.get("google_adsense_enabled"))
    data["google_adsense_auto_ads"] = _coerce_bool(data.get("google_adsense_auto_ads"))
    data["social_login_enabled"] = _coerce_bool(data.get("social_login_enabled"))
    data["google_login_enabled"] = _coerce_bool(data.get("google_login_enabled"))
    data["facebook_login_enabled"] = _coerce_bool(data.get("facebook_login_enabled"))
    return AdminSiteSettingOut(**data)


@router.get("/settings", response_model=AdminSiteSettingOut)
def get_site_settings(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return _site_settings_response(db)


@router.patch("/settings", response_model=AdminSiteSettingOut)
def update_site_settings(
    payload: AdminSiteSettingUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    for key, value in payload.model_dump(exclude_unset=True).items():
        if key not in SITE_SETTING_KEYS:
            continue
        if isinstance(value, bool):
            value = "true" if value else "false"
        setting = db.get(SiteSetting, key)
        if value is None:
            if setting is not None:
                db.delete(setting)
            continue
        if setting is None:
            setting = SiteSetting(key=key, value=value)
            db.add(setting)
        else:
            setting.value = value
            db.add(setting)
    db.commit()
    return _site_settings_response(db)

PLAN_DEFAULTS = [
    {"key": "basic", "name": "Basic", "max_categories": 1, "interval": "monthly", "amount_php": 0},
    {"key": "standard", "name": "Standard", "max_categories": 3, "interval": "monthly", "amount_php": 0},
    {"key": "premium", "name": "Premium", "max_categories": 5, "interval": "monthly", "amount_php": 0},
]
PLAN_ORDER = ["basic", "standard", "premium"]
PLAN_PRICE_MULTIPLIERS = {"basic": 1, "standard": 2, "premium": 3}


def ensure_subscription_plans(db: Session) -> list[SubscriptionPlan]:
    from app.models import BillingInterval
    existing = {plan.key: plan for plan in db.scalars(select(SubscriptionPlan)).all()}
    legacy_monthly = existing.get("monthly")
    base_price = (
        legacy_monthly.amount_php
        if legacy_monthly is not None and legacy_monthly.amount_php > 0
        else 300
    )
    changed = False
    for item in PLAN_DEFAULTS:
        plan = existing.get(item["key"])
        if plan is None:
            plan = SubscriptionPlan(
                key=item["key"],
                name=item["name"],
                interval=BillingInterval(item["interval"]),
                amount_php=base_price * PLAN_PRICE_MULTIPLIERS[item["key"]],
                max_categories=item["max_categories"],
                is_active=True,
            )
            db.add(plan)
            existing[item["key"]] = plan
            changed = True
    if changed:
        db.commit()
        for plan in existing.values():
            db.refresh(plan)
    return [existing[key] for key in PLAN_ORDER if key in existing] + [
        plan for key, plan in existing.items() if key not in PLAN_ORDER
    ]


@router.get("/subscription-plans", response_model=list[SubscriptionPlanOut])
def list_subscription_plans(_: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    return ensure_subscription_plans(db)


@router.patch("/subscription-plans/{plan_key}", response_model=SubscriptionPlanOut)
def update_subscription_plan(
    plan_key: str,
    payload: SubscriptionPlanUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    plans = {plan.key: plan for plan in ensure_subscription_plans(db)}
    plan = plans.get(plan_key)
    if plan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription plan not found")
    if payload.name is not None:
        plan.name = payload.name.strip()
    plan.amount_php = payload.amount_php
    plan.max_categories = payload.max_categories
    plan.is_active = payload.is_active
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan

FEATURED_PLAN_DEFAULTS = [
    {"key": "monthly", "name": "Monthly featured listing", "interval": "monthly", "amount_php": 0},
]


def ensure_featured_plans(db: Session) -> list[FeaturedPlan]:
    from app.models import BillingInterval
    existing = {plan.key: plan for plan in db.scalars(select(FeaturedPlan)).all()}
    changed = False
    for item in FEATURED_PLAN_DEFAULTS:
        plan = existing.get(item["key"])
        if plan is None:
            plan = FeaturedPlan(key=item["key"], name=item["name"], interval=BillingInterval(item["interval"]), amount_php=item["amount_php"], is_active=True)
            db.add(plan)
            existing[item["key"]] = plan
            changed = True
    if changed:
        db.commit()
        for plan in existing.values():
            db.refresh(plan)
    return [existing["monthly"]]


@router.get("/featured-plans", response_model=list[FeaturedPlanOut])
def list_featured_plans(_: User = Depends(get_current_admin), db: Session = Depends(get_db)):
    return ensure_featured_plans(db)


@router.patch("/featured-plans/{plan_key}", response_model=FeaturedPlanOut)
def update_featured_plan(
    plan_key: str,
    payload: FeaturedPlanUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    plans = {plan.key: plan for plan in ensure_featured_plans(db)}
    plan = plans.get(plan_key)
    if plan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Featured plan not found")
    if payload.name is not None:
        plan.name = payload.name.strip()
    plan.amount_php = payload.amount_php
    plan.is_active = payload.is_active
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan

BUSINESS_CSV_HEADERS = [
    "id",
    "name",
    "slug",
    "description",
    "address",
    "address_line2",
    "barangay",
    "postal_code",
    "phone",
    "email",
    "website",
    "logo_url",
    "status",
    "category_id",
    "category_slug",
    "category_name",
    "city_id",
    "city_slug",
    "city_name",
    "parent_id",
    "parent_slug",
    "parent_name",
    "hours",
    "promo_headline",
    "promo_details",
    "created_at",
    "updated_at",
]
BUSINESS_CSV_TEXT_FIELDS = (
    "description",
    "address",
    "address_line2",
    "barangay",
    "postal_code",
    "phone",
    "email",
    "website",
    "logo_url",
    "hours",
    "promo_headline",
    "promo_details",
)
MAX_BUSINESS_CSV_BYTES = 5 * 1024 * 1024
MAX_BUSINESS_CSV_ROWS = 2000
_CSV_FORMULA_PREFIXES = ("=", "+", "-", "@")


def _csv_safe(value: object) -> str:
    text = "" if value is None else str(value)
    if text.startswith(_CSV_FORMULA_PREFIXES):
        return f"'{text}"
    return text


def _csv_datetime(value) -> str:
    return value.isoformat() if value is not None else ""


def _csv_optional(value: str | None) -> str | None:
    return value if value else None


def _normalize_csv_row(row: dict) -> dict[str, str]:
    normalized: dict[str, str] = {}
    for key, value in row.items():
        if not key:
            continue
        text = value if isinstance(value, str) else "" if value is None else str(value)
        normalized[key.strip().lower()] = text.strip()
    return normalized


def _parse_csv_int(raw: str | None, label: str) -> tuple[int | None, str | None]:
    if not raw:
        return None, None
    try:
        value = int(raw)
    except ValueError:
        return None, f"Invalid {label}: {raw}"
    if value < 1:
        return None, f"Invalid {label}: {raw}"
    return value, None


def _parse_csv_status(raw: str | None) -> tuple[BusinessStatus | None, str | None]:
    if not raw:
        return None, None
    try:
        return BusinessStatus(raw.strip().lower()), None
    except ValueError:
        return None, f"Invalid status: {raw}"


def _validation_error(exc: ValidationError) -> str:
    messages = []
    for error in exc.errors():
        location = ".".join(str(part) for part in error.get("loc", ()))
        message = str(error.get("msg", "Invalid value"))
        messages.append(f"{location}: {message}" if location else message)
    return "; ".join(messages) or "Invalid value"


def _resolve_csv_reference(db: Session, model, values: dict[str, str], prefix: str, label: str):
    reference_id, error = _parse_csv_int(values.get(f"{prefix}_id"), f"{label} ID")
    if error:
        return None, error
    if reference_id is not None:
        if db.get(model, reference_id) is None:
            return None, f"Invalid {label} ID: {reference_id}"
        return reference_id, None

    slug = values.get(f"{prefix}_slug")
    if slug:
        candidate = slugify(slug)
        resolved_id = db.scalar(select(model.id).where(model.slug == candidate))
        if resolved_id is None:
            return None, f"Invalid {label} slug: {slug}"
        return resolved_id, None

    name = values.get(f"{prefix}_name")
    if name:
        resolved_id = db.scalar(
            select(model.id).where(func.lower(model.name) == name.lower())
        )
        if resolved_id is None:
            return None, f"Invalid {label} name: {name}"
        return resolved_id, None

    return None, None


def _business_csv_content(db: Session, city_id: int | None = None) -> tuple[bytes, str]:
    stmt = business_query()
    filename = "businesses.csv"
    if city_id is not None:
        city = db.get(City, city_id)
        if city is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found")
        stmt = stmt.where(Business.city_id == city_id)
        filename = f"businesses-{city.slug}.csv"
        stmt = stmt.order_by(Business.name, Business.id)
    else:
        stmt = stmt.outerjoin(Business.city).order_by(City.name, Business.name, Business.id)
    rows = db.execute(stmt).unique().all()
    parent_slugs = dict(db.execute(select(Business.id, Business.slug)).all())
    parent_names = dict(db.execute(select(Business.id, Business.name)).all())
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=BUSINESS_CSV_HEADERS)
    writer.writeheader()
    for business, _average_rating, _review_count in rows:
        writer.writerow(
            {
                "id": business.id,
                "name": _csv_safe(business.name),
                "slug": _csv_safe(business.slug),
                "description": _csv_safe(business.description),
                "address": _csv_safe(business.address),
                "address_line2": _csv_safe(business.address_line2),
                "barangay": _csv_safe(business.barangay),
                "postal_code": _csv_safe(business.postal_code),
                "phone": _csv_safe(business.phone),
                "email": _csv_safe(business.email),
                "website": _csv_safe(business.website),
                "logo_url": _csv_safe(business.logo_url),
                "status": getattr(business.status, "value", str(business.status)),
                "category_id": business.category_id,
                "category_slug": _csv_safe(business.category.slug),
                "category_name": _csv_safe(business.category.name),
                "city_id": business.city_id,
                "city_slug": _csv_safe(business.city.slug),
                "city_name": _csv_safe(business.city.name),
                "parent_id": business.parent_id or "",
                "parent_slug": _csv_safe(parent_slugs.get(business.parent_id)),
                "parent_name": _csv_safe(parent_names.get(business.parent_id)),
                "hours": _csv_safe(business.hours),
                "promo_headline": _csv_safe(business.promo_headline),
                "promo_details": _csv_safe(business.promo_details),
                "created_at": _csv_datetime(business.created_at),
                "updated_at": _csv_datetime(business.updated_at),
            }
        )
    return output.getvalue().encode("utf-8-sig"), filename


def _load_manual_payment(db: Session, payment_id: int) -> ManualPayment:
    payment = db.scalar(
        select(ManualPayment)
        .options(
            joinedload(ManualPayment.business),
            joinedload(ManualPayment.user),
        )
        .where(ManualPayment.id == payment_id)
    )
    if payment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Manual payment request not found",
        )
    return payment


def _featured_request_query():
    return select(FeaturedRequest).options(
        joinedload(FeaturedRequest.business).joinedload(Business.category),
        joinedload(FeaturedRequest.business).joinedload(Business.city),
        joinedload(FeaturedRequest.user),
        joinedload(FeaturedRequest.reviewed_by),
    )


def _load_featured_request(db: Session, request_id: int) -> FeaturedRequest:
    featured_request = db.scalar(
        _featured_request_query().where(FeaturedRequest.id == request_id)
    )
    if featured_request is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Featured listing request not found",
        )
    return featured_request


def _business_out(db: Session, business_id: int) -> BusinessOut:
    row = db.execute(business_query().where(Business.id == business_id)).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Business not found",
        )
    return serialize_business(row[0], row[1], row[2])


def _verification_out(db: Session, record: BusinessVerification) -> BusinessVerificationOut:
    result = BusinessVerificationOut.model_validate(record)
    business = db.get(Business, record.business_id)
    if business is not None:
        result.business = BusinessBrief(
            id=business.id,
            name=business.name,
            slug=business.slug,
        )
    return result


def _apply_business_verification(
    db: Session,
    business: Business,
    status: BusinessVerificationStatus,
    reviewer: User,
    notes: str | None = None,
) -> None:
    business.verification_status = status
    business.verification_notes = notes or business.verification_notes
    business.verified_by_id = reviewer.id if status == BusinessVerificationStatus.verified else None
    business.verified_at = utcnow() if status == BusinessVerificationStatus.verified else None
    db.add(business)


def _city_post_query():
    return select(CityPost).options(
        joinedload(CityPost.city),
        joinedload(CityPost.blog_category),
        joinedload(CityPost.author),
        joinedload(CityPost.reviewed_by),
    )


def _load_city_post(db: Session, post_id: int) -> CityPostOut:
    post = db.scalar(_city_post_query().where(CityPost.id == post_id))
    if post is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    return post


def _contributor_query():
    return select(BlogContributorProfile).options(
        joinedload(BlogContributorProfile.user),
        joinedload(BlogContributorProfile.reviewed_by),
        selectinload(BlogContributorProfile.cities),
    )


def _load_contributor(db: Session, profile_id: int) -> BlogContributorOut:
    profile = db.scalar(_contributor_query().where(BlogContributorProfile.id == profile_id))
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contributor application not found",
        )
    return profile


def _resolve_contributor_cities(db: Session, city_ids: list[int]) -> list[City]:
    ids = list(dict.fromkeys(city_ids))
    if not ids:
        return []
    cities = db.scalars(select(City).where(City.id.in_(ids))).all()
    if len(cities) != len(ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="One or more selected cities are invalid",
        )
    return cities


def _aware(value):
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _validate_city_post_dates(
    post_type: CityPostType,
    starts_at,
    ends_at,
) -> tuple:
    if post_type != CityPostType.event:
        return None, None
    starts_at = _aware(starts_at)
    ends_at = _aware(ends_at)
    if starts_at is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event posts require a start date and time",
        )
    if ends_at is not None and ends_at < starts_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event end time cannot be before the start time",
        )
    return starts_at, ends_at


def _load_claim(db: Session, claim_id: int) -> Claim:
    claim = db.scalar(
        select(Claim)
        .options(joinedload(Claim.user), joinedload(Claim.business))
        .where(Claim.id == claim_id)
    )
    if claim is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Claim not found")
    return claim


@router.get("/stats", response_model=AdminStats)
def get_stats(
    _: User = Depends(get_current_moderator),
    db: Session = Depends(get_db),
):
    return AdminStats(
        users=db.scalar(select(func.count(User.id))) or 0,
        businesses=db.scalar(select(func.count(Business.id))) or 0,
        pending_businesses=db.scalar(
            select(func.count(Business.id)).where(Business.status == BusinessStatus.pending)
        )
        or 0,
        claims=db.scalar(select(func.count(Claim.id))) or 0,
        pending_claims=db.scalar(
            select(func.count(Claim.id)).where(Claim.status == ClaimStatus.pending)
        )
        or 0,
        pending_manual_payments=db.scalar(
            select(func.count(ManualPayment.id)).where(
                ManualPayment.status == PaymentStatus.pending
            )
        )
        or 0,
        pending_featured_requests=db.scalar(
            select(func.count(FeaturedRequest.id)).where(
                FeaturedRequest.status == FeaturedRequestStatus.pending
            )
        )
        or 0,
        pending_contributors=db.scalar(
            select(func.count(BlogContributorProfile.id)).where(
                BlogContributorProfile.status == BlogContributorStatus.pending
            )
        )
        or 0,
        pending_city_posts=db.scalar(
            select(func.count(CityPost.id)).where(
                CityPost.review_status == CityPostReviewStatus.pending
            )
        )
        or 0,
        reviews=db.scalar(select(func.count(Review.id))) or 0,
        categories=db.scalar(select(func.count(Category.id))) or 0,
        cities=db.scalar(select(func.count(City.id))) or 0,
    )


@router.get("/businesses", response_model=BusinessList)
def list_all_businesses(
    status_filter: BusinessStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=120),
    category_id: int | None = Query(default=None, ge=1),
    city_id: int | None = Query(default=None, ge=1),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(get_current_moderator),
    db: Session = Depends(get_db),
):
    filters = []
    if status_filter is not None:
        filters.append(Business.status == status_filter)
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append(
            or_(
                Business.name.ilike(term),
                Business.address.ilike(term),
                Business.address_line2.ilike(term),
                Business.barangay.ilike(term),
                Business.postal_code.ilike(term),
            )
        )
    if category_id is not None:
        filters.append(Business.category_id == category_id)
    if city_id is not None:
        filters.append(Business.city_id == city_id)

    stmt = business_query().where(*filters).order_by(Business.created_at.desc())
    return paginate_businesses(db, stmt, filters, page, page_size)


@router.get("/businesses/export")
def export_businesses_csv(
    city_id: int | None = Query(default=None, ge=1),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    content, filename = _business_csv_content(db, city_id=city_id)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/businesses/csv-template")
def business_csv_template(_: User = Depends(get_current_admin)):
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=BUSINESS_CSV_HEADERS)
    writer.writeheader()
    return Response(
        content=output.getvalue().encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="businesses-template.csv"'
        },
    )


@router.post("/businesses/import", response_model=BusinessCsvImportOut)
async def import_businesses_csv(
    file: UploadFile = File(...),
    city_id: int | None = Query(default=None, ge=1),
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    raw = await file.read(MAX_BUSINESS_CSV_BYTES + 1)
    if len(raw) > MAX_BUSINESS_CSV_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"CSV file must be {MAX_BUSINESS_CSV_BYTES // 1024 // 1024} MB or smaller",
        )
    if not raw.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV file is empty",
        )
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV file must be UTF-8 encoded",
        )

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV file must include a header row",
        )
    present = {name.strip().lower() for name in reader.fieldnames if name}
    selected_city: City | None = None
    if city_id is not None:
        selected_city = db.get(City, city_id)
        if selected_city is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found")
    records: list[tuple[int, dict[str, str]]] = []
    for row_number, row in enumerate(reader, start=2):
        values = _normalize_csv_row(row)
        if any(values.values()):
            records.append((row_number, values))
    if not records:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CSV file has no data rows",
        )
    if len(records) > MAX_BUSINESS_CSV_ROWS:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"CSV file may contain at most {MAX_BUSINESS_CSV_ROWS} listings",
        )

    category_headers = {"category_id", "category_slug", "category_name"}
    city_headers = {"city_id", "city_slug", "city_name"}
    parent_headers = {"parent_id", "parent_slug", "parent_name"}
    used_slugs = set(db.scalars(select(Business.slug)).all())
    planned_slugs: set[str] = set()
    errors: list[str] = []
    actions: list[tuple[Business | None, BusinessCreate | BusinessUpdate, str | None, BusinessStatus | None, bool]] = []

    for row_number, values in records:
        row_errors: list[str] = []
        business_id, error = _parse_csv_int(values.get("id"), "Business ID")
        if error:
            row_errors.append(error)

        business: Business | None = None
        if business_id is not None:
            business = db.get(Business, business_id)
            if business is None:
                row_errors.append(f"Business ID {business_id} was not found")
        elif values.get("slug"):
            candidate_slug = slugify(values["slug"])
            business = db.scalar(select(Business).where(Business.slug == candidate_slug))

        name = values.get("name")
        if business is None and not name:
            row_errors.append("Name is required")

        category_id, error = _resolve_csv_reference(
            db, Category, values, "category", "category"
        )
        if error:
            row_errors.append(error)
        elif category_id is None and (business is None or category_headers & present):
            row_errors.append("Category is required")

        row_city_id, error = _resolve_csv_reference(db, City, values, "city", "city")
        if error:
            row_errors.append(error)
        elif (
            row_city_id is not None
            and selected_city is not None
            and row_city_id != selected_city.id
        ):
            row_errors.append(
                f"City does not match selected city: {selected_city.name}"
            )
        city_id = selected_city.id if selected_city is not None else row_city_id
        if city_id is None and (business is None or city_headers & present or selected_city is not None):
            row_errors.append("City is required")

        parent_id, error = _resolve_csv_reference(
            db, Business, values, "parent", "parent"
        )
        if error:
            row_errors.append(error)
        elif not parent_headers & present and business is not None:
            parent_id = business.parent_id
        parent_error = validate_business_parent(
            db, business.id if business is not None else None, parent_id
        )
        if parent_error:
            row_errors.append(parent_error)

        desired_status: BusinessStatus | None = None
        if "status" in present:
            desired_status, error = _parse_csv_status(values.get("status"))
            if error:
                row_errors.append(error)

        desired_slug: str | None = None
        if "slug" in present and values.get("slug"):
            candidate_slug = slugify(values["slug"])
            if candidate_slug in used_slugs and (
                business is None or candidate_slug != business.slug
            ):
                row_errors.append(f"Slug already in use: {candidate_slug}")
            elif candidate_slug in planned_slugs and (
                business is None or candidate_slug != business.slug
            ):
                row_errors.append(f"Duplicate slug in CSV: {candidate_slug}")
            else:
                desired_slug = candidate_slug
        elif business is None:
            base_slug = slugify(name or "business")
            candidate_slug = base_slug
            counter = 2
            while candidate_slug in used_slugs or candidate_slug in planned_slugs:
                candidate_slug = f"{base_slug}-{counter}"
                counter += 1
            desired_slug = candidate_slug
        if desired_slug:
            planned_slugs.add(desired_slug)

        is_create = business is None
        fields: dict[str, object] = {}
        if is_create:
            fields.update(
                {
                    "name": name,
                    "category_id": category_id,
                    "city_id": city_id,
                    "parent_id": parent_id,
                }
            )
            for field in BUSINESS_CSV_TEXT_FIELDS:
                if field in present:
                    fields[field] = _csv_optional(values.get(field))
        else:
            if "name" in present and name:
                fields["name"] = name
            for field in BUSINESS_CSV_TEXT_FIELDS:
                if field in present:
                    fields[field] = _csv_optional(values.get(field))
            if category_headers & present:
                fields["category_id"] = category_id
            if (city_headers & present) or selected_city is not None:
                fields["city_id"] = city_id
            if parent_headers & present:
                fields["parent_id"] = parent_id

        payload: BusinessCreate | BusinessUpdate | None = None
        try:
            payload = BusinessCreate(**fields) if is_create else BusinessUpdate(**fields)
        except ValidationError as exc:
            row_errors.append(_validation_error(exc))

        if row_errors:
            errors.extend(f"Row {row_number}: {message}" for message in row_errors)
            continue
        assert payload is not None
        actions.append((business, payload, desired_slug, desired_status, is_create))

    if errors:
        return BusinessCsvImportOut(
            rows=len(records),
            created=0,
            updated=0,
            errors=errors,
        )

    created = 0
    updated = 0
    try:
        for business, payload, desired_slug, desired_status, is_create in actions:
            payload_data = payload.model_dump(exclude_unset=not is_create)
            payload_data.pop("category_ids", None)
            if is_create:
                business = Business(
                    **payload_data,
                    owner_id=None,
                    created_by_id=admin.id,
                    status=desired_status or BusinessStatus.approved,
                )
                created += 1
            else:
                assert business is not None
                for field, value in payload_data.items():
                    setattr(business, field, value)
                updated += 1
            if desired_slug:
                business.slug = desired_slug
            if desired_status is not None:
                business.status = desired_status
            if business.status == BusinessStatus.approved:
                business.rejection_reason = None
            db.add(business)
            db.flush()
        db.commit()
    except Exception:
        db.rollback()
        raise

    return BusinessCsvImportOut(
        rows=len(records),
        created=created,
        updated=updated,
    )


@router.post("/businesses", response_model=BusinessOut, status_code=status.HTTP_201_CREATED)
def create_unclaimed_business(
    payload: BusinessCreate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if db.get(Category, payload.category_id) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid category_id")
    if db.get(City, payload.city_id) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid city_id")
    parent_error = validate_business_parent(db, None, payload.parent_id)
    if parent_error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=parent_error)

    business = Business(
        name=payload.name.strip(),
        slug=unique_slug(db, Business, payload.name),
        description=payload.description,
        address=payload.address,
        address_line2=payload.address_line2,
        barangay=payload.barangay,
        postal_code=payload.postal_code,
        phone=payload.phone,
        email=str(payload.email).lower() if payload.email else None,
        website=payload.website,
        logo_url=payload.logo_url,
        category_id=payload.category_id,
        city_id=payload.city_id,
        parent_id=payload.parent_id,
        hours=payload.hours,
        promo_headline=payload.promo_headline,
        promo_details=payload.promo_details,
        owner_id=None,
        created_by_id=admin.id,
        status=BusinessStatus.approved,
    )
    db.add(business)
    db.commit()
    row = db.execute(business_query().where(Business.id == business.id)).first()
    return serialize_business(row[0], row[1], row[2])


@router.post("/businesses/{business_id}/approve", response_model=BusinessOut)
def approve_business(
    business_id: int,
    _: User = Depends(get_current_moderator),
    db: Session = Depends(get_db),
):
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")

    business.status = BusinessStatus.approved
    business.rejection_reason = None
    if business.owner_id is None:
        business.owner_id = business.created_by_id
    if business.owner_id is not None:
        owner = db.get(User, business.owner_id)
        if owner is not None and not has_role(owner, UserRole.owner):
            set_roles(db, owner, effective_roles(owner) | {UserRole.owner})

    db.add(business)
    db.commit()
    row = db.execute(business_query().where(Business.id == business.id)).first()
    return serialize_business(row[0], row[1], row[2])


@router.post("/businesses/{business_id}/reject", response_model=BusinessOut)
def reject_business(
    business_id: int,
    payload: BusinessReject,
    _: User = Depends(get_current_moderator),
    db: Session = Depends(get_db),
):
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")
    business.status = BusinessStatus.rejected
    business.rejection_reason = payload.reason
    db.add(business)
    db.commit()
    row = db.execute(business_query().where(Business.id == business.id)).first()
    return serialize_business(row[0], row[1], row[2])


@router.post(
    "/businesses/{business_id}/subscription/approve",
    response_model=BusinessOut,
)
def approve_subscription(
    business_id: int,
    payload: SubscriptionApprove,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")
    if business.status != BusinessStatus.approved:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only approved listings can receive subscription approval",
        )

    paid_until = payload.paid_until or (utcnow() + timedelta(days=30))
    if paid_until.tzinfo is None:
        paid_until = paid_until.replace(tzinfo=timezone.utc)
    else:
        paid_until = paid_until.astimezone(timezone.utc)
    if paid_until <= utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="paid_until must be in the future",
        )

    reviewed_at = utcnow()
    business.article_access_override = ArticleAccessOverride.approved
    business.article_access_notes = payload.admin_notes
    business.manual_paid_until = paid_until

    pending = db.scalars(
        select(ManualPayment)
        .where(
            ManualPayment.business_id == business.id,
            ManualPayment.status == PaymentStatus.pending,
        )
        .order_by(ManualPayment.created_at.desc())
    ).all()
    for index, payment in enumerate(pending):
        if index == 0:
            payment.status = PaymentStatus.approved
            payment.paid_until = paid_until
            payment.admin_notes = payload.admin_notes
        else:
            payment.status = PaymentStatus.rejected
            payment.admin_notes = "Another payment request was approved for this listing"
        payment.reviewed_by_id = admin.id
        payment.reviewed_at = reviewed_at
        db.add(payment)

    db.add(business)
    db.commit()
    return _business_out(db, business.id)


@router.post(
    "/businesses/{business_id}/subscription/disapprove",
    response_model=BusinessOut,
)
def disapprove_subscription(
    business_id: int,
    payload: SubscriptionDisapprove,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")

    reviewed_at = utcnow()
    business.article_access_override = ArticleAccessOverride.rejected
    business.article_access_notes = payload.admin_notes
    business.manual_paid_until = None

    pending = db.scalars(
        select(ManualPayment).where(
            ManualPayment.business_id == business.id,
            ManualPayment.status == PaymentStatus.pending,
        )
    ).all()
    for payment in pending:
        payment.status = PaymentStatus.rejected
        payment.admin_notes = payload.admin_notes or "Subscription disapproved by an admin"
        payment.reviewed_by_id = admin.id
        payment.reviewed_at = reviewed_at
        db.add(payment)

    db.add(business)
    db.commit()
    return _business_out(db, business.id)


@router.post(
    "/businesses/{business_id}/subscription/reset",
    response_model=BusinessOut,
)
def reset_subscription(
    business_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")
    business.article_access_override = None
    business.article_access_notes = None
    db.add(business)
    db.commit()
    return _business_out(db, business.id)


@router.get("/manual-payments", response_model=list[ManualPaymentOut])
def list_manual_payments(
    status_filter: PaymentStatus | None = Query(default=None, alias="status"),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ManualPayment)
        .options(
            joinedload(ManualPayment.business),
            joinedload(ManualPayment.user),
        )
        .order_by(ManualPayment.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(ManualPayment.status == status_filter)
    return db.scalars(stmt).unique().all()


@router.get("/accounting/subscribers", response_model=AccountingSummaryOut)
def accounting_subscribers(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=120),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    payments = (
        db.scalars(
            select(ManualPayment)
            .options(joinedload(ManualPayment.business).joinedload(Business.owner), joinedload(ManualPayment.user))
            .order_by(ManualPayment.created_at.desc())
        )
        .unique()
        .all()
    )
    featured = (
        db.scalars(
            select(FeaturedRequest)
            .options(joinedload(FeaturedRequest.business).joinedload(Business.owner), joinedload(FeaturedRequest.user))
            .order_by(FeaturedRequest.created_at.desc())
        )
        .unique()
        .all()
    )

    invoices: list[AccountingInvoiceOut] = []
    subscriber_ids: set[int] = set()
    active_subscriber_ids: set[int] = set()

    def owner_from_business(b: Business):
        o = b.owner
        return (o.id if o else None, o.full_name if o else None, o.email if o else None)

    for p in payments:
        b = p.business
        owner_id, owner_name, owner_email = owner_from_business(b)
        if owner_id:
            subscriber_ids.add(owner_id)
            if b.is_paid:
                active_subscriber_ids.add(owner_id)
        inv = AccountingInvoiceOut(
            id=f"sub-{p.id}",
            kind="article_subscription",
            business_id=b.id,
            business_name=b.name,
            owner_id=owner_id,
            owner_name=owner_name,
            owner_email=owner_email,
            plan_key=p.plan_key,
            amount_php=p.amount_php,
            method=p.method.value,
            status=p.status.value,
            reference=p.reference,
            notes=p.notes,
            admin_notes=p.admin_notes,
            created_at=p.created_at,
            reviewed_at=p.reviewed_at,
            paid_until=p.paid_until,
        )
        invoices.append(inv)

    for r in featured:
        b = r.business
        owner_id, owner_name, owner_email = owner_from_business(b)
        if owner_id:
            subscriber_ids.add(owner_id)
            if b.is_paid or b.is_featured:
                active_subscriber_ids.add(owner_id)
        inv = AccountingInvoiceOut(
            id=f"feat-{r.id}",
            kind="featured_placement",
            business_id=b.id,
            business_name=b.name,
            owner_id=owner_id,
            owner_name=owner_name,
            owner_email=owner_email,
            plan_key=r.plan_key,
            amount_php=r.amount_php,
            method=r.payment_method.value,
            status=r.payment_status.value,
            reference=r.payment_reference,
            notes=r.payment_notes,
            admin_notes=r.admin_notes,
            created_at=r.created_at,
            reviewed_at=r.reviewed_at,
            paid_until=r.featured_until,
        )
        invoices.append(inv)

    invoices.sort(key=lambda x: x.created_at, reverse=True)

    if status_filter and status_filter != "all":
        invoices = [i for i in invoices if i.status == status_filter]
    if search and search.strip():
        t = search.strip().lower()
        invoices = [i for i in invoices if t in (i.business_name or "").lower() or t in (i.owner_name or "").lower() or t in (i.owner_email or "").lower() or t in (i.reference or "").lower() or t in i.id.lower()]

    total_collected = sum(i.amount_php or 0 for i in invoices if i.status == "approved")
    approved = sum(1 for i in invoices if i.status == "approved")
    pending = sum(1 for i in invoices if i.status == "pending")

    return AccountingSummaryOut(
        subscribers=len(subscriber_ids),
        active_subscriptions=len(active_subscriber_ids),
        pending_invoices=pending,
        approved_invoices=approved,
        total_collected_php=total_collected,
        invoices=invoices,
    )


@router.post(
    "/manual-payments/{payment_id}/approve",
    response_model=ManualPaymentOut,
)
def approve_manual_payment(
    payment_id: int,
    payload: ManualPaymentDecision,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    payment = _load_manual_payment(db, payment_id)
    if payment.status != PaymentStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This payment request has already been reviewed",
        )
    business = payment.business
    if business.status != BusinessStatus.approved:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only approved listings can receive payment approval",
        )
    if business.subscription_status in {"active", "trialing"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This listing already has an active Stripe subscription",
        )

    plan = next((p for p in ensure_subscription_plans(db) if p.key == payment.plan_key), None)
    default_days = 365 if (plan and plan.interval == BillingInterval.yearly) or payment.plan_key == "yearly" else 30
    paid_until = payload.paid_until or (utcnow() + timedelta(days=default_days))
    if paid_until.tzinfo is None:
        paid_until = paid_until.replace(tzinfo=timezone.utc)
    else:
        paid_until = paid_until.astimezone(timezone.utc)
    if paid_until <= utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="paid_until must be in the future",
        )

    reviewed_at = utcnow()
    payment.status = PaymentStatus.approved
    payment.admin_notes = payload.admin_notes
    payment.reviewed_by_id = admin.id
    payment.reviewed_at = reviewed_at
    payment.paid_until = paid_until
    business.manual_paid_until = paid_until
    business.subscription_plan_key = payment.plan_key or "basic"
    business.article_access_override = ArticleAccessOverride.approved
    business.article_access_notes = payload.admin_notes

    other_pending = db.scalars(
        select(ManualPayment).where(
            ManualPayment.business_id == business.id,
            ManualPayment.status == PaymentStatus.pending,
            ManualPayment.id != payment.id,
        )
    ).all()
    for other in other_pending:
        other.status = PaymentStatus.rejected
        other.admin_notes = "Another payment request was approved for this listing"
        other.reviewed_by_id = admin.id
        other.reviewed_at = reviewed_at
        db.add(other)

    db.add(payment)
    db.add(business)
    db.commit()
    return _load_manual_payment(db, payment.id)


@router.post(
    "/manual-payments/{payment_id}/reject",
    response_model=ManualPaymentOut,
)
def reject_manual_payment(
    payment_id: int,
    payload: ManualPaymentReject,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    payment = _load_manual_payment(db, payment_id)
    if payment.status != PaymentStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This payment request has already been reviewed",
        )
    payment.status = PaymentStatus.rejected
    payment.admin_notes = payload.admin_notes
    payment.reviewed_by_id = admin.id
    payment.reviewed_at = utcnow()
    db.add(payment)
    db.commit()
    return _load_manual_payment(db, payment.id)


@router.get("/featured-requests", response_model=list[FeaturedRequestOut])
def list_featured_requests(
    status_filter: FeaturedRequestStatus | None = Query(default=None, alias="status"),
    payment_status: FeaturedPaymentStatus | None = Query(default=None),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = _featured_request_query().order_by(FeaturedRequest.created_at.desc())
    if status_filter is not None:
        stmt = stmt.where(FeaturedRequest.status == status_filter)
    if payment_status is not None:
        stmt = stmt.where(FeaturedRequest.payment_status == payment_status)
    return db.scalars(stmt).unique().all()


@router.post(
    "/featured-requests/{request_id}/approve",
    response_model=FeaturedRequestOut,
)
def approve_featured_request(
    request_id: int,
    payload: FeaturedRequestDecision,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    featured_request = _load_featured_request(db, request_id)
    if featured_request.status != FeaturedRequestStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This featured listing request has already been reviewed",
        )
    business = featured_request.business
    if business.status != BusinessStatus.approved:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only approved listings can be featured",
        )
    if (
        featured_request.payment_method
        not in {
            FeaturedPaymentMethod.cash,
            FeaturedPaymentMethod.bank_transfer,
            FeaturedPaymentMethod.gcash,
        }
        and featured_request.payment_status != FeaturedPaymentStatus.paid
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The Stripe payment has not been completed",
        )

    default_days = 365 if featured_request.plan_key == "yearly" else 30
    featured_until = payload.featured_until or (utcnow() + timedelta(days=default_days))
    if featured_until.tzinfo is None:
        featured_until = featured_until.replace(tzinfo=timezone.utc)
    else:
        featured_until = featured_until.astimezone(timezone.utc)
    if featured_until <= utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="featured_until must be in the future",
        )

    reviewed_at = utcnow()
    featured_request.status = FeaturedRequestStatus.approved
    featured_request.payment_status = FeaturedPaymentStatus.paid
    featured_request.admin_notes = payload.admin_notes
    featured_request.reviewed_by_id = admin.id
    featured_request.reviewed_at = reviewed_at
    featured_request.featured_until = featured_until
    business.featured_until = featured_until

    other_pending = db.scalars(
        select(FeaturedRequest).where(
            FeaturedRequest.business_id == business.id,
            FeaturedRequest.status == FeaturedRequestStatus.pending,
            FeaturedRequest.id != featured_request.id,
        )
    ).all()
    for other in other_pending:
        other.status = FeaturedRequestStatus.rejected
        other.admin_notes = "Another featured listing request was approved"
        other.reviewed_by_id = admin.id
        other.reviewed_at = reviewed_at
        db.add(other)

    db.add(featured_request)
    db.add(business)
    db.commit()
    return _load_featured_request(db, featured_request.id)


@router.post(
    "/featured-requests/{request_id}/reject",
    response_model=FeaturedRequestOut,
)
def reject_featured_request(
    request_id: int,
    payload: FeaturedRequestReject,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    featured_request = _load_featured_request(db, request_id)
    if featured_request.status != FeaturedRequestStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This featured listing request has already been reviewed",
        )
    featured_request.status = FeaturedRequestStatus.rejected
    if featured_request.payment_status != FeaturedPaymentStatus.paid:
        featured_request.payment_status = FeaturedPaymentStatus.rejected
    featured_request.admin_notes = payload.admin_notes
    featured_request.reviewed_by_id = admin.id
    featured_request.reviewed_at = utcnow()
    db.add(featured_request)
    db.commit()
    return _load_featured_request(db, featured_request.id)


@router.delete(
    "/businesses/{business_id}/featured",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_featured_listing(
    business_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")
    business.featured_until = None
    db.add(business)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/articles", response_model=ArticleList)
def list_all_articles(
    business_id: int | None = Query(default=None),
    city_id: int | None = Query(default=None),
    category_id: int | None = Query(default=None),
    article_type: ArticleType | None = Query(default=None, alias="type"),
    published: bool | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    filters = []
    if business_id is not None:
        filters.append(Article.business_id == business_id)
    if city_id is not None:
        filters.append(Business.city_id == city_id)
    if category_id is not None:
        filters.append(Business.category_id == category_id)
    if article_type is not None:
        filters.append(Article.article_type == article_type)
    if published is not None:
        filters.append(Article.is_published.is_(published))
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append(
            or_(
                Article.title.ilike(term),
                Article.summary.ilike(term),
                Article.body.ilike(term),
                Business.name.ilike(term),
            )
        )

    total = (
        db.scalar(
            select(func.count(Article.id))
            .join(Business, Article.business_id == Business.id)
            .where(*filters)
        )
        or 0
    )
    items = (
        db.scalars(
            select(Article)
            .options(
                joinedload(Article.author),
                joinedload(Article.business).joinedload(Business.category),
                joinedload(Article.business).joinedload(Business.city),
            )
            .join(Business, Article.business_id == Business.id)
            .where(*filters)
            .order_by(Article.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        .unique()
        .all()
    )
    return ArticleList(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=(total + page_size - 1) // page_size if total else 0,
    )


@router.get("/city-posts", response_model=CityPostList)
def list_all_city_posts(
    city_id: int | None = Query(default=None),
    blog_category_id: int | None = Query(default=None),
    post_type: CityPostType | None = Query(default=None, alias="type"),
    published: bool | None = Query(default=None),
    review_status: CityPostReviewStatus | None = Query(default=None),
    search: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    _: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    filters = []
    if city_id is not None:
        filters.append(CityPost.city_id == city_id)
    if blog_category_id is not None:
        filters.append(CityPost.blog_category_id == blog_category_id)
    if post_type is not None:
        filters.append(CityPost.post_type == post_type)
    if published is not None:
        filters.append(CityPost.is_published.is_(published))
    if review_status is not None:
        filters.append(CityPost.review_status == review_status)
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append(or_(CityPost.title.ilike(term), CityPost.body.ilike(term)))

    total = db.scalar(select(func.count(CityPost.id)).where(*filters)) or 0
    items = (
        db.scalars(
            _city_post_query()
            .where(*filters)
            .order_by(CityPost.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        .unique()
        .all()
    )
    return CityPostList(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=(total + page_size - 1) // page_size,
    )


@router.post("/city-posts", response_model=CityPostOut, status_code=status.HTTP_201_CREATED)
def create_city_post(
    payload: CityPostCreate,
    admin: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    if payload.city_id is not None and db.get(City, payload.city_id) is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid city_id")
    if (
        payload.blog_category_id is not None
        and db.get(BlogCategory, payload.blog_category_id) is None
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid blog_category_id",
        )
    parent_error = validate_city_post_parent(db, None, payload.parent_id)
    if parent_error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=parent_error)
    title = payload.title.strip()
    body = sanitize_post_body(payload.body.strip())
    if len(title) < 3:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Title must be at least 3 characters",
        )
    if plain_text_length(body) < 10:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Post body must be at least 10 characters",
        )
    starts_at, ends_at = _validate_city_post_dates(
        payload.post_type, payload.event_starts_at, payload.event_ends_at
    )
    post = CityPost(
        city_id=payload.city_id,
        blog_category_id=payload.blog_category_id,
        parent_id=payload.parent_id,
        author_id=admin.id,
        title=title,
        slug=unique_slug(db, CityPost, title),
        summary=payload.summary.strip() or None if payload.summary else None,
        body=body,
        cover_image_url=payload.cover_image_url,
        source_url=payload.source_url,
        post_type=payload.post_type,
        event_starts_at=starts_at,
        event_ends_at=ends_at,
        is_published=payload.is_published,
        published_at=utcnow(),
        review_status=CityPostReviewStatus.approved,
        reviewed_by_id=admin.id,
        reviewed_at=utcnow(),
    )
    db.add(post)
    db.commit()
    return _load_city_post(db, post.id)


@router.patch("/city-posts/{post_id}", response_model=CityPostOut)
def update_city_post(
    post_id: int,
    payload: CityPostUpdate,
    _: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    post = db.get(CityPost, post_id)
    if post is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")

    data = payload.model_dump(exclude_unset=True)
    if "city_id" in data:
        if data["city_id"] is not None and db.get(City, data["city_id"]) is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid city_id")
    if (
        data.get("blog_category_id") is not None
        and db.get(BlogCategory, data["blog_category_id"]) is None
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid blog_category_id",
        )
    if "parent_id" in data:
        parent_error = validate_city_post_parent(db, post.id, data["parent_id"])
        if parent_error:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=parent_error)
    if "title" in data:
        if data["title"] is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST, detail="title cannot be null"
            )
        title = data["title"].strip()
        if len(title) < 3:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Title must be at least 3 characters",
            )
        if title != post.title:
            data["slug"] = unique_slug(db, CityPost, title, exclude_id=post.id)
        data["title"] = title
    if "summary" in data:
        data["summary"] = data["summary"].strip() or None if data["summary"] else None
    if "body" in data and data["body"] is not None:
        body = sanitize_post_body(data["body"].strip())
        if plain_text_length(body) < 10:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Post body must be at least 10 characters",
            )
        data["body"] = body

    final_type = data.get("post_type", post.post_type)
    starts_at = data.get("event_starts_at", post.event_starts_at)
    ends_at = data.get("event_ends_at", post.event_ends_at)
    starts_at, ends_at = _validate_city_post_dates(final_type, starts_at, ends_at)
    data["event_starts_at"] = starts_at
    data["event_ends_at"] = ends_at

    if data.get("is_published") and not post.is_published:
        data["published_at"] = utcnow()

    for field, value in data.items():
        setattr(post, field, value)
    db.add(post)
    db.commit()
    return _load_city_post(db, post.id)


@router.delete("/city-posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_city_post(
    post_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    post = db.get(CityPost, post_id)
    if post is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    db.delete(post)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/city-posts/{post_id}/approve", response_model=CityPostOut)
def approve_city_post(
    post_id: int,
    payload: CityPostReviewDecision,
    admin: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    post = db.get(CityPost, post_id)
    if post is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    if post.review_status == CityPostReviewStatus.approved and post.is_published:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Post is already approved and published",
        )
    post.review_status = CityPostReviewStatus.approved
    post.is_published = True
    post.review_notes = payload.admin_notes
    post.reviewed_by_id = admin.id
    post.reviewed_at = utcnow()
    post.published_at = utcnow()
    db.add(post)
    db.commit()
    return _load_city_post(db, post.id)


@router.post("/city-posts/{post_id}/reject", response_model=CityPostOut)
def reject_city_post(
    post_id: int,
    payload: CityPostReviewDecision,
    admin: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    post = db.get(CityPost, post_id)
    if post is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Post not found")
    post.review_status = CityPostReviewStatus.rejected
    post.is_published = False
    post.review_notes = payload.admin_notes
    post.reviewed_by_id = admin.id
    post.reviewed_at = utcnow()
    db.add(post)
    db.commit()
    return _load_city_post(db, post.id)


@router.get("/contributors", response_model=list[BlogContributorOut])
def list_contributors(
    status_filter: BlogContributorStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=120),
    _: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    stmt = _contributor_query()
    if status_filter is not None:
        stmt = stmt.where(BlogContributorProfile.status == status_filter)
    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.join(BlogContributorProfile.user).where(
            or_(User.full_name.ilike(term), User.email.ilike(term))
        )
    return db.scalars(stmt.order_by(BlogContributorProfile.created_at.desc())).unique().all()


@router.post(
    "/contributors/{profile_id}/approve",
    response_model=BlogContributorOut,
)
def approve_contributor(
    profile_id: int,
    payload: BlogContributorDecision,
    admin: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    profile = db.get(BlogContributorProfile, profile_id)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contributor application not found",
        )
    city_ids = (
        payload.city_ids
        if payload.city_ids is not None
        else [city.id for city in profile.cities]
    )
    cities = _resolve_contributor_cities(db, city_ids)
    if not cities:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assign at least one city before approving this contributor",
        )
    profile.status = BlogContributorStatus.approved
    profile.admin_notes = payload.admin_notes
    profile.reviewed_by_id = admin.id
    profile.reviewed_at = utcnow()
    profile.cities = cities
    db.add(profile)
    db.commit()
    return _load_contributor(db, profile.id)


@router.patch(
    "/contributors/{profile_id}/cities",
    response_model=BlogContributorOut,
)
def update_contributor_cities(
    profile_id: int,
    payload: BlogContributorCitiesUpdate,
    _: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    profile = db.get(BlogContributorProfile, profile_id)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contributor application not found",
        )
    profile.cities = _resolve_contributor_cities(db, payload.city_ids)
    db.add(profile)
    db.commit()
    return _load_contributor(db, profile.id)


@router.post(
    "/contributors/{profile_id}/reject",
    response_model=BlogContributorOut,
)
def reject_contributor(
    profile_id: int,
    payload: BlogContributorDecision,
    admin: User = Depends(get_current_editor),
    db: Session = Depends(get_db),
):
    profile = db.get(BlogContributorProfile, profile_id)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contributor application not found",
        )
    profile.status = BlogContributorStatus.rejected
    profile.admin_notes = payload.admin_notes
    profile.reviewed_by_id = admin.id
    profile.reviewed_at = utcnow()
    db.add(profile)
    db.commit()
    return _load_contributor(db, profile.id)


@router.get("/reviews", response_model=list[AdminReviewOut])
def list_all_reviews(
    search: str | None = Query(default=None, max_length=120),
    _: User = Depends(get_current_moderator),
    db: Session = Depends(get_db),
):
    stmt = select(Review).options(
        joinedload(Review.user),
        joinedload(Review.business),
    )
    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = (
            stmt.join(Review.user)
            .join(Review.business)
            .where(
                or_(
                    Review.comment.ilike(term),
                    Business.name.ilike(term),
                    User.full_name.ilike(term),
                    User.email.ilike(term),
                )
            )
        )
    return db.scalars(stmt.order_by(Review.created_at.desc())).unique().all()


@router.get("/claims", response_model=list[ClaimOut])
def list_claims(
    status_filter: ClaimStatus | None = Query(default=None, alias="status"),
    business_id: int | None = Query(default=None),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Claim)
        .options(joinedload(Claim.user), joinedload(Claim.business))
        .order_by(Claim.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(Claim.status == status_filter)
    if business_id is not None:
        stmt = stmt.where(Claim.business_id == business_id)
    return db.scalars(stmt).unique().all()


@router.get("/businesses/{business_id}/claims", response_model=list[ClaimOut])
def list_business_claims(
    business_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    business = db.get(Business, business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")
    stmt = (
        select(Claim)
        .options(joinedload(Claim.user), joinedload(Claim.business))
        .where(Claim.business_id == business_id)
        .order_by(Claim.created_at.desc())
    )
    return db.scalars(stmt).unique().all()


@router.post("/claims/{claim_id}/approve", response_model=ClaimOut)
def approve_claim(
    claim_id: int,
    payload: ClaimDecision,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    claim = db.scalar(
        select(Claim)
        .options(joinedload(Claim.user), joinedload(Claim.business))
        .where(Claim.id == claim_id)
    )
    if claim is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Claim not found")
    if claim.status != ClaimStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Claim has already been processed",
        )

    reviewed_at = utcnow()
    claim.business.owner_id = claim.user_id
    if not has_role(claim.user, UserRole.owner):
        set_roles(db, claim.user, effective_roles(claim.user) | {UserRole.owner})
    claim.status = ClaimStatus.approved
    claim.admin_notes = payload.admin_notes
    claim.reviewed_by_id = admin.id
    claim.reviewed_at = reviewed_at

    other_pending = list(db.scalars(select(Claim).where(
            Claim.business_id == claim.business_id,
            Claim.id != claim.id,
            Claim.status == ClaimStatus.pending,
        )))
    db.execute(
        update(Claim)
        .where(
            Claim.business_id == claim.business_id,
            Claim.id != claim.id,
            Claim.status == ClaimStatus.pending,
        )
        .values(
            status=ClaimStatus.rejected,
            admin_notes="Listing was claimed by another user",
            reviewed_by_id=admin.id,
            reviewed_at=reviewed_at,
        )
    )
    db.add(claim)
    db.flush()
    notify_users(
        db,
        [claim.user_id],
        type=NotificationType.claim_status,
        title="Claim approved",
        body=f"Your claim for {claim.business.name} was approved.",
        link=f"/businesses/{claim.business.slug}",
        related_business_id=claim.business_id,
        email=True,
    )
    for other in other_pending:
        notify_users(
            db,
            [other.user_id],
            type=NotificationType.claim_status,
            title="Claim update",
            body=f"Your claim for {claim.business.name} was not approved because the listing was claimed by another user.",
            link=f"/businesses/{claim.business.slug}",
            related_business_id=claim.business_id,
            email=True,
        )
    db.commit()
    return _load_claim(db, claim.id)


@router.post("/claims/{claim_id}/reject", response_model=ClaimOut)
def reject_claim(
    claim_id: int,
    payload: ClaimDecision,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    claim = db.get(Claim, claim_id)
    if claim is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Claim not found")
    if claim.status != ClaimStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Claim has already been processed",
        )
    claim.status = ClaimStatus.rejected
    claim.admin_notes = payload.admin_notes
    claim.reviewed_by_id = admin.id
    claim.reviewed_at = utcnow()
    db.add(claim)
    db.flush()
    notify_users(
        db,
        [claim.user_id],
        type=NotificationType.claim_status,
        title="Claim update",
        body=f"Your claim for {claim.business.name} was not approved." + (f" Note: {payload.admin_notes}" if payload.admin_notes else ""),
        link=f"/businesses/{claim.business.slug}",
        related_business_id=claim.business_id,
        email=True,
    )
    db.commit()
    return _load_claim(db, claim.id)


@router.post("/claims/{claim_id}/revoke", response_model=ClaimOut)
def revoke_claim(
    claim_id: int,
    payload: ClaimDecision,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    claim = db.scalar(
        select(Claim)
        .options(joinedload(Claim.user), joinedload(Claim.business))
        .where(Claim.id == claim_id)
    )
    if claim is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Claim not found")
    if claim.status != ClaimStatus.approved:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only approved claims can be disapproved",
        )

    business = claim.business
    if business.owner_id == claim.user_id:
        business.owner_id = None
        db.add(business)

    claim.status = ClaimStatus.rejected
    claim.admin_notes = payload.admin_notes or claim.admin_notes
    claim.reviewed_by_id = admin.id
    claim.reviewed_at = utcnow()
    db.add(claim)
    db.flush()
    notify_users(
        db,
        [claim.user_id],
        type=NotificationType.claim_status,
        title="Claim disapproved",
        body=f"Your approved claim for {business.name} was disapproved by an admin." + (f" Note: {payload.admin_notes}" if payload.admin_notes else ""),
        link=f"/businesses/{business.slug}",
        related_business_id=business.id,
        email=True,
    )
    db.commit()
    return _load_claim(db, claim.id)


@router.get("/users", response_model=list[UserOut])
def list_users(
    search: str | None = Query(default=None, max_length=120),
    role: UserRole | None = Query(default=None),
    sort: str = Query(default="newest"),
    subscribed: bool = Query(default=False),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = select(User)
    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.email.ilike(term), User.full_name.ilike(term)))
    if role is not None:
        stmt = stmt.where(
            or_(User.role == role, User.role_assignments.any(UserRoleAssignment.role == role))
        )
    if subscribed:
        now = utcnow()
        stmt = stmt.where(
            User.owned_businesses.any(
                or_(
                    Business.subscription_status.in_(["active", "trialing"]),
                    and_(
                        Business.manual_paid_until.is_not(None),
                        Business.manual_paid_until > now,
                        Business.article_access_override != ArticleAccessOverride.rejected,
                    ),
                    and_(
                        Business.article_access_override == ArticleAccessOverride.approved,
                        Business.manual_paid_until.is_not(None),
                        Business.manual_paid_until > now,
                    ),
                )
            )
        )
    if sort == "oldest":
        stmt = stmt.order_by(User.created_at.asc())
    elif sort == "name_asc":
        stmt = stmt.order_by(func.lower(User.full_name).asc(), User.id.asc())
    elif sort == "name_desc":
        stmt = stmt.order_by(func.lower(User.full_name).desc(), User.id.asc())
    elif sort == "email_asc":
        stmt = stmt.order_by(func.lower(User.email).asc(), User.id.asc())
    else:
        stmt = stmt.order_by(User.created_at.desc())
    return db.scalars(stmt).all()


@router.get("/users/{user_id}", response_model=UserOut)
def get_user(
    user_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


@router.get("/users/{user_id}/businesses", response_model=list[BusinessOut])
def list_user_businesses(
    user_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    stmt = business_query().where(Business.owner_id == user_id).order_by(Business.updated_at.desc())
    rows = db.execute(stmt).unique().all()
    return [serialize_business(business, avg, count) for business, avg, count in rows]


@router.get("/users/{user_id}/billing", response_model=AccountBillingOut)
def get_user_billing(
    user_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    # Reuse account billing shape for admin view.
    from app.routers.billing import _manual_payment_query, active_subscription_plans
    plans = active_subscription_plans(db)
    businesses = (
        db.scalars(
            select(Business)
            .options(joinedload(Business.category), joinedload(Business.city))
            .where(Business.owner_id == user.id)
            .order_by(Business.name.asc())
        )
        .unique()
        .all()
    )
    business_ids = [business.id for business in businesses]
    payments_by_business = {}
    featured_by_business = {}
    if business_ids:
        payments = (
            db.scalars(
                _manual_payment_query()
                .where(ManualPayment.business_id.in_(business_ids))
                .order_by(ManualPayment.created_at.desc())
            )
            .unique()
            .all()
        )
        for payment in payments:
            payments_by_business.setdefault(payment.business_id, []).append(payment)
        featured_requests = (
            db.scalars(
                select(FeaturedRequest)
                .options(
                    joinedload(FeaturedRequest.business).joinedload(Business.category),
                    joinedload(FeaturedRequest.business).joinedload(Business.city),
                    joinedload(FeaturedRequest.user),
                )
                .where(FeaturedRequest.business_id.in_(business_ids))
                .order_by(FeaturedRequest.created_at.desc())
            )
            .unique()
            .all()
        )
        for featured_request in featured_requests:
            featured_by_business.setdefault(featured_request.business_id, []).append(featured_request)

    items = []
    for business in businesses:
        business_payments = payments_by_business.get(business.id, [])
        latest_payment = business_payments[0] if business_payments else None
        pending_payment = next((payment for payment in business_payments if payment.status == PaymentStatus.pending), None)
        business_featured = featured_by_business.get(business.id, [])
        latest_featured = business_featured[0] if business_featured else None
        pending_featured = next((request for request in business_featured if request.status == FeaturedRequestStatus.pending), None)
        items.append(
            AccountBillingBusinessOut(
                business=business,
                article=BillingStatusOut(
                    business_id=business.id,
                    is_paid=business.is_paid,
                    subscription_status=business.subscription_status,
                    current_period_end=business.subscription_current_period_end,
                    manual_paid_until=business.manual_paid_until,
                    article_access_override=business.article_access_override,
                    article_access_notes=business.article_access_notes,
                    manual_payment_pending=pending_payment is not None,
                    latest_manual_payment=latest_payment,
                    stripe_enabled=False,
                    plan_name=settings.stripe_plan_name,
                    has_customer=bool(user.stripe_customer_id),
                    plans=plans,
                ),
                featured=FeaturedStatusOut(
                    business_id=business.id,
                    is_featured=business.is_featured,
                    featured_until=business.featured_until,
                    pending_request=pending_featured,
                    latest_request=latest_featured,
                    stripe_enabled=False,
                    plan_name=settings.stripe_featured_plan_name,
                ),
                manual_payments=business_payments,
                featured_requests=business_featured,
            )
        )

    return AccountBillingOut(
        has_stripe_customer=bool(user.stripe_customer_id),
        article_stripe_enabled=False,
        featured_stripe_enabled=False,
        article_plan_name=settings.stripe_plan_name,
        featured_plan_name=settings.stripe_featured_plan_name,
        active_article_subscriptions=sum(1 for item in items if item.article.is_paid),
        active_featured_listings=sum(1 for item in items if item.featured.is_featured),
        pending_payments=sum(1 for p in payments_by_business.values() for item in p if item.status == PaymentStatus.pending)
        + sum(1 for requests in featured_by_business.values() for item in requests if item.status == FeaturedRequestStatus.pending and item.payment_status == FeaturedPaymentStatus.pending),
        plans=plans,
        businesses=items,
    )


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user_profile(
    user_id: int,
    payload: AdminUserUpdate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    changes = payload.model_dump(exclude_unset=True)

    if "full_name" in changes:
        full_name = changes["full_name"]
        if full_name is None or not full_name.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Full name is required",
            )
        user.full_name = full_name.strip()

    if "email" in changes:
        email_value = changes["email"]
        if email_value is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email is required",
            )
        email = str(email_value).strip().lower()
        duplicate = db.scalar(
            select(User.id).where(User.email == email, User.id != user.id)
        )
        if duplicate is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A user with that email already exists",
            )
        if email != user.email and "email_verified" not in changes:
            user.email_verified_at = None
        user.email = email

    if "phone" in changes:
        phone = changes["phone"]
        user.phone = phone.strip() if phone and phone.strip() else None
        user.phone_e164 = normalize_phone_e164(user.phone)

    if "avatar_url" in changes:
        avatar_url = changes["avatar_url"]
        user.avatar_url = (
            avatar_url.strip() if avatar_url and avatar_url.strip() else None
        )

    if "is_active" in changes:
        is_active = changes["is_active"]
        if is_active is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Active status is required",
            )
        if user.id == admin.id and is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own account",
            )
        user.is_active = is_active

    if "email_verified" in changes:
        email_verified = changes["email_verified"]
        if email_verified is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email verification status is required",
            )
        if email_verified:
            user.email_verified_at = user.email_verified_at or utcnow()
        else:
            user.email_verified_at = None

    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own account",
        )
    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/users/{user_id}/role", response_model=UserOut)
def update_user_role(
    user_id: int,
    payload: RoleUpdate,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    requested = (
        payload.roles
        if payload.roles is not None
        else ([payload.role] if payload.role is not None else None)
    )
    if not requested:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one role is required",
        )
    if user.id == admin.id and UserRole.admin not in requested:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admins cannot remove their own admin role",
        )
    try:
        set_roles(db, user, requested)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    db.commit()
    db.refresh(user)
    return user


@router.get("/verifications", response_model=list[BusinessVerificationOut])
def list_business_verifications(
    status_filter: BusinessVerificationStatus | None = Query(default=BusinessVerificationStatus.pending, alias="status"),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(BusinessVerification)
        .options(joinedload(BusinessVerification.business))
        .order_by(BusinessVerification.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(BusinessVerification.status == status_filter)
    records = db.scalars(stmt).unique().all()
    return [_verification_out(db, record) for record in records]


@router.post("/verifications/{verification_id}/approve", response_model=BusinessVerificationOut)
def approve_business_verification(
    verification_id: int,
    payload: BusinessVerificationDecision,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    record = db.get(BusinessVerification, verification_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Verification request not found")
    if record.status != BusinessVerificationStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification request has already been processed",
        )
    business = db.get(Business, record.business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")

    reviewed_at = utcnow()
    record.status = BusinessVerificationStatus.verified
    record.admin_notes = payload.admin_notes
    record.reviewed_by_id = admin.id
    record.reviewed_at = reviewed_at
    _apply_business_verification(
        db,
        business,
        BusinessVerificationStatus.verified,
        admin,
        payload.admin_notes or record.notes,
    )
    db.add(record)
    db.commit()
    return _verification_out(db, record)


@router.post("/verifications/{verification_id}/reject", response_model=BusinessVerificationOut)
def reject_business_verification(
    verification_id: int,
    payload: BusinessVerificationDecision,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    record = db.get(BusinessVerification, verification_id)
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Verification request not found")
    if record.status != BusinessVerificationStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification request has already been processed",
        )
    business = db.get(Business, record.business_id)
    if business is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found")

    reviewed_at = utcnow()
    record.status = BusinessVerificationStatus.rejected
    record.admin_notes = payload.admin_notes
    record.reviewed_by_id = admin.id
    record.reviewed_at = reviewed_at
    _apply_business_verification(
        db,
        business,
        BusinessVerificationStatus.rejected,
        admin,
        payload.admin_notes or record.notes,
    )
    db.add(record)
    db.commit()
    return _verification_out(db, record)
