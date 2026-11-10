-- The creator-site D1 database. Applied by hand: it holds two small tables and rarely changes.
CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO counters (name, value) VALUES ('boops', 0);
CREATE TABLE IF NOT EXISTS guestbook (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);
CREATE INDEX IF NOT EXISTS guestbook_status ON guestbook (status, created_at);

-- Site controls from the admin panel's Settings tab, one row per setting with its value as JSON.
-- worker/src/site-settings.js reads them; a missing row means the default.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Go-live alerts: one browser push address per row, keyed by a hash of the address, with the date it
-- was added. Nothing else about the visitor. worker/src/live-alerts.js reads and writes it.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  created_at TEXT NOT NULL
);
