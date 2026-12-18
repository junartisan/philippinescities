from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_active_user
from app.models import User
from app.service_models import ServiceNotification
from app.service_schemas import NotificationOut, NotificationReadResult, NotificationUnreadCount

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=list[NotificationOut])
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


@router.get("/unread-count", response_model=NotificationUnreadCount)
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


@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: str,
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    notification = db.get(ServiceNotification, notification_id)
    if notification is None or notification.user_id != user.id:
        from fastapi import HTTPException, status
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    if not notification.is_read:
        notification.is_read = True
        db.add(notification)
        db.commit()
        db.refresh(notification)
    return notification


@router.post("/read-all", response_model=NotificationReadResult)
def mark_all_notifications_read(
    user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    result = db.execute(
        update(ServiceNotification)
        .where(ServiceNotification.user_id == user.id, ServiceNotification.is_read.is_(False))
        .values(is_read=True)
    )
    db.commit()
    return NotificationReadResult(updated=int(result.rowcount or 0))
