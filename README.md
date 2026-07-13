# ExoWatch — Exoskeleton Market-Intelligence System

Continuously monitors the global exoskeleton market (launches, funding, trade shows, strategy,
research, regulation) plus the press around it; deduplicates and stores everything in Postgres;
uses AI to classify and summarize; and produces a **weekly French digest** plus a clean feed
into the article generator. Goal: be the **reference francophone source** on exoskeletons.

See [`exoskeleton-intel-prd.md`](exoskeleton-intel-prd.md) for the full PRD.

## Two lanes

| Lane | Owner | What |
|---|---|---|
| **Orchestration** (n8n) | you | All workflows: intake (RSS/Alerts/IMAP/HTTP), scraper trigger, classification, weekly digest, monitoring. |
| **Code** (this repo) | Claude Code | The DB schema, the scraper service, the normalization snippet, the AI prompts. |

The lanes meet at two contracts and nowhere else:
- **Common item schema** (PRD §7) — every intake path emits it before upsert.
- **Database schema** (PRD §8) — the single source of truth.

So you can rebuild a workflow without touching code, and code can change a scraper without
touching your workflows.

## What's in this repo (the code lane)

| Path | What | Verify |
|---|---|---|
| [`db/`](db/) | Postgres schema, migrations, seed, constraint tests. `TEXT`+`CHECK` value sets; `UNIQUE(items.dedup_hash)`. | `node .omc/verify-db/verify.mjs` (PGlite) or `psql -f db/test_schema.sql` |
| [`n8n-snippets/normalize.js`](n8n-snippets/) | Canonical URL + `sha256` dedup hash for an n8n Code node. The single normalization impl. | `node n8n-snippets/normalize.test.mjs` |
| [`prompts/`](prompts/) | `classify.md` (+ JSON schema) and `digest_fr.md`. | schema-validate example outputs |
| [`scraper-service/`](scraper-service/) | FastAPI + Playwright, **DB-less**, returns items only. | `cd scraper-service && python -m pytest` |

### Data flow

```
Sources ─▶ Intake (n8n native + scraper svc) ─▶ normalize.js ─▶ upsert ON CONFLICT(dedup_hash)
                                                                      │
                                                  Postgres ◀──────────┘
                                                     │
                              classify prompt ──▶ category/relevance/summary_fr
                                                     │
                          weekly: digest_fr prompt ──▶ digests.content_md  (human edit → ship)
                                                     │
                          relevance ≥ HANDOFF ──▶ article-generator feed
```

## Verify everything

```bash
node .omc/verify-db/verify.mjs                       # DB schema + constraints (PGlite)
node n8n-snippets/normalize.test.mjs                 # dedup/normalization
cd scraper-service && python -m pytest && cd ..      # scraper service
```

## Configuration (not hardcoded)

- **Thresholds** — `DISCARD_RELEVANCE=0.30`, `HANDOFF_RELEVANCE=0.80` (see `.env.example`).
  Applied in n8n; documented here as the source of truth.
- **Models** — **DeepSeek** (`deepseek-chat`) for both classification and digest, via the
  OpenAI-compatible API `https://api.deepseek.com/chat/completions`. The classifier uses JSON
  mode (`response_format: json_object`). Set in the prompt headers and `.env.example`.

## Article-generator handoff (PRD §6.8)

When an item reaches `status='classified'` with `relevance >= HANDOFF_RELEVANCE` in the chosen
categories, n8n pushes this payload to the generator (webhook or shared store — depends on its
interface):

```json
{
  "item_id": 123,
  "url": "https://…/original-article",
  "canonical_url": "https://…/original-article",
  "title": "…",
  "summary_fr": "…",
  "category": "lancement",
  "relevance": 0.91,
  "language": "fr",
  "published_at": "2026-06-01T10:00:00Z",
  "source_name": "Wandercraft"
}
```

`url`/`canonical_url` are always included so every downstream claim stays checkable (PRD §11).
After a successful handoff, n8n sets the item's `status='published'`.

## Status pipeline

`items.status`: `new → classified → in_digest → published`, plus `discarded`.
The digest period is keyed on **`fetched_at`** (ingest time), not the nullable `published_at`.
