# ExoWatch — scraper service

A small FastAPI + Playwright service that runs the **hard scrapes** (JS-heavy / anti-bot
sites) and **returns** common-schema items. It exists only for sources that have no usable
feed; prefer RSS / Google Alerts / IMAP / API in n8n wherever possible (PRD §11).

> **The one rule:** this service **never writes to the database.** It has no DB driver in
> `requirements.txt` — n8n is the single write path, which keeps dedup and normalization
> consistent no matter where an item came from (PRD §5, §9). A test enforces this.

## Endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| `GET` | `/healthz` | — | `{"status":"ok"}` |
| `POST` | `/scrape` | `ScrapeRequest` | `ScrapeResponse` |

`ScrapeRequest`:
```json
{ "scraper_key": "example_newsroom", "source_id": 1, "language": "fr",
  "params": { "url": "https://www.wandercraft.eu/news" }, "timeout_seconds": 30 }
```

`ScrapeResponse` (always HTTP 200, even on failure):
```json
{ "scraper_key": "example_newsroom", "status": "ok", "items_found": 7,
  "items": [ { "source_id": 1, "url": "...", "title": "...", "raw_text": null,
               "published_at": null, "language": "fr" } ], "error_message": null }
```

`source_id` and `language` are passed **in** so scrapers stay source-agnostic. Items are the
§7 common schema — note there is **no** `canonical_url`/`dedup_hash`: n8n adds those.

### Error model

`/scrape` never raises to the caller. Unknown `scraper_key`, scraper timeout, and any scraper
exception all return `status:"error"` with an `error_message` — so a broken scraper logs a
failure (n8n writes a `run_logs` row) without crashing the run.

## Run locally

```bash
python -m venv .venv && source .venv/Scripts/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python -m playwright install chromium                   # browsers, for real scrapes
cp .env.example .env
uvicorn app.main:app --reload --port 8000
# n8n calls it over localhost: POST http://127.0.0.1:8000/scrape
```

## Run with Docker

```bash
docker build -t exowatch-scraper .
docker run --rm -p 8000:8000 --env-file .env exowatch-scraper
```

The Playwright base image bundles the browsers and OS dependencies.

## Tests

```bash
pip install -r requirements-dev.txt   # fastapi/pydantic/httpx/pytest (Playwright NOT needed)
python -m pytest
```

Playwright's import is lazy, and tests use stub scrapers, so the suite runs without a browser.
Coverage: `/healthz`; unknown key → structured error (not 500); valid items; per-call timeout;
scraper exception; `raw_text` clipping; the no-DB-driver guard; builtin registration.

## Add a scraper

1. Copy `app/scrapers/_template.py` to `app/scrapers/<your_key>.py`.
2. Implement `async def scrape(ctx) -> list[ItemIn]`, decorated `@register("<your_key>")`.
   - Read per-source config from `ctx.params` (e.g. the listing URL).
   - Use `await ctx.new_page()` only if you need a browser; remember to `await context.close()`.
   - Build items with `source_id=ctx.source_id, language=ctx.language` — never hardcode them.
   - Return `[]` for "no results"; never raise for an empty page.
   - Optionally call `app.robots.allowed(url, ua)` before fetching (PRD §9).
3. Import it in `app/scrapers/__init__.py`.
4. Add a `sources` row: `intake_method='scrape'`, `scraper_key='<your_key>'`.

`app/scrapers/example_newsroom.py` is a worked example (generic newsroom listing page).
