-- ExoWatch — migration 0002
-- Adds brand/product columns (extracted by the classifier) and paywall flags.
--
-- brand / product  : the company brand and specific product model named in an item.
--                    Populated by the AI classifier. Enables brand-named summaries
--                    and cross-outlet deduplication in the weekly digest (same brand+product
--                    from multiple sources → merged into one digest entry).
-- items.paywall    : true when the classifier detects the article is behind a paid-access wall
--                    (subscribe to read, for subscribers, truncated teaser). Paywalled items
--                    are kept but flagged in the digest with a 🔒 indicator.
-- sources.paywall  : true when the source is a known paywall outlet (e.g. WSJ, FT, Bloomberg).
--                    The digest pipeline ORs item.paywall | source.paywall to decide the flag.
--
-- Idempotent: safe to re-run (ADD COLUMN IF NOT EXISTS + ON CONFLICT DO NOTHING).

BEGIN;

ALTER TABLE items   ADD COLUMN IF NOT EXISTS brand   text;
ALTER TABLE items   ADD COLUMN IF NOT EXISTS product text;
ALTER TABLE items   ADD COLUMN IF NOT EXISTS paywall boolean DEFAULT false;
ALTER TABLE sources ADD COLUMN IF NOT EXISTS paywall boolean DEFAULT false;

INSERT INTO schema_migrations (version)
VALUES ('0002_brand_paywall')
ON CONFLICT (version) DO NOTHING;

COMMIT;
