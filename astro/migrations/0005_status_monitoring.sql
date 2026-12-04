-- Status monitoring, incidents, maintenance and outgoing notifications (worker/src/status-*.js,
-- worker/src/notify*.js). The site clock runs due checks; the console edits everything here; the
-- public pages under /status/ read it. Webhook addresses and signing secrets are never in D1: they
-- are sealed in the ADMIN_GRANTS KV namespace under notify:<channel id>, by the site Worker only.

-- What is checked. `id` is the public slug (/status/services/<id>/).
CREATE TABLE IF NOT EXISTS status_monitors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  service_group TEXT NOT NULL DEFAULT 'Services',
  description TEXT NOT NULL DEFAULT '',
  owner TEXT NOT NULL DEFAULT '',
  environment TEXT NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging', 'preview')),
  depends_on TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK (kind IN ('http', 'keyword', 'json', 'heartbeat', 'dns')),
  target TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'GET' CHECK (method IN ('GET', 'HEAD')),
  expect_status TEXT NOT NULL DEFAULT '200-299',
  keyword TEXT NOT NULL DEFAULT '',
  keyword_mode TEXT NOT NULL DEFAULT 'contains' CHECK (keyword_mode IN ('contains', 'absent')),
  json_path TEXT NOT NULL DEFAULT '',
  json_expect TEXT NOT NULL DEFAULT '',
  dns_type TEXT NOT NULL DEFAULT 'A',
  timeout_ms INTEGER NOT NULL DEFAULT 8000,
  interval_minutes INTEGER NOT NULL DEFAULT 120,
  degraded_ms INTEGER NOT NULL DEFAULT 0,
  fail_threshold INTEGER NOT NULL DEFAULT 2,
  recover_threshold INTEGER NOT NULL DEFAULT 2,
  impact TEXT NOT NULL DEFAULT 'major' CHECK (impact IN ('major', 'partial', 'minor')),
  heartbeat_grace_minutes INTEGER NOT NULL DEFAULT 10,
  heartbeat_token_sha256 TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  retired_at TEXT,
  public INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 100,
  next_due_at TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS status_monitors_due ON status_monitors (enabled, next_due_at);

-- The latest known state of each monitor. One row each, written with every result.
CREATE TABLE IF NOT EXISTS status_state (
  monitor_id TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'unknown' CHECK (state IN ('unknown', 'up', 'degraded', 'down')),
  since TEXT,
  last_checked_at TEXT,
  last_outcome TEXT,
  last_reason TEXT,
  last_status_code INTEGER,
  last_latency_ms INTEGER,
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  consecutive_successes INTEGER NOT NULL DEFAULT 0,
  consecutive_slow INTEGER NOT NULL DEFAULT 0,
  open_incident_id INTEGER,
  last_heartbeat_at TEXT,
  last_heartbeat_seq INTEGER
);

-- Raw results, kept 14 days. `slot` is the scheduled time (or manual:<uuid>), unique per monitor,
-- so a repeated tick can't record the same check twice.
CREATE TABLE IF NOT EXISTS status_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id TEXT NOT NULL,
  slot TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('up', 'degraded', 'down')),
  reason TEXT NOT NULL DEFAULT '',
  status_code INTEGER,
  latency_ms INTEGER,
  source TEXT NOT NULL DEFAULT 'schedule' CHECK (source IN ('schedule', 'confirmation', 'manual', 'heartbeat')),
  UNIQUE (monitor_id, slot)
);
CREATE INDEX IF NOT EXISTS status_checks_time ON status_checks (monitor_id, checked_at DESC);

