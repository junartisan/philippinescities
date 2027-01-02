import csv
import hashlib
import hmac
import io
import json
import re
import time
from datetime import timedelta

import pyotp
import pytest

from app.config import settings
from app.database import SessionLocal
from app.models import (
    AuthRateLimit,
    Business,
    City,
    CityPost,
    CityPostReviewStatus,
    User,
    utcnow,
)
from app.oauth import create_oauth_code
from app.rate_limit import limiter
from app.seed import seed_directory


def login(client, email, password):
    response = client.post(
        "/api/auth/login",
        data={"username": email, "password": password},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def register(client, email, full_name):
    response = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "password123",
            "full_name": full_name,
            "phone": "+639171234567",
        },
    )
    assert response.status_code == 201, response.text
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).first()
        assert user is not None
        user.email_verified_at = utcnow()
        db.add(user)
        db.commit()
        db.refresh(user)
        return {"id": user.id, "email": user.email, "full_name": user.full_name}


def test_slug_lookup_endpoints(client):
    category = client.get("/api/categories").json()[0]
    city = client.get("/api/cities").json()[0]
    blog_category = client.get("/api/blog-categories").json()[0]

    for path, item in (
        ("categories", category),
        ("cities", city),
        ("blog-categories", blog_category),
    ):
        response = client.get(f"/api/{path}/slug/{item['slug']}")
        assert response.status_code == 200, response.text
        assert response.json()["id"] == item["id"]

        missing = client.get(f"/api/{path}/slug/does-not-exist")
        assert missing.status_code == 404

    city_alias = re.sub(r"[^a-z0-9]", "", city["name"].lower())
    aliased = client.get(f"/api/cities/slug/{city_alias}")
    assert aliased.status_code == 200, aliased.text
    assert aliased.json()["id"] == city["id"]


def test_redirect_resolver_maps_legacy_paths(client):
    city = client.get("/api/cities").json()[0]
    blog_category = client.get("/api/blog-categories").json()[0]
    with SessionLocal() as db:
        db.add(
            CityPost(
                city_id=city["id"],
                blog_category_id=blog_category["id"],
                title="Redirect Resolver Test",
                slug="redirect-resolver-test",
                body="<p>Legacy URL test.</p>",
                source_url="https://philippinescities.com/legacy-redirect-test/",
                is_published=True,
                review_status=CityPostReviewStatus.approved,
            )
        )
        db.commit()

    post_response = client.get(
        "/api/redirects/resolve",
        params={"path": "/legacy-redirect-test/"},
    )
    assert post_response.status_code == 200
    assert post_response.json()["path"] == "/blog/redirect-resolver-test"

    alias = re.sub(r"[^a-z0-9]", "", city["name"].lower())
    city_response = client.get(
        "/api/redirects/resolve",
        params={"path": f"/{alias}/"},
    )
    assert city_response.status_code == 200
    assert city_response.json()["path"] == f"/cities/{city['slug']}"

    with SessionLocal() as db:
        post = db.query(CityPost).filter(CityPost.slug == "redirect-resolver-test").one()
        db.delete(post)
        db.commit()


def test_category_hierarchy(client):
    headers = login(client, "admin@example.com", "adminpassword")
    parent_response = client.post(
        "/api/categories",
        headers=headers,
        json={"name": "Hierarchy Test Parent", "description": "Parent category"},
    )
    assert parent_response.status_code == 201, parent_response.text
    parent_id = parent_response.json()["id"]

    child_response = client.post(
        "/api/categories",
        headers=headers,
        json={"name": "Hierarchy Test Child", "parent_id": parent_id},
    )
    assert child_response.status_code == 201, child_response.text
    child_id = child_response.json()["id"]

    nested_response = client.post(
        "/api/categories",
        headers=headers,
        json={"name": "Hierarchy Test Nested", "parent_id": child_id},
    )
    assert nested_response.status_code == 201, nested_response.text
    nested_id = nested_response.json()["id"]

    too_deep_response = client.post(
        "/api/categories",
        headers=headers,
        json={"name": "Hierarchy Test Too Deep", "parent_id": nested_id},
    )
    assert too_deep_response.status_code == 400
    assert too_deep_response.json()["detail"] == (
        "Categories support up to three levels (main, subcategory, sub-subcategory)"
    )

    cycle_response = client.patch(
        f"/api/categories/{child_id}",
        headers=headers,
        json={"parent_id": nested_id},
    )
    assert cycle_response.status_code == 400
    assert cycle_response.json()["detail"] == (
        "A category cannot be moved under its own subcategory"
    )

    categories = client.get("/api/categories").json()
    parent = next(item for item in categories if item["id"] == parent_id)
    child = next(item for item in categories if item["id"] == child_id)
    nested = next(item for item in categories if item["id"] == nested_id)
    assert parent["child_count"] == 1
    assert child["parent_id"] == parent_id
    assert nested["parent_id"] == child_id
    ids = [item["id"] for item in categories]
    assert ids.index(parent_id) < ids.index(child_id) < ids.index(nested_id)

    by_slug = client.get("/api/categories/slug/hierarchy-test-nested").json()
    assert by_slug["id"] == nested_id

    exported = client.get("/api/categories/export", headers=headers)
    assert exported.status_code == 200, exported.text
    assert "business-categories.csv" in exported.headers["content-disposition"]
    exported_rows = list(csv.DictReader(io.StringIO(exported.text.lstrip("\ufeff"))))
    exported_parent = next(row for row in exported_rows if row["id"] == str(parent_id))
    exported_child = next(row for row in exported_rows if row["id"] == str(child_id))
    assert exported_parent["slug"] == "hierarchy-test-parent"
    assert exported_parent["child_count"] == "1"
    assert exported_child["parent_id"] == str(parent_id)
    assert client.get("/api/categories/export").status_code == 401

    assert client.delete(f"/api/categories/{nested_id}", headers=headers).status_code == 204
    assert client.delete(f"/api/categories/{child_id}", headers=headers).status_code == 204
    assert client.delete(f"/api/categories/{parent_id}", headers=headers).status_code == 204


def test_category_three_level_counts_and_filter(client):
    admin_headers = login(client, "admin@example.com", "adminpassword")
    register(client, "hierarchy-owner@example.com", "Hierarchy Owner")
    owner_headers = login(client, "hierarchy-owner@example.com", "password123")
    city_id = client.get("/api/cities").json()[0]["id"]

    parent_id = client.post(
        "/api/categories", headers=admin_headers, json={"name": "Rollup Root"}
    ).json()["id"]
    child_id = client.post(
        "/api/categories", headers=admin_headers,
        json={"name": "Rollup Branch", "parent_id": parent_id},
    ).json()["id"]
    grandchild_id = client.post(
        "/api/categories", headers=admin_headers,
        json={"name": "Rollup Leaf", "parent_id": child_id},
    ).json()["id"]

    created = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Three Level Test Business",
            "address": "1 Test Street",
            "category_id": grandchild_id,
            "city_id": city_id,
        },
    )
    assert created.status_code == 201, created.text
    business_id = created.json()["id"]
    assert client.post(
        f"/api/admin/businesses/{business_id}/approve", headers=admin_headers
    ).status_code == 200

    categories = {item["id"]: item for item in client.get("/api/categories").json()}
    assert categories[grandchild_id]["business_count"] == 1
    assert categories[child_id]["business_count"] == 1
    assert categories[parent_id]["business_count"] == 1

    for cid in (parent_id, child_id, grandchild_id):
        listing = client.get(f"/api/businesses?category_id={cid}").json()
        assert any(item["id"] == business_id for item in listing["items"])

    assert client.delete(f"/api/businesses/{business_id}", headers=owner_headers).status_code == 204
    for cid in (grandchild_id, child_id, parent_id):
        assert client.delete(f"/api/categories/{cid}", headers=admin_headers).status_code == 204


def test_city_csv_export(client):
    headers = login(client, "admin@example.com", "adminpassword")
    city = client.get("/api/cities").json()[0]

    exported = client.get("/api/cities/export", headers=headers)
    assert exported.status_code == 200, exported.text
    assert "cities.csv" in exported.headers["content-disposition"]
    exported_rows = list(csv.DictReader(io.StringIO(exported.text.lstrip("\ufeff"))))
    exported_city = next(row for row in exported_rows if row["id"] == str(city["id"]))
    assert exported_city["slug"] == city["slug"]
    assert exported_city["name"] == city["name"]
    assert client.get("/api/cities/export").status_code == 401


def test_city_map_links(client):
    links = client.get("/api/cities/map-links").json()
    listing = client.get("/api/businesses?page=1&page_size=100").json()
    approved_ids = {item["city_id"] for item in listing["items"]}
    assert {item["id"] for item in links} == approved_ids
    assert all(item["business_count"] > 0 and item["slug"] for item in links)


def test_seed_directory_does_not_restore_deleted_defaults(client):
    headers = login(client, "admin@example.com", "adminpassword")
    target = client.get("/api/categories/slug/tents-retailers").json()
    assert client.delete(f"/api/categories/{target['id']}", headers=headers).status_code == 204

    with SessionLocal() as db:
        seed_directory(db)

    assert client.get("/api/categories/slug/tents-retailers").status_code == 404


def test_admin_business_csv_import_export(client):
    headers = login(client, "admin@example.com", "adminpassword")
    category = client.get("/api/categories").json()[0]
    city = client.get("/api/cities").json()[0]

    template = client.get("/api/admin/businesses/csv-template", headers=headers)
    assert template.status_code == 200, template.text
    assert "category_slug" in template.text
    assert client.get("/api/admin/businesses/csv-template").status_code == 401

    created = client.post(
        "/api/admin/businesses",
        headers=headers,
        json={
            "name": "CSV Original Listing",
            "category_id": category["id"],
            "city_id": city["id"],
            "phone": "09170000000",
        },
    )
    assert created.status_code == 201, created.text
    original = created.json()

    exported = client.get("/api/admin/businesses/export", headers=headers)
    assert exported.status_code == 200, exported.text
    exported_rows = list(csv.DictReader(io.StringIO(exported.text.lstrip("\ufeff"))))
    assert any(row["id"] == str(original["id"]) for row in exported_rows)

    city_export = client.get(
        f"/api/admin/businesses/export?city_id={city['id']}", headers=headers
    )
    assert city_export.status_code == 200, city_export.text
    city_rows = list(csv.DictReader(io.StringIO(city_export.text.lstrip("\ufeff"))))
    assert any(row["id"] == str(original["id"]) for row in city_rows)
    assert all(row["city_id"] == str(city["id"]) for row in city_rows)

    csv_text = (
        "name,slug,category_slug,city_slug,phone,status\n"
        f"CSV Original Listing,{original['slug']},{category['slug']},{city['slug']},09171234567,approved\n"
        f"CSV Imported Branch,csv-imported-branch,{category['slug']},{city['slug']},09181234567,approved\n"
    )
    imported = client.post(
        "/api/admin/businesses/import",
        headers=headers,
        files={"file": ("businesses.csv", csv_text, "text/csv")},
    )
    assert imported.status_code == 200, imported.text
    assert imported.json() == {"rows": 2, "created": 1, "updated": 1, "errors": []}

    branch = client.get("/api/businesses/slug/csv-imported-branch")
    assert branch.status_code == 200, branch.text
    branch_data = branch.json()
    assert branch_data["phone"] == "09181234567"
    original_detail = client.get(f"/api/businesses/slug/{original['slug']}")
    assert original_detail.json()["phone"] == "09171234567"

    per_city_csv = (
        "name,category_slug,phone,status\n"
        f"City Scoped Listing,{category['slug']},09190000000,approved\n"
    )
    imported_city = client.post(
        f"/api/admin/businesses/import?city_id={city['id']}",
        headers=headers,
        files={"file": ("city.csv", per_city_csv, "text/csv")},
    )
    assert imported_city.status_code == 200, imported_city.text
    assert imported_city.json() == {
        "rows": 1,
        "created": 1,
        "updated": 0,
        "errors": [],
    }
    city_listing = client.get("/api/businesses/slug/city-scoped-listing")
    assert city_listing.status_code == 200, city_listing.text
    assert city_listing.json()["city"]["id"] == city["id"]

    other_city = next(item for item in client.get("/api/cities").json() if item["id"] != city["id"])
    mismatch_csv = (
        "name,category_slug,city_slug,phone,status\n"
        f"Wrong City Listing,{category['slug']},{other_city['slug']},09190000001,approved\n"
    )
    mismatch = client.post(
        f"/api/admin/businesses/import?city_id={city['id']}",
        headers=headers,
        files={"file": ("bad-city.csv", mismatch_csv, "text/csv")},
    )
    assert mismatch.status_code == 200, mismatch.text
    assert mismatch.json()["created"] == 0
    assert mismatch.json()["updated"] == 0
    assert any("selected city" in err.lower() for err in mismatch.json()["errors"])

    invalid_text = (
        "name,slug,category_slug,city_slug\n"
        "CSV Broken Listing,csv-broken-listing,missing-category,missing-city\n"
    )
    invalid = client.post(
        "/api/admin/businesses/import",
        headers=headers,
        files={"file": ("invalid.csv", invalid_text, "text/csv")},
    )
    assert invalid.status_code == 200, invalid.text
    result = invalid.json()
    assert result["created"] == 0
    assert result["updated"] == 0
    assert any("Row 2" in message for message in result["errors"])
    assert client.get("/api/businesses/slug/csv-broken-listing").status_code == 404

    owner = register(client, "csv-viewer@example.com", "CSV Viewer")
    viewer_headers = login(client, owner["email"], "password123")
    assert (
        client.get("/api/admin/businesses/export", headers=viewer_headers).status_code
        == 403
    )

    with SessionLocal() as db:
        for business_id in (
            original["id"],
            branch_data["id"],
            city_listing.json()["id"],
        ):
            business = db.get(Business, business_id)
            if business is not None:
                db.delete(business)
        db.commit()


