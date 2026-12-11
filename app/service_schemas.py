from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.service_models import (
    BookingStatus,
    FulfillmentMode,
    NotificationType,
    PricingModel,
    ServiceCardStatus,
    VerificationStatus,
    VerificationType,
)


class ServiceBaseModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ServiceORMModel(ServiceBaseModel):
    model_config = ConfigDict(from_attributes=True)


class LocationOut(ServiceORMModel):
    psgc_code: str
    name: str
    province: str | None
    region: str | None
    city_class: str | None
    slug: str
    lat: float | None
    lng: float | None


class ServiceCategoryOut(ServiceORMModel):
    id: int
    parent_id: int | None
    pillar_number: int | None
    name: str
    slug: str
    description: str | None
    icon: str | None
    allowed_fulfillment_modes: list[str]
    attribute_schema: dict[str, Any]
    children: list["ServiceCategoryOut"] = []


class VerificationCreate(ServiceBaseModel):
    type: VerificationType
    credential_number: str | None = Field(default=None, max_length=120)
    document_url: str | None = Field(default=None, max_length=500)


class VerificationOut(ServiceORMModel):
    id: str
    user_id: int
    type: VerificationType
    credential_number: str | None
    document_url: str | None
    status: VerificationStatus
    admin_notes: str | None = None
    verified_at: datetime | None
    created_at: datetime


class ServiceCardCreate(ServiceBaseModel):
    category_id: int
    title: str = Field(min_length=3, max_length=160)
    bio: str | None = Field(default=None, max_length=5000)
    fulfillment_modes: list[FulfillmentMode] = Field(min_length=1)
    covered_psgc_codes: list[str] = []
    covered_barangays: list[str] = []
    pricing_model: PricingModel = PricingModel.quote
    base_price_php: Decimal | None = Field(default=None, ge=0)
    price_notes: str | None = Field(default=None, max_length=600)
    availability_schedule: dict[str, Any] = {}
    is_available_today: bool = False
    dynamic_attributes: dict[str, Any] = {}
    status: ServiceCardStatus = ServiceCardStatus.active

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 3:
            raise ValueError("Title is too short")
        return cleaned

    @field_validator("covered_psgc_codes", "covered_barangays")
    @classmethod
    def unique_strings(cls, value: list[str]) -> list[str]:
        seen: dict[str, None] = {}
        for item in value:
            cleaned = item.strip()
            if cleaned:
                seen[cleaned] = None
        return list(seen)


class ServiceCardUpdate(ServiceBaseModel):
    category_id: int | None = None
    title: str | None = Field(default=None, min_length=3, max_length=160)
    bio: str | None = Field(default=None, max_length=5000)
    fulfillment_modes: list[FulfillmentMode] | None = None
    covered_psgc_codes: list[str] | None = None
    covered_barangays: list[str] | None = None
    pricing_model: PricingModel | None = None
    base_price_php: Decimal | None = Field(default=None, ge=0)
    price_notes: str | None = Field(default=None, max_length=600)
    availability_schedule: dict[str, Any] | None = None
    is_available_today: bool | None = None
    dynamic_attributes: dict[str, Any] | None = None
    status: ServiceCardStatus | None = None


class ProviderSummary(ServiceBaseModel):
    id: int
    full_name: str
    display_name: str | None
    avatar_url: str | None
    primary_psgc_code: str | None
    primary_city: str | None
    province: str | None
    is_provider_active: bool
    verified_badges: list[str] = []


class ServiceCardOut(ServiceBaseModel):
    id: str
    provider_id: int
    provider: ProviderSummary
    category_id: int
    category_name: str
    category_slug: str
    pillar_number: int | None
    title: str
    slug: str
    bio: str | None
    fulfillment_modes: list[str]
    covered_psgc_codes: list[str]
    covered_barangays: list[str]
    pricing_model: PricingModel
    base_price_php: Decimal | None
    price_notes: str | None
    availability_schedule: dict[str, Any]
    is_available_today: bool
    dynamic_attributes: dict[str, Any]
    status: ServiceCardStatus
    created_at: datetime
    updated_at: datetime


class ReviewSummary(ServiceBaseModel):
    review_count: int
    punctuality: float | None
    skill: float | None
    communication: float | None
    value: float | None
    overall: float | None


class StructuredReviewOut(ServiceORMModel):
    id: str
    booking_id: str
    punctuality_score: int
    skill_score: int
    communication_score: int
    value_score: int
    comment: str | None
    media_urls: list[str]
    created_at: datetime


