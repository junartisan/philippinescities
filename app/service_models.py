from __future__ import annotations

import enum
from datetime import datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import JSON

from app.database import Base
from app.models import TimestampMixin, User, enum_column

JSON_TYPE = JSON().with_variant(JSONB(), "postgresql")


def new_uuid() -> str:
    return str(uuid4())


class VerificationType(str, enum.Enum):
    gov_id = "GOV_ID"
    nbi_clearance = "NBI_CLEARANCE"
    police_clearance = "POLICE_CLEARANCE"
    barangay_clearance = "BARANGAY_CLEARANCE"
    tesda_nc = "TESDA_NC"
    prc_license = "PRC_LICENSE"
    sports_cert = "SPORTS_CERT"
    dupr_verified = "DUPR_VERIFIED"


class VerificationStatus(str, enum.Enum):
    pending = "PENDING"
    verified = "VERIFIED"
    rejected = "REJECTED"


class FulfillmentMode(str, enum.Enum):
    walk_in = "WALK_IN"
    home_service = "HOME_SERVICE"
    pickup_delivery = "PICKUP_DELIVERY"
    online_remote = "ONLINE_REMOTE"


class PricingModel(str, enum.Enum):
    fixed = "FIXED"
    hourly = "HOURLY"
    session = "SESSION"
    quote = "QUOTE"


class ServiceCardStatus(str, enum.Enum):
    draft = "DRAFT"
    active = "ACTIVE"
    paused = "PAUSED"


class BookingStatus(str, enum.Enum):
    requested = "REQUESTED"
    confirmed = "CONFIRMED"
    completed = "COMPLETED"
    cancelled = "CANCELLED"


class NotificationType(str, enum.Enum):
    booking_requested = "BOOKING_REQUESTED"
    booking_status = "BOOKING_STATUS"
    admin_message = "ADMIN_MESSAGE"
    claim_submitted = "CLAIM_SUBMITTED"
    claim_status = "CLAIM_STATUS"
    review_received = "REVIEW_RECEIVED"
    business_message = "BUSINESS_MESSAGE"
    business_message_reply = "BUSINESS_MESSAGE_REPLY"
    article_event_response = "ARTICLE_EVENT_RESPONSE"


class LocationPSGC(TimestampMixin, Base):
    __tablename__ = "location_psgc"

    psgc_code: Mapped[str] = mapped_column(String(20), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    province: Mapped[str | None] = mapped_column(String(120), index=True)
    region: Mapped[str | None] = mapped_column(String(120), index=True)
    city_class: Mapped[str | None] = mapped_column(String(40))
    slug: Mapped[str] = mapped_column(String(180), unique=True, index=True, nullable=False)
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)


class UserVerification(TimestampMixin, Base):
    __tablename__ = "user_verifications"
    __table_args__ = (
        Index("ix_user_verifications_user_type", "user_id", "type"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    type: Mapped[VerificationType] = mapped_column(
        enum_column(VerificationType), index=True, nullable=False
    )
    credential_number: Mapped[str | None] = mapped_column(String(120))
    document_url: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[VerificationStatus] = mapped_column(
        enum_column(VerificationStatus),
        default=VerificationStatus.pending,
        index=True,
        nullable=False,
    )
    admin_notes: Mapped[str | None] = mapped_column(String(1000))
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    user: Mapped[User] = relationship()


class ServiceCategory(TimestampMixin, Base):
    __tablename__ = "service_categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("service_categories.id", ondelete="CASCADE"), index=True
    )
    pillar_number: Mapped[int | None] = mapped_column(Integer, index=True)
    name: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(180), unique=True, index=True, nullable=False)
    description: Mapped[str | None] = mapped_column(String(600))
    icon: Mapped[str | None] = mapped_column(String(80))
    allowed_fulfillment_modes: Mapped[list[str]] = mapped_column(
        JSON_TYPE, default=list, nullable=False
    )
    attribute_schema: Mapped[dict] = mapped_column(JSON_TYPE, default=dict, nullable=False)

    parent: Mapped[ServiceCategory | None] = relationship(
        "ServiceCategory", remote_side=[id], back_populates="children"
    )
    children: Mapped[list[ServiceCategory]] = relationship(
        "ServiceCategory",
        back_populates="parent",
        cascade="all, delete-orphan",
        order_by="ServiceCategory.name",
    )
    service_cards: Mapped[list[ServiceCard]] = relationship(back_populates="category")


