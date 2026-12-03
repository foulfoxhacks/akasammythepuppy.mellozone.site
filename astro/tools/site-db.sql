-- Reference snapshot of the creator-site D1 schema. Canonical, versioned changes live in migrations/.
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

-- The admin console (../admin, admin/README.md). Sessions are written by the site's Worker when it
-- signs someone in and checked on every admin request, so revoking a row signs that device out.
CREATE TABLE IF NOT EXISTS admin_sessions (
  sid TEXT PRIMARY KEY,
  login TEXT NOT NULL,
  via TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ip_prefix TEXT,
  user_agent TEXT,
  country TEXT,
  revoked_at TEXT,
  revoked_by TEXT
);

-- Every admin write, sign-in and sign-out. Inserted only; removed after 400 days by a scheduled job.
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  via TEXT,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  request_id TEXT,
  ip_prefix TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS audit_log_action ON audit_log (action, id);

CREATE TABLE IF NOT EXISTS user_preferences (
  login TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Scheduled jobs, run by POST /admin/api/cron/tick from an outside scheduler.
CREATE TABLE IF NOT EXISTS jobs (
  name TEXT PRIMARY KEY,
  every_minutes INTEGER NOT NULL,
  next_run_at TEXT NOT NULL,
  last_run_at TEXT,
  last_status TEXT,
  last_detail TEXT
);
CREATE TABLE IF NOT EXISTS cron_ticks (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  polled_at TEXT,
  source TEXT
);

-- Redirects from the console's Redirects page (worker/src/redirects.js). The site's Worker applies
-- an enabled row only to a GET or HEAD the site would otherwise answer 404, so a redirect can never
-- hide a page. The console refuses canonical routes, reserved paths, chains and loops before saving.
-- hits is a floor: each isolate adds its count at most once a minute.
CREATE TABLE IF NOT EXISTS redirects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_path TEXT NOT NULL UNIQUE,
  to_target TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 301 CHECK (status IN (301, 302, 307, 308)),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  note TEXT NOT NULL DEFAULT '',
  hits INTEGER NOT NULL DEFAULT 0,
  last_hit_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS redirects_enabled ON redirects (enabled, from_path);
-- Non-secret labels for future provider connections. Creating one does not authorize a grant.
CREATE TABLE IF NOT EXISTS connection_instances (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 80),
  created_at TEXT NOT NULL,
  UNIQUE(provider, label COLLATE NOCASE)
);

-- Rebuildable index of creator build records and provider metadata.
CREATE VIRTUAL TABLE IF NOT EXISTS admin_search USING fts5(
  kind UNINDEXED, href UNINDEXED, title, summary, terms,
  tokenize='unicode61 remove_diacritics 2'
);
CREATE TABLE IF NOT EXISTS admin_search_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  digest TEXT NOT NULL,
  indexed_at TEXT NOT NULL
);

-- Internal events only. No destinations or delivery are configured by this migration.
CREATE TABLE IF NOT EXISTS automation_event_outbox (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  event_version INTEGER NOT NULL,
  occurred_at TEXT NOT NULL,
  event_json TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('internal', 'public')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'processed', 'dead')),
  available_at TEXT NOT NULL,
  correlation_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS automation_events_time ON automation_event_outbox(occurred_at DESC, id);
CREATE INDEX IF NOT EXISTS automation_outbox_due ON automation_event_outbox(status, available_at);
