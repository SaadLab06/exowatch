// Generates importable n8n workflow JSON for ExoWatch.
// Run:  node workflows/_build.mjs   (re-creates the *.json files in this folder)
//
// Why a generator: n8n Code nodes hold JS as JSON-escaped strings. Writing that by
// hand is error-prone; here we keep the code as template literals and let JSON.stringify
// escape it correctly.
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

// ── shared bits ──────────────────────────────────────────────────────────────
let _id = 0;
const uid = (p) => `${p}-${++_id}`;

const node = (name, type, typeVersion, position, parameters, extra = {}) => ({
  parameters,
  id: uid(type.split('.').pop()),
  name,
  type,
  typeVersion,
  position,
  ...extra,
});

// Compact, dependency-free copy of normalize.js for use inside Code nodes.
// Uses a PURE-JS sha256 (no require('crypto')) so the node works on any n8n host
// without NODE_FUNCTION_ALLOW_BUILTIN. Verified byte-identical to node crypto.
const NORMALIZE_SNIPPET = `
function _sha256(ascii){
  function rr(v,a){ return (v>>>a)|(v<<(32-a)); }
  var mp=Math.pow, mw=mp(2,32), i,j,res='', words=[], bits=ascii.length*8;
  var hash=_sha256.h=_sha256.h||[], k=_sha256.k=_sha256.k||[], pc=k.length, comp={};
  for(var c=2; pc<64; c++){ if(!comp[c]){ for(i=0;i<313;i+=c) comp[i]=c; hash[pc]=(mp(c,.5)*mw)|0; k[pc++]=(mp(c,1/3)*mw)|0; } }
  ascii+='\\x80'; while(ascii.length%64-56) ascii+='\\x00';
  for(i=0;i<ascii.length;i++){ j=ascii.charCodeAt(i); if(j>>8) return; words[i>>2]|=j<<((3-i)%4)*8; }
  words[words.length]=(bits/mw)|0; words[words.length]=bits;
  for(j=0;j<words.length;){
    var w=words.slice(j,j+=16), oh=hash; hash=hash.slice(0,8);
    for(i=0;i<64;i++){
      var w15=w[i-15], w2=w[i-2], a=hash[0], e=hash[4];
      var t1=hash[7]+(rr(e,6)^rr(e,11)^rr(e,25))+((e&hash[5])^((~e)&hash[6]))+k[i]
        +(w[i]=(i<16)?w[i]:(w[i-16]+(rr(w15,7)^rr(w15,18)^(w15>>>3))+w[i-7]+(rr(w2,17)^rr(w2,19)^(w2>>>10)))|0);
      var t2=(rr(a,2)^rr(a,13)^rr(a,22))+((a&hash[1])^(a&hash[2])^(hash[1]&hash[2]));
      hash=[(t1+t2)|0].concat(hash); hash[4]=(hash[4]+t1)|0;
    }
    for(i=0;i<8;i++) hash[i]=(hash[i]+oh[i])|0;
  }
  for(i=0;i<8;i++) for(j=3;j+1;j--){ var b=(hash[i]>>(j*8))&255; res+=((b<16)?0:'')+b.toString(16); }
  return res;
}
function _utf8(s){ var e=encodeURIComponent(s), o='', i; for(i=0;i<e.length;i++){ if(e[i]==='%'){ o+=String.fromCharCode(parseInt(e.substring(i+1,i+3),16)); i+=2; } else o+=e[i]; } return o; }
function dedupHash(s){ return _sha256(_utf8(s)); }
var TRACK = ['fbclid','gclid','dclid','gbraid','wbraid','msclkid','yclid','mc_eid','mc_cid','igshid','_hsenc','_hsmi','twclid','ttclid','vero_id','oly_anon_id','oly_enc_id','wickedid'];
function _isDigits(s){ if(!s) return false; for(var i=0;i<s.length;i++){ var c=s.charCodeAt(i); if(c<48||c>57) return false; } return true; }
function canon(raw){
  raw = String(raw).trim();
  var hi = raw.indexOf('#'); if (hi>=0) raw = raw.slice(0,hi);
  var ss = raw.indexOf('://'); if (ss<0) throw new Error('Invalid URL: ' + raw);
  var rawScheme = raw.slice(0,ss).toLowerCase();
  var rest = raw.slice(ss+3);
  var queryStr=''; var qi=rest.indexOf('?'); if(qi>=0){ queryStr=rest.slice(qi+1); rest=rest.slice(0,qi); }
  var authority=rest, path=''; var sl=rest.indexOf('/'); if(sl>=0){ authority=rest.slice(0,sl); path=rest.slice(sl); }
  var at=authority.lastIndexOf('@'); if(at>=0) authority=authority.slice(at+1);
  var host=authority, port=''; var co=authority.lastIndexOf(':');
  if(co>=0 && _isDigits(authority.slice(co+1))){ host=authority.slice(0,co); port=authority.slice(co+1); }
  host=host.toLowerCase(); if(host.indexOf('www.')===0) host=host.slice(4);
  if((rawScheme==='https'&&port==='443')||(rawScheme==='http'&&port==='80')) port='';
  var portStr = port ? (':'+port) : '';
  if(path.length>1 && path.charAt(path.length-1)==='/') path=path.slice(0,-1); if(path==='/') path='';
  function dec(s){ try { return decodeURIComponent(s.split('+').join(' ')); } catch(e){ return s; } }
  var kept=[];
  if(queryStr){ var parts=queryStr.split('&'); for(var pi2=0;pi2<parts.length;pi2++){ var pair=parts[pi2]; if(!pair) continue; var eq=pair.indexOf('='); var dk=dec(eq>=0?pair.slice(0,eq):pair); var dv=dec(eq>=0?pair.slice(eq+1):''); var lk=dk.toLowerCase(); if(TRACK.indexOf(lk)>=0 || lk.indexOf('utm_')===0) continue; kept.push([dk,dv]); } }
  kept.sort(function(a,b){ return a[0]<b[0]?-1:a[0]>b[0]?1:(a[1]<b[1]?-1:a[1]>b[1]?1:0); });
  var q = kept.length ? ('?'+kept.map(function(p){ return encodeURIComponent(p[0])+'='+encodeURIComponent(p[1]); }).join('&')) : '';
  return 'https://' + host + portStr + path + q;
}
`.trim();