def test_directory_flow(client):
    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    assert categories, "seed categories should be available"
    assert cities, "seed cities should be available"
    category_id = categories[0]["id"]
    city_id = cities[0]["id"]

    owner = register(client, "owner@example.com", "Owner One")
    register(client, "reviewer@example.com", "Reviewer Two")

    owner_headers = login(client, "owner@example.com", "password123")
    reviewer_headers = login(client, "reviewer@example.com", "password123")
    admin_headers = login(client, "admin@example.com", "adminpassword")

    created = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Cebu Lechon House",
            "description": "Famous roasted lechon",
            "address": "123 Colon Street",
            "address_line2": "Unit 4, Colon Commercial Center",
            "barangay": "Barangay Santo Niño",
            "postal_code": "6000",
            "phone": "032-555-0100",
            "category_id": category_id,
            "city_id": city_id,
        },
    )
    assert created.status_code == 201, created.text
    business = created.json()
    assert business["status"] == "pending"
    assert business["is_claimed"] is True
    assert business["address_line2"] == "Unit 4, Colon Commercial Center"
    assert business["barangay"] == "Barangay Santo Niño"
    assert business["postal_code"] == "6000"

    unapproved = client.get(f"/api/businesses/{business['id']}")
    assert unapproved.status_code == 404

    approved = client.post(
        f"/api/admin/businesses/{business['id']}/approve",
        headers=admin_headers,
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "approved"

    billing = client.get(
        f"/api/billing/businesses/{business['id']}", headers=owner_headers
    )
    assert billing.status_code == 200, billing.text
    assert billing.json()["is_paid"] is False
    assert billing.json()["stripe_enabled"] is False
    assert (
        client.get(
            f"/api/billing/businesses/{business['id']}", headers=reviewer_headers
        ).status_code
        == 403
    )
    checkout = client.post(
        f"/api/billing/businesses/{business['id']}/checkout", headers=owner_headers
    )
    assert checkout.status_code == 503

    unpaid_article = client.post(
        f"/api/businesses/{business['id']}/articles",
        headers=owner_headers,
        json={
            "title": "Unpaid article",
            "body": "This should not be created for an unpaid listing.",
            "article_type": "product_update",
        },
    )
    assert unpaid_article.status_code == 402

    with SessionLocal() as db:
        paid_business = db.get(Business, business["id"])
        paid_business.subscription_status = "active"
        paid_business.stripe_subscription_id = "sub_test_business"
        db.add(paid_business)
        db.commit()

    paid_billing = client.get(
        f"/api/billing/businesses/{business['id']}", headers=owner_headers
    )
    assert paid_billing.status_code == 200
    assert paid_billing.json()["is_paid"] is True

    article = client.post(
        f"/api/businesses/{business['id']}/articles",
        headers=owner_headers,
        json={
            "title": "New Lechon Platter",
            "summary": "A new sharing platter is now available.",
            "body": "Try our new family-sized lechon platter every weekend.",
            "article_type": "product_update",
        },
    )
    assert article.status_code == 201, article.text
    article_id = article.json()["id"]
    article_slug = article.json()["slug"]
    assert article.json()["author"]["id"] == owner["id"]

    public_articles = client.get(f"/api/articles?business_id={business['id']}")
    assert public_articles.status_code == 200
    assert public_articles.json()["total"] == 1
    assert public_articles.json()["items"][0]["id"] == article_id
    article_detail = client.get(f"/api/articles/{article_slug}")
    assert article_detail.status_code == 200
    assert article_detail.json()["business"]["id"] == business["id"]

    forbidden_article = client.post(
        f"/api/businesses/{business['id']}/articles",
        headers=reviewer_headers,
        json={
            "title": "Not the owner",
            "body": "This user does not own the listing yet.",
            "article_type": "other",
        },
    )
    assert forbidden_article.status_code == 403

    event_without_date = client.post(
        f"/api/businesses/{business['id']}/articles",
        headers=owner_headers,
        json={
            "title": "Weekend event",
            "body": "Join us for a weekend tasting event.",
            "article_type": "event",
        },
    )
    assert event_without_date.status_code == 400

    event_article = client.post(
        f"/api/businesses/{business['id']}/articles",
        headers=owner_headers,
        json={
            "title": "Weekend tasting event",
            "body": "Join us for a weekend tasting event.",
            "article_type": "event",
            "event_starts_at": "2026-12-12T10:00:00Z",
            "event_ends_at": "2026-12-12T14:00:00Z",
        },
    )
    assert event_article.status_code == 201, event_article.text
    event_id = event_article.json()["id"]

    updated_article = client.patch(
        f"/api/articles/{article_id}",
        headers=owner_headers,
        json={"title": "New Lechon Platter and Rice"},
    )
    assert updated_article.status_code == 200, updated_article.text
    assert updated_article.json()["slug"] != article_slug

    deleted_event = client.delete(
        f"/api/articles/{event_id}", headers=owner_headers
    )
    assert deleted_event.status_code == 204

    filtered = client.get(
        f"/api/businesses?city_id={city_id}&category_id={category_id}&search=Lechon"
    )
    assert filtered.status_code == 200
    listing = filtered.json()
    assert listing["total"] == 1
    assert listing["items"][0]["id"] == business["id"]
    assert listing["items"][0]["city"]["id"] == city_id

    review = client.post(
        f"/api/businesses/{business['id']}/reviews",
        headers=reviewer_headers,
        json={"rating": 5, "comment": "Best lechon in town"},
    )
    assert review.status_code == 201, review.text
    review_id = review.json()["id"]

    duplicate_review = client.post(
        f"/api/businesses/{business['id']}/reviews",
        headers=reviewer_headers,
        json={"rating": 4, "comment": "Second review"},
    )
    assert duplicate_review.status_code == 409

    anonymous_review = client.post(
        f"/api/businesses/{business['id']}/reviews",
        json={"rating": 4, "comment": "No token"},
    )
    assert anonymous_review.status_code == 401

    detail = client.get(f"/api/businesses/{business['id']}").json()
    assert detail["review_count"] == 1
    assert detail["average_rating"] == 5.0

    claim = client.post(
        "/api/claims",
        headers=reviewer_headers,
        json={"business_id": business["id"], "message": "I manage this branch"},
    )
    assert claim.status_code == 201, claim.text
    claim_id = claim.json()["id"]

    duplicate_claim = client.post(
        "/api/claims",
        headers=reviewer_headers,
        json={"business_id": business["id"]},
    )
    assert duplicate_claim.status_code == 409

    pending_claims = client.get("/api/admin/claims?status=pending", headers=admin_headers)
    assert pending_claims.status_code == 200
    assert any(item["id"] == claim_id for item in pending_claims.json())

    forbidden_approval = client.post(
        f"/api/admin/claims/{claim_id}/approve",
        headers=reviewer_headers,
        json={},
    )
    assert forbidden_approval.status_code == 403

    approved_claim = client.post(
        f"/api/admin/claims/{claim_id}/approve",
        headers=admin_headers,
        json={"admin_notes": "Verified ownership documents"},
    )
    assert approved_claim.status_code == 200, approved_claim.text
    assert approved_claim.json()["status"] == "approved"

    old_owner_update = client.patch(
        f"/api/businesses/{business['id']}",
        headers=owner_headers,
        json={"phone": "0999-000-0000"},
    )
    assert old_owner_update.status_code == 403

    new_owner_update = client.patch(
        f"/api/businesses/{business['id']}",
        headers=reviewer_headers,
        json={"phone": "0917-000-0000"},
    )
    assert new_owner_update.status_code == 200, new_owner_update.text
    assert new_owner_update.json()["phone"] == "0917-000-0000"

    mine = client.get("/api/businesses/mine", headers=reviewer_headers)
    assert mine.status_code == 200
    assert any(item["id"] == business["id"] for item in mine.json())

    stats = client.get("/api/admin/stats", headers=admin_headers)
    assert stats.status_code == 200
    assert stats.json()["businesses"] >= 1
    assert stats.json()["reviews"] >= 1

    reviewer_profile = client.get("/api/auth/me", headers=reviewer_headers).json()
    assert reviewer_profile["role"] == "owner"

    supervisor = register(client, "supervisor@example.com", "Supervisor One")
    promoted = client.patch(
        f"/api/admin/users/{supervisor['id']}/role",
        headers=admin_headers,
        json={"role": "supervisor"},
    )
    assert promoted.status_code == 200, promoted.text
    assert promoted.json()["role"] == "supervisor"

    multi = client.patch(
        f"/api/admin/users/{supervisor['id']}/role",
        headers=admin_headers,
        json={"roles": ["editor", "supervisor"]},
    )
    assert multi.status_code == 200, multi.text
    assert set(multi.json()["roles"]) == {"editor", "supervisor"}
    assert multi.json()["role"] == "supervisor"
    multi_headers = login(client, "supervisor@example.com", "password123")
    assert client.get("/api/admin/articles", headers=multi_headers).status_code == 200
    assert client.get("/api/admin/users", headers=multi_headers).status_code == 403
    editor_users = client.get("/api/admin/users?role=editor", headers=admin_headers)
    assert editor_users.status_code == 200
    assert any(item["id"] == supervisor["id"] for item in editor_users.json())

    supervisor_headers = login(client, "supervisor@example.com", "password123")

    supervisor_stats = client.get("/api/admin/stats", headers=supervisor_headers)
    assert supervisor_stats.status_code == 200
    assert client.get("/api/admin/businesses", headers=supervisor_headers).status_code == 200
    assert client.get("/api/admin/claims", headers=supervisor_headers).status_code == 403
    assert client.get("/api/admin/users", headers=supervisor_headers).status_code == 403

    admin_reviews = client.get("/api/admin/reviews", headers=supervisor_headers)
    assert admin_reviews.status_code == 200, admin_reviews.text
    assert any(item["id"] == review_id for item in admin_reviews.json())
    search_reviews = client.get(
        "/api/admin/reviews?search=lechon", headers=supervisor_headers
    )
    assert search_reviews.status_code == 200, search_reviews.text
    assert any(item["id"] == review_id for item in search_reviews.json())

    second = client.post(
        "/api/businesses",
        headers=reviewer_headers,
        json={
            "name": "Supervisor Pending Cafe",
            "description": "Pending review",
            "category_id": category_id,
            "city_id": city_id,
        },
    )
    assert second.status_code == 201, second.text
    second_id = second.json()["id"]
    assert second.json()["status"] == "pending"
    assert (
        client.get(f"/api/businesses/{second_id}", headers=supervisor_headers).status_code
        == 200
    )

    supervisor_approval = client.post(
        f"/api/admin/businesses/{second_id}/approve",
        headers=supervisor_headers,
    )
    assert supervisor_approval.status_code == 200, supervisor_approval.text
    assert supervisor_approval.json()["status"] == "approved"

    supervisor_create = client.post(
        "/api/admin/businesses",
        headers=supervisor_headers,
        json={"name": "Not Allowed", "category_id": category_id, "city_id": city_id},
    )
    assert supervisor_create.status_code == 403

    removed_review = client.delete(f"/api/reviews/{review_id}", headers=supervisor_headers)
    assert removed_review.status_code == 204
    assert client.get(f"/api/businesses/{business['id']}").json()["review_count"] == 0

    deleted = client.delete(f"/api/businesses/{business['id']}", headers=reviewer_headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/businesses/{business['id']}").status_code == 404
    assert client.get(f"/api/articles/{article_slug}").status_code == 404
    second_deleted = client.delete(f"/api/businesses/{second_id}", headers=reviewer_headers)
    assert second_deleted.status_code == 204

    final_stats = client.get("/api/admin/stats", headers=admin_headers).json()
    assert final_stats["businesses"] == 0
    assert final_stats["users"] >= 4
    assert final_stats["reviews"] == 0
    assert final_stats["claims"] == 0


def test_billing_config_and_webhook(client):
    config = client.get("/api/billing/config")
    assert config.status_code == 200
    assert config.json()["enabled"] is False

    webhook = client.post(
        "/api/billing/webhook",
        content=b"{}",
        headers={"stripe-signature": "t=1,v1=bad"},
    )
    assert webhook.status_code == 503


def test_manual_payment_approval_flow(client):
    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    register(client, "manual-owner@example.com", "Manual Owner")
    owner_headers = login(client, "manual-owner@example.com", "password123")
    admin_headers = login(client, "admin@example.com", "adminpassword")

    created = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Manual Payment Cafe",
            "description": "A listing used to verify manual payments.",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert created.status_code == 201, created.text
    business_id = created.json()["id"]
    approved = client.post(
        f"/api/admin/businesses/{business_id}/approve", headers=admin_headers
    )
    assert approved.status_code == 200, approved.text

    no_reference = client.post(
        f"/api/billing/businesses/{business_id}/manual-payments",
        headers=owner_headers,
        json={"method": "bank_transfer"},
    )
    assert no_reference.status_code == 400

    submitted = client.post(
        f"/api/billing/businesses/{business_id}/manual-payments",
        headers=owner_headers,
        json={
            "method": "cash",
            "reference": "OR-1042",
            "notes": "Paid at the office.",
        },
    )
    assert submitted.status_code == 201, submitted.text
    payment_id = submitted.json()["id"]
    assert submitted.json()["status"] == "pending"
    assert submitted.json()["business"]["id"] == business_id

    duplicate = client.post(
        f"/api/billing/businesses/{business_id}/manual-payments",
        headers=owner_headers,
        json={"method": "cash"},
    )
    assert duplicate.status_code == 400

    billing = client.get(
        f"/api/billing/businesses/{business_id}", headers=owner_headers
    )
    assert billing.status_code == 200
    assert billing.json()["is_paid"] is False
    assert billing.json()["manual_payment_pending"] is True
    assert billing.json()["latest_manual_payment"]["id"] == payment_id

    pending = client.get(
        "/api/admin/manual-payments?status=pending", headers=admin_headers
    )
    assert pending.status_code == 200
    assert any(item["id"] == payment_id for item in pending.json())

    forbidden = client.post(
        f"/api/admin/manual-payments/{payment_id}/approve",
        headers=owner_headers,
        json={},
    )
    assert forbidden.status_code == 403

    past_approval = client.post(
        f"/api/admin/manual-payments/{payment_id}/approve",
        headers=admin_headers,
        json={"paid_until": (utcnow() - timedelta(days=1)).isoformat()},
    )
    assert past_approval.status_code == 400

    paid_until = utcnow() + timedelta(days=30)
    approved_payment = client.post(
        f"/api/admin/manual-payments/{payment_id}/approve",
        headers=admin_headers,
        json={"paid_until": paid_until.isoformat(), "admin_notes": "Receipt verified"},
    )
    assert approved_payment.status_code == 200, approved_payment.text
    assert approved_payment.json()["status"] == "approved"
    assert approved_payment.json()["admin_notes"] == "Receipt verified"

    paid_billing = client.get(
        f"/api/billing/businesses/{business_id}", headers=owner_headers
    )
    assert paid_billing.status_code == 200
    assert paid_billing.json()["is_paid"] is True
    assert paid_billing.json()["manual_paid_until"] is not None
    assert paid_billing.json()["manual_payment_pending"] is False

    article = client.post(
        f"/api/businesses/{business_id}/articles",
        headers=owner_headers,
        json={
            "title": "Manual payment update",
            "body": "This update is available after manual payment approval.",
            "article_type": "promo",
        },
    )
    assert article.status_code == 201, article.text
    article_slug = article.json()["slug"]
    public_articles = client.get(f"/api/articles?business_id={business_id}")
    assert public_articles.status_code == 200
    assert public_articles.json()["total"] == 1

    with SessionLocal() as db:
        expired = db.get(Business, business_id)
        expired.manual_paid_until = utcnow() - timedelta(days=1)
        db.add(expired)
        db.commit()

    hidden_articles = client.get(f"/api/articles?business_id={business_id}")
    assert hidden_articles.status_code == 200
    assert hidden_articles.json()["total"] == 0
    assert client.get(f"/api/articles/{article_slug}").status_code == 404

    second = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Manual Rejection Cafe",
            "description": "A listing used to verify rejected payments.",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert second.status_code == 201, second.text
    second_id = second.json()["id"]
    assert (
        client.post(
            f"/api/admin/businesses/{second_id}/approve", headers=admin_headers
        ).status_code
        == 200
    )
    reject_request = client.post(
        f"/api/billing/businesses/{second_id}/manual-payments",
        headers=owner_headers,
        json={"method": "bank_transfer", "reference": "BPI-999"},
    )
    assert reject_request.status_code == 201, reject_request.text
    reject_id = reject_request.json()["id"]
    rejected = client.post(
        f"/api/admin/manual-payments/{reject_id}/reject",
        headers=admin_headers,
        json={"admin_notes": "Reference not found"},
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"
    rejected_billing = client.get(
        f"/api/billing/businesses/{second_id}", headers=owner_headers
    )
    assert rejected_billing.status_code == 200
    assert rejected_billing.json()["is_paid"] is False
    assert rejected_billing.json()["latest_manual_payment"]["status"] == "rejected"
    assert rejected_billing.json()["latest_manual_payment"]["admin_notes"] == "Reference not found"

    rejected_article = client.post(
        f"/api/businesses/{second_id}/articles",
        headers=owner_headers,
        json={
            "title": "Should stay locked",
            "body": "Rejected payments must not unlock publishing.",
            "article_type": "other",
        },
    )
    assert rejected_article.status_code == 402


def test_admin_subscription_approval_flow(client):
    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    register(client, "subscription-owner@example.com", "Subscription Owner")
    owner_headers = login(client, "subscription-owner@example.com", "password123")
    admin_headers = login(client, "admin@example.com", "adminpassword")

    created = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Admin Subscription Cafe",
            "description": "A listing used to verify admin subscription controls.",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert created.status_code == 201, created.text
    business_id = created.json()["id"]
    assert (
        client.post(
            f"/api/admin/businesses/{business_id}/approve", headers=admin_headers
        ).status_code
        == 200
    )

    paid_until = utcnow() + timedelta(days=45)
    approved = client.post(
        f"/api/admin/businesses/{business_id}/subscription/approve",
        headers=admin_headers,
        json={"paid_until": paid_until.isoformat(), "admin_notes": "Approved by admin"},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["is_paid"] is True
    assert approved.json()["article_access_override"] == "approved"
    assert approved.json()["article_access_notes"] == "Approved by admin"

    billing = client.get(
        f"/api/billing/businesses/{business_id}", headers=owner_headers
    )
    assert billing.status_code == 200
    assert billing.json()["is_paid"] is True
    assert billing.json()["article_access_override"] == "approved"

    article = client.post(
        f"/api/businesses/{business_id}/articles",
        headers=owner_headers,
        json={
            "title": "Admin approved update",
            "body": "This article is visible after admin subscription approval.",
            "article_type": "promo",
        },
    )
    assert article.status_code == 201, article.text
    article_slug = article.json()["slug"]
    assert (
        client.get(f"/api/articles?business_id={business_id}").json()["total"] == 1
    )

    disapproved = client.post(
        f"/api/admin/businesses/{business_id}/subscription/disapprove",
        headers=admin_headers,
        json={"admin_notes": "Payment could not be verified"},
    )
    assert disapproved.status_code == 200, disapproved.text
    assert disapproved.json()["is_paid"] is False
    assert disapproved.json()["article_access_override"] == "rejected"
    assert disapproved.json()["article_access_notes"] == "Payment could not be verified"

    locked_billing = client.get(
        f"/api/billing/businesses/{business_id}", headers=owner_headers
    )
    assert locked_billing.status_code == 200
    assert locked_billing.json()["is_paid"] is False
    assert locked_billing.json()["article_access_override"] == "rejected"
    assert locked_billing.json()["article_access_notes"] == "Payment could not be verified"

    public_detail = client.get(f"/api/businesses/{business_id}")
    assert public_detail.status_code == 200
    assert public_detail.json()["article_access_override"] is None
    assert public_detail.json()["article_access_notes"] is None
    public_list = client.get("/api/businesses?search=Admin Subscription Cafe")
    assert public_list.status_code == 200
    public_item = next(
        item for item in public_list.json()["items"] if item["id"] == business_id
    )
    assert public_item["article_access_override"] is None
    assert public_item["article_access_notes"] is None
    owner_detail = client.get(
        f"/api/businesses/{business_id}", headers=owner_headers
    )
    assert owner_detail.status_code == 200
    assert owner_detail.json()["article_access_override"] == "rejected"
    assert (
        owner_detail.json()["article_access_notes"] == "Payment could not be verified"
    )

    assert client.get(f"/api/articles?business_id={business_id}").json()["total"] == 0
    assert client.get(f"/api/articles/{article_slug}").status_code == 404

    blocked_article = client.post(
        f"/api/businesses/{business_id}/articles",
        headers=owner_headers,
        json={
            "title": "Locked article",
            "body": "This must not be created while the subscription is disapproved.",
            "article_type": "other",
        },
    )
    assert blocked_article.status_code == 402

    blocked_payment = client.post(
        f"/api/billing/businesses/{business_id}/manual-payments",
        headers=owner_headers,
        json={"method": "cash"},
    )
    assert blocked_payment.status_code == 400

    with SessionLocal() as db:
        stripe_active = db.get(Business, business_id)
        stripe_active.subscription_status = "active"
        stripe_active.stripe_subscription_id = "sub_admin_override_test"
        db.add(stripe_active)
        db.commit()

    still_locked = client.get(f"/api/articles?business_id={business_id}")
    assert still_locked.status_code == 200
    assert still_locked.json()["total"] == 0

    reset = client.post(
        f"/api/admin/businesses/{business_id}/subscription/reset",
        headers=admin_headers,
        json={},
    )
    assert reset.status_code == 200, reset.text
    assert reset.json()["article_access_override"] is None
    assert reset.json()["is_paid"] is True
    assert client.get(f"/api/articles?business_id={business_id}").json()["total"] == 1


def test_stripe_webhook_updates_subscription(client, monkeypatch):
    monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_webhook")
    monkeypatch.setattr(settings, "stripe_price_id", "price_test_webhook")
    monkeypatch.setattr(settings, "stripe_webhook_secret", "whsec_test_webhook")

    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    register(client, "webhook-owner@example.com", "Webhook Owner")
    owner_headers = login(client, "webhook-owner@example.com", "password123")
    admin_headers = login(client, "admin@example.com", "adminpassword")

    created = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Webhook Test Cafe",
            "description": "A listing used to verify Stripe webhooks.",
            "address": "1 Webhook Street",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert created.status_code == 201, created.text
    business_id = created.json()["id"]
    approved = client.post(
        f"/api/admin/businesses/{business_id}/approve", headers=admin_headers
    )
    assert approved.status_code == 200, approved.text

    payload = {
        "id": "evt_test_subscription",
        "type": "customer.subscription.updated",
        "data": {
            "object": {
                "id": "sub_test_webhook",
                "status": "active",
                "customer": "cus_test_webhook",
                "metadata": {"business_id": str(business_id)},
                "items": {
                    "data": [
                        {
                            "price": {"id": "price_test_webhook"},
                            "current_period_end": int(time.time()) + 3600,
                        }
                    ]
                },
            }
        },
    }
    body = json.dumps(payload).encode()
    timestamp = str(int(time.time()))
    signature = hmac.new(
        b"whsec_test_webhook",
        f"{timestamp}.".encode() + body,
        hashlib.sha256,
    ).hexdigest()

    bad_signature = client.post(
        "/api/billing/webhook",
        content=body,
        headers={"stripe-signature": f"t={timestamp},v1=bad"},
    )
    assert bad_signature.status_code == 400

    webhook = client.post(
        "/api/billing/webhook",
        content=body,
        headers={"stripe-signature": f"t={timestamp},v1={signature}"},
    )
    assert webhook.status_code == 204, webhook.text

    billing = client.get(
        f"/api/billing/businesses/{business_id}", headers=owner_headers
    )
    assert billing.status_code == 200
    assert billing.json()["is_paid"] is True
    assert billing.json()["subscription_status"] == "active"


def test_oauth_endpoints(client):
    providers = client.get("/api/auth/oauth/providers")
    assert providers.status_code == 200
    assert providers.json() == {"google": False, "facebook": False}

    unavailable = client.get("/api/auth/oauth/google/start")
    assert unavailable.status_code == 503

    unknown = client.get("/api/auth/oauth/github/start")
    assert unknown.status_code == 404

    invalid_exchange = client.post(
        "/api/auth/oauth/exchange",
        json={"code": "not-a-valid-exchange-code"},
    )
    assert invalid_exchange.status_code == 401


def test_oauth_user_must_complete_mobile_number(client):
    with SessionLocal() as db:
        user = User(
            email="oauth-phone-required@example.com",
            hashed_password="unused-hash",
            full_name="OAuth Phone Required",
            google_id="google-phone-required",
            email_verified_at=utcnow(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id

    exchanged = client.post(
        "/api/auth/oauth/exchange",
        json={"code": create_oauth_code(user_id)},
    )
    assert exchanged.status_code == 200, exchanged.text
    exchange_data = exchanged.json()
    assert exchange_data["phone_required"] is True
    assert exchange_data["access_token"] is None
    phone_token = exchange_data["phone_token"]
    assert phone_token

    invalid = client.post(
        "/api/auth/oauth/complete-phone",
        json={"phone_token": phone_token, "phone": "0288888888"},
    )
    assert invalid.status_code == 422, invalid.text

    completed = client.post(
        "/api/auth/oauth/complete-phone",
        json={"phone_token": phone_token, "phone": "09171234567"},
    )
    assert completed.status_code == 200, completed.text
    completed_data = completed.json()
    assert completed_data["phone_required"] is False
    assert completed_data["access_token"]

    me = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {completed_data['access_token']}"},
    )
    assert me.status_code == 200, me.text
    assert me.json()["phone"] == "+639171234567"
    assert me.json()["phone_e164"] == "+639171234567"

    invalid_token = client.post(
        "/api/auth/oauth/complete-phone",
        json={
            "phone_token": "not-a-valid-phone-token",
            "phone": "+639171234567",
        },
    )
    assert invalid_token.status_code == 401

    with SessionLocal() as db:
        stored = db.get(User, user_id)
        assert stored is not None
        assert stored.phone == "+639171234567"
        assert stored.phone_e164 == "+639171234567"

    with SessionLocal() as db:
        existing = User(
            email="oauth-phone-existing@example.com",
            hashed_password="unused-hash",
            full_name="OAuth Phone Existing",
            google_id="google-phone-existing",
            phone="+639181234567",
            phone_e164="+639181234567",
            email_verified_at=utcnow(),
        )
        db.add(existing)
        db.commit()
        db.refresh(existing)
        existing_id = existing.id

    existing_exchange = client.post(
        "/api/auth/oauth/exchange",
        json={"code": create_oauth_code(existing_id)},
    )
    assert existing_exchange.status_code == 200, existing_exchange.text
    existing_data = existing_exchange.json()
    assert existing_data["phone_required"] is False
    assert existing_data["access_token"]


def test_oauth_phone_completion_still_requires_two_factor(client):
    with SessionLocal() as db:
        user = User(
            email="oauth-phone-2fa@example.com",
            hashed_password="unused-hash",
            full_name="OAuth Phone 2FA",
            google_id="google-phone-2fa",
            email_verified_at=utcnow(),
            totp_enabled_at=utcnow(),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id

    exchanged = client.post(
        "/api/auth/oauth/exchange",
        json={"code": create_oauth_code(user_id)},
    )
    assert exchanged.status_code == 200, exchanged.text
    phone_token = exchanged.json()["phone_token"]

    completed = client.post(
        "/api/auth/oauth/complete-phone",
        json={"phone_token": phone_token, "phone": "+639171234567"},
    )
    assert completed.status_code == 200, completed.text
    completed_data = completed.json()
    assert completed_data["mfa_required"] is True
    assert completed_data["challenge_token"]
    assert completed_data["access_token"] is None


def test_city_blog_flow(client):
    cities = client.get("/api/cities").json()
    city_id = cities[0]["id"]
    admin_headers = login(client, "admin@example.com", "adminpassword")
    register(client, "blogowner@example.com", "Blog Owner")
    owner_headers = login(client, "blogowner@example.com", "password123")

    forbidden = client.post(
        "/api/admin/city-posts",
        headers=owner_headers,
        json={
            "city_id": city_id,
            "title": "Not allowed",
            "body": "Only admins can publish city blog posts.",
        },
    )
    assert forbidden.status_code == 403

    article = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": city_id,
            "title": "City Blog: Local guide",
            "summary": "A short guide to the city.",
            "body": "Here are the places worth visiting this month.",
            "source_url": "philippinescities.com/old-city-guide/",
            "post_type": "article",
            "is_published": True,
        },
    )
    assert article.status_code == 201, article.text
    article_data = article.json()
    article_id = article_data["id"]
    article_slug = article_data["slug"]
    assert article_data["city"]["id"] == city_id
    assert article_data["post_type"] == "article"
    assert article_data["is_published"] is True
    assert (
        article_data["source_url"]
        == "https://philippinescities.com/old-city-guide/"
    )

    public_list = client.get(f"/api/city-posts?city_id={city_id}&type=article")
    assert public_list.status_code == 200
    assert any(item["id"] == article_id for item in public_list.json()["items"])
    assert client.get(f"/api/city-posts/{article_slug}").status_code == 200

    event_without_date = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": city_id,
            "title": "City Blog: Weekend event",
            "body": "Join the city weekend event.",
            "post_type": "event",
        },
    )
    assert event_without_date.status_code == 400

    event = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": city_id,
            "title": "City Blog: Weekend event",
            "body": "Join the city weekend event.",
            "post_type": "event",
            "event_starts_at": "2026-12-12T10:00:00Z",
            "event_ends_at": "2026-12-12T14:00:00Z",
        },
    )
    assert event.status_code == 201, event.text
    event_id = event.json()["id"]
    event_filter = client.get(f"/api/city-posts?type=event&city_id={city_id}")
    assert event_filter.status_code == 200
    assert any(item["id"] == event_id for item in event_filter.json()["items"])

    draft = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": city_id,
            "title": "City Blog: Draft note",
            "body": "This post should stay hidden until it is published.",
            "is_published": False,
        },
    )
    assert draft.status_code == 201, draft.text
    draft_data = draft.json()
    assert draft_data["is_published"] is False
    assert client.get(f"/api/city-posts/{draft_data['slug']}").status_code == 404

    admin_drafts = client.get(
        "/api/admin/city-posts?published=false&search=Draft note",
        headers=admin_headers,
    )
    assert admin_drafts.status_code == 200
    assert any(item["id"] == draft_data["id"] for item in admin_drafts.json()["items"])

    published_draft = client.patch(
        f"/api/admin/city-posts/{draft_data['id']}",
        headers=admin_headers,
        json={"is_published": True},
    )
    assert published_draft.status_code == 200, published_draft.text
    assert published_draft.json()["is_published"] is True
    assert client.get(f"/api/city-posts/{draft_data['slug']}").status_code == 200

    renamed = client.patch(
        f"/api/admin/city-posts/{article_id}",
        headers=admin_headers,
        json={
            "title": "City Blog: Updated local guide",
            "source_url": "/old-city-guide/",
        },
    )
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["slug"] != article_slug
    assert renamed.json()["source_url"] == "/old-city-guide/"
    redirect = client.get(
        "/api/redirects/resolve", params={"path": "/old-city-guide/"}
    )
    assert redirect.status_code == 200
    assert redirect.json()["path"] == f"/blog/{renamed.json()['slug']}"

    deleted = client.delete(
        f"/api/admin/city-posts/{event_id}", headers=admin_headers
    )
    assert deleted.status_code == 204
    assert client.get(f"/api/city-posts/{event.json()['slug']}").status_code == 404


