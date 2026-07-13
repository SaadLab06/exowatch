"""Opt-in robots.txt allow-check (PRD §9 legal/ethical). A scraper may call
`await allowed(url, user_agent)` before fetching. Uses stdlib only. Fails OPEN
(returns True) if robots.txt can't be fetched, so a transient error doesn't silently
halt ingestion — the decision to scrape a source is already a deliberate, per-source one.
"""
from __future__ import annotations

import urllib.error
import urllib.robotparser
from urllib.parse import urlsplit


def robots_url_for(url: str) -> str:
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}/robots.txt"


def allowed(url: str, user_agent: str = "*") -> bool:
    """True if `user_agent` may fetch `url` per the host's robots.txt. Fails open."""
    rp = urllib.robotparser.RobotFileParser()
    rp.set_url(robots_url_for(url))
    try:
        rp.read()
    except (urllib.error.URLError, Exception):  # noqa: BLE001 — fail open on any read error
        return True
    return rp.can_fetch(user_agent, url)
