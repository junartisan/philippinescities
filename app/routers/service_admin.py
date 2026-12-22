from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.notifications import notify_users
from app.deps import get_current_admin
from app.models import Business, User, utcnow
from app.routers.services import _booking_out, _card_out, _notify
from app.service_models import (
    Booking,
    BookingStatus,
    NotificationType,
    ServiceCard,
    ServiceCardStatus,
    UserVerification,
    VerificationStatus,
)
from app.service_schemas import (
    AdminServiceCardUpdate,
    AdminServiceVerificationOut,
    BookingOut,
    NotificationSend,
    NotificationSendResult,
    ServiceCardOut,
    ServiceMarketplaceStats,
    ServiceVerificationDecision,
)

router = APIRouter(prefix="/admin/services", tags=["Admin"])


def _admin_verification_out(
    verification: UserVerification,
) -> AdminServiceVerificationOut:
    return AdminServiceVerificationOut(
        id=verification.id,
        user_id=verification.user_id,
        user_name=verification.user.full_name,
        user_email=verification.user.email,
        type=verification.type,
        credential_number=verification.credential_number,
        document_url=verification.document_url,
        status=verification.status,
        admin_notes=verification.admin_notes,
        verified_at=verification.verified_at,
        created_at=verification.created_at,
    )


def _count(db: Session, model, *conditions) -> int:
    stmt = select(func.count()).select_from(model)
    for condition in conditions:
        stmt = stmt.where(condition)
    return int(db.scalar(stmt) or 0)


@router.get("/overview", response_model=ServiceMarketplaceStats)
def service_marketplace_stats(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return ServiceMarketplaceStats(
        pending_verifications=_count(
            db,
            UserVerification,
            UserVerification.status == VerificationStatus.pending,
        ),
        verified_verifications=_count(
            db,
            UserVerification,
            UserVerification.status == VerificationStatus.verified,
        ),
        total_cards=_count(db, ServiceCard),
        active_cards=_count(
            db, ServiceCard, ServiceCard.status == ServiceCardStatus.active
        ),
        paused_cards=_count(
            db, ServiceCard, ServiceCard.status == ServiceCardStatus.paused
        ),
        draft_cards=_count(
            db, ServiceCard, ServiceCard.status == ServiceCardStatus.draft
        ),
        requested_bookings=_count(
            db, Booking, Booking.status == BookingStatus.requested
        ),
        confirmed_bookings=_count(
            db, Booking, Booking.status == BookingStatus.confirmed
        ),
        completed_bookings=_count(
            db, Booking, Booking.status == BookingStatus.completed
        ),
        cancelled_bookings=_count(
            db, Booking, Booking.status == BookingStatus.cancelled
        ),
    )


@router.get(
    "/verifications",
    response_model=list[AdminServiceVerificationOut],
)
def list_service_verifications(
    status_filter: VerificationStatus | None = Query(
        default=None, alias="status"
    ),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(UserVerification)
        .options(joinedload(UserVerification.user))
        .order_by(UserVerification.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(UserVerification.status == status_filter)
    records = db.scalars(stmt).unique().all()
    return [_admin_verification_out(record) for record in records]


@router.post(
    "/verifications/{verification_id}/approve",
    response_model=AdminServiceVerificationOut,
)
def approve_service_verification(
    verification_id: str,
    payload: ServiceVerificationDecision,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    record = db.get(UserVerification, verification_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification request not found",
        )
    if record.status != VerificationStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification request has already been processed",
        )
    record.status = VerificationStatus.verified
    record.admin_notes = payload.admin_notes
    record.verified_at = utcnow()
    db.add(record)
    db.commit()
    db.refresh(record)
    return _admin_verification_out(record)


@router.post(
    "/verifications/{verification_id}/reject",
    response_model=AdminServiceVerificationOut,
)
def reject_service_verification(
    verification_id: str,
    payload: ServiceVerificationDecision,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    record = db.get(UserVerification, verification_id)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification request not found",
        )
    if record.status != VerificationStatus.pending:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Verification request has already been processed",
        )
    record.status = VerificationStatus.rejected
    record.admin_notes = payload.admin_notes
    record.verified_at = None
    db.add(record)
    db.commit()
    db.refresh(record)
    return _admin_verification_out(record)


@router.get("/bookings", response_model=list[BookingOut])
def list_service_bookings(
    status_filter: BookingStatus | None = Query(default=None, alias="status"),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Booking)
        .options(
            joinedload(Booking.seeker),
            joinedload(Booking.review),
            joinedload(Booking.service_card).joinedload(ServiceCard.provider),
            joinedload(Booking.service_card).joinedload(ServiceCard.category),
        )
        .order_by(Booking.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(Booking.status == status_filter)
    bookings = db.scalars(stmt).unique().all()
    return [_booking_out(booking, None) for booking in bookings]


@router.get("/cards", response_model=list[ServiceCardOut])
def list_service_cards(
    status_filter: ServiceCardStatus | None = Query(default=None, alias="status"),
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ServiceCard)
        .options(
            joinedload(ServiceCard.provider),
            joinedload(ServiceCard.category),
        )
        .order_by(ServiceCard.created_at.desc())
    )
    if status_filter is not None:
        stmt = stmt.where(ServiceCard.status == status_filter)
    cards = db.scalars(stmt).unique().all()
    return [_card_out(db, card) for card in cards]


@router.patch("/cards/{card_id}", response_model=ServiceCardOut)
def update_service_card_status(
    card_id: str,
    payload: AdminServiceCardUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    card = db.get(ServiceCard, card_id)
    if card is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Service card not found"
        )
    card.status = payload.status
    db.add(card)
    db.commit()
    db.refresh(card)
    return _card_out(db, card)


@router.post("/notifications", response_model=NotificationSendResult)
def send_service_notification(
    payload: NotificationSend,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    recipients: list[int] = []
    if payload.broadcast_providers:
        recipients = list(
            db.scalars(
                select(User.id).where(
                    User.is_provider_active.is_(True),
                    User.is_active.is_(True),
                )
            )
        )
    elif payload.broadcast_business_owners:
        recipients = list(
            db.scalars(
                select(User.id)
                .join(Business, Business.owner_id == User.id)
                .where(User.is_active.is_(True))
                .distinct()
            )
        )
    elif payload.user_id is not None:
        target = db.get(User, payload.user_id)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
            )
        recipients = [target.id]
    elif payload.email:
        target = db.scalar(
            select(User).where(
                func.lower(User.email) == payload.email.strip().lower()
            )
        )
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found"
            )
        recipients = [target.id]
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide a user_id, an email, or enable a broadcast option",
        )

    if not recipients:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No recipients matched",
        )

    notify_users(
        db,
        recipients,
        type=NotificationType.admin_message,
        title=payload.title,
        body=payload.body,
        link=payload.link,
        email=True,
    )
    db.commit()
    return NotificationSendResult(recipients=len(recipients))
