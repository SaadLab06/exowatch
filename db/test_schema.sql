-- ExoWatch — schema constraint assertions.
-- Run with:  psql -v ON_ERROR_STOP=1 -f db/test_schema.sql
-- All work happens in a transaction that is ROLLED BACK at the end, so it
-- leaves no residue. Any failed assertion RAISEs and aborts (psql exits non-zero).

BEGIN;

-- A source to satisfy items.source_id FK.
INSERT INTO sources (name, url, intake_method, category, language)
VALUES ('TEST source', 'https://example.test', 'rss', 'manufacturer', 'fr');

DO $$
DECLARE
    test_source_id int;
    cnt            int;
BEGIN
    SELECT id INTO test_source_id FROM sources WHERE name = 'TEST source';

    -- 1) ON CONFLICT DO NOTHING dedup: second insert with same dedup_hash is skipped.
    INSERT INTO items (source_id, url, canonical_url, dedup_hash, title, language)
    VALUES (test_source_id, 'https://x.test/a', 'https://x.test/a', 'hash-1', 'A', 'fr')
    ON CONFLICT (dedup_hash) DO NOTHING;

    INSERT INTO items (source_id, url, canonical_url, dedup_hash, title, language)
    VALUES (test_source_id, 'https://x.test/a?utm=1', 'https://x.test/a', 'hash-1', 'A dup', 'fr')
    ON CONFLICT (dedup_hash) DO NOTHING;

    SELECT count(*) INTO cnt FROM items WHERE dedup_hash = 'hash-1';
    IF cnt <> 1 THEN
        RAISE EXCEPTION 'ASSERT FAIL [dedup]: expected 1 row for hash-1, got %', cnt;
    END IF;
    RAISE NOTICE 'PASS [dedup]: duplicate dedup_hash skipped by ON CONFLICT DO NOTHING';

    -- 2) CHECK rejects a bad status enum value.
    BEGIN
        INSERT INTO items (source_id, url, canonical_url, dedup_hash, title, language, status)
        VALUES (test_source_id, 'https://x.test/b', 'https://x.test/b', 'hash-2', 'B', 'fr', 'bogus_status');
        RAISE EXCEPTION 'ASSERT FAIL [enum]: bad status value was accepted';
    EXCEPTION WHEN check_violation THEN
        RAISE NOTICE 'PASS [enum]: bad status rejected by CHECK';
    END;

    -- 3) FK rejects an unknown source_id.
    BEGIN
        INSERT INTO items (source_id, url, canonical_url, dedup_hash, title, language)
        VALUES (999999, 'https://x.test/c', 'https://x.test/c', 'hash-3', 'C', 'fr');
        RAISE EXCEPTION 'ASSERT FAIL [fk]: unknown source_id was accepted';
    EXCEPTION WHEN foreign_key_violation THEN
        RAISE NOTICE 'PASS [fk]: unknown source_id rejected by FK';
    END;

    -- 4) CHECK rejects relevance out of [0,1].
    BEGIN
        INSERT INTO items (source_id, url, canonical_url, dedup_hash, title, language, relevance)
        VALUES (test_source_id, 'https://x.test/d', 'https://x.test/d', 'hash-4', 'D', 'fr', 1.5);
        RAISE EXCEPTION 'ASSERT FAIL [relevance]: relevance=1.5 was accepted';
    EXCEPTION WHEN check_violation THEN
        RAISE NOTICE 'PASS [relevance]: relevance out of range rejected by CHECK';
    END;

    -- 5) CHECK rejects a scrape source without a scraper_key.
    BEGIN
        INSERT INTO sources (name, url, intake_method, category, language)
        VALUES ('bad scrape', 'https://y.test', 'scrape', 'manufacturer', 'fr');
        RAISE EXCEPTION 'ASSERT FAIL [scraper_key]: scrape source without scraper_key accepted';
    EXCEPTION WHEN check_violation THEN
        RAISE NOTICE 'PASS [scraper_key]: scrape source without scraper_key rejected by CHECK';
    END;

    RAISE NOTICE '----------------------------------------';
    RAISE NOTICE 'ALL ASSERTIONS PASSED';
END $$;

ROLLBACK;
