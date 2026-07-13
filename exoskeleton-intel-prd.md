# Exoskeleton Market-Intelligence System — PRD

**Codename:** ExoWatch (placeholder) · **Status:** Draft v1 · **Owner:** you

---

## 1. Purpose

The system continuously monitors the global exoskeleton market — product launches, crowdfunding campaigns, trade shows, manufacturer strategy, research, and regulatory moves — plus the press coverage around it. It deduplicates and stores everything in one place, uses AI to classify and summarize each item, and produces two outputs: a weekly French-language digest ("cette semaine: X, Y, Z") and a clean feed of high-value items into the existing AI article generator.

The objective is to make the brand **the reference francophone source on exoskeletons** by being first, comprehensive, and francophone-native — not by translating English coverage a day late.

---

## 2. Goals

- Catch notable market events (launch, funding, trade show, major strategy shift) and surface them quickly, ideally ahead of French-language press.
- Produce a reliable weekly digest with zero duplicate items.
- Hand clean, structured, pre-classified items to the article generator.
- Cover, in one feed: French/EU players (e.g. Wandercraft), the Chinese consumer wave (e.g. Hypershell, Dnsys, Ascentiz), and the medical/industrial incumbents (e.g. Ottobock, Ekso, German Bionic, ReWalk/Lifeward).

### Success criteria (quality bars, not deadlines)

- ≥90% of notable launches/funding events captured, measured against a periodic manual spot-check.
- 0 duplicate items in any digest.
- Weekly digest generated automatically, requiring only a light human edit before it ships.
- Adding a new RSS / alert / email source requires a config change only — no code, no deploy.
- A broken scraper never blocks ingestion from any other source.

---

## 3. Scope

### In scope
Source registry, multi-method intake, normalization, deduplication, storage, AI classification and summarization, the weekly digest, monitoring/alerting, and the handoff to the article generator.

### Out of scope (for now)
- The AI article-generation engine itself — already in development; this system feeds it.
- A public-facing website or CMS front end.
- Automated LinkedIn scraping — treated as a manual check (see §11 Risks).
- Paid third-party scraping/monitoring services — may revisit.
- Output in any language other than French.

---

## 4. Build ownership

Two clear lanes.

**You — in n8n (orchestration, low-code):** build and wire all workflows; configure nodes, credentials, and schedules; paste in the provided code snippets; maintain the source registry; run and monitor the system.

**Claude Code — the coding (everything that is real code):** the Postgres schema and migrations, the Python scraper service (Playwright), the n8n Function-node JS snippets (URL normalization, dedup hash), the AI prompt templates, and any seed/utility scripts.

The boundary between the lanes is the **common item schema (§7)** and the **database schema (§8)**. As long as every intake path emits the common item schema and writes go through one path, the lanes stay decoupled — you can rebuild a workflow without touching code, and Claude Code can rewrite a scraper without touching your workflows.

---

## 5. Architecture

n8n is the orchestrator. The Python service exists only for the hard scrapes. Postgres is the single source of truth. AI is called from n8n. Output is the digest plus the article-generator feed.

```
 Sources ──▶ Intake ─────────────▶ Upsert ──▶ Postgres ──▶ AI classify ──▶ Weekly digest
            ├ n8n native (RSS,     (dedup via   items                        └▶ Article-gen feed
            │  Google Alerts,       UNIQUE       sources
            │  IMAP, HTTP)          constraint)  digests
            └ Python scraper svc                 run_logs
              (Playwright, hard
               sources only)
```

Both intake paths — n8n native and the Python scraper service — emit the common item schema. n8n normalizes each item (canonical URL + dedup hash) and upserts into Postgres with `ON CONFLICT (dedup_hash) DO NOTHING`, so **dedup is enforced by the database**, not by fragile app logic. A classification workflow picks up `new` items, calls the model, and writes back the category, relevance score, and summary. A weekly workflow aggregates the period's classified items and calls the model to assemble the digest.

