"""Playwright lifecycle. The import is lazy (inside `_ensure`) so the module can be
imported — and the service started — without Playwright installed or browsers present.
The browser launches only on first real use."""
from __future__ import annotations

from typing import Any, Optional


class BrowserManager:
    def __init__(self, headless: bool = True, user_agent: Optional[str] = None) -> None:
        self._headless = headless
        self._user_agent = user_agent
        self._pw: Any = None
        self._browser: Any = None

    async def _ensure(self) -> None:
        if self._browser is None:
            from playwright.async_api import async_playwright  # lazy import

            self._pw = await async_playwright().start()
            self._browser = await self._pw.chromium.launch(headless=self._headless)

    async def new_context_page(self):
        """Return an isolated (context, page). The caller is responsible for closing
        the context when done (`await context.close()`)."""
        await self._ensure()
        context = await self._browser.new_context(user_agent=self._user_agent)
        page = await context.new_page()
        return context, page

    async def stop(self) -> None:
        if self._browser is not None:
            await self._browser.close()
            self._browser = None
        if self._pw is not None:
            await self._pw.stop()
            self._pw = None
