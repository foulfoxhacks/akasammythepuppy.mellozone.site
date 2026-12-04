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
