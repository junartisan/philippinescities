from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import SiteSetting
from app.schemas import SiteSettingOut

router = APIRouter(prefix="/settings", tags=["Settings"])

PUBLIC_KEYS = {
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
}


def _coerce_bool(value: str | None) -> bool | None:
    if value is None:
        return None
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    return None


@router.get("/public", response_model=SiteSettingOut)
def get_public_site_settings(db: Session = Depends(get_db)):
    rows = db.scalars(select(SiteSetting).where(SiteSetting.key.in_(PUBLIC_KEYS))).all()
    data = {row.key: row.value for row in rows}
    result = {key: data.get(key) for key in PUBLIC_KEYS}
    result["google_adsense_enabled"] = _coerce_bool(result.get("google_adsense_enabled"))
    result["google_adsense_auto_ads"] = _coerce_bool(result.get("google_adsense_auto_ads"))
    return SiteSettingOut(**result)