def test_city_post_parent_child_breadcrumbs(client):
    city_id = client.get("/api/cities").json()[0]["id"]
    admin_headers = login(client, "admin@example.com", "adminpassword")

    def create_post(title: str, parent_id: int | None = None):
        response = client.post(
            "/api/admin/city-posts",
            headers=admin_headers,
            json={
                "city_id": city_id,
                "parent_id": parent_id,
                "title": title,
                "body": f"{title} contains enough detail for the city blog.",
                "is_published": True,
            },
        )
        assert response.status_code == 201, response.text
        return response.json()

    parent = create_post("City Series: Parent guide")
    child = create_post("City Series: Child guide", parent["id"])
    grandchild = create_post("City Series: Grandchild guide", child["id"])

    detail = client.get(f"/api/city-posts/{child['slug']}")
    assert detail.status_code == 200
    data = detail.json()
    assert data["parent_id"] == parent["id"]
    assert [crumb["id"] for crumb in data["breadcrumbs"]] == [parent["id"], child["id"]]
    assert [crumb["id"] for crumb in data["children"]] == [grandchild["id"]]

    options = client.get("/api/city-posts/parent-options")
    assert options.status_code == 200
    assert {option["id"] for option in options.json()} >= {
        parent["id"],
        child["id"],
        grandchild["id"],
    }

    self_parent = client.patch(
        f"/api/admin/city-posts/{child['id']}",
        headers=admin_headers,
        json={"parent_id": child["id"]},
    )
    assert self_parent.status_code == 400

    cycle = client.patch(
        f"/api/admin/city-posts/{parent['id']}",
        headers=admin_headers,
        json={"parent_id": grandchild["id"]},
    )
    assert cycle.status_code == 400


