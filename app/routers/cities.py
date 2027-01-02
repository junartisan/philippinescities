import csv
import io
import re

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_admin
from app.models import Business, BusinessStatus, City, CityPost, User
from app.schemas import CityCreate, CityOut, CityUpdate
from app.utils import unique_slug

router = APIRouter(prefix="/cities", tags=["Cities"])


@router.get("", response_model=list[CityOut])
def list_cities(
    province: str | None = Query(default=None, max_length=120),
    region: str | None = Query(default=None, max_length=120),
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
):
    stmt = select(City).order_by(City.region, City.province, City.name)
    if province:
        stmt = stmt.where(func.lower(City.province) == province.strip().lower())
    if region:
        stmt = stmt.where(func.lower(City.region) == region.strip().lower())
    if search:
        stmt = stmt.where(City.name.ilike(f"%{search.strip()}%"))
    return db.scalars(stmt).all()


def _slug_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.lower())


@router.get("/map-links")
def city_map_links(db: Session = Depends(get_db)):
    counts = dict(
        db.execute(
            select(Business.city_id, func.count(Business.id))
            .where(Business.status == BusinessStatus.approved)
            .group_by(Business.city_id)
        ).all()
    )
    if not counts:
        return []
    cities = db.scalars(
        select(City).where(City.id.in_(counts)).order_by(City.name)
    ).all()
    return [
        {
            "id": city.id,
            "name": city.name,
            "slug": city.slug,
            "business_count": counts[city.id],
        }
        for city in cities
    ]


@router.get("/export")
def export_cities_csv(
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    cities = db.scalars(select(City).order_by(City.region, City.province, City.name)).all()
    business_counts = dict(
        db.execute(select(Business.city_id, func.count(Business.id)).group_by(Business.city_id)).all()
    )
    post_counts = dict(
        db.execute(select(CityPost.city_id, func.count(CityPost.id)).group_by(CityPost.city_id)).all()
    )
    output = io.StringIO()
    writer = csv.DictWriter(
        output,
        fieldnames=["id", "name", "slug", "region", "province", "business_count", "blog_post_count"],
    )
    writer.writeheader()
    for city in cities:
        writer.writerow(
            {
                "id": city.id,
                "name": city.name,
                "slug": city.slug,
                "region": city.region or "",
                "province": city.province or "",
                "business_count": business_counts.get(city.id, 0),
                "blog_post_count": post_counts.get(city.id, 0),
            }
        )
    return Response(
        content=output.getvalue().encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="cities.csv"'},
    )


@router.get("/slug/{slug}", response_model=CityOut)
def get_city_by_slug(slug: str, db: Session = Depends(get_db)):
    city = db.scalar(select(City).where(City.slug == slug))
    if city is None:
        key = _slug_key(slug)
        matches = [
            item
            for item in db.scalars(select(City)).all()
            if _slug_key(item.name) == key
        ]
        if len(matches) == 1:
            city = matches[0]
    if city is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found")
    return city


@router.get("/{city_id}", response_model=CityOut)
def get_city(city_id: int, db: Session = Depends(get_db)):
    city = db.get(City, city_id)
    if city is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found")
    return city


@router.post("", response_model=CityOut, status_code=status.HTTP_201_CREATED)
def create_city(
    payload: CityCreate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    name = payload.name.strip()
    province = payload.province.strip() if payload.province else None
    exists = db.scalar(
        select(City.id).where(
            func.lower(City.name) == name.lower(),
            func.coalesce(func.lower(City.province), "") == (province or "").lower(),
        )
    )
    if exists is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="City already exists")

    city = City(
        name=name,
        province=province,
        region=payload.region.strip() if payload.region else None,
        slug=unique_slug(db, City, f"{name} {province or ''}"),
    )
    db.add(city)
    db.commit()
    db.refresh(city)
    return city


@router.patch("/{city_id}", response_model=CityOut)
def update_city(
    city_id: int,
    payload: CityUpdate,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    city = db.get(City, city_id)
    if city is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found")

    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        data["name"] = data["name"].strip()
    if "province" in data and data["province"] is not None:
        data["province"] = data["province"].strip()

    new_name = data.get("name", city.name)
    new_province = data.get("province", city.province)
    if "name" in data or "province" in data:
        duplicate = db.scalar(
            select(City.id).where(
                func.lower(City.name) == new_name.lower(),
                func.coalesce(func.lower(City.province), "") == (new_province or "").lower(),
                City.id != city.id,
            )
        )
        if duplicate is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="City already exists")
        data["slug"] = unique_slug(
            db, City, f"{new_name} {new_province or ''}", exclude_id=city.id
        )

    for field, value in data.items():
        setattr(city, field, value)
    db.add(city)
    db.commit()
    db.refresh(city)
    return city


@router.delete("/{city_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_city(
    city_id: int,
    _: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    city = db.get(City, city_id)
    if city is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="City not found")
    business_count = db.scalar(select(func.count(Business.id)).where(Business.city_id == city.id))
    if business_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a city that still has businesses",
        )
    post_count = db.scalar(select(func.count(CityPost.id)).where(CityPost.city_id == city.id))
    if post_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete a city that still has blog posts",
        )
    db.delete(city)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
