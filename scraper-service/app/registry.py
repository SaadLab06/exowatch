"""scraper_key -> scraper function registry.

A scraper is `async def scrape(ctx: ScrapeContext) -> list[ItemIn]`, registered with
the `@register("my_key")` decorator. Modules register themselves on import; the app
calls `load_builtin_scrapers()` once at startup. Tests register stubs directly.
"""
from __future__ import annotations

from typing import Awaitable, Callable, Dict, List, Optional

from .context import ScrapeContext
from .models import ItemIn

ScraperFn = Callable[[ScrapeContext], Awaitable[List[ItemIn]]]

_REGISTRY: Dict[str, ScraperFn] = {}


def register(key: str) -> Callable[[ScraperFn], ScraperFn]:
    def deco(fn: ScraperFn) -> ScraperFn:
        _REGISTRY[key] = fn
        return fn

    return deco


def get(key: str) -> Optional[ScraperFn]:
    return _REGISTRY.get(key)


def keys() -> List[str]:
    return sorted(_REGISTRY)


def unregister(key: str) -> None:
    _REGISTRY.pop(key, None)


def load_builtin_scrapers() -> None:
    """Import the scrapers package so its modules self-register. Imported lazily to
    avoid a circular import (scrapers import this module)."""
    from . import scrapers  # noqa: F401
