-- Autopost: one row per (post, platform) the site clock has claimed, sent, skipped or failed to
-- send (worker/src/autopost.js). The row is written before the send, so two runs can't post the
-- same thing twice. `url` is the public link to the post; `detail` is a short reason in plain words,
-- never a credential or a response body.
CREATE TABLE IF NOT EXISTS autopost_log (
  post_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  url TEXT,
  detail TEXT,
  PRIMARY KEY (post_id, platform)
);
