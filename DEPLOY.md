# ExoWatch — Deployment (Supabase DB + self-hosted n8n on a VPS)

Your topology:

```
  Supabase (managed Postgres)  ◀──SSL──  n8n (your VPS)  ──localhost/docker net──▶  scraper service (your VPS)
                                              │
                                              └──HTTPS──▶  DeepSeek API
```

Do it in stages. After Stage 2 you already have a working pipeline (RSS in → classified items).
The scraper service (Stage 4) is optional and can come later.

---

## Stage 1 — Database on Supabase

1. **Create the project:** supabase.com → New project. Pick a region near your VPS. Save the
   **database password** you set.
2. **Apply the schema:** Supabase dashboard → **SQL Editor** → New query → paste the entire
   contents of [`db/migrations/0001_init.sql`](db/migrations/0001_init.sql) → **Run**.
   (Don't use `db/schema.sql` here — it uses a `psql`-only `\i` include. Paste the migration
   file directly.)
3. **Seed the sources:** New query → paste [`db/seed_sources.sql`](db/seed_sources.sql) → **Run**.
4. **Verify:** run `SELECT count(*) FROM sources;` → expect **17**. Run
   `SELECT version FROM schema_migrations;` → expect `0001_init`.

> Supabase is just Postgres — the DDL is vendor-neutral, so it applies unchanged.

### Get the connection details for n8n

Supabase → **Project Settings → Database → Connection** → choose **Session pooler** (it's IPv4
and works well from a VPS). You'll get something like:

| field | value |
|---|---|
| Host | `aws-0-<region>.pooler.supabase.com` |
| Port | `5432` |
| Database | `postgres` |
| User | `postgres.<project-ref>` |
| Password | the DB password from step 1 |
| SSL | required |

(The "Direct connection" `db.<ref>.supabase.co` also works but can be IPv6-only on the free tier —
prefer the session pooler from a VPS.)

---

## Stage 2 — Connect n8n and run the core pipeline

1. **Postgres credential:** n8n → Credentials → New → **Postgres**. Fill in the values from the
   table above. Set **SSL** = `require` (if you hit a cert error, toggle *Ignore SSL Issues*).
   Save. Then open each Postgres node in the imported workflows and select this credential.
2. **(No env var needed.)** The normalize Code nodes hash with a pure-JS SHA-256, so they need
   **no** `NODE_FUNCTION_ALLOW_BUILTIN` / `crypto` permission and work on any n8n host out of the
   box. (If you set that env var earlier, you can leave or remove it — it's harmless.)
3. **DeepSeek credential (workflows 03 & 04):** Credentials → New → **Header Auth** →
   *Name* `Authorization`, *Value* = `Bearer <your DeepSeek API key>`. Select it on the
   `DeepSeek (classify)` and `DeepSeek (digest)` HTTP Request nodes (they call
   `https://api.deepseek.com/chat/completions`, model `deepseek-chat`).
4. **Set up your feeds (so there's data to ingest):**
   - The seed already has working feeds: Ekso Bionics RSS, The Exoskeleton Report RSS, arXiv API.
   - **Google Alerts:** create alerts at google.com/alerts, set each to *Deliver to: RSS feed*,
     copy the feed URL, and paste it into the matching `sources.feed_url` row (they're seeded with
     `feed_url = NULL` as placeholders). E.g. in the SQL editor:
     ```sql
     UPDATE sources SET feed_url = 'https://www.google.com/alerts/feeds/XXXX/YYYY'
     WHERE name = 'Google Alert — exosquelette (FR)';
     ```
5. **Activate workflow 01 (Intake) and 03 (Classification).** Open **01**, click *Execute
   Workflow* once to test — you should see rows appear:
   ```sql
   SELECT status, count(*) FROM items GROUP BY status;   -- 'new' should grow
   ```
   Then **03** turns `new` → `classified` (with `category`, `relevance`, `summary_fr`). Activate
   both (toggle top-right) so they run on schedule.

✅ At this point the system works: items flow in, get deduped, and get classified.

---

## Stage 3 — Digest + monitoring

- **Activate workflow 04 (Weekly digest).** It writes a draft into `digests` every Monday 08:00.
  Read it back / wire its output to email or Notion (add a node after `Mark items in_digest`).
- **Activate workflow 05 (Monitoring).** Replace the `Send alert (configure channel)` node with
  your Email / Telegram / Slack node (it receives `alert_subject` + `alert_text`).

---

## Stage 4 — Scraper service on the VPS (optional, later)

Only needed for sources with no feed (the `intake_method='scrape'` rows). Until then, set those
rows `active = false` so workflow 02 has nothing to fail on:
```sql
UPDATE sources SET active = false WHERE intake_method = 'scrape';
```

When you're ready to add hard scrapes:

1. **Copy the `scraper-service/` folder to your VPS** (git, scp, or rsync).
2. **Build and run it.** Networking depends on how n8n runs:

   **If n8n runs in Docker (most common):** put both on the same Docker network so n8n can reach
   the scraper by name.
   ```bash
   cd scraper-service
   docker build -t exowatch-scraper .
   # use (or create) the network n8n is on; find it with: docker inspect <n8n-container> | grep NetworkMode
   docker network create exowatch 2>/dev/null || true
   docker network connect exowatch <your-n8n-container>     # attach n8n to it once
   docker run -d --name exowatch-scraper --network exowatch --env-file .env exowatch-scraper
   ```
   Then in **workflow 02**, set the `POST /scrape` node URL to:
   `http://exowatch-scraper:8000/scrape`

   **If n8n runs natively (PM2/systemd, not Docker):** publish the port and use localhost.
   ```bash
   docker run -d --name exowatch-scraper -p 8000:8000 --env-file .env exowatch-scraper
   ```
   Workflow 02's default URL `http://127.0.0.1:8000/scrape` then works as-is.

3. **Health check:** `curl http://<scraper-host>:8000/healthz` → `{"status":"ok"}`.
4. **Write real scrapers:** the shipped `example_newsroom` is a generic template — point a source
   at it via `params.url`, or copy `app/scrapers/_template.py` and tune the CSS selectors per site
   (see [`scraper-service/README.md`](scraper-service/README.md#add-a-scraper)). Re-enable the
   relevant `sources` rows and activate workflow 02.

---

## Article-generator handoff (when the generator is ready)

Add a branch (or a small scheduled query) selecting
`status='classified' AND relevance >= 0.80`, POST the payload from the
[root README](README.md#article-generator-handoff-prd-68) to the generator, then set those items
`status='published'`.

---

## Quick reference — daily health checks (SQL editor)

```sql
SELECT status, count(*) FROM items GROUP BY status ORDER BY 1;          -- pipeline flow
SELECT name, last_checked_at FROM sources WHERE active ORDER BY 2 NULLS FIRST;
SELECT source_id, status, items_found, run_at FROM run_logs ORDER BY run_at DESC LIMIT 20;
SELECT period_start, period_end, status FROM digests ORDER BY created_at DESC LIMIT 5;
```
