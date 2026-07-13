# ExoWatch — Exoskeleton Market-Intelligence System

## Overview

ExoWatch is an automated market-intelligence pipeline that continuously monitors the global exoskeleton industry — tracking product launches, funding rounds, trade shows, regulatory changes, and academic research. It ingests content from multiple sources, deduplicates and stores everything in a PostgreSQL database, uses AI to classify and summarize articles in French, and delivers a **weekly digest email** to subscribers.

**Goal:** Become the reference francophone source on exoskeletons.

---

## Problem It Solves

Tracking a niche industry across dozens of sources (press, manufacturers, trade publications, regulatory bodies, crowdfunding) is time-consuming and fragmented. ExoWatch automates the full pipeline — from ingestion to editorial-ready digest — so a single person can stay on top of global developments with zero manual monitoring.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Workflow Orchestration | n8n (self-hosted) |
| Database | Supabase (PostgreSQL) |
| AI Classification & Summarization | DeepSeek (`deepseek-chat`) via OpenAI-compatible API |
| Scraper Service | Python · FastAPI · Playwright |
| Email Delivery | Gmail (via n8n Gmail node) |
| Deduplication | SHA-256 canonical URL hashing |
| Containerization | Docker |

---

## Architecture

The system is split into two independent lanes that meet only at the database schema boundary:

- **Orchestration lane (n8n):** All workflows — RSS/Alerts intake, scraper triggering, AI classification, weekly digest generation, and monitoring.
- **Code lane (this repo):** The DB schema, the scraper service, the normalization utility, and the AI prompts.

This separation means workflows can be rebuilt without touching code, and scrapers can change without touching workflows.

### Data Flow

```
Sources ──▶ Intake (RSS / Google Alerts / IMAP / HTTP)
                │
           normalize.js  ──▶  upsert ON CONFLICT(dedup_hash)
                                        │
                                   PostgreSQL
                                        │
                    classify prompt ──▶ category / relevance / summary_fr
                                        │
                    weekly digest  ──▶  digests.content_md  →  Gmail email
                                        │
                    relevance ≥ 0.80 ──▶ article-generator feed
```

---

## Key Components

### 1. Five n8n Workflows
| # | Workflow | Purpose |
|---|---|---|
| 01 | Intake RSS | Ingests RSS feeds and Google Alerts; drops stale items (>7 days) at ingest |
| 02 | Scraper Trigger | Calls the Python scraper service for JS-heavy / anti-bot sites |
| 03 | Classification | Sends each new item to DeepSeek for category, relevance score (0–1), and French summary |
| 04 | Weekly Digest | Queries classified items from the past 7 days, generates a French digest email, sends via Gmail |
| 05 | Monitoring | Health checks and error alerting |

### 2. Scraper Service (`scraper-service/`)
- FastAPI + Playwright microservice for sources with no usable feed
- **Never writes to the database** — returns items only; n8n is the single write path
- Plugin architecture: add a scraper by dropping a file in `app/scrapers/` and registering it
- Robots.txt compliance built in
- Full test suite (pytest) runs without a browser using stub scrapers
- Deployable via Docker

### 3. Database Schema (Supabase / PostgreSQL)
Four core tables:
- **`sources`** — feed URLs, intake method, scraper key, language, category
- **`items`** — deduplicated articles with status pipeline: `new → classified → in_digest → published` (+ `discarded`)
- **`digests`** — generated weekly digest content
- **`run_logs`** — per-execution audit trail for every workflow run

Deduplication is enforced at the DB level via `UNIQUE(items.dedup_hash)` — a SHA-256 of the canonical URL.

### 4. AI Pipeline
- **Classifier:** DeepSeek in JSON mode produces `category`, `relevance` (float 0–1), and `summary_fr` for every item
- **Digest generator:** DeepSeek generates a full French markdown digest from the week's classified items
- Relevance thresholds are configurable via env vars: `DISCARD_RELEVANCE=0.30`, `HANDOFF_RELEVANCE=0.80`

### 5. Normalization (`n8n-snippets/normalize.js`)
A single canonical implementation for URL normalization and SHA-256 dedup hash, used by every intake path to guarantee consistent deduplication regardless of source.

---

## What I Built

- Designed and implemented the full system architecture from scratch (two-lane separation, DB schema, API contracts)
- Built the Python scraper service with FastAPI, Playwright, robots.txt compliance, and a plugin registry
- Wrote the n8n workflow build system (`workflows/_build.mjs`) — generates all 5 workflow JSONs programmatically from TypeScript-style code, making workflows version-controllable
- Designed the AI prompts for both classification (JSON mode) and French digest generation
- Implemented canonical URL normalization and SHA-256 dedup hashing
- Set up Supabase with migrations, constraints, and a PGlite-based local verification suite
- Built the weekly email digest pipeline end-to-end (SQL query → DeepSeek → Gmail)
- Added a 7-day stale-item filter at both ingest time and digest query time to prevent old news leaking through

---

## Design Decisions

**Why n8n for orchestration?** Low-code workflows are fast to iterate and don't require a deployment cycle for logic changes. The two-lane split means the orchestration layer can be rebuilt without touching tested code.

**Why DeepSeek?** Cost-efficient for the classification + summarization volume, OpenAI-compatible API, and JSON mode support for structured output.

**Why DB-less scraper service?** Centralizing all writes through n8n ensures dedup and normalization are applied consistently, regardless of how an item was collected.

**Why build the workflows programmatically?** n8n exports raw JSON blobs that are hard to review or diff. The `_build.mjs` generator makes workflows readable, diffable, and testable like regular code.

---

## Links

- GitHub: *(private repo)*
- Live: Weekly digest delivered to subscribers every Monday at 08:00
