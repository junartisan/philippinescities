from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from app.database import SessionLocal
from app.models import User, utcnow


def _login(client, email: str, password: str = "password123") -> dict[str, str]:
    response = client.post(
        "/api/auth/login",
        data={"username": email, "password": password},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _register(client, prefix: str) -> tuple[dict, dict[str, str]]:
    email = f"{prefix}-{uuid4().hex[:10]}@example.com"
    response = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "password123",
            "full_name": f"{prefix} Tester",
            "phone": "+639171234567",
        },
    )
    assert response.status_code == 201, response.text
    with SessionLocal() as db:
        user = db.query(User).filter(User.email == email).one()
        user.email_verified_at = utcnow()
        db.add(user)
        db.commit()
        db.refresh(user)
        payload = {"id": user.id, "email": user.email, "full_name": user.full_name}
    return payload, _login(client, email)


def _pickleball_category(client) -> dict:
    catalog = client.get("/api/v1/catalog")
    assert catalog.status_code == 200, catalog.text
    pillars = catalog.json()
    assert len(pillars) == 8
    coaching = next(
        pillar for pillar in pillars if pillar["slug"] == "personal-coaching-tutoring-skill-mastery"
    )
    sports = next(child for child in coaching["children"] if child["slug"] == "sports-athletic-coaching")
    return next(child for child in sports["children"] if child["slug"] == "pickleball-coaching")


def _confirm_profile(
    client, headers: dict[str, str], password: str = "password123"
) -> dict[str, str]:
    response = client.post(
        "/api/auth/confirm-password",
        headers=headers,
        json={"password": password},
    )
    assert response.status_code == 200, response.text
    return {
        **headers,
        "X-Profile-Confirmation": response.json()["token"],
    }


def _set_provider_city(client, headers: dict[str, str], psgc_code: str) -> None:
    response = client.patch(
        "/api/v1/profile",
        headers=_confirm_profile(client, headers),
        json={
            "display_name": "Coach Tester",
            "primary_psgc_code": psgc_code,
            "barangay": "Test Barangay",
            "is_provider_active": True,
        },
    )
    assert response.status_code == 200, response.text
    assert response.json()["user"]["primary_psgc_code"] == psgc_code