const wf = (name, nodes, connections) => ({
  name,
  nodes,
  connections,
  active: false,
  settings: { executionOrder: 'v1' },
  pinData: {},
  meta: { exowatch: true },
});

// Postgres insert with ON CONFLICT DO NOTHING via the node's skipOnConflict option.
const pgInsert = (name, pos, table, columnsValue, conflictNote = true) =>
  node(name, 'n8n-nodes-base.postgres', 2.6, pos, {
    operation: 'insert',
    schema: { __rl: true, mode: 'list', value: 'public' },
    table: { __rl: true, mode: 'list', value: table },
    columns: { mappingMode: 'defineBelow', value: columnsValue },
    options: conflictNote ? { skipOnConflict: true } : {},
  });

const pgUpdate = (name, pos, table, key, columnsValue) =>
  node(name, 'n8n-nodes-base.postgres', 2.6, pos, {
    operation: 'update',
    schema: { __rl: true, mode: 'list', value: 'public' },
    table: { __rl: true, mode: 'list', value: table },
    columns: { mappingMode: 'defineBelow', matchingColumns: [key], value: columnsValue },
    options: {},
  });

const pgQuery = (name, pos, query) =>
  node(name, 'n8n-nodes-base.postgres', 2.6, pos, { operation: 'executeQuery', query, options: {} });

const code = (name, pos, jsCode) =>
  node(name, 'n8n-nodes-base.code', 2, pos, { jsCode });

// DeepSeek chat-completions call (OpenAI-compatible). Expects a prior node to have produced
// `body` (the full request payload). Attach a "Header Auth" credential named Authorization
// with value "Bearer <DEEPSEEK_API_KEY>".
const deepseek = (name, pos) =>
  node(name, 'n8n-nodes-base.httpRequest', 4.2, pos, {
    method: 'POST',
    url: 'https://api.deepseek.com/chat/completions',
    authentication: 'genericCredentialType',
    genericAuthType: 'httpHeaderAuth',
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ JSON.stringify($json.body) }}',
    options: {},
  });

const conn = (from, to, fromOut = 0) => ({ [from]: { main: pad(fromOut, [{ node: to, type: 'main', index: 0 }]) } });
const pad = (i, arr) => { const o = []; for (let k = 0; k < i; k++) o.push([]); o[i] = arr; return o; };
// merge connection fragments, supporting multiple outputs per node
function mergeConns(...frags) {
  const out = {};
  for (const f of frags) {
    for (const [k, v] of Object.entries(f)) {
      if (!out[k]) { out[k] = { main: [] }; }
      v.main.forEach((arr, idx) => {
        if (!out[k].main[idx]) out[k].main[idx] = [];
        out[k].main[idx].push(...arr);
      });
    }
  }
  return out;
}

