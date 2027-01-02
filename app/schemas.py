import re
import unicodedata
from datetime import datetime
from urllib.parse import urlparse

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

from app.models import (
    ArticleAccessOverride,
    ArticleType,
    BillingInterval,
    BlogContributorStatus,
    BusinessInvitationStatus,
    BusinessStatus,
    BusinessTeamRole,
    BusinessVerificationMethod,
    BusinessVerificationStatus,
    CityPostReviewStatus,
    CityPostType,
    ClaimStatus,
    FeaturedPaymentMethod,
    FeaturedPaymentStatus,
    FeaturedRequestStatus,
    PaymentMethod,
    PaymentStatus,
    UserRole,
)
from app.utils import (
    normalize_additional_phones,
    normalize_ph_mobile_e164,
    sanitize_post_body,
)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ORMModel(StrictModel):
    model_config = ConfigDict(from_attributes=True)


def normalize_google_maps_url(value: str | None) -> str | None:
    if value is None:
        return None
    candidate = value.strip()
    if not candidate:
        return None
    parsed = urlparse(candidate)
    if parsed.scheme:
        if parsed.scheme.lower() not in {"http", "https"}:
            raise ValueError("Enter a valid Google Maps link")
    else:
        candidate = f"https://{candidate}"
        parsed = urlparse(candidate)
    if not parsed.netloc:
        raise ValueError("Enter a valid Google Maps link")
    return candidate


def normalize_source_url(value: str | None) -> str | None:
    if value is None:
        return None
    candidate = value.strip()
    if not candidate:
        return None
    if candidate.startswith(("/", "#")):
        return candidate
    if re.match(r"^https?://", candidate, re.IGNORECASE):
        return candidate
    if re.match(r"^[a-z][a-z0-9+.-]*:", candidate, re.IGNORECASE):
        raise ValueError("Source URL must be an http or https address")
    if re.match(
        r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?"
        r"(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+"
        r"(?::\d+)?(?:[/?#]|$)",
        candidate,
        re.IGNORECASE,
    ):
        return f"https://{candidate}"
    return candidate


def normalize_http_url(value: str | None, label: str = "URL") -> str | None:
    if value is None:
        return None
    candidate = value.strip()
    if not candidate:
        return None
    if candidate.startswith("/") and not candidate.startswith("//"):
        return candidate
    parsed = urlparse(candidate)
    if parsed.scheme:
        if parsed.scheme.lower() not in {"http", "https"}:
            raise ValueError(f"{label} must be an http or https address")
    else:
        candidate = f"https://{candidate}"
        parsed = urlparse(candidate)
    if not parsed.netloc:
        raise ValueError(f"{label} must be an http or https address")
    return candidate