def test_city_post_comments(client):
    city_id = client.get("/api/cities").json()[0]["id"]
    admin_headers = login(client, "admin@example.com", "adminpassword")
    post = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": city_id,
            "title": "City Blog: Comment thread",
            "summary": "A post with reader comments.",
            "body": "Readers can share their thoughts on this city guide.",
            "is_published": True,
        },
    )
    assert post.status_code == 201, post.text
    slug = post.json()["slug"]

    register(client, "commenter@example.com", "City Commenter")
    commenter_headers = login(client, "commenter@example.com", "password123")
    register(client, "other-commenter@example.com", "Other Commenter")
    other_headers = login(client, "other-commenter@example.com", "password123")

    assert client.get(f"/api/city-posts/{slug}/comments").json() == []

    anonymous = client.post(
        f"/api/city-posts/{slug}/comments", json={"body": "Anonymous comment"}
    )
    assert anonymous.status_code == 401

    created = client.post(
        f"/api/city-posts/{slug}/comments",
        headers=commenter_headers,
        json={"body": "  Great local guide!  "},
    )
    assert created.status_code == 201, created.text
    comment = created.json()
    assert comment["body"] == "Great local guide!"
    assert comment["user"]["full_name"] == "City Commenter"

    comments = client.get(f"/api/city-posts/{slug}/comments").json()
    assert len(comments) == 1
    assert comments[0]["id"] == comment["id"]

    forbidden = client.delete(
        f"/api/city-posts/{slug}/comments/{comment['id']}", headers=other_headers
    )
    assert forbidden.status_code == 403

    deleted = client.delete(
        f"/api/city-posts/{slug}/comments/{comment['id']}",
        headers=commenter_headers,
    )
    assert deleted.status_code == 204
    assert client.get(f"/api/city-posts/{slug}/comments").json() == []


