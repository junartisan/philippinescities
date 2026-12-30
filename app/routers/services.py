from __future__ import annotations

import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import check_profile_confirmation, get_current_active_user, phone_fields_changed
from app.models import User
from app.service_models import (
    Booking,
    BookingStatus,
    FulfillmentMode,
    LocationPSGC,
    NotificationType,
    PricingModel,
    SeekerProfile,
    ServiceCard,
    ServiceCardStatus,
    ServiceCategory,
    ServiceNotification,
    StructuredReview,
    UserVerification,
    VerificationStatus,
)
from app.service_schemas import (
    BookingCreate,
    BookingOut,
    BookingStatusUpdate,
    LocationOut,
    NotificationOut,
    NotificationReadResult,
    NotificationUnreadCount,
    ProviderProfileOut,
    ProviderSummary,
    ReviewCreate,
    ReviewSummary,
    SeekerProfileOut,
    ServiceCardCreate,
    ServiceCardOut,
    ServiceCardUpdate,
    ServiceCategoryOut,
    ServiceSearchResponse,
    StructuredReviewOut,
    UnifiedProfileOut,
    UnifiedProfileUpdate,
    VerificationCreate,
    VerificationOut,
)
from app.service_validation import validate_service_attributes
from app.utils import (
    normalize_additional_phones,
    normalize_ph_mobile_e164,
    unique_slug,
)

router = APIRouter(prefix="/v1", tags=["Service marketplace"])

CARD_LIMIT = 24
FALLBACK_LIMIT = 8

BOOKING_TRANSITIONS: dict[BookingStatus, set[BookingStatus]] = {
    BookingStatus.requested: {BookingStatus.confirmed, BookingStatus.cancelled},
    BookingStatus.confirmed: {BookingStatus.completed, BookingStatus.cancelled},
    BookingStatus.completed: set(),
    BookingStatus.cancelled: set(),
}


def _get_city(db: Session, city_slug: str) -> LocationPSGC:
    city = db.scalar(select(LocationPSGC).where(LocationPSGC.slug == city_slug))
    if city is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found")
    return city


def _get_category(db: Session, category_slug: str) -> ServiceCategory:
    category = db.scalar(
        select(ServiceCategory).where(ServiceCategory.slug == category_slug)
    )
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service category not found"
        )
    return category


def _category_ids(category: ServiceCategory) -> set[int]:
    ids: set[int] = set()
    pending = [category]
    while pending:
        current = pending.pop()
        if current.id in ids:
            continue
        ids.add(current.id)
        pending.extend(current.children)
    return ids


def _card_serves_city(card: ServiceCard, city: LocationPSGC) -> bool:
    provider = card.provider
    return (
        provider.primary_psgc_code == city.psgc_code
        or city.psgc_code in (card.covered_psgc_codes or [])
    )


def _category_out(category: ServiceCategory) -> ServiceCategoryOut:
    return ServiceCategoryOut(
        id=category.id,
        parent_id=category.parent_id,
        pillar_number=category.pillar_number,
        name=category.name,
        slug=category.slug,
        description=category.description,
        icon=category.icon,
        allowed_fulfillment_modes=category.allowed_fulfillment_modes or [],
        attribute_schema=category.attribute_schema or {},
        children=[_category_out(child) for child in category.children],
    )


def _verification_out(verification: UserVerification) -> VerificationOut:
    return VerificationOut.model_validate(verification)


def _verified_badges(db: Session, provider_id: int) -> list[str]:
    return list(
        db.scalars(
            select(UserVerification.type)
            .where(
                UserVerification.user_id == provider_id,
                UserVerification.status == VerificationStatus.verified,
            )
            .order_by(UserVerification.type)
        )
    )


def _provider_summary(db: Session, provider: User) -> ProviderSummary:
    location = (
        db.get(LocationPSGC, provider.primary_psgc_code)
        if provider.primary_psgc_code
        else None
    )
    return ProviderSummary(
        id=provider.id,
        full_name=provider.full_name,
        display_name=provider.display_name,
        avatar_url=provider.avatar_url,
        primary_psgc_code=provider.primary_psgc_code,
        primary_city=location.name if location else None,
        province=location.province if location else None,
        is_provider_active=provider.is_provider_active,
        verified_badges=_verified_badges(db, provider.id),
    )


