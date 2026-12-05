-- Social history: one reading a day of each account total the media kit collects
-- (worker/src/social-history.js, from the social-metrics site job). Only the numbers the site may
-- keep (the durable snapshot: no YouTube statistics, no third-party X counts) and only freshly
-- read ones; a platform that could not be read leaves its day empty. Kept 400 days.
CREATE TABLE IF NOT EXISTS social_daily (
  day TEXT NOT NULL,
  platform TEXT NOT NULL,
  metric TEXT NOT NULL,
  value REAL NOT NULL,
  sampled_at TEXT NOT NULL,
  PRIMARY KEY (day, platform, metric)
);
