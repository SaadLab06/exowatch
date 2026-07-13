"""Example scraper: a generic manufacturer "newsroom / press" page.

A realistic, copyable pattern for a JS-rendered listing page. It reads the listing URL
from `ctx.params["url"]`, loads it with Playwright, and extracts (title, link) pairs from
anchor elements matching a configurable CSS selector (`ctx.params["item_selector"]`,
default `article a, .news-item a, a.press-release`).

This is intentionally generic — real sources usually need their own selector and a tuned
extraction. Treat it as the worked example referenced by `_template.py`.
"""
from __future__ import annotations

from typing import List
from urllib.parse import urljoin

from ..context import ScrapeContext
from ..models import ItemIn
from ..registry import register

DEFAULT_SELECTOR = "article a, .news-item a, a.press-release"


@register("example_newsroom")
async def scrape(ctx: ScrapeContext) -> List[ItemIn]:
    listing_url = ctx.params.get("url")
    if not listing_url:
        # No URL configured for this source — nothing to do, but don't crash the run.
        return []

    selector = ctx.params.get("item_selector", DEFAULT_SELECTOR)
    limit = int(ctx.params.get("limit", 30))

    context, page = await ctx.new_page()
    try:
        await page.goto(listing_url, wait_until="domcontentloaded", timeout=20000)
        anchors = await page.locator(selector).all()

        items: List[ItemIn] = []
        seen: set[str] = set()
        for anchor in anchors:
            href = await anchor.get_attribute("href")
            title = (await anchor.inner_text() or "").strip()
            if not href or not title:
                continue
            absolute = urljoin(listing_url, href)
            if absolute in seen:
                continue
            seen.add(absolute)
            items.append(
                ItemIn(
                    source_id=ctx.source_id,
                    language=ctx.language,
                    url=absolute,
                    title=title,
                )
            )
            if len(items) >= limit:
                break
        return items
    finally:
        await context.close()
