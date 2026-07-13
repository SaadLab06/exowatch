-- ExoWatch — full current schema (reference mirror of applied migrations).
-- This file reflects the state after all migrations in db/migrations/ are applied.
-- Do NOT apply this directly for an incremental upgrade — use db/apply.sh (migrations).
-- It exists for quick reference, diffing, and bootstrapping a throwaway DB.
--
-- Source of truth for value sets (TEXT + CHECK, not ENUM):
--   sources.intake_method : rss | google_alert | email | api | scrape
--   sources.category      : manufacturer | press_fr | press_en | aggregator |
--                           crowdfunding | research | regulatory | tradeshow
--   items.status          : new | classified | in_digest | published | discarded
--   items.category (AI)   : lancement | levée_de_fonds | salon | stratégie |
--                           recherche | réglementaire | autre
--   digests.status        : draft | published
--   run_logs.status       : ok | error
--
-- AI-extracted columns (added in 0002_brand_paywall):
--   items.brand           : company/brand name extracted by the classifier (nullable)
--   items.product         : specific product/model name extracted by the classifier (nullable)
--   items.paywall         : true when the classifier detects paid-access content
--   sources.paywall       : true for known paywall outlets (WSJ, FT, Bloomberg, etc.)

\i migrations/0001_init.sql
\i migrations/0002_brand_paywall.sql
