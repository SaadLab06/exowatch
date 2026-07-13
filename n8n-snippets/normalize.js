/**
 * ExoWatch — URL canonicalization + dedup hash for the n8n normalization step.
 *
 * This is the single, tested implementation of the dedup contract (PRD §6.4).
 * It runs in n8n (the only write path); the Python scraper service returns RAW urls
 * and never normalizes, so there is exactly one normalization implementation.
 *
 * Canonical URL rules:
 *   - scheme normalized to `https` so http/https variants of the same article collide
 *     (the original URL is preserved separately in items.url — canonical_url is a
 *      DEDUP KEY, not a fetch target, so forcing https is not lossy);
 *   - host lowercased, leading `www.` stripped;
 *   - fragment (#...) dropped;
 *   - tracking params removed (utm_* prefix + a documented exact list);
 *   - remaining query params sorted (deterministic);
 *   - trailing slash removed; path case preserved (paths can be case-sensitive).
 *
 * dedup_hash = sha256(canonical_url), hex.
 *
 * ── n8n Code node usage ───────────────────────────────────────────────────────
 *   const { normalizeItems } = require('./normalize.js'); // or paste this file's body
 *   return normalizeItems(items.map(i => i.json)).map(json => ({ json }));
 * Each emitted item gains `canonical_url` and `dedup_hash`, ready for the
 * `INSERT ... ON CONFLICT (dedup_hash) DO NOTHING` upsert.
 */

'use strict';

const crypto = require('crypto');

// Exact tracking param names (lowercased). `ref` is intentionally NOT here —
// it carries meaning on some sites; add it per-source via options if needed.
const DEFAULT_TRACKING_PARAMS = [
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'yclid',
  'mc_eid', 'mc_cid', 'igshid', '_hsenc', '_hsmi',
  'vero_id', 'oly_anon_id', 'oly_enc_id', 'wickedid', 'twclid', 'ttclid',
];

// Prefix-matched tracking params.
const DEFAULT_TRACKING_PREFIXES = ['utm_'];

function isTrackingParam(key, exactSet, prefixes) {
  const k = key.toLowerCase();
  if (exactSet.has(k)) return true;
  return prefixes.some((p) => k.startsWith(p));
}

/**
 * Produce the canonical URL string used as the dedup key.
 * @param {string} rawUrl
 * @param {object} [options]
 * @param {string[]} [options.trackingParams] exact param names to strip
 * @param {string[]} [options.trackingPrefixes] param name prefixes to strip
 * @param {boolean}  [options.stripWww=true]
 * @param {string}   [options.forceScheme='https'] set to null to preserve scheme
 * @returns {string}
 * @throws {TypeError} on an unparseable URL
 */
function canonicalizeUrl(rawUrl, options = {}) {
  const exactSet = new Set(
    (options.trackingParams || DEFAULT_TRACKING_PARAMS).map((s) => s.toLowerCase()),
  );
  const prefixes = (options.trackingPrefixes || DEFAULT_TRACKING_PREFIXES).map((s) =>
    s.toLowerCase(),
  );
  const stripWww = options.stripWww !== false;
  const forceScheme =
    options.forceScheme === null
      ? null
      : (options.forceScheme || 'https').toLowerCase();

  // Pure string parse — NO `new URL`, NO regex, NO `unescape`. n8n's Code-node sandbox
  // exposes none of those reliably, so we parse by hand.
  let raw = String(rawUrl).trim();
  const hashIdx = raw.indexOf('#'); // drop fragment
  if (hashIdx >= 0) raw = raw.slice(0, hashIdx);

  const schemeSep = raw.indexOf('://');
  if (schemeSep < 0) throw new TypeError('Invalid URL: ' + rawUrl);
  const rawScheme = raw.slice(0, schemeSep).toLowerCase();
  let rest = raw.slice(schemeSep + 3);

  let queryStr = '';
  const qIdx = rest.indexOf('?');
  if (qIdx >= 0) { queryStr = rest.slice(qIdx + 1); rest = rest.slice(0, qIdx); }

  let authority = rest;
  let path = '';
  const slashIdx = rest.indexOf('/');
  if (slashIdx >= 0) { authority = rest.slice(0, slashIdx); path = rest.slice(slashIdx); }

  const at = authority.lastIndexOf('@'); // strip userinfo
  if (at >= 0) authority = authority.slice(at + 1);

  const isDigits = (s) => {
    if (!s) return false;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c < 48 || c > 57) return false; }
    return true;
  };
  let host = authority;
  let port = '';
  const colon = authority.lastIndexOf(':');
  if (colon >= 0 && isDigits(authority.slice(colon + 1))) {
    host = authority.slice(0, colon);
    port = authority.slice(colon + 1);
  }
  host = host.toLowerCase();
  if (stripWww && host.startsWith('www.')) host = host.slice(4);

  const scheme = forceScheme || rawScheme;
  // drop the default port for the ORIGINAL scheme (matches WHATWG behaviour)
  if ((rawScheme === 'https' && port === '443') || (rawScheme === 'http' && port === '80')) port = '';
  const portStr = port ? `:${port}` : '';

  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  if (path === '/') path = '';

  const safeDecode = (s) => {
    try { return decodeURIComponent(s.split('+').join(' ')); } catch (e) { return s; }
  };
  const kept = [];
  if (queryStr) {
    for (const pair of queryStr.split('&')) {
      if (!pair) continue;
      const eq = pair.indexOf('=');
      const dk = safeDecode(eq >= 0 ? pair.slice(0, eq) : pair);
      const dv = safeDecode(eq >= 0 ? pair.slice(eq + 1) : '');
      if (isTrackingParam(dk, exactSet, prefixes)) continue;
      kept.push([dk, dv]);
    }
  }
  kept.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const search = kept.length
    ? '?' + kept.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
    : '';

  return `${scheme}://${host}${portStr}${path}${search}`;
}

/**
 * sha256 hex of the canonical URL.
 * @param {string} canonicalUrl
 * @returns {string} 64-char hex
 */
function dedupHash(canonicalUrl) {
  return crypto.createHash('sha256').update(canonicalUrl, 'utf8').digest('hex');
}

/**
 * Compute { canonical_url, dedup_hash } for a raw URL.
 * @param {string} rawUrl
 * @param {object} [options]
 * @returns {{ canonical_url: string, dedup_hash: string }}
 */
function normalize(rawUrl, options = {}) {
  const canonical_url = canonicalizeUrl(rawUrl, options);
  return { canonical_url, dedup_hash: dedupHash(canonical_url) };
}

/**
 * Enrich an array of common-schema items (each with a `url`) with canonical_url
 * and dedup_hash. Items whose `url` cannot be parsed are returned unchanged with
 * `_normalize_error` set, so the caller (n8n) can route them to a dead-letter path
 * instead of crashing the run.
 * @param {Array<object>} items
 * @param {object} [options]
 * @returns {Array<object>}
 */
function normalizeItems(items, options = {}) {
  return (items || []).map((item) => {
    try {
      const { canonical_url, dedup_hash } = normalize(item.url, options);
      return { ...item, canonical_url, dedup_hash };
    } catch (err) {
      return { ...item, _normalize_error: String(err && err.message ? err.message : err) };
    }
  });
}

module.exports = {
  canonicalizeUrl,
  dedupHash,
  normalize,
  normalizeItems,
  DEFAULT_TRACKING_PARAMS,
  DEFAULT_TRACKING_PREFIXES,
};