def _create_card(client, headers: dict[str, str], category_id: int, city_code: str, title: str) -> dict:
    response = client.post(
        "/api/v1/profile/service-cards",
        headers=headers,
        json={
            "category_id": category_id,
            "title": title,
            "bio": "Structured pickleball coaching for all levels.",
            "fulfillment_modes": ["WALK_IN", "HOME_SERVICE", "ONLINE_REMOTE"],
            "covered_psgc_codes": [city_code],
            "pricing_model": "SESSION",
            "base_price_php": "1200.00",
            "price_notes": "Court fees may be added depending on venue.",
            "is_available_today": True,
            "dynamic_attributes": {
                "certifications": ["PPF Level 1", "PPF Level 2"],
                "dupr_id": "DUPR-TEST-123",
                "dupr_score": 4.25,
                "dupr_verified": True,
                "target_tiers": ["Beginner / Under 3.0", "Intermediate / 3.0-3.9"],
                "pricing_matrix": {
                    "one_on_one_private": 1200,
                    "semi_private": 800,
                    "small_group_clinic": 500,
                    "remote_video_analysis": 600,
                },
                "court_fee_included": False,
                "provides_balls": True,
                "provides_ball_machine": True,
                "loaner_paddles_available": True,
                "home_courts": ["Test Pickleball Club"],
            },
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_service_marketplace_provider_booking_review_flow(client):
    category = _pickleball_category(client)
    assert category["attribute_schema"]["properties"]["target_tiers"]["items"]["enum"]
    assert category["allowed_fulfillment_modes"] == ["WALK_IN", "HOME_SERVICE", "ONLINE_REMOTE"]

    city_response = client.get("/api/v1/locations/cities", params={"q": "Quezon"})
    assert city_response.status_code == 200, city_response.text
    quezon = next(city for city in city_response.json() if city["psgc_code"] == "1374040000")

    provider, provider_headers = _register(client, "provider")
    _set_provider_city(client, provider_headers, quezon["psgc_code"])

    invalid = client.post(
        "/api/v1/profile/service-cards",
        headers=provider_headers,
        json={
            "category_id": category["id"],
            "title": "Invalid pickleball card",
            "fulfillment_modes": ["ONLINE_REMOTE"],
            "dynamic_attributes": {"dupr_score": 4.0},
        },
    )
    assert invalid.status_code == 422, invalid.text
    assert "target_tiers" in invalid.text

    card = _create_card(
        client,
        provider_headers,
        category["id"],
        quezon["psgc_code"],
        "Quezon City Pickleball Coaching",
    )
    assert card["provider"]["id"] == provider["id"]
    assert card["category_slug"] == "pickleball-coaching"
    assert card["dynamic_attributes"]["dupr_score"] == 4.25

    search = client.get(
        "/api/v1/cities/quezon-city/services/pickleball-coaching",
        params={"fulfillment_mode": "HOME_SERVICE"},
    )
    assert search.status_code == 200, search.text
    result = search.json()
    assert result["city"]["psgc_code"] == quezon["psgc_code"]
    assert len(result["local_providers"]) == 1
    assert result["local_providers"][0]["id"] == card["id"]

    profile = client.get(f"/api/v1/providers/{provider['id']}")
    assert profile.status_code == 200, profile.text
    assert profile.json()["service_cards"][0]["id"] == card["id"]

    seeker, seeker_headers = _register(client, "seeker")
    booking_response = client.post(
        "/api/v1/bookings",
        headers=seeker_headers,
        json={
            "service_card_id": card["id"],
            "fulfillment_mode": "HOME_SERVICE",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
            "location_details": {"address": "Test Court, Quezon City"},
        },
    )
    assert booking_response.status_code == 201, booking_response.text
    booking = booking_response.json()
    assert booking["status"] == "REQUESTED"
    assert booking["seeker_id"] == seeker["id"]

    provider_bookings = client.get(
        "/api/v1/bookings", headers=provider_headers, params={"role": "provider"}
    )
    assert provider_bookings.status_code == 200, provider_bookings.text
    assert provider_bookings.json()[0]["id"] == booking["id"]

    for next_status in ("CONFIRMED", "COMPLETED"):
        update = client.patch(
            f"/api/v1/bookings/{booking['id']}/status",
            headers=provider_headers,
            json={"status": next_status},
        )
        assert update.status_code == 200, update.text
        assert update.json()["status"] == next_status

    seeker_bookings = client.get("/api/v1/bookings", headers=seeker_headers)
    assert seeker_bookings.status_code == 200, seeker_bookings.text
    completed = seeker_bookings.json()[0]
    assert completed["can_review"] is True

    review = client.post(
        f"/api/v1/bookings/{booking['id']}/review",
        headers=seeker_headers,
        json={
            "punctuality_score": 5,
            "skill_score": 5,
            "communication_score": 4,
            "value_score": 5,
            "comment": "Great session and clear drills.",
        },
    )
    assert review.status_code == 201, review.text
    assert review.json()["skill_score"] == 5

    duplicate = client.post(
        f"/api/v1/bookings/{booking['id']}/review",
        headers=seeker_headers,
        json={
            "punctuality_score": 4,
            "skill_score": 4,
            "communication_score": 4,
            "value_score": 4,
        },
    )
    assert duplicate.status_code == 409

    updated_profile = client.get(f"/api/v1/providers/{provider['id']}")
    assert updated_profile.status_code == 200, updated_profile.text
    summary = updated_profile.json()["review_summary"]
    assert summary["review_count"] == 1
    assert summary["overall"] == 4.75

    unified = client.get("/api/v1/profile", headers=seeker_headers)
    assert unified.status_code == 200, unified.text
    assert unified.json()["bookings_as_seeker"][0]["id"] == booking["id"]
    assert unified.json()["user"]["display_name"] is None


def test_service_search_falls_back_to_non_local_providers(client):
    category = _pickleball_category(client)
    cebu_card = _create_card(
        client,
        _second_provider(client, "0730600000"),
        category["id"],
        "0730600000",
        "Cebu Pickleball Coaching",
    )
    search = client.get("/api/v1/cities/manila/services/pickleball-coaching")
    assert search.status_code == 200, search.text
    result = search.json()
    assert result["fallback_providers"]
    assert result["fallback_reason"]
    assert cebu_card["id"] in {item["id"] for item in result["fallback_providers"]}


def _second_provider(client, city_code: str) -> dict[str, str]:
    _, headers = _register(client, "fallback-provider")
    _set_provider_city(client, headers, city_code)
    return headers


def _admin_headers(client) -> dict[str, str]:
    return _login(client, "admin@example.com", "adminpassword")


def test_draft_cards_are_private_and_self_booking_is_blocked(client):
    category = _pickleball_category(client)
    quezon = client.get("/api/v1/locations/cities", params={"q": "Quezon"}).json()[0]
    provider, headers = _register(client, "draft-provider")
    _set_provider_city(client, headers, quezon["psgc_code"])

    draft = client.post(
        "/api/v1/profile/service-cards",
        headers=headers,
        json={
            "category_id": category["id"],
            "title": "Draft pickleball card",
            "fulfillment_modes": ["ONLINE_REMOTE"],
            "dynamic_attributes": {"target_tiers": ["Beginner / Under 3.0"]},
            "status": "DRAFT",
        },
    )
    assert draft.status_code == 201, draft.text
    assert draft.json()["status"] == "DRAFT"
    assert client.get(f"/api/v1/service-cards/{draft.json()['id']}").status_code == 404

    card = _create_card(
        client, headers, category["id"], quezon["psgc_code"], "Self Booking Card"
    )
    self_booking = client.post(
        "/api/v1/bookings",
        headers=headers,
        json={
            "service_card_id": card["id"],
            "fulfillment_mode": "HOME_SERVICE",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        },
    )
    assert self_booking.status_code == 400, self_booking.text


def test_booking_status_transitions_are_enforced(client):
    category = _pickleball_category(client)
    quezon = client.get("/api/v1/locations/cities", params={"q": "Quezon"}).json()[0]
    provider, provider_headers = _register(client, "transition-provider")
    _set_provider_city(client, provider_headers, quezon["psgc_code"])
    card = _create_card(
        client, provider_headers, category["id"], quezon["psgc_code"], "Transition Card"
    )

    _, seeker_headers = _register(client, "transition-seeker")
    created = client.post(
        "/api/v1/bookings",
        headers=seeker_headers,
        json={
            "service_card_id": card["id"],
            "fulfillment_mode": "HOME_SERVICE",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        },
    )
    assert created.status_code == 201, created.text
    booking_id = created.json()["id"]

    seeker_confirm = client.patch(
        f"/api/v1/bookings/{booking_id}/status",
        headers=seeker_headers,
        json={"status": "CONFIRMED"},
    )
    assert seeker_confirm.status_code == 403, seeker_confirm.text

    for next_status in ("CONFIRMED", "COMPLETED"):
        update = client.patch(
            f"/api/v1/bookings/{booking_id}/status",
            headers=provider_headers,
            json={"status": next_status},
        )
        assert update.status_code == 200, update.text

    seeker_cancel_completed = client.patch(
        f"/api/v1/bookings/{booking_id}/status",
        headers=seeker_headers,
        json={"status": "CANCELLED"},
    )
    assert seeker_cancel_completed.status_code == 409, seeker_cancel_completed.text


def test_admin_service_verification_and_card_moderation(client):
    category = _pickleball_category(client)
    quezon = client.get("/api/v1/locations/cities", params={"q": "Quezon"}).json()[0]
    provider, headers = _register(client, "admin-flow-provider")
    _set_provider_city(client, headers, quezon["psgc_code"])
    card = _create_card(
        client, headers, category["id"], quezon["psgc_code"], "Moderated Card"
    )

    submitted = client.post(
        "/api/v1/profile/verifications",
        headers=headers,
        json={
            "type": "TESDA_NC",
            "credential_number": "NC-12345",
            "document_url": "https://example.com/cert.pdf",
        },
    )
    assert submitted.status_code == 201, submitted.text
    verification = submitted.json()
    assert verification["status"] == "PENDING"

    admin = _admin_headers(client)
    assert client.get("/api/admin/services/overview", headers=admin).status_code == 200
    assert client.get("/api/admin/services/bookings", headers=admin).status_code == 200

    listing = client.get(
        "/api/admin/services/verifications?status=PENDING", headers=admin
    )
    assert listing.status_code == 200, listing.text
    assert any(item["id"] == verification["id"] for item in listing.json())

    approved = client.post(
        f"/api/admin/services/verifications/{verification['id']}/approve",
        headers=admin,
        json={"admin_notes": "Credentials verified"},
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "VERIFIED"
    assert approved.json()["admin_notes"] == "Credentials verified"

    profile = client.get(f"/api/v1/providers/{provider['id']}")
    assert profile.status_code == 200, profile.text
    badges = {item["type"] for item in profile.json()["verifications"]}
    assert "TESDA_NC" in badges

    paused = client.patch(
        f"/api/admin/services/cards/{card['id']}",
        headers=admin,
        json={"status": "PAUSED"},
    )
    assert paused.status_code == 200, paused.text
    assert paused.json()["status"] == "PAUSED"
    assert client.get(f"/api/v1/service-cards/{card['id']}").status_code == 404

    assert client.get("/api/admin/services/cards", headers=headers).status_code == 403


def test_service_card_keyword_search_uses_live_listings(client):
    category = _pickleball_category(client)
    quezon = client.get("/api/v1/locations/cities", params={"q": "Quezon"}).json()[0]
    manila = client.get("/api/v1/locations/cities", params={"q": "Manila"}).json()[0]

    _, qc_headers = _register(client, "kw-qc-provider")
    _set_provider_city(client, qc_headers, quezon["psgc_code"])
    _create_card(
        client, qc_headers, category["id"], quezon["psgc_code"], "Sunrise Pickleball Clinic"
    )

    _, manila_headers = _register(client, "kw-manila-provider")
    _set_provider_city(client, manila_headers, manila["psgc_code"])
    _create_card(
        client, manila_headers, category["id"], manila["psgc_code"], "Sunset Pickleball Clinic"
    )

    found = client.get("/api/v1/service-cards", params={"q": "pickleball"})
    assert found.status_code == 200, found.text
    titles = {card["title"] for card in found.json()}
    assert {"Sunrise Pickleball Clinic", "Sunset Pickleball Clinic"} <= titles

    local_first = client.get(
        "/api/v1/service-cards",
        params={"q": "pickleball", "city": quezon["slug"]},
    )
    assert local_first.status_code == 200, local_first.text
    assert local_first.json()[0]["title"] == "Sunrise Pickleball Clinic"

    filtered = client.get(
        "/api/v1/service-cards",
        params={"q": "pickleball", "category": category["slug"]},
    )
    assert filtered.status_code == 200, filtered.text
    assert filtered.json()
    assert all(card["category_id"] == category["id"] for card in filtered.json())

    draft = client.post(
        "/api/v1/profile/service-cards",
        headers=qc_headers,
        json={
            "category_id": category["id"],
            "title": "Hidden Pickleball Draft",
            "fulfillment_modes": ["ONLINE_REMOTE"],
            "status": "DRAFT",
            "dynamic_attributes": {"target_tiers": ["Beginner / Under 3.0"]},
        },
    )
    assert draft.status_code == 201, draft.text
    after = client.get("/api/v1/service-cards", params={"q": "hidden pickleball"})
    assert after.status_code == 200, after.text
    assert all(card["title"] != "Hidden Pickleball Draft" for card in after.json())


def test_booking_notifications_and_read_state(client):
    category = _pickleball_category(client)
    quezon = client.get("/api/v1/locations/cities", params={"q": "Quezon"}).json()[0]
    _, provider_headers = _register(client, "notify-provider")
    _set_provider_city(client, provider_headers, quezon["psgc_code"])
    card = _create_card(
        client, provider_headers, category["id"], quezon["psgc_code"], "Notify Card"
    )

    _, seeker_headers = _register(client, "notify-seeker")
    created = client.post(
        "/api/v1/bookings",
        headers=seeker_headers,
        json={
            "service_card_id": card["id"],
            "fulfillment_mode": "HOME_SERVICE",
            "scheduled_at": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
        },
    )
    assert created.status_code == 201, created.text
    booking_id = created.json()["id"]

    provider_items = client.get("/api/v1/notifications", headers=provider_headers)
    assert provider_items.status_code == 200, provider_items.text
    requests = provider_items.json()
    target = next(
        item for item in requests if item["related_booking_id"] == booking_id
    )
    assert target["type"] == "BOOKING_REQUESTED"
    assert target["is_read"] is False

    unread = client.get(
        "/api/v1/notifications/unread-count", headers=provider_headers
    )
    assert unread.status_code == 200, unread.text
    assert unread.json()["count"] == len(requests)

    read = client.post(
        f"/api/v1/notifications/{target['id']}/read", headers=provider_headers
    )
    assert read.status_code == 200, read.text
    assert read.json()["is_read"] is True
    assert (
        client.post(
            f"/api/v1/notifications/{target['id']}/read", headers=seeker_headers
        ).status_code
        == 404
    )

    seeker_items = client.get("/api/v1/notifications", headers=seeker_headers)
    assert seeker_items.status_code == 200, seeker_items.text
    assert any(
        item["related_booking_id"] == booking_id for item in seeker_items.json()
    )

    confirmed = client.patch(
        f"/api/v1/bookings/{booking_id}/status",
        headers=provider_headers,
        json={"status": "CONFIRMED"},
    )
    assert confirmed.status_code == 200, confirmed.text
    seeker_after = client.get("/api/v1/notifications", headers=seeker_headers)
    assert any(
        item["title"] == "Booking confirmed"
        and item["related_booking_id"] == booking_id
        for item in seeker_after.json()
    )

    mark_all = client.post(
        "/api/v1/notifications/read-all", headers=seeker_headers
    )
    assert mark_all.status_code == 200, mark_all.text
    assert mark_all.json()["updated"] >= 1
    assert (
        client.get(
            "/api/v1/notifications/unread-count", headers=seeker_headers
        ).json()["count"]
        == 0
    )
    unread_only = client.get(
        "/api/v1/notifications",
        headers=seeker_headers,
        params={"unread_only": True},
    )
    assert unread_only.status_code == 200, unread_only.text
    assert unread_only.json() == []


def test_admin_can_send_service_notifications(client):
    quezon = client.get("/api/v1/locations/cities", params={"q": "Quezon"}).json()[0]
    provider, provider_headers = _register(client, "admin-notify-provider")
    _set_provider_city(client, provider_headers, quezon["psgc_code"])

    admin = _admin_headers(client)
    broadcast = client.post(
        "/api/admin/services/notifications",
        headers=admin,
        json={
            "broadcast_providers": True,
            "title": "Provider reminder",
            "body": "Please keep your service cards up to date.",
            "link": "/services/account",
        },
    )
    assert broadcast.status_code == 200, broadcast.text
    assert broadcast.json()["recipients"] >= 1

    items = client.get("/api/v1/notifications", headers=provider_headers)
    assert items.status_code == 200, items.text
    assert any(
        item["type"] == "ADMIN_MESSAGE" and item["title"] == "Provider reminder"
        for item in items.json()
    )

    targeted = client.post(
        "/api/admin/services/notifications",
        headers=admin,
        json={
            "email": provider["email"].upper(),
            "title": "Direct note",
            "body": "This message is just for you.",
        },
    )
    assert targeted.status_code == 200, targeted.text
    assert targeted.json()["recipients"] == 1

    missing = client.post(
        "/api/admin/services/notifications",
        headers=admin,
        json={
            "email": "nobody@example.com",
            "title": "Missing user",
            "body": "No such account exists.",
        },
    )
    assert missing.status_code == 404, missing.text

    no_target = client.post(
        "/api/admin/services/notifications",
        headers=admin,
        json={"title": "No target", "body": "Missing audience"},
    )
    assert no_target.status_code == 422, no_target.text

    forbidden = client.post(
        "/api/admin/services/notifications",
        headers=provider_headers,
        json={
            "broadcast_providers": True,
            "title": "Not allowed",
            "body": "Providers cannot broadcast.",
        },
    )
    assert forbidden.status_code == 403, forbidden.text


def test_profile_address_requires_confirmation_and_stays_private(client):
    user, headers = _register(client, "address")
    quezon = client.get("/api/v1/locations/cities", params={"q": "Quezon"}).json()[0]
    payload = {
        "display_name": "Address Tester",
        "additional_phones": ["09181234567"],
        "primary_psgc_code": quezon["psgc_code"],
        "address": "123 Rizal Street",
        "address_line2": "Unit 2B",
        "barangay": "Barangay San Antonio",
        "postal_code": "1100",
        "google_maps_url": "https://maps.app.goo.gl/example",
        "landmark_note": "Blue gate beside the bakery.",
        "is_provider_active": True,
    }

    unconfirmed = client.patch(
        "/api/v1/profile", headers=headers, json=payload
    )
    assert unconfirmed.status_code == 428, unconfirmed.text

    wrong = client.post(
        "/api/auth/confirm-password",
        headers=headers,
        json={"password": "wrong-password"},
    )
    assert wrong.status_code == 401, wrong.text

    confirmed = _confirm_profile(client, headers)
    saved = client.patch("/api/v1/profile", headers=confirmed, json=payload)
    assert saved.status_code == 200, saved.text
    profile_user = saved.json()["user"]
    assert profile_user["address"] == "123 Rizal Street"
    assert profile_user["address_line2"] == "Unit 2B"
    assert profile_user["postal_code"] == "1100"
    assert profile_user["additional_phones"] == ["+639181234567"]
    assert profile_user["primary_city"] == quezon["name"]
    assert profile_user["province"] == quezon["province"]

    invalid_postal = client.patch(
        "/api/v1/profile",
        headers=_confirm_profile(client, headers),
        json={"postal_code": "12"},
    )
    assert invalid_postal.status_code == 422, invalid_postal.text

    public = client.get(f"/api/v1/providers/{user['id']}")
    assert public.status_code == 200, public.text
    public_profile = public.json()
    assert public_profile["barangay"] == "Barangay San Antonio"
    assert public_profile["primary_city"] == quezon["name"]
    for private_field in (
        "address",
        "address_line2",
        "postal_code",
        "google_maps_url",
        "landmark_note",
        "additional_phones",
    ):
        if private_field == "landmark_note":
            assert public_profile[private_field] == payload["landmark_note"]
        else:
            assert private_field not in public_profile


def test_change_password_invalidates_profile_confirmation(client):
    user, headers = _register(client, "password-change")
    confirmed = _confirm_profile(client, headers)

    changed = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={
            "current_password": "password123",
            "new_password": "newpassword123",
        },
    )
    assert changed.status_code == 200, changed.text

    stale = client.patch(
        "/api/v1/profile",
        headers=confirmed,
        json={"additional_phones": ["09181234567"]},
    )
    assert stale.status_code == 428, stale.text

    new_headers = _login(client, user["email"], "newpassword123")
    fresh = _confirm_profile(client, new_headers, "newpassword123")
    allowed = client.patch(
        "/api/v1/profile",
        headers=fresh,
        json={
            "additional_phones": ["09181234567"],
            "display_name": "Fresh confirmation",
        },
    )
    assert allowed.status_code == 200, allowed.text
    assert allowed.json()["user"]["display_name"] == "Fresh confirmation"


def test_account_update_requires_confirmation_and_syncs_phone(client):
    user, headers = _register(client, "account-update")

    unconfirmed = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"display_name": "Unconfirmed"},
    )
    assert unconfirmed.status_code == 200, unconfirmed.text
    assert unconfirmed.json()["display_name"] == "Unconfirmed"

    unconfirmed_phone = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"phone": "09181234567"},
    )
    assert unconfirmed_phone.status_code == 428, unconfirmed_phone.text

    confirmed = _confirm_profile(client, headers)
    updated = client.patch(
        "/api/auth/me",
        headers=confirmed,
        json={
            "display_name": "Updated Name",
            "phone": "09171234567",
            "additional_phones": ["+63 918 123 4567", "09991234567"],
        },
    )
    assert updated.status_code == 200, updated.text
    payload = updated.json()
    assert payload["display_name"] == "Updated Name"
    assert payload["phone"] == "+639171234567"
    assert payload["phone_e164"] == "+639171234567"
    assert payload["additional_phones"] == [
        "+639181234567",
        "+639991234567",
    ]

    duplicate = client.patch(
        "/api/auth/me",
        headers=_confirm_profile(client, headers),
        json={"additional_phones": ["+639171234567"]},
    )
    assert duplicate.status_code == 422, duplicate.text

    old_password_change = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={
            "current_password": "wrong-password",
            "new_password": "newpassword123",
        },
    )
    assert old_password_change.status_code == 400, old_password_change.text