class ProviderProfileOut(ServiceBaseModel):
    user_id: int
    full_name: str
    display_name: str | None
    avatar_url: str | None
    primary_psgc_code: str | None
    primary_city: str | None
    province: str | None
    barangay: str | None
    landmark_note: str | None
    is_provider_active: bool
    verifications: list[VerificationOut]
    service_cards: list[ServiceCardOut]
    review_summary: ReviewSummary
    response_time_minutes: float | None


class SeekerProfileOut(ServiceBaseModel):
    user_id: int
    display_name: str | None
    phone_e164: str | None
    primary_psgc_code: str | None
    barangay: str | None
    landmark_note: str | None
    is_provider_active: bool
    saved_addresses: list[dict[str, Any]]
    household_tags: list[str]
    category_preferences: dict[str, Any]


class UnifiedProfileUpdate(ServiceBaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    phone_e164: str | None = Field(default=None, max_length=30)
    primary_psgc_code: str | None = Field(default=None, max_length=20)
    barangay: str | None = Field(default=None, max_length=120)
    landmark_note: str | None = Field(default=None, max_length=500)
    is_provider_active: bool | None = None
    saved_addresses: list[dict[str, Any]] | None = None
    household_tags: list[str] | None = None
    category_preferences: dict[str, Any] | None = None


class BookingCreate(ServiceBaseModel):
    service_card_id: str
    fulfillment_mode: FulfillmentMode
    scheduled_at: datetime
    location_details: dict[str, Any] = {}
    agreed_price_php: Decimal | None = Field(default=None, ge=0)


class BookingStatusUpdate(ServiceBaseModel):
    status: BookingStatus


class BookingOut(ServiceBaseModel):
    id: str
    seeker_id: int
    seeker_name: str
    provider_id: int
    provider_name: str
    service_card_id: str
    service_title: str
    category_name: str
    fulfillment_mode: FulfillmentMode
    scheduled_at: datetime
    location_details: dict[str, Any]
    agreed_price_php: Decimal | None
    status: BookingStatus
    created_at: datetime
    updated_at: datetime
    review: StructuredReviewOut | None = None
    can_review: bool = False


class ReviewCreate(ServiceBaseModel):
    punctuality_score: int = Field(ge=1, le=5)
    skill_score: int = Field(ge=1, le=5)
    communication_score: int = Field(ge=1, le=5)
    value_score: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)
    media_urls: list[str] = []


class NotificationOut(ServiceORMModel):
    id: str
    type: NotificationType
    title: str
    body: str
    link: str | None
    related_booking_id: str | None
    is_read: bool
    created_at: datetime


class NotificationUnreadCount(ServiceBaseModel):
    count: int


class NotificationReadResult(ServiceBaseModel):
    updated: int


class NotificationSend(ServiceBaseModel):
    user_id: int | None = None
    email: str | None = Field(default=None, max_length=255)
    broadcast_providers: bool = False
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=3, max_length=4000)
    link: str | None = Field(default=None, max_length=500)


class NotificationSendResult(ServiceBaseModel):
    recipients: int


class ServiceSearchResponse(ServiceBaseModel):
    city: LocationOut
    category: ServiceCategoryOut
    local_providers: list[ServiceCardOut]
    fallback_providers: list[ServiceCardOut]
    fallback_reason: str | None
    fulfillment_filter: FulfillmentMode | None = None


class UnifiedProfileOut(ServiceBaseModel):
    user: SeekerProfileOut
    verifications: list[VerificationOut]
    service_cards: list[ServiceCardOut]
    bookings_as_seeker: list[BookingOut]
    bookings_as_provider: list[BookingOut]
    review_summary: ReviewSummary
    response_time_minutes: float | None


class ServiceVerificationDecision(ServiceBaseModel):
    admin_notes: str | None = Field(default=None, max_length=1000)


class AdminServiceVerificationOut(ServiceBaseModel):
    id: str
    user_id: int
    user_name: str
    user_email: str
    type: VerificationType
    credential_number: str | None
    document_url: str | None
    status: VerificationStatus
    admin_notes: str | None
    verified_at: datetime | None
    created_at: datetime


class AdminServiceCardUpdate(ServiceBaseModel):
    status: ServiceCardStatus


class ServiceMarketplaceStats(ServiceBaseModel):
    pending_verifications: int
    verified_verifications: int
    total_cards: int
    active_cards: int
    paused_cards: int
    draft_cards: int
    requested_bookings: int
    confirmed_bookings: int
    completed_bookings: int
    cancelled_bookings: int