const SCRAPER_URL = 'http://127.0.0.1:8000/scrape';
const DISCARD = 0.30;

// ═══════════════════════════════════════════════════════════════════════════
// 01 — Intake (RSS + Google Alerts)
// ═══════════════════════════════════════════════════════════════════════════
function intakeRss() {
  _id = 0;
  const schedule = node('Every 30 min', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 300], {
    rule: { interval: [{ field: 'minutes', minutesInterval: 30 }] },
  });
  const getSources = pgQuery('Get RSS sources', [220, 300],
    "SELECT id, feed_url, language FROM sources\nWHERE active AND feed_url IS NOT NULL\n  AND intake_method IN ('rss','google_alert');");
  const loop = node('Loop Over Sources', 'n8n-nodes-base.splitInBatches', 3, [440, 300], { options: {} });
  const readRss = node('Read RSS', 'n8n-nodes-base.rssFeedRead', 1.2, [660, 360], {
    url: '={{ $json.feed_url }}', options: {},
  }, { onError: 'continueRegularOutput' });   // a dead feed must not abort the whole run
  const map = code('Map + Normalize', [880, 360], `${NORMALIZE_SNIPPET}

const src = $('Loop Over Sources').first().json;   // the source this batch is for
const out = [];
for (const e of $input.all()) {
  const j = e.json;
  const url = j.link || j.url || j.guid;
  if (!url) continue;
  let canonical_url, dedup_hash;
  try { canonical_url = canon(url); dedup_hash = dedupHash(canonical_url); }
  catch (err) { continue; }   // skip unparseable URLs (dead-letter could log instead)
  out.push({ json: {
    source_id: src.id,
    language: src.language,
    url,
    title: (j.title || '').trim(),
    raw_text: j.contentSnippet || j.content || null,
    published_at: j.isoDate || j.pubDate || null,
    canonical_url,
    dedup_hash,
  }});
}
return out;`);
  const upsert = pgInsert('Upsert items', [1100, 360], 'items', {
    source_id: '={{ $json.source_id }}',
    url: '={{ $json.url }}',
    canonical_url: '={{ $json.canonical_url }}',
    dedup_hash: '={{ $json.dedup_hash }}',
    title: '={{ $json.title }}',
    raw_text: '={{ $json.raw_text }}',
    published_at: '={{ $json.published_at }}',
    language: '={{ $json.language }}',
  });
  // Skip articles published >14 days ago — Google News RSS resurfaces old pieces, so without
  // this they'd get classified (a DeepSeek call) only to be excluded from the 7-day digest.
  // 14d buffer keeps the digest window safe; undated items pass through.
  const dropStale = code('Drop stale', [990, 480], `
const MAX_AGE_DAYS = 14;
const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
return $input.all().filter(e => {
  const p = e.json.published_at;
  if (!p) return true;
  const ts = Date.parse(p);
  return isNaN(ts) ? true : ts >= cutoff;
});`);
  const buildRunLog = code('Build run log', [880, 200], `
const src = $('Loop Over Sources').first().json;
let found = 0, status = 'ok', err = null;
try {
  const rss = $('Read RSS').all();
  const withLink = rss.filter(e => e.json && e.json.link);
  found = withLink.length;
  const errored = rss.some(e => e.json && (e.json.error || (e.json.feed_url && !e.json.link)));
  if (errored) { status = 'error'; err = 'feed read failed'; found = 0; }
} catch (e) { status = 'error'; err = String((e && e.message) || e); }
return [{ json: { source_id: src.id, items_found: found, status, error_message: err } }];`);
  const logRun = node('Log run', 'n8n-nodes-base.postgres', 2.6, [1100, 200], {
    operation: 'executeQuery',
    query: 'INSERT INTO run_logs (source_id, items_found, status, error_message)\nVALUES ($1, $2, $3, $4);',
    options: { queryReplacement: '={{ [$json.source_id, $json.items_found, $json.status, $json.error_message] }}' },
  });
  const done = node('Done', 'n8n-nodes-base.noOp', 1, [660, 200], {});

  const connections = mergeConns(
    conn('Every 30 min', 'Get RSS sources'),
    conn('Get RSS sources', 'Loop Over Sources'),
    conn('Loop Over Sources', 'Done', 0),        // output 0 = done
    conn('Loop Over Sources', 'Read RSS', 1),    // output 1 = loop
    conn('Read RSS', 'Map + Normalize'),
    conn('Map + Normalize', 'Drop stale'),
    conn('Drop stale', 'Upsert items'),
    conn('Upsert items', 'Build run log'),       // log the run, then back into the loop
    conn('Build run log', 'Log run'),
    conn('Log run', 'Loop Over Sources'),
  );
  return wf('ExoWatch — 01 Intake (RSS + Google Alerts)',
    [schedule, getSources, loop, readRss, map, dropStale, upsert, buildRunLog, logRun, done], connections);
}

