from math import ceil

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import Business, BusinessCategory, ManualPayment, PaymentStatus, Review, SubscriptionPlan
from app.schemas import BusinessList, BusinessOut, CategoryOut


def business_query():
    average_rating = (
        select(func.coalesce(func.avg(Review.rating), 0.0))
        .where(Review.business_id == Business.id)
        .correlate(Business)
        .scalar_subquery()
    )
    review_count = (
        select(func.count(Review.id))
        .where(Review.business_id == Business.id)
        .correlate(Business)
        .scalar_subquery()
    )
    return (
        select(
            Business,
            average_rating.label("average_rating"),
            review_count.label("review_count"),
        )
        .options(
            joinedload(Business.category),
            joinedload(Business.category_links).joinedload(BusinessCategory.category),
            joinedload(Business.city),
            joinedload(Business.owner),
            joinedload(Business.photos),
        )
    )


def business_category_ids(business: Business) -> list[int]:
    ids = [business.category_id]
    for link in business.category_links:
        if link.category_id not in ids:
            ids.append(link.category_id)
    return ids


def business_subscription_plan_key(db: Session, business: Business) -> str:
    if business.subscription_plan_key:
        return business.subscription_plan_key
    if business.subscription_status in {"active", "trialing"}:
        return "monthly"
    latest = db.scalar(
        select(ManualPayment.plan_key)
        .where(
            ManualPayment.business_id == business.id,
            ManualPayment.status == PaymentStatus.approved,
        )
        .order_by(ManualPayment.paid_until.desc(), ManualPayment.id.desc())
    )
    return latest or "monthly"


def business_category_limit(db: Session, business: Business) -> int:
    if not business.is_paid:
        return 1
    key = business_subscription_plan_key(db, business)
    plan = db.scalar(select(SubscriptionPlan).where(SubscriptionPlan.key == key))
    if plan is None:
        plan = db.scalar(select(SubscriptionPlan).where(SubscriptionPlan.key == "monthly"))
    return max(1, min(20, int(plan.max_categories))) if plan else 1


def serialize_business(
    business: Business,
    average_rating: float | None = None,
    review_count: int | None = None,
    *,
    lineage: list | None = None,
    branches: list | None = None,
    my_role: str | None = None,
    include_internal: bool = True,
    category_limit: int | None = None,
) -> BusinessOut:
    result = BusinessOut.model_validate(business)
    result.average_rating = round(float(average_rating or 0), 2)
    result.review_count = int(review_count or 0)
    result.lineage = lineage or []
    result.branches = branches or []
    result.my_role = my_role
    result.category_ids = business_category_ids(business)
    result.extra_categories = [
        CategoryOut.model_validate(link.category)
        for link in business.category_links
        if link.category_id != business.category_id and link.category is not None
    ]
    result.category_limit = category_limit if category_limit is not None else 1
    if not include_internal:
        result.rejection_reason = None
        result.article_access_override = None
        result.article_access_notes = None
    return result


def paginate_businesses(
    db: Session,
    stmt,
    filters: list,
    page: int,
    page_size: int,
    *,
    include_internal: bool = True,
) -> BusinessList:
    total = db.scalar(select(func.count(Business.id)).where(*filters)) or 0
    rows = db.execute(stmt.offset((page - 1) * page_size).limit(page_size)).unique().all()
    items = [
        serialize_business(
            business,
            avg,
            count,
            include_internal=include_internal,
            category_limit=business_category_limit(db, business),
        )
        for business, avg, count in rows
    ]
    pages = ceil(total / page_size) if total else 0
    return BusinessList(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        pages=pages,
    )