def _review_summary(db: Session, provider_id: int) -> ReviewSummary:
    row = db.execute(
        select(
            func.count(StructuredReview.id),
            func.avg(StructuredReview.punctuality_score),
            func.avg(StructuredReview.skill_score),
            func.avg(StructuredReview.communication_score),
            func.avg(StructuredReview.value_score),
        )
        .join(Booking, StructuredReview.booking_id == Booking.id)
        .join(ServiceCard, Booking.service_card_id == ServiceCard.id)
        .where(ServiceCard.provider_id == provider_id)
    ).one()
    count = int(row[0] or 0)
    if count == 0:
        return ReviewSummary(
            review_count=0,
            punctuality=None,
            skill=None,
            communication=None,
            value=None,
            overall=None,
        )
    punctuality = round(float(row[1]), 2)
    skill = round(float(row[2]), 2)
    communication = round(float(row[3]), 2)
    value = round(float(row[4]), 2)
    overall = round((punctuality + skill + communication + value) / 4, 2)
    return ReviewSummary(
        review_count=count,
        punctuality=punctuality,
        skill=skill,
        communication=communication,
        value=value,
        overall=overall,
    )


def _card_out(db: Session, card: ServiceCard) -> ServiceCardOut:
    return ServiceCardOut(
        id=card.id,
        provider_id=card.provider_id,
        provider=_provider_summary(db, card.provider),
        category_id=card.category_id,
        category_name=card.category.name,
        category_slug=card.category.slug,
        pillar_number=card.category.pillar_number,
        title=card.title,
        slug=card.slug,
        bio=card.bio,
        fulfillment_modes=card.fulfillment_modes or [],
        covered_psgc_codes=card.covered_psgc_codes or [],
        covered_barangays=card.covered_barangays or [],
        pricing_model=card.pricing_model,
        base_price_php=card.base_price_php,
        price_notes=card.price_notes,
        availability_schedule=card.availability_schedule or {},
        is_available_today=card.is_available_today,
        dynamic_attributes=card.dynamic_attributes or {},
        status=card.status,
        created_at=card.created_at,
        updated_at=card.updated_at,
    )


def _notify(
    db: Session,
    user_id: int,
    *,
    type: NotificationType,
    title: str,
    body: str,
    link: str | None = None,
    related_booking_id: str | None = None,
) -> ServiceNotification:
    notification = ServiceNotification(
        user_id=user_id,
        type=type,
        title=title,
        body=body,
        link=link,
        related_booking_id=related_booking_id,
    )
    db.add(notification)
    return notification


def _booking_out(booking: Booking, viewer_id: int | None = None) -> BookingOut:
    review = booking.review
    return BookingOut(
        id=booking.id,
        seeker_id=booking.seeker_id,
        seeker_name=booking.seeker.full_name,
        provider_id=booking.service_card.provider_id,
        provider_name=booking.service_card.provider.full_name,
        service_card_id=booking.service_card_id,
        service_title=booking.service_card.title,
        category_name=booking.service_card.category.name,
        fulfillment_mode=booking.fulfillment_mode,
        scheduled_at=booking.scheduled_at,
        location_details=booking.location_details or {},
        agreed_price_php=booking.agreed_price_php,
        status=booking.status,
        created_at=booking.created_at,
        updated_at=booking.updated_at,
        review=StructuredReviewOut.model_validate(review) if review else None,
        can_review=(
            viewer_id == booking.seeker_id
            and booking.status == BookingStatus.completed
            and review is None
        ),
    )


def _seeker_profile(db: Session, user: User) -> SeekerProfile:
    profile = db.get(SeekerProfile, user.id)
    if profile is None:
        profile = SeekerProfile(
            user_id=user.id,
            saved_addresses=[],
            household_tags=[],
            category_preferences={},
        )
        db.add(profile)
        db.flush()
    return profile