-- Per-day totals, kept 400 days, for the 90-day bars and uptime windows. Minutes are the time each
-- result stands for (the monitor's interval), so availability is time-weighted.
CREATE TABLE IF NOT EXISTS status_daily (
  monitor_id TEXT NOT NULL,
  day TEXT NOT NULL,
  checks INTEGER NOT NULL DEFAULT 0,
  up_minutes INTEGER NOT NULL DEFAULT 0,
  degraded_minutes INTEGER NOT NULL DEFAULT 0,
  down_minutes INTEGER NOT NULL DEFAULT 0,
  latency_sum INTEGER NOT NULL DEFAULT 0,
  latency_count INTEGER NOT NULL DEFAULT 0,
  latency_max INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (monitor_id, day)
);

-- Incidents: opened by the monitors or by hand. `monitor_ids` is a JSON array of affected monitors.
CREATE TABLE IF NOT EXISTS status_incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  impact TEXT NOT NULL DEFAULT 'major' CHECK (impact IN ('minor', 'partial', 'major')),
  state TEXT NOT NULL DEFAULT 'investigating' CHECK (state IN ('investigating', 'identified', 'monitoring', 'resolved')),
  automatic INTEGER NOT NULL DEFAULT 0,
  monitor_ids TEXT NOT NULL DEFAULT '[]',
  public INTEGER NOT NULL DEFAULT 1,
  started_at TEXT NOT NULL,
  acknowledged_at TEXT,
  resolved_at TEXT,
  next_update_at TEXT,
  duplicate_of INTEGER,
  postmortem TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS status_incidents_open ON status_incidents (resolved_at, started_at DESC);
CREATE TABLE IF NOT EXISTS status_incident_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id INTEGER NOT NULL,
  at TEXT NOT NULL,
  state TEXT NOT NULL,
  body TEXT NOT NULL,
  author TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS status_incident_updates_time ON status_incident_updates (incident_id, at);

-- Planned maintenance. Checks keep running; while a window is active its monitors' failures open
-- no incident and send no alert.
CREATE TABLE IF NOT EXISTS status_maintenance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  monitor_ids TEXT NOT NULL DEFAULT '[]',
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  cancelled_at TEXT,
  announced_at TEXT,
  started_notified_at TEXT,
  ended_notified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS status_maintenance_time ON status_maintenance (ends_at, starts_at);

-- Where notifications go. The address itself is sealed in KV (notify:<id>); D1 holds a hint only.
-- `events` is a JSON array of event types or prefixes ("monitor.*"), `monitors` a JSON array of
-- monitor ids (empty means all), `repos` a JSON array of owner/name (empty means all), and
-- `templates` a JSON object of event type to message template.
CREATE TABLE IF NOT EXISTS notify_channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('discord', 'slack', 'webhook')),
  events TEXT NOT NULL DEFAULT '[]',
  monitors TEXT NOT NULL DEFAULT '[]',
  repos TEXT NOT NULL DEFAULT '[]',
  templates TEXT NOT NULL DEFAULT '{}',
  username TEXT NOT NULL DEFAULT '',
  mention TEXT NOT NULL DEFAULT '',
  quiet_start TEXT NOT NULL DEFAULT '',
  quiet_end TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  target_hint TEXT NOT NULL DEFAULT '',
  has_secret INTEGER NOT NULL DEFAULT 0,
  last_delivery_at TEXT,
  last_delivery_status TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Timed messages: sent by the clock once, every N minutes, daily or weekly (UTC).
CREATE TABLE IF NOT EXISTS notify_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  channel_ids TEXT NOT NULL DEFAULT '[]',
  content TEXT NOT NULL DEFAULT 'message' CHECK (content IN ('message', 'status-digest')),
  body TEXT NOT NULL DEFAULT '',
  repeat TEXT NOT NULL CHECK (repeat IN ('once', 'interval', 'daily', 'weekly')),
  every_minutes INTEGER NOT NULL DEFAULT 0,
  at_time TEXT NOT NULL DEFAULT '',
  weekdays TEXT NOT NULL DEFAULT '[]',
  next_run_at TEXT,
  last_run_at TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notify_schedules_due ON notify_schedules (enabled, next_run_at);

-- One row per event per channel. `id` is the delivery key (event id + channel), so an event can't
-- be queued twice for the same channel, and a replay reuses it. Kept 30 days.
CREATE TABLE IF NOT EXISTS notify_outbox (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'dead', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  last_status_code INTEGER,
  last_error TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS notify_outbox_due ON notify_outbox (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS notify_outbox_time ON notify_outbox (created_at DESC);

-- GitHub webhook deliveries received at /api/hooks/github, by GitHub's delivery id, so a redelivery
-- is recognised. The payload itself is not kept: only what the console lists. Kept 30 days.
CREATE TABLE IF NOT EXISTS github_deliveries (
  id TEXT PRIMARY KEY,
  event TEXT NOT NULL,
  action TEXT NOT NULL DEFAULT '',
  repo TEXT NOT NULL DEFAULT '',
  sender TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  queued INTEGER NOT NULL DEFAULT 0,
  private INTEGER NOT NULL DEFAULT 0,
  redeliveries INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS github_deliveries_time ON github_deliveries (received_at DESC);
