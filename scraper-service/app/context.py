"""ScrapeContext — what each scraper receives. Carries source identity (so scrapers
stay source-agnostic) and an on-demand Playwright page (so the browser only launches
when a scraper actually needs it — unit tests with stub scrapers never trigger it)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class ScrapeContext:
    source_id: int
    language: str
    params: dict = field(default_factory=dict)
    browser: Optional[Any] = None  # BrowserManager, injected by the app

    async def new_page(self):
        """Open an isolated Playwright (context, page). Caller closes the context.
        Raises if no browser is wired (e.g. a misconfigured test)."""
        if self.browser is None:
            raise RuntimeError("no browser available in this ScrapeContext")
        return await self.browser.new_context_page()