def _seeker_profile_out(
    db: Session, user: User, profile: SeekerProfile
) -> SeekerProfileOut:
    location = (
        db.get(LocationPSGC, user.primary_psgc_code)
        if user.primary_psgc_code
        else None
    )
    return SeekerProfileOut(
        user_id=user.id,
        display_name=user.display_name,
        phone=user.phone,
        phone_e164=user.phone_e164,
        additional_phones=user.additional_phones or [],
        primary_psgc_code=user.primary_psgc_code,
        primary_city=location.name if location else None,
        province=location.province if location else None,
        region=location.region if location else None,
        address=user.address,
        address_line2=user.address_line2,
        barangay=user.barangay,
        postal_code=user.postal_code,
        google_maps_url=user.google_maps_url,
        landmark_note=user.landmark_note,
        is_provider_active=user.is_provider_active,
        has_password=user.has_usable_password,
        saved_addresses=profile.saved_addresses or [],
        household_tags=profile.household_tags or [],
        category_preferences=profile.category_preferences or {},
    )


def _profile_out(db: Session, user: User) -> UnifiedProfileOut:
    profile = _seeker_profile(db, user)
    verifications = list(
        db.scalars(
            select(UserVerification)
            .where(UserVerification.user_id == user.id)
            .order_by(UserVerification.created_at.desc())
        )
    )
    cards = list(
        db.scalars(
            select(ServiceCard)
            .where(ServiceCard.provider_id == user.id)
            .order_by(ServiceCard.created_at.desc())
        )
    )
    seeker_bookings = list(
        db.scalars(
            select(Booking)
            .where(Booking.seeker_id == user.id)
            .order_by(Booking.created_at.desc())
        )
    )
    provider_bookings = list(
        db.scalars(
            select(Booking)
            .join(ServiceCard, Booking.service_card_id == ServiceCard.id)
            .where(ServiceCard.provider_id == user.id)
            .order_by(Booking.created_at.desc())
        )
    )
    db.commit()
    return UnifiedProfileOut(
        user=_seeker_profile_out(db, user, profile),
        verifications=[_verification_out(item) for item in verifications],
        service_cards=[_card_out(db, card) for card in cards],
        bookings_as_seeker=[_booking_out(item, user.id) for item in seeker_bookings],
        bookings_as_provider=[_booking_out(item, user.id) for item in provider_bookings],
        review_summary=_review_summary(db, user.id),
        response_time_minutes=None,
    )


def _validate_card_payload(
    db: Session,
    category: ServiceCategory,
    modes: list[str],
    covered_codes: list[str] | None,
    attributes: dict[str, Any] | None,
) -> None:
    allowed = set(category.allowed_fulfillment_modes or [])
    unsupported = sorted(set(modes) - allowed)
    if unsupported:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "field": "fulfillment_modes",
                "message": (
                    f"{category.name} does not support: {', '.join(unsupported)}. "
                    f"Choose from: {', '.join(sorted(allowed)) or 'none configured'}."
                ),
            },
        )
    if covered_codes:
        missing = [
            code
            for code in covered_codes
            if db.get(LocationPSGC, code) is None
        ]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={
                    "field": "covered_psgc_codes",
                    "message": f"Unknown PSGC city code(s): {', '.join(missing)}",
                },
            )
    if attributes is not None:
        errors = validate_service_attributes(category.attribute_schema, attributes)
        if errors:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"field": "dynamic_attributes", "errors": errors},
            )


@router.get("/catalog", response_model=list[ServiceCategoryOut])
def service_catalog(db: Session = Depends(get_db)):
    roots = list(
        db.scalars(
            select(ServiceCategory)
            .where(ServiceCategory.parent_id.is_(None))
            .order_by(ServiceCategory.pillar_number, ServiceCategory.name)
        )
    )
    return [_category_out(category) for category in roots]


@router.get("/catalog/categories/{category_slug}", response_model=ServiceCategoryOut)
def service_category(category_slug: str, db: Session = Depends(get_db)):
    return _category_out(_get_category(db, category_slug))


