"""ItemIn contract tests — the §7 common item schema and the no-normalization rule."""
import pytest
from pydantic import ValidationError

from app.models import ItemIn


def test_itemin_fields_match_schema_section_7():
    assert set(ItemIn.model_fields) == {
        "source_id",
        "url",
        "title",
        "raw_text",
        "published_at",
        "language",
    }


def test_itemin_has_no_normalization_fields():
    # Normalization happens only in n8n; the scraper must never emit these.
    assert "canonical_url" not in ItemIn.model_fields
    assert "dedup_hash" not in ItemIn.model_fields


def test_itemin_forbids_extra_fields():
    with pytest.raises(ValidationError):
        ItemIn(source_id=1, url="u", title="t", language="fr", canonical_url="nope")


def test_itemin_minimal_valid():
    it = ItemIn(source_id=1, url="https://x/a", title="A", language="fr")
    assert it.raw_text is None and it.published_at is None
