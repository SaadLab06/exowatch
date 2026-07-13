"""TEMPLATE scraper — copy this file to add a new source.

A scraper is `async def scrape(ctx) -> list[ItemIn]`. It receives source identity from
`ctx` (so it stays source-agnostic) and returns common-schema items. It must NOT:
  - write to any database (the service has no DB driver — n8n is the only write path);
  - set canonical_url / dedup_hash (normalization is n8n's job);
  - raise for "no results" — return an empty list instead.

Use `ctx.params` for per-source config passed from n8n (e.g. the listing URL).
Use `await ctx.new_page()` only if you need a real browser; prefer a plain HTTP feed
where one exists (PRD §11: always prefer a feed over a scraper).
"""
from __future__ import annotations

from typing import List

from ..context import ScrapeContext
from ..models import ItemIn
from ..registry import register


@register("_template")
async def scrape(ctx: ScrapeContext) -> List[ItemIn]:
    # Example skeleton — returns nothing. Replace with real extraction.
    #
    # context, page = await ctx.new_page()
    # try:
    #     await page.goto(ctx.params["url"], wait_until="domcontentloaded")
    #     rows = await page.locator("article a").all()
    #     items = []
    #     for a in rows:
    #         href = await a.get_attribute("href")
    #         title = (await a.inner_text()).strip()
    #         if href and title:
    #             items.append(ItemIn(
    #                 source_id=ctx.source_id,
    #                 language=ctx.language,
    #                 url=href,
    #                 title=title,
    #             ))
    #     return items
    # finally:
    #     await context.close()
    return []