class UserRegister(StrictModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(max_length=30)
    turnstile_token: str | None = Field(default=None, max_length=4096)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes")
        if not any(character.isalpha() for character in value):
            raise ValueError("Password must include at least one letter")
        if not any(character.isdigit() for character in value):
            raise ValueError("Password must include at least one number")
        return value

    @field_validator("full_name", mode="before")
    @classmethod
    def normalize_full_name(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        if len(value) > 240:
            raise ValueError("Full name is too long")
        normalized = " ".join(value.split())
        if len(normalized) < 2:
            raise ValueError("Enter your full name")
        if any(
            unicodedata.category(character).startswith(("C", "S"))
            for character in normalized
        ):
            raise ValueError("Full name contains invalid characters")
        if re.search(r"[<>{}\[\]/\\@]", normalized):
            raise ValueError("Full name contains invalid characters")
        if re.search(r"https?://|www\.", normalized, re.IGNORECASE):
            raise ValueError("Full name contains invalid characters")
        if sum(1 for character in normalized if character.isalpha()) < 2:
            raise ValueError("Enter your full name")
        return normalized

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str) -> str:
        normalized = normalize_ph_mobile_e164(value)
        if normalized is None:
            raise ValueError("Mobile number is required")
        return normalized

    @field_validator("turnstile_token", mode="before")
    @classmethod
    def normalize_turnstile_token(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip() or None
        return value


class UserUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    display_name: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    additional_phones: list[str] | None = Field(default=None, max_length=5)
    avatar_url: str | None = Field(default=None, max_length=500)

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str | None) -> str | None:
        return normalize_ph_mobile_e164(value)

    @field_validator("additional_phones")
    @classmethod
    def normalize_additional(cls, value: list[str] | None) -> list[str]:
        return normalize_additional_phones(value)

    @field_validator("avatar_url")
    @classmethod
    def _clean_avatar_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Avatar URL")


class ProfileConfirmationRequest(StrictModel):
    password: str = Field(min_length=1, max_length=128)


class ProfileConfirmationOut(StrictModel):
    token: str
    expires_at: datetime


class PasswordChangeRequest(StrictModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes")
        if not any(character.isalpha() for character in value):
            raise ValueError("Password must include at least one letter")
        if not any(character.isdigit() for character in value):
            raise ValueError("Password must include at least one number")
        return value


class AdminUserUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    avatar_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None
    email_verified: bool | None = None

    @field_validator("avatar_url")
    @classmethod
    def _clean_avatar_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Avatar URL")


class UserOut(ORMModel):
    id: int
    email: str
    full_name: str
    display_name: str | None = None
    phone: str | None
    phone_e164: str | None = None
    additional_phones: list[str] = Field(default_factory=list)
    avatar_url: str | None
    primary_psgc_code: str | None = None
    address: str | None = None
    address_line2: str | None = None
    barangay: str | None = None
    postal_code: str | None = None
    google_maps_url: str | None = None
    landmark_note: str | None = None
    is_provider_active: bool = False
    role: UserRole
    roles: list[UserRole]
    is_active: bool
    email_verified_at: datetime | None = None
    two_factor_enabled: bool = False
    has_password: bool = Field(
        default=True,
        validation_alias="has_usable_password",
        serialization_alias="has_password",
    )
    created_at: datetime

    @model_validator(mode="after")
    def include_primary_role(self) -> "UserOut":
        if self.role not in self.roles:
            self.roles = [self.role, *self.roles]
        return self


class UserPublic(ORMModel):
    id: int
    full_name: str


class UserBrief(ORMModel):
    id: int
    full_name: str
    email: str


class RoleUpdate(StrictModel):
    role: UserRole | None = None
    roles: list[UserRole] | None = None


class MessageOut(StrictModel):
    message: str


class RedirectResolveOut(StrictModel):
    path: str | None


class Token(StrictModel):
    access_token: str
    token_type: str = "bearer"


class LoginResponse(StrictModel):
    access_token: str | None = None
    token_type: str = "bearer"
    mfa_required: bool = False
    challenge_token: str | None = None
    phone_required: bool = False
    phone_token: str | None = None


class TwoFactorCodeRequest(StrictModel):
    code: str = Field(min_length=6, max_length=64)


class TwoFactorSetupOut(StrictModel):
    secret: str
    otpauth_url: str
    qr_data_url: str


class TwoFactorEnableOut(StrictModel):
    message: str
    recovery_codes: list[str]


class TwoFactorDisableRequest(StrictModel):
    password: str = Field(min_length=8, max_length=128)
    code: str = Field(min_length=6, max_length=64)


class TwoFactorVerifyRequest(StrictModel):
    challenge_token: str = Field(min_length=16, max_length=4096)
    code: str = Field(min_length=6, max_length=64)


class RegisterResponse(StrictModel):
    message: str
    email: EmailStr


class EmailVerificationRequest(StrictModel):
    token: str = Field(min_length=16, max_length=4096)


class ResendVerificationRequest(StrictModel):
    email: EmailStr


class ForgotPasswordRequest(StrictModel):
    email: EmailStr


class ResetPasswordRequest(StrictModel):
    token: str = Field(min_length=16, max_length=4096)
    password: str = Field(min_length=8, max_length=128)


class CategoryCreate(StrictModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    parent_id: int | None = None


class CategoryUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    parent_id: int | None = None


class CategoryOut(ORMModel):
    id: int
    name: str
    slug: str
    description: str | None
    parent_id: int | None = None
    business_count: int = 0
    child_count: int = 0
    created_at: datetime
    updated_at: datetime


class CityCreate(StrictModel):
    name: str = Field(min_length=2, max_length=120)
    province: str | None = Field(default=None, max_length=120)
    region: str | None = Field(default=None, max_length=120)


class CityUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    province: str | None = Field(default=None, max_length=120)
    region: str | None = Field(default=None, max_length=120)


class CityOut(ORMModel):
    id: int
    name: str
    slug: str
    province: str | None
    region: str | None
    created_at: datetime
    updated_at: datetime


class BusinessCreate(StrictModel):
    name: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    address: str | None = Field(default=None, max_length=300)
    address_line2: str | None = Field(default=None, max_length=200)
    barangay: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=20)
    phone: str | None = Field(default=None, max_length=50)
    email: EmailStr | None = None
    website: str | None = Field(default=None, max_length=255)
    google_maps_url: str | None = Field(default=None, max_length=500)
    logo_url: str | None = Field(default=None, max_length=500)
    category_id: int
    category_ids: list[int] | None = None
    city_id: int
    parent_id: int | None = None
    hours: str | None = Field(default=None, max_length=500)
    promo_headline: str | None = Field(default=None, max_length=200)
    promo_details: str | None = Field(default=None, max_length=5000)

    @field_validator("google_maps_url")
    @classmethod
    def validate_google_maps_url(cls, value: str | None) -> str | None:
        return normalize_google_maps_url(value)

    @field_validator("website", "logo_url")
    @classmethod
    def _clean_urls(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "URL")


class BusinessUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    address: str | None = Field(default=None, max_length=300)
    address_line2: str | None = Field(default=None, max_length=200)
    barangay: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=20)
    phone: str | None = Field(default=None, max_length=50)
    email: EmailStr | None = None
    website: str | None = Field(default=None, max_length=255)
    google_maps_url: str | None = Field(default=None, max_length=500)
    logo_url: str | None = Field(default=None, max_length=500)
    category_id: int | None = None
    category_ids: list[int] | None = Field(default=None, max_length=20)
    city_id: int | None = None
    parent_id: int | None = None
    hours: str | None = Field(default=None, max_length=500)
    promo_headline: str | None = Field(default=None, max_length=200)
    promo_details: str | None = Field(default=None, max_length=5000)

    @field_validator("google_maps_url")
    @classmethod
    def validate_google_maps_url(cls, value: str | None) -> str | None:
        return normalize_google_maps_url(value)

    @field_validator("website", "logo_url")
    @classmethod
    def _clean_urls(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "URL")


class BusinessBrief(ORMModel):
    id: int
    name: str
    slug: str


class BusinessPhotoOut(ORMModel):
    id: int
    business_id: int
    url: str
    caption: str | None
    sort_order: int
    is_primary: bool
    created_at: datetime
    updated_at: datetime


class BusinessPhotoUpdate(StrictModel):
    caption: str | None = Field(default=None, max_length=200)
    sort_order: int | None = Field(default=None, ge=0, le=999)
    is_primary: bool | None = None


class BusinessOut(ORMModel):
    id: int
    name: str
    slug: str
    description: str | None
    address: str | None
    address_line2: str | None
    barangay: str | None
    postal_code: str | None
    phone: str | None
    email: EmailStr | None
    website: str | None
    google_maps_url: str | None
    logo_url: str | None
    status: BusinessStatus
    is_claimed: bool
    is_paid: bool
    article_access_override: ArticleAccessOverride | None
    article_access_notes: str | None
    is_featured: bool
    featured_until: datetime | None
    rejection_reason: str | None
    parent_id: int | None = None
    hours: str | None = None
    promo_headline: str | None = None
    promo_details: str | None = None
    verification_status: BusinessVerificationStatus = BusinessVerificationStatus.unverified
    verification_method: BusinessVerificationMethod | None = None
    lineage: list[BusinessBrief] = Field(default_factory=list)
    branches: list[BusinessBrief] = Field(default_factory=list)
    photos: list[BusinessPhotoOut] = Field(default_factory=list)
    my_role: str | None = None
    category: CategoryOut
    category_ids: list[int] = Field(default_factory=list)
    extra_categories: list[CategoryOut] = Field(default_factory=list)
    category_limit: int = 1
    city: CityOut
    owner: UserPublic | None
    average_rating: float = 0.0
    review_count: int = 0
    created_at: datetime
    updated_at: datetime


class ArticleBusinessOut(BusinessBrief):
    logo_url: str | None
    category: CategoryOut
    city: CityOut


class FeaturedBusinessOut(BusinessBrief):
    category: CategoryOut
    city: CityOut


class BusinessList(StrictModel):
    items: list[BusinessOut]
    total: int
    page: int
    page_size: int
    pages: int


class BusinessCsvImportOut(StrictModel):
    rows: int
    created: int
    updated: int
    errors: list[str] = Field(default_factory=list)


class BusinessTeamMemberOut(ORMModel):
    id: int
    business_id: int
    user_id: int
    role: BusinessTeamRole
    user: UserBrief | None = None
    created_at: datetime


class BusinessInvitationCreate(StrictModel):
    email: EmailStr
    role: BusinessTeamRole
    message: str | None = Field(default=None, max_length=1000)


class BusinessInvitationOut(ORMModel):
    id: int
    business_id: int
    business: BusinessBrief | None = None
    email: str
    role: BusinessTeamRole
    status: BusinessInvitationStatus
    message: str | None
    expires_at: datetime
    created_at: datetime
    token: str | None = None


class InvitationAction(StrictModel):
    token: str = Field(min_length=10, max_length=200)


class BusinessVerificationSubmit(StrictModel):
    method: BusinessVerificationMethod
    reference: str | None = Field(default=None, max_length=500)
    document_url: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("document_url")
    @classmethod
    def _clean_document_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Document URL")


class BusinessVerificationOut(ORMModel):
    id: int
    business_id: int
    business: BusinessBrief | None = None
    method: BusinessVerificationMethod
    status: BusinessVerificationStatus
    reference: str | None
    document_url: str | None
    notes: str | None
    admin_notes: str | None
    created_at: datetime
    reviewed_at: datetime | None


class BusinessVerificationDecision(StrictModel):
    admin_notes: str | None = Field(default=None, max_length=1000)


class BusinessReject(StrictModel):
    reason: str | None = Field(default=None, max_length=500)


class ClaimCreate(StrictModel):
    business_id: int
    message: str | None = Field(default=None, max_length=1000)


class ClaimDecision(StrictModel):
    admin_notes: str | None = Field(default=None, max_length=1000)


class ClaimOut(ORMModel):
    id: int
    business_id: int
    user_id: int
    message: str | None
    status: ClaimStatus
    admin_notes: str | None
    business: BusinessBrief
    user: UserBrief
    created_at: datetime
    updated_at: datetime
    reviewed_at: datetime | None


class ReviewCreate(StrictModel):
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)


