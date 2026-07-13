# ExoWatch — Database

Postgres is the single source of truth. **n8n is the only write path** — the Python scraper service never connects here. Dedup is enforced by the database (`UNIQUE(items.dedup_hash)` + `ON CONFLICT DO NOTHING` in the n8n upsert), not by app logic.

## Files

| File | Purpose |
|---|---|
| `migrations/0001_init.sql` | Initial schema: `sources`, `items`, `digests`, `run_logs`, constraints, indexes, `schema_migrations`. |
| `migrations/0002_brand_paywall.sql` | Adds `items.brand`, `items.product`, `items.paywall`, `sources.paywall`. |
| `schema.sql` | Reference mirror of the full current schema (includes the migration via `\i`). |
| `seed_sources.sql` | Initial source-registry rows. Idempotent. |
| `test_schema.sql` | Transactional constraint assertions (rolls back; exits non-zero on failure). |
| `apply.sh` | Applies pending migrations in order, recording each in `schema_migrations`. |

## Apply

With a migration runner (recommended — tracks what's applied):

```bash
DATABASE_URL=postgres://user:pass@host:5432/exowatch ./db/apply.sh
```

Or apply a single migration directly:

```bash
psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f db/migrations/0001_init.sql
```

Seed the registry:

```bash
psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f db/seed_sources.sql
```

Verify constraints (safe — rolls back):

```bash
psql -v ON_ERROR_STOP=1 "$DATABASE_URL" -f db/test_schema.sql
# expect: "ALL ASSERTIONS PASSED"
```

## Value sets

Value sets are `TEXT` + `CHECK` (not Postgres `ENUM`) so categories can evolve without
`ALTER TYPE` gymnastics — important because the AI category set is expected to change.
See the comment block at the top of `schema.sql` for the authoritative lists.

## Supabase

The DDL is vendor-neutral (no superuser-only features), so it applies on Supabase as-is.
Run it via the Supabase SQL editor or `psql` against the project connection string. If you
add Row-Level Security later, layer it in a separate migration — keep `0001_init.sql` portable.

## Pipeline status flow

`items.status`: `new → classified → in_digest → published`, plus `discarded`.
The **digest period key is `published_at`** (article publish time), falling back to `fetched_at`
when null: `COALESCE(published_at, fetched_at) >= now() - interval '7 days'`. Keying on `fetched_at`
alone leaked old resurfaced articles (Google News RSS re-lists months-old pieces with a recent
fetched_at) into the weekly digest.

## New columns (0002_brand_paywall)

`items` gains three classifier-populated columns:

| Column | Type | Description |
|---|---|---|
| `brand` | `text` (nullable) | Company/brand behind the device (e.g. `Hypershell`, `Wandercraft`). Enables brand-named digest entries and cross-outlet dedup. |
| `product` | `text` (nullable) | Specific product/model name (e.g. `Hypershell Pro X`). |
| `paywall` | `boolean DEFAULT false` | `true` when the classifier detects the article is behind paid access. |

`sources` gains one column:

| Column | Type | Description |
|---|---|---|
| `paywall` | `boolean DEFAULT false` | `true` for known paywall outlets (WSJ, FT, Bloomberg, etc.). |

The digest pipeline ORs `items.paywall OR sources.paywall` to decide whether to display the 🔒 marker.

## Migrations going forward

Add the next file as `migrations/0003_*.sql`, ending with:

```sql
INSERT INTO schema_migrations (version) VALUES ('0003_...') ON CONFLICT (version) DO NOTHING;
```

`apply.sh` runs files in lexical order and skips any version already recorded.