// ═══════════════════════════════════════════════════════════════════════════
// 02 — Scraper trigger (calls the Python scraper service)
// ═══════════════════════════════════════════════════════════════════════════
function scraperTrigger() {
  _id = 0;
  const schedule = node('Every 6 hours', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 300], {
    rule: { interval: [{ field: 'hours', hoursInterval: 6 }] },
  });
  const getSources = pgQuery('Get scrape sources', [220, 300],
    "SELECT id, scraper_key, language, COALESCE(feed_url, url) AS listing_url\nFROM sources\nWHERE active AND intake_method = 'scrape' AND scraper_key IS NOT NULL;");
  const loop = node('Loop Over Sources', 'n8n-nodes-base.splitInBatches', 3, [440, 300], { options: {} });
  const callScraper = node('POST /scrape', 'n8n-nodes-base.httpRequest', 4.2, [660, 360], {
    method: 'POST',
    url: SCRAPER_URL,
    sendBody: true,
    specifyBody: 'json',
    jsonBody: '={{ JSON.stringify({ scraper_key: $json.scraper_key, source_id: $json.id, language: $json.language, params: { url: $json.listing_url } }) }}',
    options: { timeout: 60000 },
  }, { onError: 'continueRegularOutput' });   // service down must not abort the whole run
  const map = code('Normalize + log', [880, 360], `${NORMALIZE_SNIPPET}

const resp = $input.first().json;          // ScrapeResponse from the service
const src  = $('Loop Over Sources').first().json;
const out = [];

// run_logs row (always emitted) — paired item carries _is_log so the next node can split.
out.push({ json: {
  _kind: 'run_log',
  source_id: src.id,
  items_found: resp.items_found || 0,
  status: resp.status === 'ok' ? 'ok' : 'error',
  error_message: resp.error_message || null,
}});

if (resp.status === 'ok') {
  for (const it of (resp.items || [])) {
    let canonical_url, dedup_hash;
    try { canonical_url = canon(it.url); dedup_hash = dedupHash(canonical_url); } catch (e) { continue; }
    out.push({ json: { _kind: 'item', ...it, canonical_url, dedup_hash } });
  }
}
return out;`);
  const splitKind = node('Split items / logs', 'n8n-nodes-base.if', 2.2, [1100, 360], {
    conditions: {
      options: { caseSensitive: true, version: 2 },
      combinator: 'and',
      conditions: [{
        leftValue: '={{ $json._kind }}', rightValue: 'item',
        operator: { type: 'string', operation: 'equals' },
      }],
    },
  });
  const upsert = pgInsert('Upsert items', [1320, 280], 'items', {
    source_id: '={{ $json.source_id }}',
    url: '={{ $json.url }}',
    canonical_url: '={{ $json.canonical_url }}',
    dedup_hash: '={{ $json.dedup_hash }}',
    title: '={{ $json.title }}',
    raw_text: '={{ $json.raw_text }}',
    published_at: '={{ $json.published_at }}',
    language: '={{ $json.language }}',
  });
  const logRun = pgInsert('Insert run_log', [1320, 440], 'run_logs', {
    source_id: '={{ $json.source_id }}',
    items_found: '={{ $json.items_found }}',
    status: '={{ $json.status }}',
    error_message: '={{ $json.error_message }}',
  }, false);
  const done = node('Done', 'n8n-nodes-base.noOp', 1, [660, 200], {});

  const connections = mergeConns(
    conn('Every 6 hours', 'Get scrape sources'),
    conn('Get scrape sources', 'Loop Over Sources'),
    conn('Loop Over Sources', 'Done', 0),
    conn('Loop Over Sources', 'POST /scrape', 1),
    conn('POST /scrape', 'Normalize + log'),
    conn('Normalize + log', 'Split items / logs'),
    conn('Split items / logs', 'Upsert items', 0),    // true => item
    conn('Split items / logs', 'Insert run_log', 1),  // false => run_log
    conn('Upsert items', 'Loop Over Sources'),
    conn('Insert run_log', 'Loop Over Sources'),
  );
  return wf('ExoWatch — 02 Scraper trigger',
    [schedule, getSources, loop, callScraper, map, splitKind, upsert, logRun, done], connections);
}

