"""Runtime settings, read from the environment (stdlib only — no extra deps)."""
from __future__ import annotations

import os


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() not in ("0", "false", "no", "")


class Settings:
    def __init__(self) -> None:
        self.scrape_timeout_seconds: float = float(os.getenv("SCRAPE_TIMEOUT_SECONDS", "30"))
        self.scrape_retries: int = int(os.getenv("SCRAPE_RETRIES", "1"))
        self.max_raw_text_chars: int = int(os.getenv("MAX_RAW_TEXT_CHARS", "20000"))
        self.max_concurrent_scrapes: int = int(os.getenv("MAX_CONCURRENT_SCRAPES", "2"))
        self.headless: bool = _bool("HEADLESS", True)
        self.user_agent: str = os.getenv(
            "SCRAPER_USER_AGENT",
            "ExoWatchBot/1.0 (+market-intelligence; contact: ops@example.com)",
        )


settings = Settings()
