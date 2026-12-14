import time

from fastapi import FastAPI
from starlette.testclient import TestClient

from app.cache import CachedResponse, ResponseCache, ResponseCacheMiddleware, canonical_cache_key


def _app():
    app = FastAPI()
    calls = {"items": 0}

    @app.get("/api/items")
    def list_items():
        calls["items"] += 1
        return {"count": calls["items"]}

    @app.post("/api/items")
    def create_item():
        return {"ok": True}

    app.add_middleware(
        ResponseCacheMiddleware,
        enabled=True,
        api_prefix="/api",
        ttl_seconds=60,
        max_entries=16,
        max_item_bytes=1024 * 1024,
        excluded_prefixes=("/admin",),
    )
    return app, calls


def test_response_cache_hits_and_revalidates_with_etag():
    app, calls = _app()
    with TestClient(app) as client:
        first = client.get("/api/items")
        assert first.status_code == 200
        assert first.json() == {"count": 1}
        assert first.headers["x-cache"] == "MISS"
        assert first.headers["cache-control"].startswith("public, max-age=60")
        etag = first.headers["etag"]

        second = client.get("/api/items")
        assert second.json() == {"count": 1}
        assert second.headers["x-cache"] == "HIT"
        assert calls["items"] == 1

        revalidated = client.get("/api/items", headers={"If-None-Match": etag})
        assert revalidated.status_code == 304
        assert revalidated.headers["x-cache"] == "HIT"
        assert revalidated.content == b""
        assert calls["items"] == 1


def test_response_cache_clears_on_mutations():
    app, calls = _app()
    with TestClient(app) as client:
        assert client.get("/api/items").json() == {"count": 1}
        assert client.get("/api/items").headers["x-cache"] == "HIT"

        assert client.post("/api/items", json={}).status_code == 200

        refreshed = client.get("/api/items")
        assert refreshed.json() == {"count": 2}
        assert refreshed.headers["x-cache"] == "MISS"


def test_response_cache_skips_authenticated_requests():
    app, calls = _app()
    with TestClient(app) as client:
        first = client.get("/api/items", headers={"Authorization": "Bearer test"})
        second = client.get("/api/items", headers={"Authorization": "Bearer test"})
        assert first.json() == {"count": 1}
        assert second.json() == {"count": 2}
        assert "x-cache" not in first.headers
        assert calls["items"] == 2


def test_response_cache_expires_entries():
    cache = ResponseCache(ttl_seconds=10, max_entries=2, max_item_bytes=1000)
    entry = CachedResponse(
        status=200,
        headers=(),
        body=b"{}",
        etag='W/"test"',
        expires_at=time.monotonic() + 10,
    )
    cache.set("key", entry)
    assert cache.get("key") is not None
    assert cache.get("key", now=entry.expires_at) is None


def test_response_cache_discards_stale_writes_after_clear():
    cache = ResponseCache(ttl_seconds=10, max_entries=2, max_item_bytes=1000)
    generation = cache.generation
    cache.clear()
    entry = CachedResponse(
        status=200,
        headers=(),
        body=b"{}",
        etag='W/"test"',
        expires_at=time.monotonic() + 10,
    )
    cache.set("key", entry, expected_generation=generation)
    assert cache.get("key") is None


def test_canonical_cache_key_sorts_query_parameters():
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/api/businesses",
        "query_string": b"b=2&a=1",
        "headers": [(b"host", b"api.example.com")],
    }
    assert canonical_cache_key(scope) == "GET api.example.com/api/businesses?a=1&b=2"