class ReviewUpdate(StrictModel):
    rating: int | None = Field(default=None, ge=1, le=5)
    comment: str | None = Field(default=None, max_length=2000)


class ReviewOut(ORMModel):
    id: int
    business_id: int
    rating: int
    comment: str | None
    user: UserPublic
    created_at: datetime
    updated_at: datetime

class BusinessMessageCreate(StrictModel):
    sender_name: str = Field(min_length=2, max_length=120)
    sender_email: EmailStr
    sender_phone: str | None = Field(default=None, max_length=30)
    subject: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=5, max_length=4000)

    @field_validator("sender_phone")
    @classmethod
    def _normalize_phone(cls, value: str | None) -> str | None:
        return normalize_ph_mobile_e164(value)


class BusinessMessageReplyCreate(StrictModel):
    body: str = Field(min_length=1, max_length=4000)


class BusinessMessageReplyOut(ORMModel):
    id: int
    message_id: int
    user_id: int
    body: str
    user: UserPublic
    created_at: datetime


class BusinessMessageOut(ORMModel):
    id: int
    business_id: int
    sender_id: int
    sender_name: str
    sender_email: EmailStr
    sender_phone: str | None
    subject: str
    body: str
    created_at: datetime
    replies: list[BusinessMessageReplyOut] = []


