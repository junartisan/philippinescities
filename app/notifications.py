from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.email import send_notification_email
from app.models import Business, BusinessTeamMember, User, UserRole
from app.roles import effective_roles, has_role
from app.service_models import NotificationType, ServiceNotification


def _dedupe_ids(values: list[int]) -> list[int]:
    seen: set[int] = set()
    out: list[int] = []
    for value in values:
        if value in seen:
            continue
        seen.add(value)
        out.append(value)
    return out


def business_recipient_ids(db: Session, business: Business, *, include_owner: bool = True) -> list[int]:
    ids: list[int] = []
    if include_owner and business.owner_id:
        ids.append(business.owner_id)

    team_user_ids = list(
        db.scalars(
            select(BusinessTeamMember.user_id).where(BusinessTeamMember.business_id == business.id)
        )
    )
    ids.extend(team_user_ids)

    if business.parent_id:
        parent = db.get(Business, business.parent_id)
        if parent is not None:
            if include_owner and parent.owner_id:
                ids.append(parent.owner_id)
            parent_team = list(
                db.scalars(
                    select(BusinessTeamMember.user_id).where(BusinessTeamMember.business_id == parent.id)
                )
            )
            ids.extend(parent_team)

    return _dedupe_ids(ids)


def admin_recipient_ids(db: Session) -> list[int]:
    admins = list(db.scalars(select(User).where(User.is_active.is_(True))))
    return [u.id for u in admins if has_role(u, UserRole.admin)]


def notify_users(
    db: Session,
    user_ids: list[int],
    *,
    type: NotificationType,
    title: str,
    body: str,
    link: str | None = None,
    related_business_id: int | None = None,
    related_article_id: int | None = None,
    related_message_id: int | None = None,
    email: bool = False,
    exclude_user_ids: set[int] | None = None,
) -> int:
    excluded = exclude_user_ids or set()
    recipients = [uid for uid in _dedupe_ids(user_ids) if uid not in excluded]
    if not recipients:
        return 0

    users = {
        user.id: user
        for user in db.scalars(select(User).where(User.id.in_(recipients)))
        if user.is_active
    }
    count = 0
    for uid in recipients:
        user = users.get(uid)
        if user is None:
            continue
        db.add(
            ServiceNotification(
                user_id=uid,
                type=type,
                title=title,
                body=body,
                link=link,
                related_business_id=related_business_id,
                related_article_id=related_article_id,
                related_message_id=related_message_id,
            )
        )
        count += 1
        if email and user.email:
            try:
                send_notification_email(user.email, user.full_name, title, body, link)
            except Exception:
                # email failures should not block in-app notifications
                pass
    return count