@router.get("/locations/cities", response_model=list[LocationOut])
def list_cities(
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    stmt = select(LocationPSGC)
    if q:
        term = f"%{q.strip()}%"
        stmt = stmt.where(
            LocationPSGC.name.ilike(term)
            | LocationPSGC.province.ilike(term)
            | LocationPSGC.region.ilike(term)
        )
    return list(db.scalars(stmt.order_by(LocationPSGC.name).limit(limit)))


@router.get("/locations/cities/{city_slug}", response_model=LocationOut)
def get_city(city_slug: str, db: Session = Depends(get_db)):
    return LocationOut.model_validate(_get_city(db, city_slug))


@router.get(
    "/cities/{city_slug}/services/{category_slug}",
    response_model=ServiceSearchResponse,
)
def search_services(
    city_slug: str,
    category_slug: str,
    fulfillment_mode: FulfillmentMode | None = Query(default=None),
    db: Session = Depends(get_db),
):
    city = _get_city(db, city_slug)
    category = _get_category(db, category_slug)
    category_ids = _category_ids(category)

    cards = list(
        db.scalars(
            select(ServiceCard)
            .join(ServiceCard.provider)
            .where(
                ServiceCard.status == ServiceCardStatus.active,
                ServiceCard.category_id.in_(category_ids),
                User.is_active.is_(True),
            )
            .order_by(ServiceCard.is_available_today.desc(), ServiceCard.created_at.desc())
        )
    )
    if fulfillment_mode:
        cards = [
            card
            for card in cards
            if fulfillment_mode.value in (card.fulfillment_modes or [])
        ]

    def serves_city(card: ServiceCard) -> bool:
        return _card_serves_city(card, city)

    local_cards = [card for card in cards if serves_city(card)]
    fallback_cards = [card for card in cards if not serves_city(card)]
    fallback_cards.sort(
        key=lambda card: (
            0
            if card.provider.primary_psgc_code
            and db.get(LocationPSGC, card.provider.primary_psgc_code)
            and db.get(LocationPSGC, card.provider.primary_psgc_code).region == city.region
            else 1,
            not card.is_available_today,
            card.title.lower(),
        )
    )

    fallback_reason = None
    if len(local_cards) < 3 and fallback_cards:
        fallback_reason = (
            f"Only {len(local_cards)} local provider(s) found in {city.name}. "
            "Showing nearby and national providers you can message or book remotely."
        )
    elif not local_cards and not fallback_cards:
        fallback_reason = "No providers have published this service yet. Check back soon."

    return ServiceSearchResponse(
        city=LocationOut.model_validate(city),
        category=_category_out(category),
        local_providers=[_card_out(db, card) for card in local_cards[:CARD_LIMIT]],
        fallback_providers=[
            _card_out(db, card) for card in fallback_cards[:FALLBACK_LIMIT]
        ],
        fallback_reason=fallback_reason,
        fulfillment_filter=fulfillment_mode,
    )


@router.get("/service-cards", response_model=list[ServiceCardOut])
def search_service_cards(
    q: str | None = Query(default=None, max_length=120),
    city: str | None = Query(default=None, max_length=180),
    category: str | None = Query(default=None, max_length=180),
    limit: int = Query(default=CARD_LIMIT, ge=1, le=48),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ServiceCard)
        .join(ServiceCard.provider)
        .join(ServiceCard.category)
        .where(
            ServiceCard.status == ServiceCardStatus.active,
            User.is_active.is_(True),
        )
    )

    if category:
        category_row = _get_category(db, category)
        stmt = stmt.where(
            ServiceCard.category_id.in_(_category_ids(category_row))
        )

    tokens = [token for token in (q or "").split() if token][:6]
    for token in tokens:
        pattern = f"%{token}%"
        stmt = stmt.where(
            or_(
                ServiceCard.title.ilike(pattern),
                ServiceCard.bio.ilike(pattern),
                ServiceCategory.name.ilike(pattern),
                User.full_name.ilike(pattern),
                User.display_name.ilike(pattern),
            )
        )

    stmt = stmt.order_by(
        ServiceCard.is_available_today.desc(),
        ServiceCard.created_at.desc(),
    )

    cards = list(db.scalars(stmt))

    if city:
        city_row = _get_city(db, city)
        cards.sort(key=lambda card: 0 if _card_serves_city(card, city_row) else 1)

    return [_card_out(db, card) for card in cards[:limit]]