// ═══════════════════════════════════════════════════════════════════════════
// 03 — Classification (new -> classified/discarded)
// ═══════════════════════════════════════════════════════════════════════════
function classification() {
  _id = 0;
  const schedule = node('Every 10 min', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 300], {
    rule: { interval: [{ field: 'minutes', minutesInterval: 10 }] },
  });
  const getNew = pgQuery('Get new items', [220, 300],
    "SELECT id, url, title, raw_text, language FROM items\nWHERE status = 'new'\nORDER BY created_at\nLIMIT 50;");
  const loop = node('Loop Over Items', 'n8n-nodes-base.splitInBatches', 3, [440, 300], { options: {} });
  const build = code('Build classify request', [660, 360], `
const TODAY = new Date().toISOString().slice(0, 10);
const SYSTEM = [
  "You are a classifier for an exoskeleton market-intelligence pipeline tracking the WORLDWIDE wearable-exoskeleton product market (powered exosuits; assistive, rehab, industrial and consumer exoskeletons for humans).",
  "Return EXACTLY ONE JSON object and nothing else (no prose, no code fence).",
  "Base everything ONLY on the provided title/text; never invent facts, numbers, dates or names.",
  "category is one of: lancement, levée_de_fonds, salon, stratégie, recherche, réglementaire, autre.",
  "relevance is a number in [0,1] (two decimals).",
  "brand = the company/brand behind the device (e.g. Hypershell, Wandercraft, Ottobock), or null if none is named. product = the specific product/model name (e.g. Hypershell Pro X), or null.",
  "is_exo_product = true ONLY if this is about a physical wearable or robotic exoskeleton/exosuit for humans. Set FALSE for unrelated senses of the word exosquelette/exoskeleton (insect or animal anatomy, cell biology, cytoskeleton, metaphors, video games).",
  "is_stale = true if the article's main hook is a time-bound event, competition, deadline or trade show that has ALREADY ENDED before TODAY and carries no lasting product, funding or research substance; otherwise false.",
  "paywall = true if the text indicates the content is locked behind paid access (subscribe to read, for subscribers, truncated teaser); otherwise false.",
  "summary_fr = 2 to 3 factual French sentences; ALWAYS name the brand and product when they are known.",
  'Shape: {"category":"...","relevance":0.0,"brand":null,"product":null,"is_exo_product":true,"is_stale":false,"paywall":false,"summary_fr":"..."}'
].join(' ');

const j = $json;
const user = [
  'TODAY: ' + TODAY,
  'TITLE: ' + (j.title || ''),
  'URL: ' + (j.url || ''),
  'LANGUAGE: ' + (j.language || ''),
  'TEXT:',
  (j.raw_text || '').slice(0, 6000)
].join('\n');

const body = {
  model: 'deepseek-chat',
  max_tokens: 500,
  temperature: 0,
  response_format: { type: 'json_object' },
  messages: [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: user },
  ],
};
return [{ json: { item_id: j.id, body } }];`);
  const call = deepseek('DeepSeek (classify)', [880, 360]);
  const parse = code('Parse + decide', [1100, 360], `
const DISCARD = 0.30;
const item_id = $('Build classify request').first().json.item_id;
const resp = $json;
let text = '';
try { text = resp.choices[0].message.content || ''; } catch (e) { text = ''; }
let parsed;
try { parsed = JSON.parse(text.trim()); }
catch (e) {
  return [{ json: { id: item_id, category: null, relevance: null, summary_fr: null, brand: null, product: null, paywall: false, status: 'new' } }];
}
const relevance = Number(parsed.relevance);
const isExo = parsed.is_exo_product !== false;
const isStale = parsed.is_stale === true;
let status = 'classified';
if (!isExo) status = 'discarded';
else if (isStale) status = 'discarded';
else if (isFinite(relevance) && relevance < DISCARD) status = 'discarded';
return [{ json: {
  id: item_id,
  category: parsed.category || null,
  relevance: isFinite(relevance) ? relevance : null,
  summary_fr: parsed.summary_fr || null,
  brand: parsed.brand || null,
  product: parsed.product || null,
  paywall: parsed.paywall === true,
  status,
}}];`);
  const update = node('Write back', 'n8n-nodes-base.postgres', 2.6, [1320, 360], {
    operation: 'executeQuery',
    query: 'UPDATE items\nSET category = $2, relevance = $3, summary_fr = $4, status = $5, brand = $6, product = $7, paywall = $8\nWHERE id = $1;',
    options: { queryReplacement: '={{ [$json.id, $json.category, $json.relevance, $json.summary_fr, $json.status, $json.brand, $json.product, $json.paywall] }}' },
  });
  const done = node('Done', 'n8n-nodes-base.noOp', 1, [660, 200], {});

  const connections = mergeConns(
    conn('Every 10 min', 'Get new items'),
    conn('Get new items', 'Loop Over Items'),
    conn('Loop Over Items', 'Done', 0),
    conn('Loop Over Items', 'Build classify request', 1),
    conn('Build classify request', 'DeepSeek (classify)'),
    conn('DeepSeek (classify)', 'Parse + decide'),
    conn('Parse + decide', 'Write back'),
    conn('Write back', 'Loop Over Items'),
  );
  return wf('ExoWatch — 03 Classification',
    [schedule, getNew, loop, build, call, parse, update, done], connections);
}

