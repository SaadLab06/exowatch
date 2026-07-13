-- ExoWatch — initial source registry rows (PRD §6.1, §12).
-- Idempotent on name via ON CONFLICT; safe to re-run.
-- feed_url is set only where a genuine public feed is known; otherwise NULL with a note.
-- intake_method: rss | google_alert | email | api | scrape
-- category: manufacturer | press_fr | press_en | aggregator | crowdfunding | research | regulatory | tradeshow
--
-- NOTE: 'scrape' rows require a scraper_key matching a module in scraper-service/app/scrapers/.
--       Most players are better served by a feed/alert than a scraper (PRD §11) — prefer rss/google_alert.

-- One-time uniqueness guard so re-running is safe.
CREATE UNIQUE INDEX IF NOT EXISTS sources_name_uniq ON sources (name);

INSERT INTO sources (name, url, feed_url, intake_method, scraper_key, category, country, language, active) VALUES
-- ── Manufacturers (FR / EU) ────────────────────────────────────────────────
('Wandercraft',        'https://www.wandercraft.eu',       NULL, 'scrape', 'example_newsroom', 'manufacturer', 'FR', 'fr', true),
-- ── Manufacturers (Chinese consumer wave) ──────────────────────────────────
('Hypershell',         'https://www.hypershell.tech',      NULL, 'scrape', 'example_newsroom', 'manufacturer', 'CN', 'en', true),
('Dnsys',              'https://www.dnsys.tech',           NULL, 'scrape', 'example_newsroom', 'manufacturer', 'CN', 'en', true),
('Ascentiz',          'https://www.ascentiz.com',          NULL, 'scrape', 'example_newsroom', 'manufacturer', 'CN', 'en', true),
-- ── Manufacturers (medical / industrial incumbents) ────────────────────────
('Ottobock',           'https://www.ottobock.com',         NULL, 'scrape', 'example_newsroom', 'manufacturer', 'DE', 'en', true),
('Ekso Bionics',       'https://eksobionics.com',          NULL, 'scrape', 'example_newsroom', 'manufacturer', 'US', 'en', true),
('German Bionic',      'https://germanbionic.com',         NULL, 'scrape', 'example_newsroom', 'manufacturer', 'DE', 'en', true),
('ReWalk / Lifeward',  'https://lifeward.com',             NULL, 'scrape', 'example_newsroom', 'manufacturer', 'IL', 'en', true),

-- ── French / francophone press ─────────────────────────────────────────────
('Google Alert — exosquelette (FR)', 'https://www.google.com/alerts', NULL, 'google_alert', NULL, 'press_fr', 'FR', 'fr', true),
('Google Alert — exosquelette médical (FR)', 'https://www.google.com/alerts', NULL, 'google_alert', NULL, 'press_fr', 'FR', 'fr', true),

-- ── Press feeds (Google News RSS — verified live, no auth, bot-friendly) ─────
('Google News — exoskeleton (EN)', 'https://news.google.com', 'https://news.google.com/rss/search?q=exoskeleton&hl=en-US&gl=US&ceid=US:en', 'rss', NULL, 'press_en', NULL, 'en', true),
('Google News — exosquelette (FR)', 'https://news.google.com', 'https://news.google.com/rss/search?q=exosquelette&hl=fr&gl=FR&ceid=FR:fr', 'rss', NULL, 'press_fr', 'FR', 'fr', true),

-- ── English press / aggregators ────────────────────────────────────────────
('Google Alert — exoskeleton (EN)',  'https://www.google.com/alerts', NULL, 'google_alert', NULL, 'press_en', NULL, 'en', true),
('The Exoskeleton Report', 'https://exoskeletonreport.com', NULL, 'scrape', 'example_newsroom', 'aggregator', 'US', 'en', true),

-- ── Crowdfunding ───────────────────────────────────────────────────────────
('Kickstarter — exoskeleton search', 'https://www.kickstarter.com/discover/advanced?term=exoskeleton', NULL, 'scrape', 'example_newsroom', 'crowdfunding', NULL, 'en', true),

-- ── Research ───────────────────────────────────────────────────────────────
('arXiv — exoskeleton (cs.RO/eess)', 'https://arxiv.org', 'http://export.arxiv.org/api/query?search_query=all:exoskeleton&sortBy=submittedDate&sortOrder=descending&max_results=50', 'api', NULL, 'research', NULL, 'en', true),
('Google Alert — exoskeleton research', 'https://www.google.com/alerts', NULL, 'google_alert', NULL, 'research', NULL, 'en', true),

-- ── Regulatory ─────────────────────────────────────────────────────────────
('Google Alert — exoskeleton FDA / CE', 'https://www.google.com/alerts', NULL, 'google_alert', NULL, 'regulatory', NULL, 'en', true),

-- ── Tradeshows ─────────────────────────────────────────────────────────────
('WearRAcon / Exoskeleton events', 'https://www.exoskeletonreport.com/events/', NULL, 'scrape', 'example_newsroom', 'tradeshow', NULL, 'en', true)

ON CONFLICT (name) DO NOTHING;