@router.get("/service-cards/{card_id}", response_model=ServiceCardOut)
def get_service_card(card_id: str, db: Session = Depends(get_db)):
    card = db.get(ServiceCard, card_id)
    if card is None or card.status != ServiceCardStatus.active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service card not found"
        )
    return _card_out(db, card)


@router.get("/providers/{provider_id}", response_model=ProviderProfileOut)
def get_provider_profile(provider_id: int, db: Session = Depends(get_db)):
    provider = db.get(User, provider_id)
    if provider is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")
    cards = list(
        db.scalars(
            select(ServiceCard)
            .where(
                ServiceCard.provider_id == provider_id,
                ServiceCard.status == ServiceCardStatus.active,
            )
            .order_by(ServiceCard.is_available_today.desc(), ServiceCard.created_at.desc())
        )
    )
    if not cards and not provider.is_provider_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Provider not found")
    location = (
        db.get(LocationPSGC, provider.primary_psgc_code)
        if provider.primary_psgc_code
        else None
    )
    verifications = list(
        db.scalars(
            select(UserVerification)
            .where(
                UserVerification.user_id == provider_id,
                UserVerification.status == VerificationStatus.verified,
            )
            .order_by(UserVerification.type)
        )
    )
    return ProviderProfileOut(
        user_id=provider.id,
        full_name=provider.full_name,
        display_name=provider.display_name,
        avatar_url=provider.avatar_url,
        primary_psgc_code=provider.primary_psgc_code,
        primary_city=location.name if location else None,
        province=location.province if location else None,
        barangay=provider.barangay,
        landmark_note=provider.landmark_note,
        is_provider_active=provider.is_provider_active,
        verifications=[_verification_out(item) for item in verifications],
        service_cards=[_card_out(db, card) for card in cards],
        review_summary=_review_summary(db, provider_id),
        response_time_minutes=None,
    )


@router.get("/profile", response_model=UnifiedProfileOut)
def get_profile(
    user: User = Depends(get_current_active_user), db: Session = Depends(get_db)
):
    return _profile_out(db, user)


@router.patch("/profile", response_model=UnifiedProfileOut)
def update_profile(
    payload: UnifiedProfileUpdate,
    confirmation_token: str | None = Header(default=None, alias="X-Profile-Confirmation"),
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    updates = payload.model_dump(exclude_unset=True)
    if phone_fields_changed(user, updates):
        check_profile_confirmation(user, confirmation_token)
    for field in (
        "display_name",
        "address",
        "address_line2",
        "barangay",
        "postal_code",
        "google_maps_url",
        "landmark_note",
    ):
        if field in updates and isinstance(updates[field], str):
            updates[field] = updates[field].strip() or None
    if "primary_psgc_code" in updates and not updates["primary_psgc_code"]:
        updates["primary_psgc_code"] = None
    if "primary_psgc_code" in updates and updates["primary_psgc_code"]:
        if db.get(LocationPSGC, updates["primary_psgc_code"]) is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Unknown PSGC city code",
            )
    for field in (
        "display_name",
        "primary_psgc_code",
        "address",
        "address_line2",
        "barangay",
        "postal_code",
        "google_maps_url",
        "landmark_note",
        "is_provider_active",
    ):
        if field in updates:
            setattr(user, field, updates[field])
    if "phone_e164" in updates:
        normalized = normalize_ph_mobile_e164(updates["phone_e164"])
        if normalized is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Enter a valid 12-digit Philippine mobile number",
            )
        user.phone = normalized
        user.phone_e164 = normalized
    if "phone" in updates:
        user.phone = updates["phone"]
        user.phone_e164 = updates["phone"]

    if "phone" in updates or "phone_e164" in updates or "additional_phones" in updates:
        try:
            user.additional_phones = normalize_additional_phones(
                updates.get("additional_phones", user.additional_phones or []),
                user.phone,
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc

    if user.address:
        if not (user.primary_psgc_code and user.barangay and user.postal_code):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Street address, city, barangay, and postal code are required together",
            )
        if not re.fullmatch(r"\d{4}", user.postal_code):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Enter a valid 4-digit Philippine postal code",
            )

    profile = _seeker_profile(db, user)
    for field in ("saved_addresses", "household_tags", "category_preferences"):
        if field in updates and updates[field] is not None:
            setattr(profile, field, updates[field])
    db.add(user)
    db.add(profile)
    db.commit()
    return _profile_out(db, user)


