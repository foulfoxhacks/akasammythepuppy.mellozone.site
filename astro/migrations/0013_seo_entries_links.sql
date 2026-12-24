-- The SEO link checker (worker/src/seo-links.js, the seo-links site job every ten minutes). It reads
-- a few built pages per run and checks a few links, so these tables hold the current pass: where it
-- is, each link's latest answer, and the pages each link appears on. Addresses and status codes
-- only, never page text. Rebuilt from the deployed pages; nothing here is authoritative.
CREATE TABLE IF NOT EXISTS seo_link_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  build TEXT NOT NULL DEFAULT '',
  cursor INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0,
  pass_started_at TEXT,
  pass_completed_at TEXT,
  polled_at TEXT
);

CREATE TABLE IF NOT EXISTS seo_links (
  target TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('internal', 'external')),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'ok', 'redirect', 'broken', 'blocked', 'skipped', 'error')),
  status INTEGER,
  location TEXT,
  note TEXT,
  checked_at TEXT,
  checked_build TEXT
);
CREATE INDEX IF NOT EXISTS seo_links_state ON seo_links (state);

CREATE TABLE IF NOT EXISTS seo_link_sources (
  source TEXT NOT NULL,
  target TEXT NOT NULL,
  label TEXT,
  PRIMARY KEY (source, target)
);
CREATE INDEX IF NOT EXISTS seo_link_sources_target ON seo_link_sources (target);
