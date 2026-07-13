-- ExoWatch — initial schema
-- Migration: 0001_init
-- Tables: sources, items, digests, run_logs  (PRD §8)
-- Design: value sets are TEXT + CHECK (not ENUM) for evolvability and Supabase portability.
--         Dedup is enforced by the database: UNIQUE(items.dedup_hash) + ON CONFLICT DO NOTHING (in n8n).
--         The Python scraper service never writes here — n8n is the single write path.
--
-- Idempotent: safe to re-run. Guarded by schema_migrations at the bottom.

BEGIN;

-- ---------------------------------------------------------------------------
-- Migration tracking (zero-runtime; recorded by db/apply.sh or manually)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schema_migrations (
    version    text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- sources — the source registry (PRD §6.1, §8). Edited as data, no deploy.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sources (
    id              serial PRIMARY KEY,
    name            text        NOT NULL,
    url             text        NOT NULL,                 -- homepage / canonical site
    feed_url        text        NULL,                     -- RSS / alert feed URL
    intake_method   text        NOT NULL
                    CHECK (intake_method IN ('rss', 'google_alert', 'email', 'api', 'scrape')),
    scraper_key     text        NULL,                     -- set when intake_method = 'scrape'
    category        text        NOT NULL
                    CHECK (category IN ('manufacturer', 'press_fr', 'press_en', 'aggregator',
                                        'crowdfunding', 'research', 'regulatory', 'tradeshow')),
    country         text        NULL,
    language        text        NOT NULL,                 -- 'fr', 'en', ...
    active          boolean     NOT NULL DEFAULT true,
    last_checked_at timestamptz NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),

    -- A scrape source needs a scraper_key; non-scrape sources must not set one.
    CONSTRAINT sources_scraper_key_consistency CHECK (
        (intake_method = 'scrape' AND scraper_key IS NOT NULL)
        OR (intake_method <> 'scrape' AND scraper_key IS NULL)
    )
);

-- ---------------------------------------------------------------------------
-- digests — assembled weekly digests (PRD §6.7, §8)
-- (declared before items so items.digest_id can FK it)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS digests (
    id           bigserial PRIMARY KEY,
    period_start date        NOT NULL,
    period_end   date        NOT NULL,
    content_md   text        NOT NULL,                    -- the French digest
    status       text        NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'published')),
    created_at   timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT digests_period_order CHECK (period_end >= period_start)
);

-- ---------------------------------------------------------------------------
-- items — every ingested item (PRD §6.5, §7, §8)
-- status drives the pipeline: new -> classified -> in_digest -> published (+ discarded)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS items (
    id            bigserial PRIMARY KEY,
    source_id     int         NOT NULL REFERENCES sources (id),
    url           text        NOT NULL,                   -- original item URL
    canonical_url text        NOT NULL,                   -- normalized in n8n
    dedup_hash    text        NOT NULL,                   -- sha256(canonical_url)
    title         text        NOT NULL,
    raw_text      text        NULL,
    published_at  timestamptz NULL,                       -- source publish time (unreliable/nullable)
    fetched_at    timestamptz NOT NULL DEFAULT now(),     -- ingest time — the digest period key
    language      text        NOT NULL,
    category      text        NULL                        -- set by AI
                  CHECK (category IS NULL OR category IN
                         ('lancement', 'levée_de_fonds', 'salon', 'stratégie',
                          'recherche', 'réglementaire', 'autre')),
    relevance     numeric(3,2) NULL                       -- set by AI, 0–1
                  CHECK (relevance IS NULL OR (relevance >= 0 AND relevance <= 1)),
    summary_fr    text        NULL,                        -- set by AI
    status        text        NOT NULL DEFAULT 'new'
                  CHECK (status IN ('new', 'classified', 'in_digest', 'published', 'discarded')),
    digest_id     bigint      NULL REFERENCES digests (id),
    created_at    timestamptz NOT NULL DEFAULT now(),

    -- Dedup is enforced here, by the database.
    CONSTRAINT items_dedup_hash_key UNIQUE (dedup_hash)
);

-- ---------------------------------------------------------------------------
-- run_logs — one row per intake run for monitoring (PRD §6.9, §8)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS run_logs (
    id            bigserial PRIMARY KEY,
    source_id     int         NULL REFERENCES sources (id),
    run_at        timestamptz NOT NULL DEFAULT now(),
    items_found   int         NOT NULL DEFAULT 0,
    status        text        NOT NULL
                  CHECK (status IN ('ok', 'error')),
    error_message text        NULL
);

-- ---------------------------------------------------------------------------
-- Indexes — tuned to the pipeline's hot queries.
-- ---------------------------------------------------------------------------
-- Classification poll: WHERE status = 'new'
CREATE INDEX IF NOT EXISTS items_status_new_idx
    ON items (created_at) WHERE status = 'new';
-- Digest aggregation: WHERE status = 'classified' over the period (keyed on fetched_at)
CREATE INDEX IF NOT EXISTS items_status_classified_idx
    ON items (fetched_at) WHERE status = 'classified';
-- Generic helpers
CREATE INDEX IF NOT EXISTS items_source_id_idx   ON items (source_id);
CREATE INDEX IF NOT EXISTS items_created_at_idx  ON items (created_at);
CREATE INDEX IF NOT EXISTS items_relevance_idx   ON items (relevance);  -- article handoff threshold
-- FK column frequently filtered/joined (items belonging to a digest).
CREATE INDEX IF NOT EXISTS items_digest_id_idx
    ON items (digest_id) WHERE digest_id IS NOT NULL;

-- Intake polling: active sources by method
CREATE INDEX IF NOT EXISTS sources_active_method_idx
    ON sources (active, intake_method);

-- Monitoring scans
CREATE INDEX IF NOT EXISTS run_logs_source_run_idx
    ON run_logs (source_id, run_at);

-- ---------------------------------------------------------------------------
-- Record this migration.
-- ---------------------------------------------------------------------------
INSERT INTO schema_migrations (version)
VALUES ('0001_init')
ON CONFLICT (version) DO NOTHING;

COMMIT;
