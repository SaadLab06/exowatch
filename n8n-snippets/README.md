# ExoWatch — n8n snippets

## `normalize.js` — canonical URL + dedup hash (PRD §6.4)

The single, tested implementation of the dedup contract. It runs **in n8n only** — the
Python scraper service returns raw URLs and never normalizes, so there is exactly one
normalization implementation across both intake paths.

### What it does

For each item's `url` it computes:
- **`canonical_url`** — scheme forced to `https`, host lowercased + leading `www.` stripped,
  fragment dropped, tracking params removed (`utm_*` + a documented exact list), remaining
  params sorted, trailing slash removed, path case preserved.
- **`dedup_hash`** — `sha256(canonical_url)` (hex). This is the value the DB uniques on.

> `canonical_url` is a **dedup key, not a fetch target** — that's why forcing `https` and
> stripping `www.` is safe. The real, reachable URL stays in `items.url`.

### Use in an n8n Code node

Paste the body of `normalize.js` into a Code node (or load it), then:

```js
// Input: items from the intake step, each json carrying at least { url, title, source_id, language }
return normalizeItems(items.map(i => i.json)).map(json => ({ json }));
```

> **n8n setup:** the snippet uses Node's built-in `crypto`. n8n gates `require()` of
> built-ins behind an env var — set `NODE_FUNCTION_ALLOW_BUILTIN=crypto` (or `*`) on the
> n8n instance, or the Code node will throw at runtime. No external npm modules are needed.

Each output item gains `canonical_url` and `dedup_hash`. Feed them straight into the upsert:

```sql
INSERT INTO items (source_id, url, canonical_url, dedup_hash, title, raw_text, published_at, language)
VALUES (...)
ON CONFLICT (dedup_hash) DO NOTHING;
```

### Dead-letter behaviour

If a `url` can't be parsed, the item is returned **unchanged** with `_normalize_error` set
(no `canonical_url`/`dedup_hash`). Route those to a separate branch in n8n (e.g. log + skip)
so a single bad URL never crashes the run.

### Customising the tracking-param list

`ref` is **not** stripped by default (it carries meaning on some sites). Override per call:

```js
normalizeItems(items, { trackingParams: [...DEFAULT_TRACKING_PARAMS, 'ref'] });
```

### Tests

```bash
node n8n-snippets/normalize.test.mjs   # or: cd n8n-snippets && node --test
```

Covers http↔https and www↔apex collisions, tracking-param stripping, param sorting
determinism, path-case sensitivity, the pinned sha256 vector, and dead-lettering.