class ArticleEventResponseCreate(StrictModel):
    body: str = Field(min_length=1, max_length=2000)


class ArticleEventResponseReplyCreate(StrictModel):
    body: str = Field(min_length=1, max_length=2000)


class ArticleEventResponseReplyOut(ORMModel):
    id: int
    response_id: int
    user_id: int
    body: str
    user: UserPublic
    created_at: datetime


class ArticleEventResponseOut(ORMModel):
    id: int
    article_id: int
    user_id: int
    body: str
    user: UserPublic
    created_at: datetime
    replies: list[ArticleEventResponseReplyOut] = []


class AdminReviewOut(ReviewOut):
    business: BusinessBrief


class ArticleCreate(StrictModel):
    title: str = Field(min_length=3, max_length=200)
    summary: str | None = Field(default=None, max_length=500)
    body: str = Field(min_length=10, max_length=200000)
    cover_image_url: str | None = Field(default=None, max_length=500)
    article_type: ArticleType = ArticleType.other
    event_starts_at: datetime | None = None
    event_ends_at: datetime | None = None
    is_published: bool = True

    @field_validator("cover_image_url")
    @classmethod
    def _clean_cover_image_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Cover image URL")


class ArticleUpdate(StrictModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    summary: str | None = Field(default=None, max_length=500)
    body: str | None = Field(default=None, min_length=10, max_length=200000)
    cover_image_url: str | None = Field(default=None, max_length=500)
    article_type: ArticleType | None = None
    event_starts_at: datetime | None = None
    event_ends_at: datetime | None = None
    is_published: bool | None = None

    @field_validator("cover_image_url")
    @classmethod
    def _clean_cover_image_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Cover image URL")


class ArticleOut(ORMModel):
    id: int
    business_id: int
    title: str
    slug: str
    summary: str | None
    body: str
    cover_image_url: str | None
    article_type: ArticleType
    event_starts_at: datetime | None
    event_ends_at: datetime | None
    is_published: bool
    published_at: datetime
    business: ArticleBusinessOut
    author: UserPublic | None
    created_at: datetime
    updated_at: datetime


class ArticleList(StrictModel):
    items: list[ArticleOut]
    total: int
    page: int
    page_size: int
    pages: int


class BlogCategoryCreate(StrictModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class BlogCategoryUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=500)


class BlogCategoryOut(ORMModel):
    id: int
    name: str
    slug: str
    description: str | None
    created_at: datetime
    updated_at: datetime


class CityPostBreadcrumbOut(ORMModel):
    id: int
    title: str
    slug: str


class CityPostOptionOut(ORMModel):
    id: int
    title: str
    slug: str
    parent_id: int | None


class CityPostCreate(StrictModel):
    city_id: int | None = None
    blog_category_id: int | None = None
    parent_id: int | None = None
    title: str = Field(min_length=3, max_length=200)
    summary: str | None = Field(default=None, max_length=500)
    body: str = Field(min_length=10, max_length=200000)
    cover_image_url: str | None = Field(default=None, max_length=500)
    source_url: str | None = Field(default=None, max_length=500)
    post_type: CityPostType = CityPostType.article
    event_starts_at: datetime | None = None
    event_ends_at: datetime | None = None
    is_published: bool = True

    @field_validator("source_url")
    @classmethod
    def _clean_source_url(cls, value: str | None) -> str | None:
        return normalize_source_url(value)

    @field_validator("cover_image_url")
    @classmethod
    def _clean_cover_image_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Cover image URL")


class CityPostUpdate(StrictModel):
    city_id: int | None = Field(default=None)
    blog_category_id: int | None = None
    parent_id: int | None = None
    title: str | None = Field(default=None, min_length=3, max_length=200)
    summary: str | None = Field(default=None, max_length=500)
    body: str | None = Field(default=None, min_length=10, max_length=200000)
    cover_image_url: str | None = Field(default=None, max_length=500)
    source_url: str | None = Field(default=None, max_length=500)
    post_type: CityPostType | None = None
    event_starts_at: datetime | None = None
    event_ends_at: datetime | None = None
    is_published: bool | None = None

    @field_validator("source_url")
    @classmethod
    def _clean_source_url(cls, value: str | None) -> str | None:
        return normalize_source_url(value)

    @field_validator("cover_image_url")
    @classmethod
    def _clean_cover_image_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Cover image URL")


class CityPostOut(ORMModel):
    id: int
    city_id: int | None
    blog_category_id: int | None
    parent_id: int | None
    title: str
    slug: str
    summary: str | None
    body: str
    cover_image_url: str | None
    source_url: str | None
    post_type: CityPostType
    event_starts_at: datetime | None
    event_ends_at: datetime | None
    is_published: bool
    published_at: datetime
    review_status: CityPostReviewStatus
    review_notes: str | None
    reviewed_at: datetime | None
    city: CityOut | None
    blog_category: BlogCategoryOut | None
    author: UserPublic | None
    reviewed_by: UserPublic | None
    created_at: datetime
    updated_at: datetime

    @field_validator("body")
    @classmethod
    def _sanitize_body(cls, value: str) -> str:
        return sanitize_post_body(value)


class CityPostList(StrictModel):
    items: list[CityPostOut]
    total: int
    page: int
    page_size: int
    pages: int


class CityPostPublicOut(ORMModel):
    id: int
    city_id: int | None
    blog_category_id: int | None
    parent_id: int | None
    title: str
    slug: str
    summary: str | None
    body: str
    cover_image_url: str | None
    post_type: CityPostType
    event_starts_at: datetime | None
    event_ends_at: datetime | None
    is_published: bool
    published_at: datetime
    review_status: CityPostReviewStatus
    city: CityOut | None
    blog_category: BlogCategoryOut | None
    author: UserPublic | None
    breadcrumbs: list[CityPostBreadcrumbOut] = Field(default_factory=list)
    children: list[CityPostBreadcrumbOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    @field_validator("body")
    @classmethod
    def _sanitize_body(cls, value: str) -> str:
        return sanitize_post_body(value)


class CityPostPublicList(StrictModel):
    items: list[CityPostPublicOut]
    total: int
    page: int
    page_size: int
    pages: int


class CityPostCommentCreate(StrictModel):
    body: str = Field(min_length=1, max_length=2000)


class CityPostCommentOut(ORMModel):
    id: int
    city_post_id: int
    body: str
    user: UserPublic
    created_at: datetime
    updated_at: datetime


class CityPostReviewDecision(StrictModel):
    admin_notes: str | None = Field(default=None, max_length=1000)


class BlogContributorApply(StrictModel):
    message: str | None = Field(default=None, max_length=2000)
    city_ids: list[int] = Field(min_length=1, max_length=20)


class BlogContributorDecision(StrictModel):
    admin_notes: str | None = Field(default=None, max_length=1000)
    city_ids: list[int] | None = Field(default=None, max_length=20)


class BlogContributorCitiesUpdate(StrictModel):
    city_ids: list[int] = Field(default_factory=list, max_length=20)


class BlogContributorProfileUpdate(StrictModel):
    headline: str | None = Field(default=None, max_length=120)
    bio: str | None = Field(default=None, max_length=1000)
    credentials: str | None = Field(default=None, max_length=1000)


class BlogContributorProfileOut(ORMModel):
    id: int
    user_id: int
    status: BlogContributorStatus
    message: str | None
    headline: str | None
    bio: str | None
    credentials: str | None
    reviewed_at: datetime | None
    user: UserBrief
    cities: list[CityOut]
    created_at: datetime
    updated_at: datetime


class WriterCredentialOut(StrictModel):
    user_id: int
    full_name: str
    avatar_url: str | None
    headline: str | None
    bio: str | None
    credentials: str | None
    cities: list[str]


class BlogContributorOut(ORMModel):
    id: int
    user_id: int
    status: BlogContributorStatus
    message: str | None
    admin_notes: str | None
    headline: str | None
    bio: str | None
    credentials: str | None
    reviewed_at: datetime | None
    user: UserBrief
    cities: list[CityOut]
    created_at: datetime
    updated_at: datetime


class BlogContributorStatusOut(StrictModel):
    status: BlogContributorStatus | None
    message: str | None
    admin_notes: str | None
    reviewed_at: datetime | None
    can_apply: bool
    cities: list[CityOut]


class ContributorPostCreate(StrictModel):
    city_id: int | None = None
    blog_category_id: int | None = None
    parent_id: int | None = None
    title: str = Field(min_length=3, max_length=200)
    summary: str | None = Field(default=None, max_length=500)
    body: str = Field(min_length=10, max_length=200000)
    cover_image_url: str | None = Field(default=None, max_length=500)
    post_type: CityPostType = CityPostType.article
    event_starts_at: datetime | None = None
    event_ends_at: datetime | None = None
    submit_for_review: bool = True

    @field_validator("cover_image_url")
    @classmethod
    def _clean_cover_image_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Cover image URL")


class ContributorPostUpdate(StrictModel):
    city_id: int | None = None
    blog_category_id: int | None = None
    parent_id: int | None = None
    title: str | None = Field(default=None, min_length=3, max_length=200)
    summary: str | None = Field(default=None, max_length=500)
    body: str | None = Field(default=None, min_length=10, max_length=200000)
    cover_image_url: str | None = Field(default=None, max_length=500)
    post_type: CityPostType | None = None
    event_starts_at: datetime | None = None
    event_ends_at: datetime | None = None
    submit_for_review: bool | None = None

    @field_validator("cover_image_url")
    @classmethod
    def _clean_cover_image_url(cls, value: str | None) -> str | None:
        return normalize_http_url(value, "Cover image URL")


class ManualPaymentCreate(StrictModel):
    method: PaymentMethod
    plan_key: str | None = Field(default=None, max_length=50)
    reference: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)


class ManualPaymentDecision(StrictModel):
    paid_until: datetime | None = None
    admin_notes: str | None = Field(default=None, max_length=1000)


class ManualPaymentReject(StrictModel):
    admin_notes: str | None = Field(default=None, max_length=1000)


class ManualPaymentOut(ORMModel):
    id: int
    business_id: int
    user_id: int | None
    method: PaymentMethod
    plan_key: str | None = None
    amount_php: int | None = None
    reference: str | None
    notes: str | None
    status: PaymentStatus
    admin_notes: str | None
    reviewed_at: datetime | None
    paid_until: datetime | None
    business: BusinessBrief
    user: UserBrief | None
    created_at: datetime
    updated_at: datetime


class FeaturedRequestCreate(StrictModel):
    payment_method: FeaturedPaymentMethod
    plan_key: str | None = Field(default=None, max_length=50)
    message: str | None = Field(default=None, max_length=1000)
    payment_reference: str | None = Field(default=None, max_length=255)
    payment_notes: str | None = Field(default=None, max_length=2000)


class FeaturedRequestDecision(StrictModel):
    featured_until: datetime | None = None
    admin_notes: str | None = Field(default=None, max_length=1000)


class FeaturedRequestReject(StrictModel):
    admin_notes: str | None = Field(default=None, max_length=1000)


class FeaturedRequestOut(ORMModel):
    id: int
    business_id: int
    user_id: int | None
    message: str | None
    plan_key: str | None = None
    amount_php: int | None = None
    payment_method: FeaturedPaymentMethod
    payment_status: FeaturedPaymentStatus
    payment_reference: str | None
    payment_notes: str | None
    status: FeaturedRequestStatus
    admin_notes: str | None
    reviewed_at: datetime | None
    featured_until: datetime | None
    business: FeaturedBusinessOut
    user: UserBrief | None
    created_at: datetime
    updated_at: datetime


class FeaturedCheckoutOut(StrictModel):
    request: FeaturedRequestOut
    checkout_url: str


class FeaturedStatusOut(StrictModel):
    business_id: int
    is_featured: bool
    featured_until: datetime | None
    pending_request: FeaturedRequestOut | None
    latest_request: FeaturedRequestOut | None
    stripe_enabled: bool
    plan_name: str
    plans: list["FeaturedPlanOut"] = []


class FeaturedPlanOut(ORMModel):
    id: int
    key: str
    name: str
    interval: BillingInterval
    amount_php: int
    is_active: bool


class FeaturedPlanUpdate(StrictModel):
    amount_php: int = Field(ge=0, le=1000000)
    is_active: bool = True
    name: str | None = Field(default=None, min_length=2, max_length=120)


class BillingConfigOut(StrictModel):
    enabled: bool
    plan_name: str
    plans: list["SubscriptionPlanOut"] = []


class SubscriptionPlanOut(ORMModel):
    id: int
    key: str
    name: str
    interval: BillingInterval
    amount_php: int
    max_categories: int = 1
    is_active: bool


class SubscriptionPlanUpdate(StrictModel):
    amount_php: int = Field(ge=0, le=1000000)
    max_categories: int = Field(default=1, ge=1, le=20)
    is_active: bool = True
    name: str | None = Field(default=None, min_length=2, max_length=120)


class SubscriptionApprove(StrictModel):
    paid_until: datetime | None = None
    admin_notes: str | None = Field(default=None, max_length=1000)


class SubscriptionDisapprove(StrictModel):
    admin_notes: str | None = Field(default=None, max_length=1000)


class BillingStatusOut(StrictModel):
    business_id: int
    is_paid: bool
    subscription_status: str | None
    current_period_end: datetime | None
    manual_paid_until: datetime | None
    article_access_override: ArticleAccessOverride | None
    article_access_notes: str | None
    manual_payment_pending: bool
    latest_manual_payment: ManualPaymentOut | None
    stripe_enabled: bool
    plan_name: str
    has_customer: bool
    plans: list[SubscriptionPlanOut] = []


class AccountBillingBusinessOut(StrictModel):
    business: ArticleBusinessOut
    article: BillingStatusOut
    featured: FeaturedStatusOut
    manual_payments: list[ManualPaymentOut]
    featured_requests: list[FeaturedRequestOut]


class AccountBillingOut(StrictModel):
    has_stripe_customer: bool
    article_stripe_enabled: bool
    featured_stripe_enabled: bool
    article_plan_name: str
    featured_plan_name: str
    active_article_subscriptions: int
    active_featured_listings: int
    pending_payments: int
    plans: list[SubscriptionPlanOut] = []
    businesses: list[AccountBillingBusinessOut]


class AccountingInvoiceOut(StrictModel):
    id: str
    kind: str
    business_id: int
    business_name: str
    owner_id: int | None = None
    owner_name: str | None = None
    owner_email: str | None = None
    plan_key: str | None = None
    amount_php: int | None = None
    method: str
    status: str
    reference: str | None = None
    notes: str | None = None
    admin_notes: str | None = None
    created_at: datetime
    reviewed_at: datetime | None = None
    paid_until: datetime | None = None


class AccountingSummaryOut(StrictModel):
    subscribers: int
    active_subscriptions: int
    pending_invoices: int
    approved_invoices: int
    total_collected_php: int
    invoices: list[AccountingInvoiceOut]


class CheckoutSessionOut(StrictModel):
    checkout_url: str


class PortalSessionOut(StrictModel):
    portal_url: str


class OAuthExchangeRequest(StrictModel):
    code: str = Field(min_length=10, max_length=2000)


class OAuthPhoneCompleteRequest(StrictModel):
    phone_token: str = Field(min_length=10, max_length=2000)
    phone: str = Field(max_length=30)

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str) -> str:
        normalized = normalize_ph_mobile_e164(value)
        if normalized is None:
            raise ValueError("Mobile number is required")
        return normalized


