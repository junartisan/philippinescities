from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import SiteSetting
from app.schemas import SiteSettingOut

router = APIRouter(prefix="/settings", tags=["Settings"])

PUBLIC_KEYS = {
    "google_analytics_id",
    "google_adsense_client",
    "google_adsense_slot",
    "site_logo_url",
    "site_favicon_url",
    "landing_banner_url",
}


@router.get("/public", response_model=SiteSettingOut)
def get_public_site_settings(db: Session = Depends(get_db)):
    rows = db.scalars(select(SiteSetting).where(SiteSetting.key.in_(PUBLIC_KEYS))).all()
    data = {row.key: row.value for row in rows}
    return SiteSettingOut(**{key: data.get(key) for key in PUBLIC_KEYS})
