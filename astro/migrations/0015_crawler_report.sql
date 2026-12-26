-- The crawler report (worker/src/crawlers.js, console /admin/seo/crawlers).
--
-- crawler_visits: what crawlers asked for, rolled up per day, crawler, path, status and whether
-- the visitor's address is on the crawler operator's published list (verified yes / no / unknown).
-- No IP address, user agent string or visitor data is stored: only the crawler's name and counts.
-- Rows older than 90 days are removed by the crawler-audit job.
CREATE TABLE IF NOT EXISTS crawler_visits (
  day TEXT NOT NULL,
  bot TEXT NOT NULL,
  path TEXT NOT NULL,
  status INTEGER NOT NULL,
  verified TEXT NOT NULL CHECK (verified IN ('yes', 'no', 'unknown')),
  hits INTEGER NOT NULL DEFAULT 0,
  noindex_hits INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL,
  PRIMARY KEY (day, bot, path, status, verified)
);
CREATE INDEX IF NOT EXISTS crawler_visits_bot_day ON crawler_visits (bot, day);

-- crawler_pages: each page as each crawler is served it now, from the Worker's own handler with
-- that crawler's user agent, and the problems found. One row per page and crawler; each pass
-- overwrites the last. Signals and counts only, never page text beyond the title and canonical.
CREATE TABLE IF NOT EXISTS crawler_pages (
  path TEXT NOT NULL,
  bot TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  status INTEGER NOT NULL,
  location TEXT,
  robots_allowed INTEGER NOT NULL DEFAULT 1,
  noindex INTEGER NOT NULL DEFAULT 0,
  title TEXT,
  canonical TEXT,
  description_length INTEGER NOT NULL DEFAULT 0,
  h1 INTEGER NOT NULL DEFAULT 0,
  words INTEGER NOT NULL DEFAULT 0,
  links INTEGER NOT NULL DEFAULT 0,
  structured_data INTEGER NOT NULL DEFAULT 0,
  images_without_alt INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0,
  same_as_browser INTEGER NOT NULL DEFAULT 1,
  issues TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (path, bot)
);
CREATE INDEX IF NOT EXISTS crawler_pages_bot ON crawler_pages (bot);

CREATE TABLE IF NOT EXISTS crawler_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  cursor INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0,
  pass_started_at TEXT,
  pass_completed_at TEXT,
  polled_at TEXT
);
