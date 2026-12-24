-- Forms and the inbox (admin/README.md, phase 6; worker/src/forms.js).
--
-- forms: the definitions made on the console's Forms page. `fields` is a JSON array of
-- {key, label, type, required, help, options}; the site Worker accepts submissions at
-- POST /api/forms/<slug> only while `enabled` is 1. `rate_limit` is the most submissions the form
-- takes in an hour, from everyone together.
CREATE TABLE IF NOT EXISTS forms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  fields TEXT NOT NULL DEFAULT '[]',
  enabled INTEGER NOT NULL DEFAULT 0,
  submit_label TEXT NOT NULL DEFAULT '',
  success_path TEXT NOT NULL DEFAULT '',
  rate_limit INTEGER NOT NULL DEFAULT 30,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- form_submissions: what visitors sent. `data` is a JSON object of the form's own field keys only.
-- No IP address, user agent or other visitor detail is stored. `spam_score` and `spam_reasons`
-- (a JSON array of {code, label, points}) are worked out once, when the submission arrives;
-- `content_hash` (SHA-256 of the values) finds repeated content. Removed by the inbox-retention job.
CREATE TABLE IF NOT EXISTS form_submissions (
  id TEXT PRIMARY KEY,
  form_id INTEGER NOT NULL,
  form_slug TEXT NOT NULL,
  data TEXT NOT NULL,
  received_at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'read', 'archived', 'spam')),
  spam_score INTEGER NOT NULL DEFAULT 0,
  spam_reasons TEXT NOT NULL DEFAULT '[]',
  content_hash TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS form_submissions_received ON form_submissions (received_at);
CREATE INDEX IF NOT EXISTS form_submissions_form ON form_submissions (form_id, received_at);
CREATE INDEX IF NOT EXISTS form_submissions_hash ON form_submissions (form_id, content_hash);

-- inbox_states: the inbox state of a guestbook message or a report, which keep their own storage
-- (the guestbook table and the sealed REPORTS namespace). A missing row means "new".
CREATE TABLE IF NOT EXISTS inbox_states (
  source TEXT NOT NULL CHECK (source IN ('guestbook', 'reports')),
  item_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('new', 'read', 'archived', 'spam')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (source, item_id)
);

-- inbox_blocklist: words, domains and email addresses that add to a spam score.
CREATE TABLE IF NOT EXISTS inbox_blocklist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('word', 'domain', 'email')),
  value TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (kind, value)
);

-- inbox_settings: the spam threshold and retention days, one JSON value per key.
CREATE TABLE IF NOT EXISTS inbox_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
