from __future__ import annotations

import argparse
import re
from pathlib import Path
from urllib.parse import unquote, urlparse

from sqlalchemy import select

import sys

ROOT = Path(__file__).resolve().parents[1]
if not (ROOT / "app").is_dir():
    ROOT = Path.cwd()
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import settings
from app.database import SessionLocal
from app.models import BlogCategory, Business, Category, City, CityPost

LOCAL_HOST_RE = re.compile(
    r"https?://(?:localhost|127\.0\.0\.1)(?::\d+)?(/uploads/[^\s\"'<>]+)"
)
LEGACY_LINK_RE = re.compile(
    r"https?://(?:www\.)?philippinescities\.com(/[^\s\"'<>)]*)",
    re.IGNORECASE,
)
DEFAULT_CITY_ID = 2
DEFAULT_BLOG_CATEGORY_ID = 6


def normalize_path(value: str | None) -> str:
    if not value:
        return ""
    parsed = urlparse(value)
    path = parsed.path if parsed.scheme or parsed.netloc else value
    path = unquote(path)
    path = re.sub(r"/+", "/", path).strip()
    if not path.startswith("/"):
        path = f"/{path}"
    return path.rstrip("/").lower() or "/"


def slug_key(value: str | None) -> str:
    if not value:
        return ""
    return re.sub(r"[^a-z0-9]", "", value.lower())


def city_keys(city: City) -> set[str]:
    keys = {slug_key(city.slug), slug_key(city.name)}
    for part in (city.slug, city.name):
        key = slug_key(part)
        if key.endswith("city") and len(key) > 4:
            keys.add(key[:-4])
    return {key for key in keys if len(key) >= 4}


def build_indexes(
    posts: list[CityPost],
    cities: list[City],
    categories: list[Category],
    blog_categories: list[BlogCategory],
    businesses: list[Business],
):
    exact_posts: dict[str, str] = {}
    segment_posts: dict[str, str] = {}
    for post in posts:
        source_path = normalize_path(post.source_url)
        if not source_path or source_path == "/":
            continue
        target = f"/blog/{post.slug}"
        exact_posts.setdefault(source_path, target)
        segment_posts.setdefault(source_path.rsplit("/", 1)[-1], target)

    named: dict[str, str] = {}
    for prefix, items in (
        ("/cities", cities),
        ("/categories", categories),
        ("/blog/categories", blog_categories),
        ("/businesses", businesses),
    ):
        for item in items:
            target = f"{prefix}/{item.slug}"
            named.setdefault(slug_key(item.slug), target)
            named.setdefault(slug_key(item.name), target)
    return exact_posts, segment_posts, named


def legacy_target(path: str, exact_posts, segment_posts, named) -> str | None:
    normalized = normalize_path(path)
    target = exact_posts.get(normalized)
    if target:
        return target
    target = segment_posts.get(normalized.rsplit("/", 1)[-1])
    if target:
        return target
    for segment in normalized.split("/"):
        key = slug_key(segment)
        if key and key in named:
            return named[key]
        if key.endswith("city") and len(key) > 4 and key[:-4] in named:
            return named[key[:-4]]
    return None


def rewrite_links(text: str | None, indexes) -> str | None:
    if not text:
        return text

    def replace(match: re.Match[str]) -> str:
        target = legacy_target(match.group(1), *indexes)
        return target or match.group(0)

    return LEGACY_LINK_RE.sub(replace, text)


def rewrite_local_media(text: str | None, backend_url: str) -> str | None:
    if not text:
        return text
    return LOCAL_HOST_RE.sub(lambda match: f"{backend_url.rstrip('/')}{match.group(1)}", text)


def guess_city(post: CityPost, cities: list[City]) -> int | None:
    haystack = slug_key(f"{post.title} {normalize_path(post.source_url)}")
    best: tuple[int, int] | None = None
    for city in cities:
        for key in city_keys(city):
            if key in haystack:
                candidate = (len(key), city.id)
                if best is None or candidate > best:
                    best = candidate
    return best[1] if best else None