// ═══════════════════════════════════════════════════════════════════════════
// 04 — Weekly digest
// ═══════════════════════════════════════════════════════════════════════════
function weeklyDigest() {
  _id = 0;
  const schedule = node('Weekly (Mon 08:00)', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 300], {
    rule: { interval: [{ field: 'weeks', triggerAtDay: [1], triggerAtHour: 8 }] },
  });
  const getItems = pgQuery('Get week classified', [220, 300],
    "SELECT i.id, i.title, i.url, i.category, i.relevance, i.summary_fr, i.brand, i.product,\n       (COALESCE(i.paywall, false) OR COALESCE(s.paywall, false)) AS paywall,\n       s.name AS source_name\nFROM items i JOIN sources s ON s.id = i.source_id\nWHERE i.status = 'classified'\n  AND COALESCE(i.published_at, i.fetched_at) >= now() - interval '7 days'\nORDER BY i.category, i.relevance DESC;");
  const build = code('Build digest request', [440, 300], `
const rows = $input.all().map(e => e.json);
const now = new Date();
const start = new Date(now.getTime() - 7 * 864e5);
const fmt = (d) => d.toISOString().slice(0, 10);

const PAYWALL_DOMAINS = ['wsj.com','ft.com','bloomberg.com','nytimes.com','economist.com','theinformation.com','statnews.com','medtechdive.com'];
const host = (u) => {
  u = String(u || '');
  let s = u.indexOf('://'); if (s >= 0) u = u.slice(s + 3);
  let sl = u.indexOf('/'); if (sl >= 0) u = u.slice(0, sl);
  let q = u.indexOf('?'); if (q >= 0) u = u.slice(0, q);
  let at = u.lastIndexOf('@'); if (at >= 0) u = u.slice(at + 1);
  let co = u.indexOf(':'); if (co >= 0) u = u.slice(0, co);
  u = u.toLowerCase();
  if (u.indexOf('www.') === 0) u = u.slice(4);
  return u;
};
const isPaywalled = (r) => r.paywall === true || PAYWALL_DOMAINS.some(d => { const h = host(r.url); return h === d || h.endsWith('.' + d); });

const norm = (s) => (s || '').toString().trim().toLowerCase();
const mdlink = (name, url) => '[' + (name || 'source') + '](' + url + ')';
const groups = new Map();
const singles = [];
for (const r of rows) {
  r._paywall = isPaywalled(r);
  if (r.brand && r.product) {
    const key = norm(r.brand) + '|' + norm(r.product);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  } else {
    singles.push(r);
  }
}
const merged = [];
for (const g of groups.values()) {
  g.sort((a, b) => (b.relevance || 0) - (a.relevance || 0));
  const head = g[0];
  head._also_sources = g.slice(1).map(x => ({ source_name: x.source_name, url: x.url }));
  head._paywall = g.every(x => x._paywall);
  merged.push(head);
}
const deduped = merged.concat(singles);

const itemsForModel = deduped.map(r => ({
  title: r.title, category: r.category, relevance: r.relevance,
  brand: r.brand || null, product: r.product || null,
  paywall: r._paywall === true,
  summary_fr: r.summary_fr,
  source_link: mdlink(r.source_name, r.url),
  also_links: (r._also_sources || []).map(x => mdlink(x.source_name, x.url)),
}));

const SYSTEM = [
  "Tu es le rédacteur de la référence francophone sur les exosquelettes, couvrant le marché MONDIAL des exosquelettes et exosuits portables (aucune priorité régionale : Chine, Europe, USA, etc. traités à égalité).",
  "Rédige un digest hebdomadaire en français éditorial (pas une traduction), factuel et synthétique.",
  "Utilise UNIQUEMENT les faits fournis ; n'invente rien.",
  "RÈGLE MARQUE : nomme TOUJOURS la marque et le produit dans chaque résumé lorsqu'ils sont fournis (champs brand/product).",
  "DÉDOUBLONNAGE : si plusieurs articles couvrent la MÊME actualité (même annonce, même étude, même produit), fusionne-les en UNE seule entrée et regroupe leurs liens. Le champ also_links liste déjà des doublons confirmés à fusionner sous l'entrée principale.",
  "SOURCES : termine chaque entrée, entre parenthèses, par les liens fournis en RECOPIANT EXACTEMENT le Markdown des champs source_link et also_links (un lien par source, séparés par des virgules). Ne réécris jamais une source en texte simple sans son lien. Exemple de fin d'entrée : ([News-Medical](https://exemple.com/a), [Mirage News](https://exemple.com/b)).",
  "PAYWALL : pour un article dont paywall=true, ajoute la mention « 🔒 accès payant » juste avant les liens sources.",
  "FORMAT : chaque entrée est une puce '- ' commençant par **Marque — Produit** (ou un titre court si la marque est inconnue), suivie de 4 à 5 phrases détaillées et concrètes (quoi, qui, chiffres, contexte marché), puis les liens sources ; pas de retour à la ligne au milieu d'une puce.",
  "Regroupe par catégorie avec ces titres (## ) : Lancements, Financements, Salons & événements, Stratégie & marché, Recherche, Réglementaire, Autres. Trie chaque groupe par pertinence décroissante et omets les catégories vides.",
  "Commence par un paragraphe en gras '**Cette semaine :** ...' nommant les 2 à 4 temps forts. Termine le digest par une ligne rappelant que c'est un brouillon à relire."
].join(' ');

const user = 'PERIOD_START: ' + fmt(start) + '\nPERIOD_END: ' + fmt(now) +
  '\nITEMS:\n' + JSON.stringify(itemsForModel, null, 2);

const body = {
  model: 'deepseek-chat',
  max_tokens: 6000,
  temperature: 0.7,
  messages: [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: user },
  ],
};
return [{ json: {
  body,
  period_start: fmt(start),
  period_end: fmt(now),
  item_ids: rows.map(r => r.id),
}}];`);
  const call = deepseek('DeepSeek (digest)', [660, 300]);
  const extract = code('Store digest fields', [880, 300], `
const meta = $('Build digest request').first().json;
const resp = $json;
let md = '';
try { md = resp.choices[0].message.content || ''; } catch (e) { md = ''; }
return [{ json: {
  period_start: meta.period_start,
  period_end: meta.period_end,
  content_md: md,
  status: 'draft',
  item_ids: meta.item_ids,
}}];`);
  const insertDigest = node('Insert digest', 'n8n-nodes-base.postgres', 2.6, [1100, 300], {
    operation: 'executeQuery',
    query: "INSERT INTO digests (period_start, period_end, content_md, status)\nVALUES ($1, $2, $3, 'draft')\nRETURNING id;",
    options: { queryReplacement: '={{ [$json.period_start, $json.period_end, $json.content_md] }}' },
  });
  const markItems = node('Mark items in_digest', 'n8n-nodes-base.postgres', 2.6, [1320, 300], {
    operation: 'executeQuery',
    query: "UPDATE items\nSET status = 'in_digest', digest_id = $1\nWHERE id = ANY(string_to_array($2, ',')::bigint[]);",
    options: { queryReplacement: "={{ [$json.id, $('Store digest fields').first().json.item_ids.join(',')] }}" },
  });
  // Render the digest markdown into a styled, email-client-safe HTML document.
  // The renderer lives in digest-render.snippet.js (plain JS, runs in the n8n Code node
  // sandbox) so design changes are a single clean edit with no string-escaping.
  const renderCode = readFileSync(join(HERE, 'digest-render.snippet.js'), 'utf8').trim();
  const renderHtml = code('Render digest HTML', [1540, 300], renderCode);
  // Email the finished digest as HTML. Set the Gmail credential after import.
  const emailDigest = node('Email digest', 'n8n-nodes-base.gmail', 2.2, [1760, 300], {
    resource: 'message', operation: 'send',
    sendTo: 'lukaszkulig26@gmail.com',
    subject: "=ExoWatch — Digest hebdo {{ $('Store digest fields').first().json.period_start }} → {{ $('Store digest fields').first().json.period_end }}",
    emailType: 'html',
    message: "={{ $('Render digest HTML').first().json.content_html }}",
    options: { appendAttribution: false },
  });

  const connections = mergeConns(
    conn('Weekly (Mon 08:00)', 'Get week classified'),
    conn('Get week classified', 'Build digest request'),
    conn('Build digest request', 'DeepSeek (digest)'),
    conn('DeepSeek (digest)', 'Store digest fields'),
    conn('Store digest fields', 'Insert digest'),
    conn('Insert digest', 'Mark items in_digest'),
    conn('Mark items in_digest', 'Render digest HTML'),
    conn('Render digest HTML', 'Email digest'),
  );
  return wf('ExoWatch — 04 Weekly digest',
    [schedule, getItems, build, call, extract, insertDigest, markItems, renderHtml, emailDigest], connections);
}