def test_city_blog_category_flow(client):
    cities = client.get("/api/cities").json()
    admin_headers = login(client, "admin@example.com", "adminpassword")
    city_id = cities[0]["id"]

    created = client.post(
        "/api/admin/blog-categories",
        headers=admin_headers,
        json={"name": "Test neighborhood news", "description": "Local updates"},
    )
    assert created.status_code == 201, created.text
    category = created.json()
    assert category["slug"] == "test-neighborhood-news"

    duplicate = client.post(
        "/api/admin/blog-categories",
        headers=admin_headers,
        json={"name": "test neighborhood news"},
    )
    assert duplicate.status_code == 409

    public_categories = client.get("/api/blog-categories")
    assert public_categories.status_code == 200
    assert any(item["id"] == category["id"] for item in public_categories.json())

    post = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": city_id,
            "blog_category_id": category["id"],
            "title": "Category assignment test",
            "body": "A city post used to verify blog category assignment.",
            "is_published": True,
        },
    )
    assert post.status_code == 201, post.text
    post_data = post.json()
    assert post_data["blog_category_id"] == category["id"]
    assert post_data["blog_category"]["name"] == category["name"]

    filtered = client.get(
        f"/api/city-posts?blog_category_id={category['id']}"
    )
    assert filtered.status_code == 200
    assert [item["id"] for item in filtered.json()["items"]] == [post_data["id"]]

    detail = client.get(f"/api/city-posts/{post_data['slug']}")
    assert detail.status_code == 200
    assert detail.json()["blog_category"]["id"] == category["id"]

    invalid_post = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": city_id,
            "blog_category_id": 999999,
            "title": "Invalid category test",
            "body": "This post should be rejected for an invalid category.",
        },
    )
    assert invalid_post.status_code == 400

    in_use = client.delete(
        f"/api/admin/blog-categories/{category['id']}", headers=admin_headers
    )
    assert in_use.status_code == 409

    updated = client.patch(
        f"/api/admin/city-posts/{post_data['id']}",
        headers=admin_headers,
        json={"blog_category_id": None},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["blog_category_id"] is None

    renamed = client.patch(
        f"/api/admin/blog-categories/{category['id']}",
        headers=admin_headers,
        json={"name": "Test neighborhood updates"},
    )
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["slug"] == "test-neighborhood-updates"

    deleted_post = client.delete(
        f"/api/admin/city-posts/{post_data['id']}", headers=admin_headers
    )
    assert deleted_post.status_code == 204
    deleted_category = client.delete(
        f"/api/admin/blog-categories/{category['id']}", headers=admin_headers
    )
    assert deleted_category.status_code == 204


def test_blog_contributor_flow(client):
    cities = client.get("/api/cities").json()
    city_id = cities[0]["id"]
    admin_headers = login(client, "admin@example.com", "adminpassword")
    contributor = register(client, "contributor@example.com", "Contributor One")
    register(client, "pendingwriter@example.com", "Pending Writer")
    contributor_headers = login(client, "contributor@example.com", "password123")
    pending_headers = login(client, "pendingwriter@example.com", "password123")
    category = client.post(
        "/api/admin/blog-categories",
        headers=admin_headers,
        json={"name": "Contributor stories"},
    ).json()

    no_access = client.post(
        "/api/contributor/posts",
        headers=contributor_headers,
        json={
            "city_id": city_id,
            "title": "Contributor Workflow: No access",
            "body": "Contributors need admin approval before writing.",
        },
    )
    assert no_access.status_code == 403

    application = client.post(
        "/api/contributor/apply",
        headers=contributor_headers,
        json={
            "message": "I write local travel and community stories.",
            "city_ids": [city_id],
        },
    )
    assert application.status_code == 200, application.text
    assert application.json()["status"] == "pending"
    assert application.json()["can_apply"] is False

    duplicate_application = client.post(
        "/api/contributor/apply",
        headers=contributor_headers,
        json={"message": "Please approve me.", "city_ids": [city_id]},
    )
    assert duplicate_application.status_code == 409

    pending_applications = client.get(
        "/api/admin/contributors?status=pending", headers=admin_headers
    )
    assert pending_applications.status_code == 200
    profile = next(
        item
        for item in pending_applications.json()
        if item["user"]["email"] == "contributor@example.com"
    )
    forbidden_review = client.post(
        f"/api/admin/contributors/{profile['id']}/approve",
        headers=contributor_headers,
        json={},
    )
    assert forbidden_review.status_code == 403

    approved_application = client.post(
        f"/api/admin/contributors/{profile['id']}/approve",
        headers=admin_headers,
        json={"admin_notes": "Approved for city stories."},
    )
    assert approved_application.status_code == 200, approved_application.text
    assert approved_application.json()["status"] == "approved"
    assert [city["id"] for city in approved_application.json()["cities"]] == [city_id]

    contributor_status = client.get(
        "/api/contributor/status", headers=contributor_headers
    )
    assert contributor_status.status_code == 200
    assert contributor_status.json()["status"] == "approved"
    assert contributor_status.json()["can_apply"] is False
    assert [city["id"] for city in contributor_status.json()["cities"]] == [city_id]

    other_city_id = cities[1]["id"]
    forbidden_city_post = client.post(
        "/api/contributor/posts",
        headers=contributor_headers,
        json={
            "city_id": other_city_id,
            "title": "Contributor Workflow: Other city",
            "body": "Contributors can only write for cities assigned by an admin.",
            "submit_for_review": False,
        },
    )
    assert forbidden_city_post.status_code == 403

    expanded_cities = client.patch(
        f"/api/admin/contributors/{profile['id']}/cities",
        headers=admin_headers,
        json={"city_ids": [city_id, other_city_id]},
    )
    assert expanded_cities.status_code == 200, expanded_cities.text
    assert {city["id"] for city in expanded_cities.json()["cities"]} == {
        city_id,
        other_city_id,
    }

    allowed_other_city_post = client.post(
        "/api/contributor/posts",
        headers=contributor_headers,
        json={
            "city_id": other_city_id,
            "title": "Contributor Workflow: Assigned other city",
            "body": "This draft is allowed because an admin assigned the city.",
            "submit_for_review": False,
        },
    )
    assert allowed_other_city_post.status_code == 201, allowed_other_city_post.text

    narrowed_cities = client.patch(
        f"/api/admin/contributors/{profile['id']}/cities",
        headers=admin_headers,
        json={"city_ids": [city_id]},
    )
    assert narrowed_cities.status_code == 200
    assert [city["id"] for city in narrowed_cities.json()["cities"]] == [city_id]

    removed_city_post = client.post(
        "/api/contributor/posts",
        headers=contributor_headers,
        json={
            "city_id": other_city_id,
            "title": "Contributor Workflow: Removed city",
            "body": "This should fail after the admin removes the city assignment.",
            "submit_for_review": False,
        },
    )
    assert removed_city_post.status_code == 403
    assert (
        client.delete(
            f"/api/contributor/posts/{allowed_other_city_post.json()['id']}",
            headers=contributor_headers,
        ).status_code
        == 204
    )

    submitted = client.post(
        "/api/contributor/posts",
        headers=contributor_headers,
        json={
            "city_id": city_id,
            "blog_category_id": category["id"],
            "title": "Contributor Workflow: First story",
            "summary": "A contributor-submitted city story.",
            "body": "This article is waiting for an admin review before publication.",
            "post_type": "article",
            "submit_for_review": True,
        },
    )
    assert submitted.status_code == 201, submitted.text
    submitted_data = submitted.json()
    assert submitted_data["review_status"] == "pending"
    assert submitted_data["is_published"] is False
    assert submitted_data["author"]["id"] == contributor["id"]
    assert submitted_data["blog_category_id"] == category["id"]
    assert submitted_data["blog_category"]["name"] == "Contributor stories"

    hidden = client.get(
        "/api/city-posts?search=Contributor Workflow: First story"
    )
    assert hidden.status_code == 200
    assert hidden.json()["total"] == 0

    pending_posts = client.get(
        "/api/admin/city-posts?review_status=pending&search=Contributor Workflow",
        headers=admin_headers,
    )
    assert pending_posts.status_code == 200
    assert any(item["id"] == submitted_data["id"] for item in pending_posts.json()["items"])

    approved_post = client.post(
        f"/api/admin/city-posts/{submitted_data['id']}/approve",
        headers=admin_headers,
        json={"admin_notes": "Looks good."},
    )
    assert approved_post.status_code == 200, approved_post.text
    assert approved_post.json()["review_status"] == "approved"
    assert approved_post.json()["is_published"] is True
    public_post = client.get(f"/api/city-posts/{submitted_data['slug']}")
    assert public_post.status_code == 200
    assert public_post.json()["review_status"] == "approved"
    assert "review_notes" not in public_post.json()
    assert "reviewed_by" not in public_post.json()

    draft = client.post(
        "/api/contributor/posts",
        headers=contributor_headers,
        json={
            "city_id": city_id,
            "title": "Contributor Workflow: Draft story",
            "body": "This draft will be submitted for review later.",
            "submit_for_review": False,
        },
    )
    assert draft.status_code == 201, draft.text
    assert draft.json()["review_status"] == "draft"

    my_posts = client.get("/api/contributor/posts", headers=contributor_headers)
    assert my_posts.status_code == 200
    assert {item["review_status"] for item in my_posts.json()["items"]} == {
        "approved",
        "draft",
    }

    submitted_draft = client.patch(
        f"/api/contributor/posts/{draft.json()['id']}",
        headers=contributor_headers,
        json={"submit_for_review": True},
    )
    assert submitted_draft.status_code == 200, submitted_draft.text
    assert submitted_draft.json()["review_status"] == "pending"

    rejected = client.post(
        f"/api/admin/city-posts/{draft.json()['id']}/reject",
        headers=admin_headers,
        json={"admin_notes": "Please add more local detail."},
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["review_status"] == "rejected"
    assert rejected.json()["is_published"] is False
    assert client.get(f"/api/city-posts/{draft.json()['slug']}").status_code == 404

    rejected_list = client.get(
        "/api/contributor/posts?status=rejected", headers=contributor_headers
    )
    assert rejected_list.status_code == 200
    assert rejected_list.json()["items"][0]["review_notes"] == "Please add more local detail."

    resubmitted = client.patch(
        f"/api/contributor/posts/{draft.json()['id']}",
        headers=contributor_headers,
        json={
            "body": "This revised draft now includes more local detail and context.",
            "submit_for_review": True,
        },
    )
    assert resubmitted.status_code == 200, resubmitted.text
    assert resubmitted.json()["review_status"] == "pending"
    assert resubmitted.json()["review_notes"] is None

    approved_again = client.post(
        f"/api/admin/city-posts/{draft.json()['id']}/approve",
        headers=admin_headers,
        json={},
    )
    assert approved_again.status_code == 200
    assert approved_again.json()["is_published"] is True

    contributor_delete = client.delete(
        f"/api/contributor/posts/{draft.json()['id']}",
        headers=contributor_headers,
    )
    assert contributor_delete.status_code == 403
    admin_delete = client.delete(
        f"/api/admin/city-posts/{draft.json()['id']}", headers=admin_headers
    )
    assert admin_delete.status_code == 204

    pending_application = client.post(
        "/api/contributor/apply",
        headers=pending_headers,
        json={"message": "I would like to contribute.", "city_ids": [city_id]},
    )
    assert pending_application.status_code == 200
    pending_profile = next(
        item
        for item in client.get(
            "/api/admin/contributors?search=pendingwriter", headers=admin_headers
        ).json()
        if item["user"]["email"] == "pendingwriter@example.com"
    )
    rejected_application = client.post(
        f"/api/admin/contributors/{pending_profile['id']}/reject",
        headers=admin_headers,
        json={"admin_notes": "Please share writing samples first."},
    )
    assert rejected_application.status_code == 200
    assert rejected_application.json()["status"] == "rejected"

    rejected_status = client.get("/api/contributor/status", headers=pending_headers)
    assert rejected_status.status_code == 200
    assert rejected_status.json()["status"] == "rejected"
    assert rejected_status.json()["can_apply"] is True

    reapply = client.post(
        "/api/contributor/apply",
        headers=pending_headers,
        json={"message": "Here are my writing samples.", "city_ids": [city_id]},
    )
    assert reapply.status_code == 200
    assert reapply.json()["status"] == "pending"


def test_writer_profile(client):
    city_id = client.get("/api/cities").json()[0]["id"]
    admin_headers = login(client, "admin@example.com", "adminpassword")
    writer = register(client, "writerprofile@example.com", "Profile Writer")
    writer_headers = login(client, "writerprofile@example.com", "password123")

    forbidden = client.get("/api/contributor/profile", headers=writer_headers)
    assert forbidden.status_code == 403

    applied = client.post(
        "/api/contributor/apply",
        headers=writer_headers,
        json={"message": "I write local guides.", "city_ids": [city_id]},
    )
    assert applied.status_code == 200

    profiles = client.get(
        "/api/admin/contributors?status=pending", headers=admin_headers
    ).json()
    profile_id = next(
        profile["id"]
        for profile in profiles
        if profile["user"]["email"] == "writerprofile@example.com"
    )
    approved = client.post(
        f"/api/admin/contributors/{profile_id}/approve",
        headers=admin_headers,
        json={"admin_notes": "Approved", "city_ids": [city_id]},
    )
    assert approved.status_code == 200, approved.text

    updated = client.patch(
        "/api/contributor/profile",
        headers=writer_headers,
        json={
            "headline": "Local culture writer",
            "bio": "I cover community stories and travel guides.",
            "credentials": "Five years covering local news.",
        },
    )
    assert updated.status_code == 200, updated.text
    profile = updated.json()
    assert profile["headline"] == "Local culture writer"
    assert profile["credentials"] == "Five years covering local news."

    credential = client.get(f"/api/contributor/writers/{writer['id']}").json()
    assert credential["full_name"] == "Profile Writer"
    assert credential["headline"] == "Local culture writer"
    assert credential["bio"] == "I cover community stories and travel guides."
    assert credential["credentials"] == "Five years covering local news."
    assert len(credential["cities"]) == 1
    assert "admin_notes" not in credential

    missing = client.get("/api/contributor/writers/999999")
    assert missing.status_code == 404


def test_cover_image_upload_limit(client):
    from pathlib import Path
    from urllib.parse import urlparse

    register(client, "uploader@example.com", "Cover Uploader")
    headers = login(client, "uploader@example.com", "password123")

    png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    uploaded = client.post(
        "/api/uploads/cover-image",
        headers=headers,
        files={"file": ("cover.png", png, "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text
    payload = uploaded.json()
    assert payload["size"] == len(png)
    assert "/uploads/covers/" in payload["url"]
    path = Path("uploads") / urlparse(payload["url"]).path.removeprefix("/uploads/")
    assert path.exists()
    assert client.get(f"/uploads/{path.relative_to('uploads').as_posix()}").status_code == 200
    path.unlink()

    too_large = b"\x89PNG\r\n\x1a\n" + b"0" * (5 * 1024 * 1024)
    rejected = client.post(
        "/api/uploads/cover-image",
        headers=headers,
        files={"file": ("big.png", too_large, "image/png")},
    )
    assert rejected.status_code == 413


def test_avatar_upload_does_not_require_profile_confirmation(client):
    from pathlib import Path
    from urllib.parse import urlparse

    register(client, "avatar-uploader@example.com", "Avatar Uploader")
    headers = login(client, "avatar-uploader@example.com", "password123")
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 64

    uploaded = client.post(
        "/api/uploads/avatar",
        headers=headers,
        files={"file": ("avatar.png", png, "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text
    payload = uploaded.json()
    assert payload["size"] == len(png)
    assert "/uploads/avatars/" in payload["url"]
    path = Path("uploads") / urlparse(payload["url"]).path.removeprefix("/uploads/")
    assert path.exists()
    path.unlink()


def test_profile_confirmation_only_required_for_phone_changes(client):
    register(client, "phone-change@example.com", "Phone Change")
    headers = login(client, "phone-change@example.com", "password123")

    non_phone = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"display_name": "Updated Name"},
    )
    assert non_phone.status_code == 200, non_phone.text
    assert non_phone.json()["has_password"] is True

    unconfirmed_phone = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"phone": "09181234567"},
    )
    assert unconfirmed_phone.status_code == 428, unconfirmed_phone.text

    confirmation = client.post(
        "/api/auth/confirm-password",
        headers=headers,
        json={"password": "password123"},
    )
    assert confirmation.status_code == 200, confirmation.text
    confirmed_headers = {
        **headers,
        "X-Profile-Confirmation": confirmation.json()["token"],
    }
    updated_phone = client.patch(
        "/api/auth/me",
        headers=confirmed_headers,
        json={"phone": "09181234567"},
    )
    assert updated_phone.status_code == 200, updated_phone.text
    assert updated_phone.json()["phone"] == "+639181234567"

    unchanged_phone = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"phone": "09181234567", "display_name": "Another Name"},
    )
    assert unchanged_phone.status_code == 200, unchanged_phone.text


def test_social_login_user_needs_no_password_confirmation(client):
    with SessionLocal() as db:
        user = User(
            email="social-profile@example.com",
            hashed_password="unused-hash",
            has_password=False,
            full_name="Social Profile",
            google_id="google-social-profile",
            email_verified_at=utcnow(),
            phone_e164="+639171234567",
            phone="+639171234567",
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        user_id = user.id

    exchanged = client.post(
        "/api/auth/oauth/exchange",
        json={"code": create_oauth_code(user_id)},
    )
    assert exchanged.status_code == 200, exchanged.text
    headers = {"Authorization": f"Bearer {exchanged.json()['access_token']}"}

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200, me.text
    assert me.json()["has_password"] is False

    rejected = client.post(
        "/api/auth/confirm-password",
        headers=headers,
        json={"password": "anything"},
    )
    assert rejected.status_code == 400, rejected.text

    updated = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"phone": "09181234567", "display_name": "Social Updated"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["phone"] == "+639181234567"


def test_business_photo_management(client):
    from pathlib import Path
    from urllib.parse import urlparse

    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    register(client, "photo-owner@example.com", "Photo Owner")
    register(client, "photo-stranger@example.com", "Photo Stranger")
    headers = login(client, "photo-owner@example.com", "password123")
    stranger_headers = login(client, "photo-stranger@example.com", "password123")

    created = client.post(
        "/api/businesses",
        headers=headers,
        json={
            "name": "Photo Owner Cafe",
            "description": "A listing with an owner-managed photo gallery.",
            "address": "1 Photo Street",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert created.status_code == 201, created.text
    business = created.json()
    business_id = business["id"]

    png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    rejected = client.post(
        f"/api/businesses/{business_id}/photos",
        headers=stranger_headers,
        files={"file": ("stranger.png", png, "image/png")},
    )
    assert rejected.status_code == 403

    first = client.post(
        f"/api/businesses/{business_id}/photos",
        headers=headers,
        files={"file": ("front.png", png, "image/png")},
    )
    assert first.status_code == 201, first.text
    first_photo = first.json()
    assert first_photo["is_primary"] is True
    first_path = Path("uploads") / urlparse(first_photo["url"]).path.removeprefix("/uploads/")
    assert first_path.exists()

    second = client.post(
        f"/api/businesses/{business_id}/photos",
        headers=headers,
        data={"caption": "Dining area"},
        files={"file": ("dining.png", png, "image/png")},
    )
    assert second.status_code == 201, second.text
    second_photo = second.json()
    assert second_photo["is_primary"] is False
    assert second_photo["caption"] == "Dining area"

    detail = client.get(f"/api/businesses/slug/{business['slug']}", headers=headers).json()
    assert len(detail["photos"]) == 2

    patched = client.patch(
        f"/api/businesses/{business_id}/photos/{second_photo['id']}",
        headers=headers,
        json={"caption": "Main dining area", "is_primary": True},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["caption"] == "Main dining area"
    assert patched.json()["is_primary"] is True

    deleted = client.delete(
        f"/api/businesses/{business_id}/photos/{first_photo['id']}",
        headers=headers,
    )
    assert deleted.status_code == 204, deleted.text
    assert not first_path.exists()

    remaining = client.get(f"/api/businesses/{business_id}/photos").json()
    assert len(remaining) == 1
    assert remaining[0]["is_primary"] is True

    cleanup = client.delete(
        f"/api/businesses/{business_id}/photos/{second_photo['id']}",
        headers=headers,
    )
    assert cleanup.status_code == 204, cleanup.text


def test_business_google_maps_link(client):
    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    register(client, "maps-owner@example.com", "Maps Owner")
    headers = login(client, "maps-owner@example.com", "password123")

    created = client.post(
        "/api/businesses",
        headers=headers,
        json={
            "name": "Map Link Cafe",
            "google_maps_url": "maps.app.goo.gl/abc123",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert created.status_code == 201, created.text
    business = created.json()
    assert business["google_maps_url"] == "https://maps.app.goo.gl/abc123"

    updated = client.patch(
        f"/api/businesses/{business['id']}",
        headers=headers,
        json={"google_maps_url": "https://www.google.com/maps?cid=123"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["google_maps_url"] == "https://www.google.com/maps?cid=123"

    detail = client.get(
        f"/api/businesses/slug/{business['slug']}", headers=headers
    ).json()
    assert detail["google_maps_url"] == "https://www.google.com/maps?cid=123"

    rejected = client.patch(
        f"/api/businesses/{business['id']}",
        headers=headers,
        json={"google_maps_url": "javascript:alert(1)"},
    )
    assert rejected.status_code == 422


def test_city_post_rich_text_is_sanitized(client):
    cities = client.get("/api/cities").json()
    admin_headers = login(client, "admin@example.com", "adminpassword")
    created = client.post(
        "/api/admin/city-posts",
        headers=admin_headers,
        json={
            "city_id": cities[0]["id"],
            "title": "Rich text safety check",
            "body": (
                "<h2>Hello</h2><p>Safe <strong>article</strong> body.</p>"
                '<p><a href="javascript:alert(1)">bad link</a></p>'
                '<p><a href="example.com/path">domain link</a> '
                '<a href="/relative-path">relative link</a> '
                '<a href="metromanila/directory/manila-postal-code/">plain relative</a> '
                '<a data-mce-href="example.org/mce">mce link</a></p>'
                "<script>alert(1)</script>"
            ),
            "is_published": True,
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()["body"]
    assert "<h2>Hello</h2>" in body
    assert "<strong>article</strong>" in body
    assert 'href="https://example.com/path"' in body
    assert 'href="/relative-path"' in body
    assert 'href="metromanila/directory/manila-postal-code/"' in body
    assert 'href="https://example.org/mce"' in body
    assert "javascript:" not in body
    assert "<script" not in body
    public = client.get(f"/api/city-posts/{created.json()['slug']}")
    assert public.status_code == 200
    assert public.json()["body"] == body
    assert client.delete(
        f"/api/admin/city-posts/{created.json()['id']}", headers=admin_headers
    ).status_code == 204


def test_featured_listing_flow(client):
    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    category_id = categories[0]["id"]
    city_id = cities[0]["id"]

    register(client, "featured-owner@example.com", "Featured Owner")
    register(client, "featured-other@example.com", "Featured Other")
    owner_headers = login(client, "featured-owner@example.com", "password123")
    other_headers = login(client, "featured-other@example.com", "password123")
    admin_headers = login(client, "admin@example.com", "adminpassword")

    businesses = []
    for name in ("Featured Order Alpha", "Featured Order Beta"):
        created = client.post(
            "/api/businesses",
            headers=owner_headers,
            json={
                "name": name,
                "description": "Featured listing test business",
                "address": "1 Featured Street",
                "category_id": category_id,
                "city_id": city_id,
            },
        )
        assert created.status_code == 201, created.text
        approved = client.post(
            f"/api/admin/businesses/{created.json()['id']}/approve",
            headers=admin_headers,
        )
        assert approved.status_code == 200, approved.text
        businesses.append(approved.json())

    featured_business = businesses[0]
    other_business = businesses[1]

    stripe_request = client.post(
        f"/api/featured/businesses/{featured_business['id']}/requests",
        headers=owner_headers,
        json={"payment_method": "stripe"},
    )
    assert stripe_request.status_code == 503

    missing_reference = client.post(
        f"/api/featured/businesses/{featured_business['id']}/requests",
        headers=owner_headers,
        json={"payment_method": "bank_transfer"},
    )
    assert missing_reference.status_code == 400

    forbidden = client.post(
        f"/api/featured/businesses/{featured_business['id']}/requests",
        headers=other_headers,
        json={"payment_method": "cash"},
    )
    assert forbidden.status_code == 403

    created_request = client.post(
        f"/api/featured/businesses/{featured_business['id']}/requests",
        headers=owner_headers,
        json={
            "payment_method": "bank_transfer",
            "payment_reference": "BPI-FEATURED-001",
            "message": "Please feature our business in this city and category.",
        },
    )
    assert created_request.status_code == 201, created_request.text
    request_data = created_request.json()
    assert request_data["status"] == "pending"
    assert request_data["payment_status"] == "pending"
    assert request_data["business"]["category"]["id"] == category_id
    assert request_data["business"]["city"]["id"] == city_id
    request_id = request_data["id"]

    duplicate = client.post(
        f"/api/featured/businesses/{featured_business['id']}/requests",
        headers=owner_headers,
        json={"payment_method": "cash"},
    )
    assert duplicate.status_code == 400

    pending = client.get(
        "/api/admin/featured-requests?status=pending", headers=admin_headers
    )
    assert pending.status_code == 200, pending.text
    assert any(item["id"] == request_id for item in pending.json())

    featured_until = (utcnow() + timedelta(days=45)).isoformat()
    approved = client.post(
        f"/api/admin/featured-requests/{request_id}/approve",
        headers=admin_headers,
        json={
            "featured_until": featured_until,
            "admin_notes": "Payment verified.",
        },
    )
    assert approved.status_code == 200, approved.text
    approved_data = approved.json()
    assert approved_data["status"] == "approved"
    assert approved_data["payment_status"] == "paid"
    assert approved_data["featured_until"] is not None

    detail = client.get(f"/api/businesses/{featured_business['id']}")
    assert detail.status_code == 200
    assert detail.json()["is_featured"] is True
    assert detail.json()["featured_until"] is not None

    public_list = client.get(
        f"/api/businesses?city_id={city_id}&category_id={category_id}"
        "&search=Featured Order"
    )
    assert public_list.status_code == 200
    items = public_list.json()["items"]
    assert len(items) == 2
    assert items[0]["id"] == featured_business["id"]
    assert items[0]["is_featured"] is True
    assert items[1]["id"] == other_business["id"]
    assert items[1]["is_featured"] is False

    removed = client.delete(
        f"/api/admin/businesses/{featured_business['id']}/featured",
        headers=admin_headers,
    )
    assert removed.status_code == 204
    detail_after_removal = client.get(
        f"/api/businesses/{featured_business['id']}"
    ).json()
    assert detail_after_removal["is_featured"] is False
    assert detail_after_removal["featured_until"] is None

    rejected_request = client.post(
        f"/api/featured/businesses/{featured_business['id']}/requests",
        headers=owner_headers,
        json={"payment_method": "cash", "payment_notes": "Paid in cash."},
    )
    assert rejected_request.status_code == 201, rejected_request.text
    rejected = client.post(
        f"/api/admin/featured-requests/{rejected_request.json()['id']}/reject",
        headers=admin_headers,
        json={"admin_notes": "Payment could not be verified."},
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"
    assert rejected.json()["payment_status"] == "rejected"


def test_featured_stripe_checkout_webhook(client, monkeypatch):
    from app.routers import featured as featured_router

    monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_featured")
    monkeypatch.setattr(settings, "stripe_featured_price_id", "price_test_featured")
    monkeypatch.setattr(settings, "stripe_webhook_secret", "whsec_test_featured")
    monkeypatch.setattr(
        featured_router,
        "ensure_stripe_customer",
        lambda db, user: "cus_test_featured",
    )
    monkeypatch.setattr(
        featured_router,
        "stripe_request",
        lambda method, path, data=None: {
            "id": "cs_test_featured",
            "url": "https://checkout.stripe.test/featured",
        },
    )

    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    register(client, "featured-stripe@example.com", "Featured Stripe")
    owner_headers = login(client, "featured-stripe@example.com", "password123")
    admin_headers = login(client, "admin@example.com", "adminpassword")

    created = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Featured Stripe Cafe",
            "description": "A listing used to verify featured Stripe checkout.",
            "address": "2 Featured Street",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert created.status_code == 201, created.text
    business_id = created.json()["id"]
    approved = client.post(
        f"/api/admin/businesses/{business_id}/approve", headers=admin_headers
    )
    assert approved.status_code == 200, approved.text

    checkout = client.post(
        f"/api/featured/businesses/{business_id}/requests",
        headers=owner_headers,
        json={"payment_method": "stripe", "message": "Feature us."},
    )
    assert checkout.status_code == 201, checkout.text
    checkout_data = checkout.json()
    assert checkout_data["checkout_url"] == "https://checkout.stripe.test/featured"
    request_id = checkout_data["request"]["id"]
    assert checkout_data["request"]["payment_status"] == "pending"

    payload = {
        "id": "evt_test_featured",
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "id": "cs_test_featured",
                "payment_intent": "pi_test_featured",
                "metadata": {
                    "featured_request_id": str(request_id),
                    "business_id": str(business_id),
                    "purpose": "featured",
                },
            }
        },
    }
    body = json.dumps(payload).encode()
    timestamp = str(int(time.time()))
    signature = hmac.new(
        b"whsec_test_featured",
        f"{timestamp}.".encode() + body,
        hashlib.sha256,
    ).hexdigest()
    webhook = client.post(
        "/api/billing/webhook",
        content=body,
        headers={"stripe-signature": f"t={timestamp},v1={signature}"},
    )
    assert webhook.status_code == 204, webhook.text

    pending = client.get(
        "/api/admin/featured-requests?status=pending", headers=admin_headers
    ).json()
    request_data = next(item for item in pending if item["id"] == request_id)
    assert request_data["payment_status"] == "paid"
    assert request_data["payment_reference"] == "pi_test_featured"

    approved_request = client.post(
        f"/api/admin/featured-requests/{request_id}/approve",
        headers=admin_headers,
        json={"featured_until": (utcnow() + timedelta(days=30)).isoformat()},
    )
    assert approved_request.status_code == 200, approved_request.text
    assert approved_request.json()["status"] == "approved"


def test_editor_role_content_access(client):
    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    admin_headers = login(client, "admin@example.com", "adminpassword")
    editor = register(client, "editor@example.com", "Editor One")
    editor_headers = login(client, "editor@example.com", "password123")

    assigned = client.patch(
        f"/api/admin/users/{editor['id']}/role",
        headers=admin_headers,
        json={"role": "editor"},
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["role"] == "editor"

    assert client.get("/api/admin/stats", headers=editor_headers).status_code == 200
    assert (
        client.get("/api/admin/businesses?status=pending", headers=editor_headers)
        .status_code
        == 200
    )
    assert client.get("/api/admin/articles", headers=editor_headers).status_code == 200
    assert (
        client.get("/api/admin/contributors", headers=editor_headers).status_code
        == 200
    )
    assert client.get("/api/admin/users", headers=editor_headers).status_code == 403
    assert client.get("/api/admin/claims", headers=editor_headers).status_code == 403
    assert (
        client.get("/api/admin/manual-payments", headers=editor_headers).status_code
        == 403
    )

    register(client, "editor-owner@example.com", "Editor Owner")
    owner_headers = login(client, "editor-owner@example.com", "password123")
    business = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Editor Managed Cafe",
            "description": "A listing used to test editor article access.",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert business.status_code == 201, business.text
    business_id = business.json()["id"]
    assert (
        client.post(
            f"/api/admin/businesses/{business_id}/approve", headers=editor_headers
        ).status_code
        == 200
    )

    article = client.post(
        f"/api/businesses/{business_id}/articles",
        headers=editor_headers,
        json={
            "title": "Editor-created draft update",
            "body": "Editors can add content for any business listing.",
            "article_type": "product_update",
            "is_published": False,
        },
    )
    assert article.status_code == 201, article.text
    article_data = article.json()
    assert article_data["is_published"] is False

    all_articles = client.get(
        "/api/admin/articles?search=Editor-created draft update",
        headers=editor_headers,
    )
    assert all_articles.status_code == 200, all_articles.text
    assert any(item["id"] == article_data["id"] for item in all_articles.json()["items"])

    published = client.patch(
        f"/api/articles/{article_data['id']}",
        headers=editor_headers,
        json={"is_published": True},
    )
    assert published.status_code == 200, published.text
    assert published.json()["is_published"] is True

    unpublished = client.patch(
        f"/api/articles/{article_data['id']}",
        headers=editor_headers,
        json={"is_published": False},
    )
    assert unpublished.status_code == 200, unpublished.text
    assert unpublished.json()["is_published"] is False

    city_post = client.post(
        "/api/admin/city-posts",
        headers=editor_headers,
        json={
            "city_id": cities[0]["id"],
            "title": "Editor city desk update",
            "body": "Editors can publish city blog content for readers.",
            "is_published": True,
        },
    )
    assert city_post.status_code == 201, city_post.text
    rejected = client.post(
        f"/api/admin/city-posts/{city_post.json()['id']}/reject",
        headers=editor_headers,
        json={"admin_notes": "Editor review decision."},
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["review_status"] == "rejected"

    assert (
        client.delete(
            f"/api/admin/city-posts/{city_post.json()['id']}",
            headers=editor_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/articles/{article_data['id']}", headers=editor_headers
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/admin/city-posts/{city_post.json()['id']}",
            headers=admin_headers,
        ).status_code
        == 204
    )
    assert (
        client.delete(
            f"/api/articles/{article_data['id']}", headers=admin_headers
        ).status_code
        == 204
    )


def test_account_billing_summary(client):
    categories = client.get("/api/categories").json()
    cities = client.get("/api/cities").json()
    register(client, "account-billing@example.com", "Account Billing")
    register(client, "account-billing-other@example.com", "Other Billing")
    owner_headers = login(client, "account-billing@example.com", "password123")
    other_headers = login(client, "account-billing-other@example.com", "password123")
    admin_headers = login(client, "admin@example.com", "adminpassword")

    created = client.post(
        "/api/businesses",
        headers=owner_headers,
        json={
            "name": "Account Billing Cafe",
            "description": "A listing used to verify the account billing summary.",
            "category_id": categories[0]["id"],
            "city_id": cities[0]["id"],
        },
    )
    assert created.status_code == 201, created.text
    business_id = created.json()["id"]
    assert (
        client.post(
            f"/api/admin/businesses/{business_id}/approve", headers=admin_headers
        ).status_code
        == 200
    )

    payment = client.post(
        f"/api/billing/businesses/{business_id}/manual-payments",
        headers=owner_headers,
        json={"method": "cash", "reference": "ACCOUNT-001"},
    )
    assert payment.status_code == 201, payment.text
    payment_id = payment.json()["id"]

    account = client.get("/api/billing/account", headers=owner_headers)
    assert account.status_code == 200, account.text
    summary = account.json()
    assert summary["active_article_subscriptions"] == 0
    assert summary["active_featured_listings"] == 0
    assert summary["pending_payments"] == 1
    assert summary["has_stripe_customer"] is False
    assert len(summary["businesses"]) == 1
    item = summary["businesses"][0]
    assert item["business"]["id"] == business_id
    assert item["business"]["category"]["id"] == categories[0]["id"]
    assert item["article"]["manual_payment_pending"] is True
    assert item["article"]["latest_manual_payment"]["id"] == payment_id
    assert len(item["manual_payments"]) == 1
    assert item["featured_requests"] == []

    approved_payment = client.post(
        f"/api/admin/manual-payments/{payment_id}/approve",
        headers=admin_headers,
        json={"paid_until": (utcnow() + timedelta(days=30)).isoformat()},
    )
    assert approved_payment.status_code == 200, approved_payment.text

    featured_request = client.post(
        f"/api/featured/businesses/{business_id}/requests",
        headers=owner_headers,
        json={"payment_method": "cash", "payment_notes": "Paid in cash."},
    )
    assert featured_request.status_code == 201, featured_request.text
    featured_id = featured_request.json()["id"]

    account = client.get("/api/billing/account", headers=owner_headers)
    assert account.status_code == 200, account.text
    summary = account.json()
    assert summary["active_article_subscriptions"] == 1
    assert summary["active_featured_listings"] == 0
    assert summary["pending_payments"] == 1
    item = summary["businesses"][0]
    assert item["article"]["is_paid"] is True
    assert item["article"]["latest_manual_payment"]["status"] == "approved"
    assert item["featured"]["pending_request"]["id"] == featured_id
    assert item["featured_requests"][0]["id"] == featured_id

    approved_featured = client.post(
        f"/api/admin/featured-requests/{featured_id}/approve",
        headers=admin_headers,
        json={"featured_until": (utcnow() + timedelta(days=30)).isoformat()},
    )
    assert approved_featured.status_code == 200, approved_featured.text

    account = client.get("/api/billing/account", headers=owner_headers)
    assert account.status_code == 200, account.text
    summary = account.json()
    assert summary["active_featured_listings"] == 1
    assert summary["pending_payments"] == 0
    item = summary["businesses"][0]
    assert item["featured"]["is_featured"] is True
    assert item["featured"]["latest_request"]["status"] == "approved"
    assert len(item["featured_requests"]) == 1

    other_account = client.get("/api/billing/account", headers=other_headers)
    assert other_account.status_code == 200
    assert other_account.json()["businesses"] == []
    assert other_account.json()["pending_payments"] == 0

    assert client.get("/api/billing/account").status_code == 401


def test_forgot_and_reset_password(client, monkeypatch):
    from app.routers import auth as auth_router

    sent = {}

    def fake_send(to_email, full_name, token):
        sent["to_email"] = to_email
        sent["full_name"] = full_name
        sent["token"] = token
        return True

    monkeypatch.setattr(auth_router, "send_password_reset_email", fake_send)

    register(client, "reset-me@example.com", "Reset Me")

    # Unknown email should still return generic success
    resp = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})
    assert resp.status_code == 200, resp.text

    resp = client.post("/api/auth/forgot-password", json={"email": "reset-me@example.com"})
    assert resp.status_code == 200, resp.text
    assert "token" in sent

    bad = client.post("/api/auth/reset-password", json={"token": "bad-token-value-123456", "password": "newpassword123"})
    assert bad.status_code == 400

    ok = client.post("/api/auth/reset-password", json={"token": sent["token"], "password": "newpassword123"})
    assert ok.status_code == 200, ok.text

    # old password fails, new works
    old_login = client.post("/api/auth/login", data={"username": "reset-me@example.com", "password": "password123"})
    assert old_login.status_code == 401
    new_login = client.post("/api/auth/login", data={"username": "reset-me@example.com", "password": "newpassword123"})
    assert new_login.status_code == 200, new_login.text


def test_registration_rejects_disposable_email(client):
    response = client.post(
        "/api/auth/register",
        json={
            "email": "spam@mailinator.com",
            "password": "password123",
            "full_name": "Spam User",
            "phone": "+639171234567",
        },
    )
    assert response.status_code == 400, response.text
    assert "permanent email" in response.json()["detail"]


def test_registration_requires_turnstile_when_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "turnstile_secret_key", "turnstile-test-secret")
    response = client.post(
        "/api/auth/register",
        json={
            "email": "challenge@example.com",
            "password": "password123",
            "full_name": "Challenge User",
            "phone": "+639171234567",
        },
    )
    assert response.status_code == 400, response.text
    assert "verification challenge" in response.json()["detail"]


def test_registration_rate_limit(client, monkeypatch):
    with SessionLocal() as db:
        db.query(AuthRateLimit).delete()
        db.commit()
    monkeypatch.setattr(settings, "auth_rate_limit_enabled", True)
    monkeypatch.setattr(settings, "auth_register_ip_limit", 2)
    monkeypatch.setattr(settings, "auth_register_email_limit", 10)
    for index in range(2):
        response = client.post(
            "/api/auth/register",
            json={
                "email": f"rate-limit-{index}@example.com",
                "password": "password123",
                "full_name": f"Rate Limit {index}",
                "phone": "+639171234567",
            },
        )
        assert response.status_code == 201, response.text
    blocked = client.post(
        "/api/auth/register",
        json={
            "email": "rate-limit-3@example.com",
            "password": "password123",
            "full_name": "Rate Limit 3",
            "phone": "+639171234567",
        },
    )
    assert blocked.status_code == 429, blocked.text
    assert blocked.headers["retry-after"]


def test_registration_slowapi_burst_limit(client, monkeypatch):
    monkeypatch.setattr(settings, "auth_rate_limit_enabled", False)
    monkeypatch.setattr(settings, "auth_register_rate_limit", "2/minute")
    monkeypatch.setattr(limiter, "enabled", True)
    limiter.reset()
    try:
        for index in range(2):
            response = client.post(
                "/api/auth/register",
                json={
                    "email": f"burst-limit-{index}@example.com",
                    "password": "password123",
                    "full_name": f"Burst Limit {index}",
                    "phone": "+639171234567",
                },
            )
            assert response.status_code == 201, response.text
        blocked = client.post(
            "/api/auth/register",
            json={
                "email": "burst-limit-3@example.com",
                "password": "password123",
                "full_name": "Burst Limit 3",
                "phone": "+639171234567",
            },
        )
    finally:
        limiter.reset()
        monkeypatch.setattr(limiter, "enabled", False)
    assert blocked.status_code == 429, blocked.text
    assert blocked.headers["retry-after"]
    assert "Too many requests" in blocked.json()["detail"]


def test_registration_validates_payload(client):
    invalid_payloads = (
        {
            "email": "missing-phone@example.com",
            "password": "password123",
            "full_name": "Missing Phone",
        },
        {
            "email": "invalid-name@example.com",
            "password": "password123",
            "full_name": "<script>spam</script>",
            "phone": "+639171234567",
        },
        {
            "email": "invalid-phone@example.com",
            "password": "password123",
            "full_name": "Invalid Phone",
            "phone": "call me",
        },
        {
            "email": "wrong-country@example.com",
            "password": "password123",
            "full_name": "Wrong Country",
            "phone": "+14155552671",
        },
        {
            "email": "landline-phone@example.com",
            "password": "password123",
            "full_name": "Landline Phone",
            "phone": "0288888888",
        },
        {
            "email": "weak-password@example.com",
            "password": "onlyletters",
            "full_name": "Weak Password",
            "phone": "+639171234567",
        },
        {
            "email": "long-password@example.com",
            "password": "a1" * 40,
            "full_name": "Long Password",
            "phone": "+639171234567",
        },
    )
    for payload in invalid_payloads:
        response = client.post("/api/auth/register", json=payload)
        assert response.status_code == 422, response.text


def test_validation_errors_do_not_echo_submitted_values(client):
    response = client.post(
        "/api/auth/register",
        json={
            "email": "validation-leak@example.com",
            "password": "Zz9!x",
            "full_name": "Validation Leak",
            "phone": "+639171234567",
        },
    )
    assert response.status_code == 422
    assert "Zz9!x" not in response.text


def test_registration_normalizes_valid_payload(client):
    response = client.post(
        "/api/auth/register",
        json={
            "email": "  Normalized@Example.COM  ",
            "password": "password123",
            "full_name": "  Juan   Dela Cruz  ",
            "phone": "  +63 917 123 4567  ",
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["email"] == "normalized@example.com"
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == "normalized@example.com").one()
        assert user.full_name == "Juan Dela Cruz"
        assert user.phone == "+639171234567"
        assert user.phone_e164 == "+639171234567"


def test_registration_cleans_up_stale_unverified_users(client):
    with SessionLocal() as db:
        stale = User(
            email="stale-unverified@example.com",
            hashed_password="unused-hash",
            full_name="Stale Unverified",
        )
        db.add(stale)
        db.flush()
        stale.created_at = utcnow() - timedelta(hours=72)
        db.commit()
    response = client.post(
        "/api/auth/register",
        json={
            "email": "cleanup-trigger@example.com",
            "password": "password123",
            "full_name": "Cleanup Trigger",
            "phone": "+639171234567",
        },
    )
    assert response.status_code == 201, response.text
    with SessionLocal() as db:
        assert (
            db.query(User)
            .filter(User.email == "stale-unverified@example.com")
            .first()
            is None
        )


def test_unverified_session_is_rejected(client):
    email = "session-unverified@example.com"
    register(client, email, "Session Unverified")
    token = login(client, email, "password123")
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        user.email_verified_at = None
        db.add(user)
        db.commit()
    response = client.get("/api/auth/me", headers=token)
    assert response.status_code == 403
    assert "confirm your email" in response.json()["detail"].lower()


def test_two_factor_authentication(client):
    register(client, "twofactor@example.com", "Two Factor")
    headers = login(client, "twofactor@example.com", "password123")

    setup = client.post("/api/auth/2fa/setup", headers=headers)
    assert setup.status_code == 200, setup.text
    setup_data = setup.json()
    secret = setup_data["secret"]
    assert setup_data["otpauth_url"].startswith("otpauth://totp/")
    assert setup_data["qr_data_url"].startswith("data:image/svg+xml;base64,")

    code = pyotp.TOTP(secret).now()
    enabled = client.post(
        "/api/auth/2fa/enable", headers=headers, json={"code": code}
    )
    assert enabled.status_code == 200, enabled.text
    recovery_codes = enabled.json()["recovery_codes"]
    assert len(recovery_codes) == 8

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200, me.text
    assert me.json()["two_factor_enabled"] is True

    duplicate_setup = client.post("/api/auth/2fa/setup", headers=headers)
    assert duplicate_setup.status_code == 409

    challenge = client.post(
        "/api/auth/login",
        data={"username": "twofactor@example.com", "password": "password123"},
    )
    assert challenge.status_code == 200, challenge.text
    challenge_data = challenge.json()
    assert challenge_data["mfa_required"] is True
    assert challenge_data["access_token"] is None
    challenge_token = challenge_data["challenge_token"]

    invalid = client.post(
        "/api/auth/2fa/verify",
        json={"challenge_token": challenge_token, "code": "000000"},
    )
    assert invalid.status_code == 401

    verified = client.post(
        "/api/auth/2fa/verify",
        json={
            "challenge_token": challenge_token,
            "code": pyotp.TOTP(secret).now(),
        },
    )
    assert verified.status_code == 200, verified.text
    two_factor_headers = {
        "Authorization": f"Bearer {verified.json()['access_token']}"
    }
    assert client.get("/api/auth/me", headers=two_factor_headers).status_code == 200

    recovery_challenge = client.post(
        "/api/auth/login",
        data={"username": "twofactor@example.com", "password": "password123"},
    ).json()["challenge_token"]
    recovery_login = client.post(
        "/api/auth/2fa/verify",
        json={
            "challenge_token": recovery_challenge,
            "code": recovery_codes[0],
        },
    )
    assert recovery_login.status_code == 200, recovery_login.text

    reused_challenge = client.post(
        "/api/auth/login",
        data={"username": "twofactor@example.com", "password": "password123"},
    ).json()["challenge_token"]
    reused = client.post(
        "/api/auth/2fa/verify",
        json={"challenge_token": reused_challenge, "code": recovery_codes[0]},
    )
    assert reused.status_code == 401

    disabled = client.post(
        "/api/auth/2fa/disable",
        headers=two_factor_headers,
        json={
            "password": "password123",
            "code": pyotp.TOTP(secret).now(),
        },
    )
    assert disabled.status_code == 200, disabled.text

    direct_login = client.post(
        "/api/auth/login",
        data={"username": "twofactor@example.com", "password": "password123"},
    )
    assert direct_login.status_code == 200, direct_login.text
    assert direct_login.json()["access_token"]


def test_business_brand_branch_invitations_and_permissions(client, monkeypatch):
    from app.routers import businesses as business_router

    sent = {}

    def fake_send(to_email, business_name, inviter_name, role_label, token, expires_hours):
        sent["email"] = to_email
        sent["business"] = business_name
        sent["role"] = role_label
        sent["token"] = token
        return True

    monkeypatch.setattr(business_router, "send_business_invitation_email", fake_send)

    category_id = client.get("/api/categories").json()[0]["id"]
    city_id = client.get("/api/cities").json()[0]["id"]
    admin_headers = login(client, "admin@example.com", "adminpassword")

    brand_owner = register(client, "brand-owner@example.com", "Brand Owner")
    manager = register(client, "branch-manager@example.com", "Branch Manager")
    staff = register(client, "branch-staff@example.com", "Branch Staff")

    brand_owner_headers = login(client, "brand-owner@example.com", "password123")
    manager_headers = login(client, "branch-manager@example.com", "password123")
    staff_headers = login(client, "branch-staff@example.com", "password123")

    brand = client.post(
        "/api/businesses",
        headers=brand_owner_headers,
        json={
            "name": "Island Coffee Brand",
            "description": "A Philippine coffee brand with many branches.",
            "website": "https://www.islandcoffee.example.com",
            "category_id": category_id,
            "city_id": city_id,
        },
    )
    assert brand.status_code == 201, brand.text
    brand_id = brand.json()["id"]

    approved_brand = client.post(
        f"/api/admin/businesses/{brand_id}/approve", headers=admin_headers
    )
    assert approved_brand.status_code == 200, approved_brand.text

    branch = client.post(
        "/api/businesses",
        headers=brand_owner_headers,
        json={
            "name": "Island Coffee Makati",
            "address": "123 Ayala Avenue",
            "parent_id": brand_id,
            "category_id": category_id,
            "city_id": city_id,
        },
    )
    assert branch.status_code == 201, branch.text
    branch_data = branch.json()
    branch_id = branch_data["id"]
    assert branch_data["parent_id"] == brand_id
    assert branch_data["owner"]["id"] == brand_owner["id"]

    approved_branch = client.post(
        f"/api/admin/businesses/{branch_id}/approve", headers=admin_headers
    )
    assert approved_branch.status_code == 200, approved_branch.text

    branch_detail = client.get(
        f"/api/businesses/{branch_id}", headers=brand_owner_headers
    ).json()
    assert [item["id"] for item in branch_detail["lineage"]] == [brand_id, branch_id]
    assert branch_detail["my_role"] == "owner"

    brand_detail = client.get(f"/api/businesses/{brand_id}").json()
    assert [item["id"] for item in brand_detail["branches"]] == [branch_id]

    bad_parent = client.post(
        "/api/businesses",
        headers=brand_owner_headers,
        json={
            "name": "Island Coffee Third Level",
            "parent_id": branch_id,
            "category_id": category_id,
            "city_id": city_id,
        },
    )
    assert bad_parent.status_code == 400
    assert bad_parent.json()["detail"] == "A branch cannot be used as a parent brand"

    self_parent = client.patch(
        f"/api/businesses/{brand_id}",
        headers=brand_owner_headers,
        json={"parent_id": brand_id},
    )
    assert self_parent.status_code == 400
    assert self_parent.json()["detail"] == "A listing cannot be its own parent"

    manager_invite = client.post(
        f"/api/businesses/{branch_id}/invitations",
        headers=brand_owner_headers,
        json={
            "email": manager["email"],
            "role": "branch_manager",
            "message": "Please manage the Makati branch.",
        },
    )
    assert manager_invite.status_code == 201, manager_invite.text
    assert manager_invite.json()["token"] is None
    assert sent["email"] == manager["email"]
    assert sent["role"] == "branch manager"

    manager_invitations = client.get(
        "/api/invitations/mine", headers=manager_headers
    ).json()
    assert any(item["business_id"] == branch_id for item in manager_invitations)

    accepted = client.post(
        "/api/invitations/accept",
        headers=manager_headers,
        json={"token": sent["token"]},
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["status"] == "accepted"

    team = client.get(
        f"/api/businesses/{branch_id}/team", headers=brand_owner_headers
    ).json()
    manager_member = next(item for item in team if item["user_id"] == manager["id"])
    assert manager_member["role"] == "branch_manager"

    wrong_user_accept = client.post(
        "/api/invitations/accept",
        headers=staff_headers,
        json={"token": sent["token"]},
    )
    assert wrong_user_accept.status_code == 400

    branch_update = client.patch(
        f"/api/businesses/{branch_id}",
        headers=manager_headers,
        json={
            "hours": "Mon-Sat 7am-7pm",
            "promo_headline": "Weekend latte promo",
            "promo_details": "Buy one latte, get one free on Saturdays.",
        },
    )
    assert branch_update.status_code == 200, branch_update.text
    assert branch_update.json()["hours"] == "Mon-Sat 7am-7pm"

    forbidden_name = client.patch(
        f"/api/businesses/{branch_id}",
        headers=manager_headers,
        json={"name": "Renamed Without Permission"},
    )
    assert forbidden_name.status_code == 403

    verified_branch = client.get(
        f"/api/businesses/{branch_id}", headers=manager_headers
    ).json()
    assert verified_branch["verification_status"] == "verified"
    assert verified_branch["my_role"] == "branch_manager"

    staff_invite = client.post(
        f"/api/businesses/{branch_id}/invitations",
        headers=brand_owner_headers,
        json={"email": staff["email"], "role": "staff"},
    )
    assert staff_invite.status_code == 201, staff_invite.text
    staff_accept = client.post(
        "/api/invitations/accept",
        headers=staff_headers,
        json={"token": sent["token"]},
    )
    assert staff_accept.status_code == 200, staff_accept.text

    staff_promo = client.patch(
        f"/api/businesses/{branch_id}",
        headers=staff_headers,
        json={"promo_headline": "Staff updated promo"},
    )
    assert staff_promo.status_code == 200, staff_promo.text
    staff_address = client.patch(
        f"/api/businesses/{branch_id}",
        headers=staff_headers,
        json={"address": "Staff cannot change this"},
    )
    assert staff_address.status_code == 403

    verification = client.post(
        f"/api/businesses/{brand_id}/verification",
        headers=brand_owner_headers,
        json={
            "method": "registration",
            "reference": "REG-123456",
            "notes": "Business registration certificate submitted.",
        },
    )
    assert verification.status_code == 200, verification.text
    assert verification.json()["status"] == "pending"

    pending_verifications = client.get(
        "/api/admin/verifications", headers=admin_headers
    ).json()
    verification_id = next(
        item["id"] for item in pending_verifications if item["business_id"] == brand_id
    )

    approved_verification = client.post(
        f"/api/admin/verifications/{verification_id}/approve",
        headers=admin_headers,
        json={"admin_notes": "Registration verified."},
    )
    assert approved_verification.status_code == 200, approved_verification.text
    assert approved_verification.json()["status"] == "verified"

    verified_brand = client.get(f"/api/businesses/{brand_id}").json()
    assert verified_brand["verification_status"] == "verified"


def test_admin_user_profile_management(client):
    admin_headers = login(client, "admin@example.com", "adminpassword")
    admin_profile = client.get("/api/auth/me", headers=admin_headers).json()
    target = register(client, "managed-user@example.com", "Managed User")
    other = register(client, "managed-other@example.com", "Other User")

    detail = client.get(f"/api/admin/users/{target['id']}", headers=admin_headers)
    assert detail.status_code == 200, detail.text
    assert detail.json()["full_name"] == "Managed User"
    assert detail.json()["email_verified_at"] is not None
    assert client.get(f"/api/admin/users/{target['id']}").status_code == 401

    target_headers = login(client, "managed-user@example.com", "password123")
    assert (
        client.get(f"/api/admin/users/{target['id']}", headers=target_headers).status_code
        == 403
    )
    category = client.get("/api/categories").json()[0]
    city = client.get("/api/cities").json()[0]
    owned_business = client.post(
        "/api/businesses",
        headers=target_headers,
        json={
            "name": "Managed User Business",
            "description": "A listing owned by a user that will be deleted.",
            "category_id": category["id"],
            "city_id": city["id"],
        },
    )
    assert owned_business.status_code == 201, owned_business.text

    conflict = client.patch(
        f"/api/admin/users/{target['id']}",
        headers=admin_headers,
        json={"email": other["email"]},
    )
    assert conflict.status_code == 409, conflict.text

    changed_email = client.patch(
        f"/api/admin/users/{target['id']}",
        headers=admin_headers,
        json={"email": "managed-updated@example.com"},
    )
    assert changed_email.status_code == 200, changed_email.text
    assert changed_email.json()["email"] == "managed-updated@example.com"
    assert changed_email.json()["email_verified_at"] is None

    updated = client.patch(
        f"/api/admin/users/{target['id']}",
        headers=admin_headers,
        json={
            "full_name": "Managed User Updated",
            "phone": "09170000000",
            "avatar_url": "https://example.com/avatar.png",
            "is_active": False,
            "email_verified": True,
        },
    )
    assert updated.status_code == 200, updated.text
    updated_data = updated.json()
    assert updated_data["full_name"] == "Managed User Updated"
    assert updated_data["phone"] == "09170000000"
    assert updated_data["avatar_url"] == "https://example.com/avatar.png"
    assert updated_data["is_active"] is False
    assert updated_data["email_verified_at"] is not None

    self_deactivate = client.patch(
        f"/api/admin/users/{admin_profile['id']}",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert self_deactivate.status_code == 400

    self_delete = client.delete(
        f"/api/admin/users/{admin_profile['id']}", headers=admin_headers
    )
    assert self_delete.status_code == 400

    deleted = client.delete(
        f"/api/admin/users/{target['id']}", headers=admin_headers
    )
    assert deleted.status_code == 204, deleted.text
    assert (
        client.get(f"/api/admin/users/{target['id']}", headers=admin_headers).status_code
        == 404
    )
    with SessionLocal() as db:
        retained_business = db.get(Business, owned_business.json()["id"])
        assert retained_business is not None
        assert retained_business.owner_id is None


def test_api_rejects_untrusted_hosts(client):
    response = client.get("/api/health", headers={"host": "evil.example"})
    assert response.status_code == 400


def test_api_adds_security_headers(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "default-src 'none'" in response.headers["content-security-policy"]

    auth_response = client.get("/api/auth/oauth/providers")
    assert auth_response.headers["cache-control"] == "no-store"


def test_api_restricts_cors_origins(client):
    allowed = client.options(
        "/api/health",
        headers={
            "origin": "http://localhost:3000",
            "access-control-request-method": "GET",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:3000"

    denied = client.options(
        "/api/health",
        headers={
            "origin": "https://evil.example",
            "access-control-request-method": "GET",
        },
    )
    assert "access-control-allow-origin" not in denied.headers


def test_api_rejects_unsupported_content_types(client):
    response = client.post(
        "/api/auth/forgot-password",
        content=b'{"email":"person@example.com"}',
        headers={"content-type": "text/plain"},
    )
    assert response.status_code == 415
    assert response.json()["detail"] == "Unsupported content type"


def test_api_rejects_oversized_json_bodies(client):
    body = b'{"email":"' + b"a" * settings.max_json_body_bytes + b'@example.com"}'
    response = client.post(
        "/api/auth/forgot-password",
        content=body,
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 413
    assert response.json()["detail"] == "Request body is too large"


def test_api_rejects_unknown_payload_fields(client):
    response = client.post(
        "/api/auth/forgot-password",
        json={"email": "person@example.com", "is_admin": True},
    )
    assert response.status_code == 422


def test_api_rejects_unsafe_url_fields():
    from pydantic import ValidationError

    from app.schemas import BusinessCreate

    with pytest.raises(ValidationError):
        BusinessCreate(
            name="Unsafe Business",
            category_id=1,
            city_id=1,
            website="javascript:alert(1)",
        )


def test_admin_branding_settings_and_upload(client):
    from pathlib import Path
    from urllib.parse import urlparse

    admin = login(client, "admin@example.com", "adminpassword")

    saved = client.patch(
        "/api/admin/settings",
        headers=admin,
        json={
            "site_logo_url": "https://cdn.example.com/logo.png",
            "site_favicon_url": "https://cdn.example.com/favicon.ico",
        },
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["site_logo_url"] == "https://cdn.example.com/logo.png"
    assert saved.json()["site_favicon_url"] == "https://cdn.example.com/favicon.ico"

    public = client.get("/api/settings/public")
    assert public.status_code == 200, public.text
    assert public.json()["site_logo_url"] == "https://cdn.example.com/logo.png"
    assert public.json()["site_favicon_url"] == "https://cdn.example.com/favicon.ico"

    png = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    uploaded = client.post(
        "/api/uploads/branding",
        headers=admin,
        files={"file": ("logo.png", png, "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text
    payload = uploaded.json()
    assert "/uploads/branding/" in payload["url"]
    path = Path("uploads") / urlparse(payload["url"]).path.removeprefix("/uploads/")
    assert path.exists()
    path.unlink()

    ico = b"\x00\x00\x01\x00" + b"0" * 64
    uploaded_ico = client.post(
        "/api/uploads/branding",
        headers=admin,
        files={"file": ("favicon.ico", ico, "image/x-icon")},
    )
    assert uploaded_ico.status_code == 201, uploaded_ico.text
    ico_path = (
        Path("uploads")
        / urlparse(uploaded_ico.json()["url"]).path.removeprefix("/uploads/")
    )
    assert ico_path.suffix == ".ico"
    ico_path.unlink()

    register(client, "branding-user@example.com", "Branding User")
    user_headers = login(client, "branding-user@example.com", "password123")
    denied = client.post(
        "/api/uploads/branding",
        headers=user_headers,
        files={"file": ("logo.png", png, "image/png")},
    )
    assert denied.status_code == 403, denied.text

    cleared = client.patch(
        "/api/admin/settings",
        headers=admin,
        json={"site_logo_url": None, "site_favicon_url": None},
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["site_logo_url"] is None
    assert cleared.json()["site_favicon_url"] is None
