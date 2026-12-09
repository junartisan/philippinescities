import re
from urllib.parse import unquote, urlparse

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    BlogCategory,
    Business,
    BusinessStatus,
    Category,
    City,
    CityPost,
    CityPostReviewStatus,
)
from app.schemas import RedirectResolveOut

router = APIRouter(prefix="/redirects", tags=["Redirects"])


def _normalize_path(value: str | None) -> str:
    if not value:
        return ""
    parsed = urlparse(value)
    path = parsed.path if parsed.scheme or parsed.netloc else value
    path = unquote(path)
    path = re.sub(r"/+", "/", path).strip()
    if not path.startswith("/"):
        path = f"/{path}"
    return path.rstrip("/").lower() or "/"


def _slug_key(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"[^a-z0-9]", "", value.lower())


def _path_keys(path: str) -> set[str]:
    keys = {_slug_key(path)}
    for segment in path.split("/"):
        key = _slug_key(segment)
        if key:
            keys.add(key)
            if key.endswith("city") and len(key) > 4:
                keys.add(key[:-4])
    return keys


def _build_post_index(posts: list[CityPost]) -> tuple[dict[str, str], dict[str, str]]:
    exact: dict[str, str] = {}
    by_segment: dict[str, str] = {}
    for post in posts:
        source_path = _normalize_path(post.source_url)
        if not source_path or source_path == "/":
            continue
        target = f"/blog/{post.slug}"
        exact.setdefault(source_path, target)
        last_segment = source_path.rsplit("/", 1)[-1]
        if last_segment:
            by_segment.setdefault(last_segment, target)
    return exact, by_segment


def _build_named_index(
    items: list[City | Category | BlogCategory | Business], prefix: str
) -> dict[str, str]:
    index: dict[str, str] = {}
    for item in items:
        target = f"{prefix}/{item.slug}"
        index.setdefault(_slug_key(item.slug), target)
        index.setdefault(_slug_key(item.name), target)
    return index


@router.get("/resolve", response_model=RedirectResolveOut)
def resolve_redirect(
    path: str = Query(..., max_length=1000),
    db: Session = Depends(get_db),
):
    requested = _normalize_path(path)
    if requested == "/":
        return RedirectResolveOut(path=None)

    posts = db.scalars(
        select(CityPost).where(
            CityPost.is_published.is_(True),
            CityPost.review_status == CityPostReviewStatus.approved,
            CityPost.source_url.is_not(None),
        )
    ).all()
    exact_posts, segment_posts = _build_post_index(list(posts))
    target = exact_posts.get(requested)
    if target is None:
        last_segment = requested.rsplit("/", 1)[-1]
        target = segment_posts.get(last_segment)
    if target is not None:
        return RedirectResolveOut(path=target)

    requested_keys = _path_keys(requested)
    cities = db.scalars(select(City)).all()
    city_index = _build_named_index(list(cities), "/cities")
    for key in requested_keys:
        target = city_index.get(key)
        if target is not None:
            return RedirectResolveOut(path=target)

    categories = db.scalars(select(Category)).all()
    category_index = _build_named_index(list(categories), "/categories")
    for key in requested_keys:
        target = category_index.get(key)
        if target is not None:
            return RedirectResolveOut(path=target)

    blog_categories = db.scalars(select(BlogCategory)).all()
    blog_category_index = _build_named_index(list(blog_categories), "/blog/categories")
    for key in requested_keys:
        target = blog_category_index.get(key)
        if target is not None:
            return RedirectResolveOut(path=target)

    businesses = db.scalars(
        select(Business).where(Business.status == BusinessStatus.approved)
    ).all()
    business_index = _build_named_index(list(businesses), "/businesses")
    for key in requested_keys:
        target = business_index.get(key)
        if target is not None:
            return RedirectResolveOut(path=target)

    return RedirectResolveOut(path=None)