@router.get("/profile/verifications", response_model=list[VerificationOut])
def list_verifications(
    user: User = Depends(get_current_active_user), db: Session = Depends(get_db)
):
    return [
        _verification_out(item)
        for item in db.scalars(
            select(UserVerification)
            .where(UserVerification.user_id == user.id)
            .order_by(UserVerification.created_at.desc())
        )
    ]


@router.post(
    "/profile/verifications",
    response_model=VerificationOut,
    status_code=status.HTTP_201_CREATED,
)
def submit_verification(
    payload: VerificationCreate,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    existing = db.scalar(
        select(UserVerification).where(
            UserVerification.user_id == user.id,
            UserVerification.type == payload.type,
            UserVerification.status == VerificationStatus.pending,
        )
    )
    if existing is not None:
        return _verification_out(existing)
    verification = UserVerification(
        user_id=user.id,
        type=payload.type,
        credential_number=payload.credential_number,
        document_url=payload.document_url,
    )
    db.add(verification)
    db.commit()
    db.refresh(verification)
    return _verification_out(verification)


@router.get("/profile/service-cards", response_model=list[ServiceCardOut])
def list_my_service_cards(
    user: User = Depends(get_current_active_user), db: Session = Depends(get_db)
):
    cards = list(
        db.scalars(
            select(ServiceCard)
            .where(ServiceCard.provider_id == user.id)
            .order_by(ServiceCard.created_at.desc())
        )
    )
    return [_card_out(db, card) for card in cards]


@router.post(
    "/profile/service-cards",
    response_model=ServiceCardOut,
    status_code=status.HTTP_201_CREATED,
)
def create_service_card(
    payload: ServiceCardCreate,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    category = db.get(ServiceCategory, payload.category_id)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service category not found"
        )
    modes = [mode.value for mode in payload.fulfillment_modes]
    covered_codes = list(payload.covered_psgc_codes)
    if not covered_codes and user.primary_psgc_code:
        covered_codes = [user.primary_psgc_code]
    _validate_card_payload(
        db,
        category,
        modes,
        covered_codes,
        payload.dynamic_attributes,
    )
    card = ServiceCard(
        provider_id=user.id,
        category_id=category.id,
        title=payload.title,
        slug=unique_slug(db, ServiceCard, payload.title),
        bio=payload.bio,
        fulfillment_modes=modes,
        covered_psgc_codes=covered_codes,
        covered_barangays=payload.covered_barangays,
        pricing_model=payload.pricing_model,
        base_price_php=payload.base_price_php,
        price_notes=payload.price_notes,
        availability_schedule=payload.availability_schedule,
        is_available_today=payload.is_available_today,
        dynamic_attributes=payload.dynamic_attributes,
        status=payload.status,
    )
    user.is_provider_active = True
    db.add(card)
    db.add(user)
    db.commit()
    db.refresh(card)
    return _card_out(db, card)


@router.patch("/service-cards/{card_id}", response_model=ServiceCardOut)
def update_service_card(
    card_id: str,
    payload: ServiceCardUpdate,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    card = db.get(ServiceCard, card_id)
    if card is None or card.provider_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service card not found"
        )
    updates = payload.model_dump(exclude_unset=True)
    category = card.category
    if "category_id" in updates and updates["category_id"] is not None:
        updated_category = db.get(ServiceCategory, updates["category_id"])
        if updated_category is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Service category not found",
            )
        category = updated_category
    modes = card.fulfillment_modes or []
    if "fulfillment_modes" in updates and updates["fulfillment_modes"] is not None:
        modes = [
            mode.value if hasattr(mode, "value") else mode
            for mode in updates["fulfillment_modes"]
        ]
    covered_codes = (
        updates["covered_psgc_codes"]
        if "covered_psgc_codes" in updates
        else card.covered_psgc_codes
    )
    attributes = (
        updates["dynamic_attributes"]
        if "dynamic_attributes" in updates
        else card.dynamic_attributes
    )
    _validate_card_payload(db, category, modes, covered_codes, attributes)

    for field in (
        "title",
        "bio",
        "covered_barangays",
        "price_notes",
        "availability_schedule",
        "is_available_today",
    ):
        if field in updates:
            setattr(card, field, updates[field])
    if "category_id" in updates:
        card.category_id = category.id
    if "fulfillment_modes" in updates:
        card.fulfillment_modes = modes
    if "covered_psgc_codes" in updates:
        card.covered_psgc_codes = covered_codes or []
    if "pricing_model" in updates:
        pricing = updates["pricing_model"]
        card.pricing_model = pricing if isinstance(pricing, PricingModel) else PricingModel(pricing)
    if "base_price_php" in updates:
        card.base_price_php = updates["base_price_php"]
    if "dynamic_attributes" in updates:
        card.dynamic_attributes = updates["dynamic_attributes"] or {}
    if "status" in updates:
        new_status = updates["status"]
        card.status = (
            new_status if isinstance(new_status, ServiceCardStatus) else ServiceCardStatus(new_status)
        )
    db.add(card)
    db.commit()
    db.refresh(card)
    return _card_out(db, card)


