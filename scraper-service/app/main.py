"""FastAPI entrypoint. Two routes: GET /healthz, POST /scrape.

/scrape NEVER raises to the caller: unknown key, timeout, and scraper exceptions all
return a structured `status:"error"` ScrapeResponse (HTTP 200) so a broken scraper
records a failure without crashing the n8n run (PRD §6.3, §9).
"""
from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import List

from fastapi import FastAPI, Request

from . import registry
from .browser import BrowserManager
from .config import settings
from .context import ScrapeContext
from .models import ItemIn, ScrapeRequest, ScrapeResponse


@asynccontextmanager
async def lifespan(app: FastAPI):
    registry.load_builtin_scrapers()
    # Browser is created but NOT launched here — it launches on first ctx.new_page().
    app.state.browser = BrowserManager(headless=settings.headless, user_agent=settings.user_agent)
    app.state.semaphore = asyncio.Semaphore(settings.max_concurrent_scrapes)
    try:
        yield
    finally:
        await app.state.browser.stop()


app = FastAPI(title="ExoWatch scraper service", version="1.0", lifespan=lifespan)


@app.get("/healthz")
async def healthz() -> dict:
    return {"status": "ok"}


def _clip_raw_text(items: List[ItemIn], max_chars: int) -> List[ItemIn]:
    for it in items:
        if it.raw_text is not None and len(it.raw_text) > max_chars:
            it.raw_text = it.raw_text[:max_chars]
    return items


@app.post("/scrape", response_model=ScrapeResponse)
async def scrape(req: ScrapeRequest, request: Request) -> ScrapeResponse:
    fn = registry.get(req.scraper_key)
    if fn is None:
        return ScrapeResponse(
            scraper_key=req.scraper_key,
            status="error",
            error_message=f"unknown scraper_key: {req.scraper_key!r} (known: {registry.keys()})",
        )

    timeout = req.timeout_seconds if req.timeout_seconds is not None else settings.scrape_timeout_seconds
    ctx = ScrapeContext(
        source_id=req.source_id,
        language=req.language,
        params=req.params,
        browser=getattr(request.app.state, "browser", None),
    )
    semaphore = getattr(request.app.state, "semaphore", None)

    try:
        if semaphore is not None:
            async with semaphore:
                items = await asyncio.wait_for(fn(ctx), timeout=timeout)
        else:
            items = await asyncio.wait_for(fn(ctx), timeout=timeout)
    except asyncio.TimeoutError:
        return ScrapeResponse(
            scraper_key=req.scraper_key,
            status="error",
            error_message=f"scraper timed out after {timeout}s",
        )
    except Exception as exc:  # noqa: BLE001 — never let a scraper crash the run
        return ScrapeResponse(
            scraper_key=req.scraper_key,
            status="error",
            error_message=f"{type(exc).__name__}: {exc}",
        )

    items = _clip_raw_text(list(items), settings.max_raw_text_chars)
    return ScrapeResponse(
        scraper_key=req.scraper_key,
        status="ok",
        items_found=len(items),
        items=items,
    )