class ServiceCard(TimestampMixin, Base):
    __tablename__ = "service_cards"
    __table_args__ = (
        UniqueConstraint("provider_id", "slug", name="uq_service_card_provider_slug"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    provider_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    category_id: Mapped[int] = mapped_column(
        ForeignKey("service_categories.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(160), index=True, nullable=False)
    slug: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    bio: Mapped[str | None] = mapped_column(Text)
    fulfillment_modes: Mapped[list[str]] = mapped_column(
        JSON_TYPE, default=list, nullable=False
    )
    covered_psgc_codes: Mapped[list[str]] = mapped_column(
        JSON_TYPE, default=list, nullable=False
    )
    covered_barangays: Mapped[list[str]] = mapped_column(
        JSON_TYPE, default=list, nullable=False
    )
    pricing_model: Mapped[PricingModel] = mapped_column(
        enum_column(PricingModel), default=PricingModel.quote, nullable=False
    )
    base_price_php: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    price_notes: Mapped[str | None] = mapped_column(String(600))
    availability_schedule: Mapped[dict] = mapped_column(
        JSON_TYPE, default=dict, nullable=False
    )
    is_available_today: Mapped[bool] = mapped_column(
        Boolean, default=False, index=True, nullable=False
    )
    dynamic_attributes: Mapped[dict] = mapped_column(
        JSON_TYPE, default=dict, nullable=False
    )
    status: Mapped[ServiceCardStatus] = mapped_column(
        enum_column(ServiceCardStatus),
        default=ServiceCardStatus.active,
        index=True,
        nullable=False,
    )

    provider: Mapped[User] = relationship()
    category: Mapped[ServiceCategory] = relationship(back_populates="service_cards")
    bookings: Mapped[list[Booking]] = relationship(
        back_populates="service_card", cascade="all, delete-orphan"
    )


class SeekerProfile(TimestampMixin, Base):
    __tablename__ = "seeker_profiles"

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    saved_addresses: Mapped[list[dict]] = mapped_column(
        JSON_TYPE, default=list, nullable=False
    )
    household_tags: Mapped[list[str]] = mapped_column(
        JSON_TYPE, default=list, nullable=False
    )
    category_preferences: Mapped[dict] = mapped_column(
        JSON_TYPE, default=dict, nullable=False
    )

    user: Mapped[User] = relationship()


class Booking(TimestampMixin, Base):
    __tablename__ = "service_bookings"
    __table_args__ = (
        Index("ix_service_bookings_provider_status", "service_card_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    seeker_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    service_card_id: Mapped[str] = mapped_column(
        ForeignKey("service_cards.id", ondelete="CASCADE"), index=True, nullable=False
    )
    fulfillment_mode: Mapped[FulfillmentMode] = mapped_column(
        enum_column(FulfillmentMode), nullable=False
    )
    scheduled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    location_details: Mapped[dict] = mapped_column(JSON_TYPE, default=dict, nullable=False)
    agreed_price_php: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    status: Mapped[BookingStatus] = mapped_column(
        enum_column(BookingStatus),
        default=BookingStatus.requested,
        index=True,
        nullable=False,
    )

    seeker: Mapped[User] = relationship()
    service_card: Mapped[ServiceCard] = relationship(back_populates="bookings")
    review: Mapped[StructuredReview | None] = relationship(
        back_populates="booking", uselist=False, cascade="all, delete-orphan"
    )


class StructuredReview(TimestampMixin, Base):
    __tablename__ = "structured_reviews"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    booking_id: Mapped[str] = mapped_column(
        ForeignKey("service_bookings.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    punctuality_score: Mapped[int] = mapped_column(Integer, nullable=False)
    skill_score: Mapped[int] = mapped_column(Integer, nullable=False)
    communication_score: Mapped[int] = mapped_column(Integer, nullable=False)
    value_score: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[str | None] = mapped_column(String(2000))
    media_urls: Mapped[list[str]] = mapped_column(JSON_TYPE, default=list, nullable=False)

    booking: Mapped[Booking] = relationship(back_populates="review")


class ServiceNotification(TimestampMixin, Base):
    __tablename__ = "service_notifications"
    __table_args__ = (
        Index("ix_service_notifications_user_read", "user_id", "is_read"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    type: Mapped[NotificationType] = mapped_column(
        enum_column(NotificationType, length=40),
        index=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    link: Mapped[str | None] = mapped_column(String(500))
    related_booking_id: Mapped[str | None] = mapped_column(String(36))
    related_business_id: Mapped[int | None] = mapped_column(Integer, index=True)
    related_article_id: Mapped[int | None] = mapped_column(Integer, index=True)
    related_message_id: Mapped[int | None] = mapped_column(Integer, index=True)
    is_read: Mapped[bool] = mapped_column(
        Boolean, default=False, index=True, nullable=False
    )

    user: Mapped[User] = relationship()