@router.delete("/service-cards/{card_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_service_card(
    card_id: str,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    card = db.get(ServiceCard, card_id)
    if card is None or card.provider_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service card not found"
        )
    db.delete(card)
    db.commit()


@router.post("/bookings", response_model=BookingOut, status_code=status.HTTP_201_CREATED)
def create_booking(
    payload: BookingCreate,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    card = db.get(ServiceCard, payload.service_card_id)
    if card is None or card.status != ServiceCardStatus.active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service card not found"
        )
    if card.provider_id == user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot book your own service card",
        )
    if payload.fulfillment_mode.value not in (card.fulfillment_modes or []):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="This provider does not offer the selected fulfillment mode",
        )
    booking = Booking(
        seeker_id=user.id,
        service_card_id=card.id,
        fulfillment_mode=payload.fulfillment_mode,
        scheduled_at=payload.scheduled_at,
        location_details=payload.location_details,
        agreed_price_php=(
            payload.agreed_price_php
            if payload.agreed_price_php is not None
            else card.base_price_php
        ),
        status=BookingStatus.requested,
    )
    db.add(booking)
    db.flush()
    when = payload.scheduled_at.strftime("%b %d, %Y at %I:%M %p")
    _notify(
        db,
        card.provider_id,
        type=NotificationType.booking_requested,
        title="New booking request",
        body=(
            f"{user.full_name} requested “{card.title}” for {when}. "
            "Review the request and confirm or decline it."
        ),
        link="/services/account",
        related_booking_id=booking.id,
    )
    _notify(
        db,
        user.id,
        type=NotificationType.booking_status,
        title="Booking request sent",
        body=(
            f"Your request for “{card.title}” on {when} was sent. "
            "You will be notified when the provider responds."
        ),
        link="/services/account",
        related_booking_id=booking.id,
    )
    db.commit()
    db.refresh(booking)
    return _booking_out(booking, user.id)