// ═══════════════════════════════════════════════════════════════════════════
// 05 — Monitoring (dead feed / broken scraper alerts)
// ═══════════════════════════════════════════════════════════════════════════
function monitoring() {
  _id = 0;
  const schedule = node('Hourly', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, 300], {
    rule: { interval: [{ field: 'hours', hoursInterval: 1 }] },
  });
  // sources whose last 3 runs are all errors, OR no successful run in 3 days
  const findProblems = pgQuery('Find unhealthy sources', [220, 300],
    "WITH recent AS (\n  SELECT source_id, status, run_at,\n         row_number() OVER (PARTITION BY source_id ORDER BY run_at DESC) AS rn\n  FROM run_logs\n)\nSELECT s.id, s.name,\n       COUNT(*) FILTER (WHERE r.rn <= 3 AND r.status = 'error') AS recent_errors,\n       MAX(r.run_at) FILTER (WHERE r.status = 'ok') AS last_ok\nFROM sources s\nJOIN recent r ON r.source_id = s.id\nWHERE s.active\nGROUP BY s.id, s.name\nHAVING COUNT(*) FILTER (WHERE r.rn <= 3 AND r.status = 'error') >= 3\n    OR (MAX(r.run_at) FILTER (WHERE r.status = 'ok') IS NOT NULL\n        AND MAX(r.run_at) FILTER (WHERE r.status = 'ok') < now() - interval '3 days');");
  const anyProblem = node('Any problems?', 'n8n-nodes-base.if', 2.2, [440, 300], {
    conditions: {
      options: { caseSensitive: true, version: 2 },
      combinator: 'and',
      conditions: [{
        leftValue: '={{ $json.id }}', rightValue: '',
        operator: { type: 'number', operation: 'exists', singleValue: true },
      }],
    },
  });
  const buildMsg = code('Build alert text', [660, 240], `
const rows = $input.all().map(e => e.json);
const lines = rows.map(r =>
  '• ' + r.name + ' (id ' + r.id + ') — recent_errors=' + (r.recent_errors || 0) +
  ', last_ok=' + (r.last_ok || 'never'));
return [{ json: {
  alert_subject: 'ExoWatch: ' + rows.length + ' source(s) unhealthy',
  alert_text: 'These sources look dead or broken:\\n\\n' + lines.join('\\n'),
}}];`);
  // Swap this NoOp for your channel of choice (Email / Telegram / Slack).
  const alert = node('Send Gmail alert', 'n8n-nodes-base.gmail', 2.2, [880, 240], {
    resource: 'message', operation: 'send',
    sendTo: 'saadlabri7@gmail.com',
    subject: '={{ $json.alert_subject }}',
    emailType: 'text',
    message: '={{ $json.alert_text }}',
    options: { appendAttribution: false },
  });
  const ok = node('All healthy', 'n8n-nodes-base.noOp', 1, [660, 380], {});

  const connections = mergeConns(
    conn('Hourly', 'Find unhealthy sources'),
    conn('Find unhealthy sources', 'Any problems?'),
    conn('Any problems?', 'Build alert text', 0),  // true
    conn('Any problems?', 'All healthy', 1),       // false
    conn('Build alert text', 'Send Gmail alert'),
  );
  return wf('ExoWatch — 05 Monitoring', [schedule, findProblems, anyProblem, buildMsg, alert, ok], connections);
}

// ── write all ────────────────────────────────────────────────────────────────
const files = {
  '01-intake-rss.json': intakeRss(),
  '02-scraper-trigger.json': scraperTrigger(),
  '03-classification.json': classification(),
  '04-weekly-digest.json': weeklyDigest(),
  '05-monitoring.json': monitoring(),
};
for (const [fname, obj] of Object.entries(files)) {
  writeFileSync(join(HERE, fname), JSON.stringify(obj, null, 2) + '\n', 'utf8');
  console.log('wrote ' + fname + '  (' + obj.nodes.length + ' nodes)');
}
