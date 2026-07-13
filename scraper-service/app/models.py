"""Pydantic models — the wire contract for the scraper service.

ItemIn is the common item schema (PRD §7). It deliberately has NO `canonical_url`
or `dedup_hash`: normalization happens only in n8n (the single write path), so the
scraper must never produce those fields. `model_config = {"extra": "forbid"}` makes
an accidental extra field a hard error, structurally enforcing the contract.
"""
from __future__ import annotations

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class ItemIn(BaseModel):
    """Common item schema (PRD §7). Emitted by every scraper, consumed by n8n."""

    model_config = {"extra": "forbid"}

    source_id: int
    url: str
    title: str
    raw_text: Optional[str] = None
    published_at: Optional[datetime] = None
    language: str


class ScrapeRequest(BaseModel):
    """n8n -> service. `source_id` + `language` are passed in so scrapers stay
    source-agnostic (no hardcoded source identity inside a scraper module)."""

    scraper_key: str
    source_id: int
    language: str
    params: dict = Field(default_factory=dict)
    timeout_seconds: Optional[float] = None  # per-call override of the configured default


class ScrapeResponse(BaseModel):
    """service -> n8n. Always returned (even on failure) so a broken scraper never
    crashes a run — n8n logs the error and moves on (PRD §6.3, §9)."""

    scraper_key: str
    status: Literal["ok", "error"]
    items_found: int = 0
    items: List[ItemIn] = Field(default_factory=list)
    error_message: Optional[str] = None
