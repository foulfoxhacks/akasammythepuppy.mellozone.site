-- SEO history: one snapshot a day of the numbers the console's SEO page computes from the build's
-- report (worker/src/seo-history.js, the seo-history site job). Kept 400 days.
CREATE TABLE IF NOT EXISTS seo_snapshots (
  day TEXT PRIMARY KEY,
  build TEXT NOT NULL DEFAULT '',
  pages INTEGER NOT NULL DEFAULT 0,
  listed INTEGER NOT NULL DEFAULT 0,
  flagged INTEGER NOT NULL DEFAULT 0,
  seo INTEGER,
  geo INTEGER,
  aeo INTEGER,
  recorded_at TEXT NOT NULL
);

-- Alert rules: an event that matches a rule's events, monitors and repositories (the same filters a
-- channel has, worker/src/notify-rules.js) is queued to the rule's channels as well, whatever those
-- channels subscribe to. A channel's own filters keep working unchanged.
CREATE TABLE IF NOT EXISTS notify_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  events TEXT NOT NULL DEFAULT '[]',
  monitors TEXT NOT NULL DEFAULT '[]',
  repos TEXT NOT NULL DEFAULT '[]',
  channel_ids TEXT NOT NULL DEFAULT '[]',
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
