"""/scrape behaviour: structured errors, valid items, timeout, exceptions, clipping,
and the single-write-path guard on requirements.txt."""
import asyncio
import pathlib

from fastapi.testclient import TestClient

from app import registry
from app.config import settings
from app.main import app
from app.models import ItemIn


def _payload(key, **kw):
    base = {"scraper_key": key, "source_id": 1, "language": "fr"}
    base.update(kw)
    return base


def test_unknown_key_returns_structured_error_not_500():
    with TestClient(app) as client:
        r = client.post("/scrape", json=_payload("does_not_exist"))
        assert r.status_code == 200  # NOT a 500
        body = r.json()
        assert body["status"] == "error"
        assert "unknown scraper_key" in body["error_message"]
        assert body["items"] == []
        assert body["items_found"] == 0


def test_stub_scraper_returns_valid_items():
    async def stub(ctx):
        return [
            ItemIn(source_id=ctx.source_id, language=ctx.language, url="https://x/a", title="A"),
            ItemIn(source_id=ctx.source_id, language=ctx.language, url="https://x/b", title="B"),
        ]

    registry.register("t_stub")(stub)
    try:
        with TestClient(app) as client:
            r = client.post("/scrape", json=_payload("t_stub"))
            body = r.json()
            assert body["status"] == "ok"
            assert body["items_found"] == 2
            assert body["items"][0]["title"] == "A"
            assert body["items"][0]["source_id"] == 1  # source identity came from the request
            assert body["items"][0]["language"] == "fr"
    finally:
        registry.unregister("t_stub")


def test_timeout_returns_structured_error():
    async def slow(ctx):
        await asyncio.sleep(5)
        return []

    registry.register("t_slow")(slow)
    try:
        with TestClient(app) as client:
            r = client.post("/scrape", json=_payload("t_slow", timeout_seconds=0.1))
            body = r.json()
            assert body["status"] == "error"
            assert "timed out" in body["error_message"]
    finally:
        registry.unregister("t_slow")


def test_scraper_exception_returns_structured_error():
    async def boom(ctx):
        raise ValueError("kaboom")

    registry.register("t_boom")(boom)
    try:
        with TestClient(app) as client:
            r = client.post("/scrape", json=_payload("t_boom"))
            body = r.json()
            assert body["status"] == "error"
            assert "kaboom" in body["error_message"]
    finally:
        registry.unregister("t_boom")


def test_raw_text_is_clipped(monkeypatch):
    monkeypatch.setattr(settings, "max_raw_text_chars", 10)

    async def big(ctx):
        return [ItemIn(source_id=1, language="fr", url="https://x/a", title="A", raw_text="x" * 100)]

    registry.register("t_big")(big)
    try:
        with TestClient(app) as client:
            r = client.post("/scrape", json=_payload("t_big"))
            body = r.json()
            assert len(body["items"][0]["raw_text"]) == 10
    finally:
        registry.unregister("t_big")


def test_requirements_has_no_db_driver():
    req = pathlib.Path(__file__).resolve().parents[1] / "requirements.txt"
    # Scan only actual dependency lines — ignore comments (which legitimately *name*
    # the banned drivers to explain the rule) and blank lines.
    dep_lines = [
        ln.split("#", 1)[0].strip().lower()
        for ln in req.read_text(encoding="utf-8").splitlines()
        if ln.strip() and not ln.lstrip().startswith("#")
    ]
    deps = "\n".join(dep_lines)
    for banned in ("psycopg", "psycopg2", "asyncpg", "sqlalchemy", "databases", "aiopg", "pg8000"):
        assert banned not in deps, f"{banned} must not be a runtime dep — single write path"


def test_builtin_scrapers_register_example():
    registry.load_builtin_scrapers()
    assert "example_newsroom" in registry.keys()
