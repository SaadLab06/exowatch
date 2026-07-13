// ExoWatch — normalize.js tests. Zero deps (node:test). Run: node normalize.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { canonicalizeUrl, dedupHash, normalize, normalizeItems } = require('./normalize.js');

const canon = (u, o) => canonicalizeUrl(u, o);

test('http and https collide (scheme normalized to https)', () => {
  assert.equal(canon('http://x.com/a'), 'https://x.com/a');
  assert.equal(normalize('http://x.com/a').dedup_hash, normalize('https://x.com/a').dedup_hash);
});

test('www and apex collide', () => {
  assert.equal(canon('https://www.x.com/a'), 'https://x.com/a');
  assert.equal(normalize('https://www.x.com/a').dedup_hash, normalize('https://x.com/a').dedup_hash);
});

test('host case is normalized', () => {
  assert.equal(canon('https://X.COM/a'), 'https://x.com/a');
});

test('fragment is dropped', () => {
  assert.equal(canon('https://x.com/a#section-2'), 'https://x.com/a');
});

test('tracking params stripped (utm_* prefix + exact list)', () => {
  assert.equal(canon('https://x.com/a?utm_source=nl&utm_medium=email&fbclid=zzz'), 'https://x.com/a');
  assert.equal(canon('https://x.com/a?gclid=abc&igshid=def'), 'https://x.com/a');
});

test('non-tracking params are kept', () => {
  assert.equal(canon('https://x.com/a?id=7'), 'https://x.com/a?id=7');
});

test('remaining params are sorted deterministically', () => {
  assert.equal(canon('https://x.com/a?b=2&a=1'), 'https://x.com/a?a=1&b=2');
  assert.equal(
    normalize('https://x.com/a?b=2&a=1').dedup_hash,
    normalize('https://x.com/a?a=1&b=2').dedup_hash,
    'param order must not affect the hash',
  );
});

test('mixed-value params sort by key then value', () => {
  assert.equal(canon('https://x.com/a?tag=z&tag=a&id=1'), 'https://x.com/a?id=1&tag=a&tag=z');
});

test('trailing slash removed; root path normalized away', () => {
  assert.equal(canon('https://x.com/a/'), 'https://x.com/a');
  assert.equal(canon('https://x.com/'), 'https://x.com');
});

test('path case is PRESERVED (paths can be case-sensitive)', () => {
  assert.equal(canon('https://x.com/Article'), 'https://x.com/Article');
  assert.notEqual(
    normalize('https://x.com/Article').dedup_hash,
    normalize('https://x.com/article').dedup_hash,
  );
});

test('full collision: scheme + www + host case + trailing slash + utm + fragment', () => {
  const a = normalize('http://WWW.X.com/a/?utm_source=z#top').dedup_hash;
  const b = normalize('https://x.com/a').dedup_hash;
  assert.equal(a, b);
});

test('distinct paths do NOT collide', () => {
  assert.notEqual(normalize('https://x.com/a').dedup_hash, normalize('https://x.com/b').dedup_hash);
});

test('distinct meaningful query values do NOT collide', () => {
  assert.notEqual(
    normalize('https://x.com/a?id=1').dedup_hash,
    normalize('https://x.com/a?id=2').dedup_hash,
  );
});

test('dedup_hash is deterministic and 64-char hex', () => {
  const h1 = normalize('https://x.com/a').dedup_hash;
  const h2 = normalize('https://x.com/a').dedup_hash;
  assert.equal(h1, h2);
  assert.match(h1, /^[0-9a-f]{64}$/);
});

test('dedupHash matches a pinned sha256 vector (guards the algorithm)', () => {
  // sha256("https://x.com/a") — pinned so an algorithm change (e.g. to md5) fails loudly.
  assert.equal(dedupHash('https://x.com/a'), 'ec9c0a2615940abb44045c03ce201d2faccd32ebdf2b6141931d7dabbe88eb50');
});

test('ref param is NOT stripped by default', () => {
  assert.equal(canon('https://x.com/a?ref=homepage'), 'https://x.com/a?ref=homepage');
});

test('ref CAN be stripped via options', () => {
  assert.equal(canon('https://x.com/a?ref=homepage', { trackingParams: ['ref'] }), 'https://x.com/a');
});

test('default ports are dropped, non-default kept', () => {
  assert.equal(canon('https://x.com:443/a'), 'https://x.com/a');
  assert.equal(canon('https://x.com:8443/a'), 'https://x.com:8443/a');
});

test('normalizeItems enriches items and dead-letters bad URLs', () => {
  const out = normalizeItems([
    { url: 'https://x.com/a', title: 'A' },
    { url: 'not a url', title: 'B' },
  ]);
  assert.equal(out[0].canonical_url, 'https://x.com/a');
  assert.match(out[0].dedup_hash, /^[0-9a-f]{64}$/);
  assert.equal(out[0].title, 'A');
  assert.ok(out[1]._normalize_error, 'bad URL should carry _normalize_error');
  assert.equal(out[1].canonical_url, undefined);
});