CATEGORY_RULES = (
    (7, ("sports", "basketball", "volleyball", "pickleball", "league", "athlete", "marathon")),
    (3, ("restaurant", "food", "dining", "cuisine", "dish", "cafe", "coffee", "buffet", "eat")),
    (
        2,
        (
            "hotel",
            "resort",
            "pension",
            "inn",
            "apartelle",
            "accommodation",
            "city guide",
            "travel",
            "city",
        ),
    ),
    (4, ("beach", "island", "falls", "park", "tour", "festival", "adventure", "museum", "attraction")),
    (5, ("business", "bank", "company", "startup", "investment", "franchise", "economy", "paypal")),
    (1, ("news", "government", "emergency", "hotline", "holiday", "weather", "traffic", "election")),
)


def match_category(text: str) -> int | None:
    haystack = slug_key(text)
    for category_id, keywords in CATEGORY_RULES:
        if any(slug_key(word) in haystack for word in keywords):
            return category_id
    return None


def guess_blog_category(post: CityPost) -> int | None:
    return match_category(post.title) or match_category(post.summary or "")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Rewrite legacy content URLs and optionally repair imported taxonomy."
    )
    parser.add_argument("--apply", action="store_true", help="Save changes instead of dry-run.")
    parser.add_argument(
        "--backend-url",
        default=settings.backend_url,
        help="Public backend URL used for localhost upload rewrites.",
    )
    parser.add_argument(
        "--repair-taxonomy",
        action="store_true",
        help="Repair default Manila/community city and blog category assignments.",
    )
    args = parser.parse_args()

    with SessionLocal() as db:
        posts = list(db.scalars(select(CityPost)).all())
        cities = list(db.scalars(select(City)).all())
        categories = list(db.scalars(select(Category)).all())
        blog_categories = list(db.scalars(select(BlogCategory)).all())
        businesses = list(db.scalars(select(Business)).all())
        indexes = build_indexes(posts, cities, categories, blog_categories, businesses)

        media_changed = 0
        links_changed = 0
        city_changed = 0
        category_changed = 0
        samples: list[str] = []

        for post in posts:
            old_body = post.body
            old_cover = post.cover_image_url
            new_body = rewrite_local_media(old_body, args.backend_url)
            new_cover = rewrite_local_media(old_cover, args.backend_url)
            new_body = rewrite_links(new_body, indexes)

            if new_body != old_body or new_cover != old_cover:
                if new_body != old_body:
                    media_changed += 1
                if LEGACY_LINK_RE.search(old_body or ""):
                    links_changed += 1
                if len(samples) < 8:
                    samples.append(f"content: {post.slug}")
                post.body = new_body
                post.cover_image_url = new_cover

            if args.repair_taxonomy:
                if post.city_id in (None, DEFAULT_CITY_ID):
                    guessed_city = guess_city(post, cities)
                    if guessed_city != post.city_id:
                        city_changed += 1
                        if len(samples) < 12:
                            samples.append(f"city: {post.slug} -> {guessed_city}")
                        post.city_id = guessed_city
                if post.blog_category_id in (None, DEFAULT_BLOG_CATEGORY_ID):
                    guessed_category = guess_blog_category(post)
                    if guessed_category and guessed_category != post.blog_category_id:
                        category_changed += 1
                        if len(samples) < 16:
                            samples.append(f"category: {post.slug} -> {guessed_category}")
                        post.blog_category_id = guessed_category

        if args.apply:
            db.commit()
        else:
            db.rollback()

        print(
            "mode="
            + ("apply" if args.apply else "dry-run")
            + f" posts={len(posts)} media_posts={media_changed}"
            + f" legacy_link_posts={links_changed}"
            + f" city_updates={city_changed}"
            + f" category_updates={category_changed}"
        )
        for sample in samples:
            print(sample)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