@router.get("/bookings", response_model=list[BookingOut])
def list_bookings(
    role: Literal["seeker", "provider"] = Query(default="seeker"),
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    if role == "provider":
        bookings = list(
            db.scalars(
                select(Booking)
                .join(ServiceCard, Booking.service_card_id == ServiceCard.id)
                .where(ServiceCard.provider_id == user.id)
                .order_by(Booking.created_at.desc())
            )
        )
    else:
        bookings = list(
            db.scalars(
                select(Booking)
                .where(Booking.seeker_id == user.id)
                .order_by(Booking.created_at.desc())
            )
        )
    return [_booking_out(item, user.id) for item in bookings]


@router.patch("/bookings/{booking_id}/status", response_model=BookingOut)
def update_booking_status(
    booking_id: str,
    payload: BookingStatusUpdate,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    is_provider = booking.service_card.provider_id == user.id
    is_seeker = booking.seeker_id == user.id
    if not is_provider and not is_seeker:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed")
    target = payload.status
    if target not in BOOKING_TRANSITIONS.get(booking.status, set()):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Cannot change a {booking.status.value.lower()} booking "
                f"to {target.value.lower()}"
            ),
        )
    if target != BookingStatus.cancelled and not is_provider:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the provider can confirm or complete a booking",
        )
    booking.status = target
    db.add(booking)
    status_titles = {
        BookingStatus.confirmed: "Booking confirmed",
        BookingStatus.completed: "Booking completed",
        BookingStatus.cancelled: "Booking cancelled",
    }
    recipient_id = (
        booking.seeker_id if is_provider else booking.service_card.provider_id
    )
    _notify(
        db,
        recipient_id,
        type=NotificationType.booking_status,
        title=status_titles.get(target, "Booking updated"),
        body=(
            f"“{booking.service_card.title}” was {target.value.lower()} "
            f"by {user.full_name}."
        ),
        link="/services/account",
        related_booking_id=booking.id,
    )
    db.commit()
    db.refresh(booking)
    return _booking_out(booking, user.id)


@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=100),
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ServiceNotification)
        .where(ServiceNotification.user_id == user.id)
        .order_by(ServiceNotification.created_at.desc())
        .limit(limit)
    )
    if unread_only:
        stmt = stmt.where(ServiceNotification.is_read.is_(False))
    return list(db.scalars(stmt))


@router.get(
    "/notifications/unread-count",
    response_model=NotificationUnreadCount,
)
def notifications_unread_count(
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    count = db.scalar(
        select(func.count(ServiceNotification.id)).where(
            ServiceNotification.user_id == user.id,
            ServiceNotification.is_read.is_(False),
        )
    )
    return NotificationUnreadCount(count=int(count or 0))


@router.post(
    "/notifications/{notification_id}/read",
    response_model=NotificationOut,
)
def mark_notification_read(
    notification_id: str,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    notification = db.get(ServiceNotification, notification_id)
    if notification is None or notification.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found",
        )
    if not notification.is_read:
        notification.is_read = True
        db.add(notification)
        db.commit()
        db.refresh(notification)
    return notification


@router.post("/notifications/read-all", response_model=NotificationReadResult)
def mark_all_notifications_read(
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    result = db.execute(
        update(ServiceNotification)
        .where(
            ServiceNotification.user_id == user.id,
            ServiceNotification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    db.commit()
    return NotificationReadResult(updated=int(result.rowcount or 0))


@router.post(
    "/bookings/{booking_id}/review",
    response_model=StructuredReviewOut,
    status_code=status.HTTP_201_CREATED,
)
def create_review(
    booking_id: str,
    payload: ReviewCreate,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    booking = db.get(Booking, booking_id)
    if booking is None or booking.seeker_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking not found")
    if booking.status != BookingStatus.completed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You can only review completed bookings",
        )
    if booking.review is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This booking already has a review",
        )
    review = StructuredReview(
        booking_id=booking.id,
        punctuality_score=payload.punctuality_score,
        skill_score=payload.skill_score,
        communication_score=payload.communication_score,
        value_score=payload.value_score,
        comment=payload.comment,
        media_urls=payload.media_urls,
    )
    db.add(review)
    db.commit()
    db.refresh(review)
    return StructuredReviewOut.model_validate(review)