One deliberate design choice: the scraper service **returns** items but never writes to the database. There is exactly one write path (n8n's upsert), which keeps dedup and normalization consistent regardless of where an item came from.

---

## 6. Functional requirements

Each requirement is tagged **[n8n]** (you build it) or **[code]** (Claude Code writes it).

### 6.1 Source registry — [code: schema] / [n8n: maintain]
- Sources live in a `sources` table (§8) with `intake_method`, `category`, `language`, `active`, `feed_url`, and `scraper_key`.
- Adding or editing a source is a row change — no deploy. (Optional later: a Notion mirror or a small admin view.)

### 6.2 Intake — n8n native — [n8n]
- **RSS:** scheduled poll of every `intake_method = 'rss'` source's `feed_url`; emit one common-schema item per entry.
- **Google Alerts:** ingest each alert's RSS feed (`intake_method = 'google_alert'`). This covers most of the press-monitoring requirement on its own.
- **Email / newsletters:** IMAP node on a dedicated inbox; parse sender, subject, and body into the schema (`intake_method = 'email'`).
- **HTTP / API:** for any source exposing JSON (`intake_method = 'api'`).
- Every item is normalized via the provided Function-node snippet, then upserted.

### 6.3 Intake — Python scraper service — [code]
- FastAPI service on the VPS, reachable from n8n over localhost.
- `POST /scrape` with `{ "scraper_key": "..." }` runs the matching scraper (Playwright for JS-heavy or anti-bot sites) and returns a list of common-schema items.
- One scraper module per `scraper_key`; an internal registry maps key → module.
- Per-scraper timeout, retry, and a structured error response so n8n can log a failure without the run crashing.
- `GET /healthz` for liveness. Ships with a Dockerfile and a README.
- **Does not** write to Postgres — it only returns items.

### 6.4 Normalization & dedup — [code: snippet + constraint] / [n8n: applies]
- **Canonical URL:** lowercase the host, drop fragments and tracking params (`utm_*`, `fbclid`, `gclid`, …), remove the trailing slash.
- **dedup_hash** = `sha256(canonical_url)`.
- **Language** is taken from the source's configured `language` — no detection library needed for v1.
- Dedup is enforced by a `UNIQUE` constraint on `items.dedup_hash`; n8n inserts with `ON CONFLICT DO NOTHING`.

### 6.5 Storage / data model — [code: schema + migrations] / [n8n: reads & writes]
- Postgres. Tables: `sources`, `items`, `digests`, `run_logs` (§8).
- `items.status` drives the pipeline: `new → classified → in_digest → published`, plus `discarded`.

### 6.6 AI classification & summarization — [n8n] / [code: prompt]
- Trigger: items with `status = 'new'`.
- The model returns strict JSON: `category` ∈ {`lancement`, `levée_de_fonds`, `salon`, `stratégie`, `recherche`, `réglementaire`, `autre`}, `relevance` ∈ [0, 1], and a one-sentence `summary_fr`.
- Items below a relevance threshold → `discarded`; the rest → `classified`, with the fields written back.
- Use a cheap, fast model here — this runs on every new item.

### 6.7 Weekly digest — [n8n] / [code: prompt]
- Scheduled weekly. Select `classified` items from the period, group by category, order by relevance.
- The model assembles a French digest in the "cette semaine: X, Y, Z" format; store it in `digests` and mark its items `in_digest`.
- Output destination is configurable (email / Notion page / file) — see Open question §10.
- Use a stronger model here — low volume, quality matters.

### 6.8 Article-generator handoff — [n8n: interface]
- High-relevance items (e.g. `relevance ≥ 0.8` in chosen categories) are pushed to the existing article generator.
- Define the payload (which item fields) and the trigger (webhook / queue / row flag). Depends on the generator's interface — see Open question §10.

### 6.9 Monitoring & alerting — [n8n]
- Every intake run writes a `run_logs` row (`source_id`, `items_found`, `status`, `error_message`).
- Alert (email / Telegram / Slack) when a source errors on N consecutive runs, or returns 0 items for an unusually long stretch — the usual sign of a dead feed or broken scraper.

---

## 7. Common item schema (the contract)

Every intake path — n8n native and the scraper service — must emit objects of this shape **before** upsert:

| field | type | required | notes |
|---|---|---|---|
| `source_id` | int | yes | FK → `sources.id` |
| `url` | string | yes | original item URL |
| `title` | string | yes | |
| `raw_text` | string | no | article body or summary text, if available |
| `published_at` | ISO 8601 string | no | source publish time, if known |
| `language` | string | yes | from source config (e.g. `"fr"`, `"en"`) |

Normalization then adds `canonical_url` and `dedup_hash`. The AI layer later adds `category`, `relevance`, and `summary_fr`.

---

## 8. Database schema

### `sources`
| column | type | notes |
|---|---|---|
| `id` | serial PK | |
| `name` | text NOT NULL | |
| `url` | text NOT NULL | homepage / canonical site |
| `feed_url` | text NULL | RSS / alert feed URL |
| `intake_method` | text NOT NULL | `rss` \| `google_alert` \| `email` \| `api` \| `scrape` |
| `scraper_key` | text NULL | set when `intake_method = 'scrape'` |
| `category` | text NOT NULL | `manufacturer` \| `press_fr` \| `press_en` \| `aggregator` \| `crowdfunding` \| `research` \| `regulatory` \| `tradeshow` |
| `country` | text NULL | |
| `language` | text NOT NULL | `fr`, `en`, … |
| `active` | boolean NOT NULL | default `true` |
| `last_checked_at` | timestamptz NULL | |
| `created_at` | timestamptz NOT NULL | default `now()` |

### `items`
| column | type | notes |
|---|---|---|
| `id` | bigserial PK | |
| `source_id` | int NOT NULL | FK → `sources.id` |
| `url` | text NOT NULL | |
| `canonical_url` | text NOT NULL | normalized |
| `dedup_hash` | text NOT NULL | **UNIQUE** |
| `title` | text NOT NULL | |
| `raw_text` | text NULL | |
| `published_at` | timestamptz NULL | |
| `fetched_at` | timestamptz NOT NULL | default `now()` |
| `language` | text NOT NULL | |
| `category` | text NULL | set by AI |
| `relevance` | numeric(3,2) NULL | set by AI, 0–1 |
| `summary_fr` | text NULL | set by AI |
| `status` | text NOT NULL | `new` \| `classified` \| `in_digest` \| `published` \| `discarded`; default `new` |
| `digest_id` | bigint NULL | FK → `digests.id` |
| `created_at` | timestamptz NOT NULL | default `now()` |

### `digests`
| column | type | notes |
|---|---|---|
| `id` | bigserial PK | |
| `period_start` | date NOT NULL | |
| `period_end` | date NOT NULL | |
| `content_md` | text NOT NULL | the French digest |
| `status` | text NOT NULL | `draft` \| `published`; default `draft` |
| `created_at` | timestamptz NOT NULL | default `now()` |

### `run_logs`
| column | type | notes |
|---|---|---|
| `id` | bigserial PK | |
| `source_id` | int NULL | FK → `sources.id` |
| `run_at` | timestamptz NOT NULL | default `now()` |
| `items_found` | int NOT NULL | default `0` |
| `status` | text NOT NULL | `ok` \| `error` |
| `error_message` | text NULL | |

---

## 9. Non-functional requirements

- **Reliability:** scrapers isolated in their own service; upserts are idempotent; dedup is enforced by the database, not app logic.
- **Cost:** batch AI calls; a cheap model for classification (high volume), a stronger one for the digest and articles (low volume); classification runs only on `new` items.
- **Maintainability:** the source list is data, not code; one scraper module per source; a single write path (n8n's upsert).
- **Languages:** ingest FR + EN (and others as configured); output FR.
- **Legal / ethical:** respect `robots.txt` and site ToS where applicable; do not auto-scrape LinkedIn; always retain each item's source URL and attribution.
- **Data retention:** keep raw items indefinitely for now — storage is cheap and a back-catalogue is useful for search and future articles.

---

## 10. Open questions / decisions needed

1. **Digest output destination** — email, a Notion page, or the future site?
2. **AI models** — which provider/model for (a) classification and (b) digest/articles?
3. **Article-generator interface** — does it expose a webhook/API to receive items, or should this system write to a shared store the generator already reads?
4. **Source review UI** — edit rows directly in Postgres, mirror to Notion, or build a small admin page later?
5. **Thresholds** — relevance value for `discarded`, and the value that triggers the article handoff.
6. **Alert channel** — email, Telegram, or Slack for monitoring alerts?

---

## 11. Risks

- **LinkedIn:** many launch posts live there, but there is no clean API and scraping is ToS-hostile. Mitigation: manually check a few key company pages; revisit automation later.
- **Scraper rot:** sites change and break scrapers. Mitigation: isolation + monitoring + always preferring a feed over a scraper.
- **AI misclassification / hallucinated summaries:** keep the human edit step on the digest; every item stores its source URL so claims stay checkable.
- **English-source bias:** deliberately seed FR/EU sources so the francophone angle is built in, not bolted on.

---

## 12. Coding work breakdown — for Claude Code

No order implied — these are the deliverables.

- `db/schema.sql` (+ migrations): `sources`, `items`, `digests`, `run_logs`, constraints, and the status/method value sets.
- `scraper-service/`: FastAPI app, Playwright setup, per-source scraper modules, the `scraper_key` registry, `POST /scrape` + `GET /healthz`, Dockerfile, README.
- `n8n-snippets/normalize.js`: canonical-URL + `sha256` dedup-hash logic for a Function node.
- `prompts/classify.md` and `prompts/digest_fr.md`: the two AI prompts — strict-JSON classifier and the French digest assembler.
- `db/seed_sources.sql` (optional): initial source-registry rows.

---

## 13. n8n workflows — for you to build

No order implied.

- **Intake (native):** RSS + Google Alerts + IMAP + HTTP → normalize → upsert.
- **Scraper trigger:** for `scrape` sources, call `POST /scrape` → upsert.
- **Classification:** `new` items → AI → write back category/relevance/summary.
- **Weekly digest:** aggregate the period → AI → output → mark items `in_digest`.
- **Monitoring:** scan `run_logs` → alert on repeated errors or zero-item stretches.