class OAuthProviders(StrictModel):
    google: bool
    facebook: bool


class AdminStats(StrictModel):
    users: int
    businesses: int
    pending_businesses: int
    claims: int
    pending_claims: int
    pending_manual_payments: int
    pending_featured_requests: int
    pending_contributors: int
    pending_city_posts: int
    reviews: int
    categories: int
    cities: int


class SiteSettingOut(StrictModel):
    google_analytics_id: str | None = None
    google_adsense_enabled: bool | None = None
    google_adsense_client: str | None = None
    google_adsense_slot: str | None = None
    google_adsense_header_slot: str | None = None
    google_adsense_in_article_slot: str | None = None
    google_adsense_sidebar_slot: str | None = None
    google_adsense_auto_ads: bool | None = None
    site_logo_url: str | None = None
    site_favicon_url: str | None = None
    landing_banner_url: str | None = None


class SiteSettingUpdate(StrictModel):
    google_analytics_id: str | None = Field(default=None, max_length=100)
    google_adsense_enabled: bool | None = None
    google_adsense_client: str | None = Field(default=None, max_length=100)
    google_adsense_slot: str | None = Field(default=None, max_length=100)
    google_adsense_header_slot: str | None = Field(default=None, max_length=100)
    google_adsense_in_article_slot: str | None = Field(default=None, max_length=100)
    google_adsense_sidebar_slot: str | None = Field(default=None, max_length=100)
    google_adsense_auto_ads: bool | None = None
    site_logo_url: str | None = Field(default=None, max_length=500)
    site_favicon_url: str | None = Field(default=None, max_length=500)
    landing_banner_url: str | None = Field(default=None, max_length=500)

    @field_validator(
        "google_analytics_id",
        "google_adsense_client",
        "google_adsense_slot",
        "google_adsense_header_slot",
        "google_adsense_in_article_slot",
        "google_adsense_sidebar_slot",
    )
    @classmethod
    def _clean_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("site_logo_url", "site_favicon_url", "landing_banner_url")
    @classmethod
    def _clean_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class AdminSiteSettingOut(SiteSettingOut):
    facebook_app_id: str | None = None
    facebook_app_secret: str | None = None
    facebook_graph_version: str | None = None
    social_login_enabled: bool | None = None
    google_login_enabled: bool | None = None
    facebook_login_enabled: bool | None = None


class AdminSiteSettingUpdate(SiteSettingUpdate):
    facebook_app_id: str | None = Field(default=None, max_length=255)
    facebook_app_secret: str | None = Field(default=None, max_length=255)
    facebook_graph_version: str | None = Field(default=None, max_length=20)
    social_login_enabled: bool | None = None
    google_login_enabled: bool | None = None
    facebook_login_enabled: bool | None = None

    @field_validator("facebook_app_id", "facebook_app_secret", "facebook_graph_version")
    @classmethod
    def _clean_fb(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None
