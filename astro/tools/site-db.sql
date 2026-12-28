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

-- Integration checks: each run of a provider's Test button on the Platform integrations page
-- (worker/src/provider-tests.js). One row per check, in order; the detail is plain words built from
-- status codes, never a credential or response body. Kept 30 days.
CREATE TABLE IF NOT EXISTS integration_checks (
  provider TEXT NOT NULL,
  run_at TEXT NOT NULL,
  position INTEGER NOT NULL,
  check_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pass', 'fail', 'skip')),
  ms INTEGER NOT NULL,
  detail TEXT NOT NULL,
  PRIMARY KEY (provider, run_at, position)
);
CREATE INDEX IF NOT EXISTS integration_checks_run_at ON integration_checks (run_at);

-- Autopost (migration 0010): one row per (post, platform) sent, skipped or failed by worker/src/autopost.js.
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

-- Forms and the inbox (migration 0011): form definitions, their submissions, inbox states for guestbook
-- messages and reports, the spam blocklist and the inbox settings (worker/src/forms.js).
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
CREATE TABLE IF NOT EXISTS inbox_states (
  source TEXT NOT NULL CHECK (source IN ('guestbook', 'reports')),
  item_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('new', 'read', 'archived', 'spam')),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (source, item_id)
);
CREATE TABLE IF NOT EXISTS inbox_blocklist (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('word', 'domain', 'email')),
  value TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (kind, value)
);
CREATE TABLE IF NOT EXISTS inbox_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Media library (migration 0012): see migrations/0012_media.sql and worker/src/media.js.
-- One row per uploaded image: the original, as the browser re-encoded it without its metadata.
CREATE TABLE IF NOT EXISTS media_items (
  hash TEXT PRIMARY KEY CHECK (length(hash) = 64),
  name TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif')),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  alt TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS media_items_created ON media_items (created_at);

-- The smaller WebP copies made in the browser (640, 1280 and 1920 wide), each its own object.
CREATE TABLE IF NOT EXISTS media_variants (
  hash TEXT PRIMARY KEY CHECK (length(hash) = 64),
  item TEXT NOT NULL REFERENCES media_items (hash) ON DELETE CASCADE,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  content_type TEXT NOT NULL,
  UNIQUE (item, width)
);
CREATE INDEX IF NOT EXISTS media_variants_item ON media_variants (item);

-- The library's settings: quota_bytes, the most it may hold in all.
CREATE TABLE IF NOT EXISTS media_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Content workflow, saved views, tags, draft previews and the menu draft (migration 0014).
CREATE TABLE IF NOT EXISTS content_review (
  file TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('draft', 'in_review', 'approved')),
  changed_by TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS content_review_state ON content_review (state);

-- Every review state change, oldest first, for the editor's review history.
CREATE TABLE IF NOT EXISTS content_review_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file TEXT NOT NULL,
  from_state TEXT,
  to_state TEXT NOT NULL,
  actor TEXT NOT NULL,
  at TEXT NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS content_review_events_file ON content_review_events (file, id);

-- Named library filter sets, each person's own. `query` is the library's own query string.
CREATE TABLE IF NOT EXISTS content_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL,
  name TEXT NOT NULL,
  query TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (login, name)
);

-- Editorial tags: the console's own labels for organising posts. Categories stay in
-- src/data/taxonomy.json, because the public build reads them.
CREATE TABLE IF NOT EXISTS taxonomy_tags (
  slug TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS content_tags (
  file TEXT NOT NULL,
  tag TEXT NOT NULL,
  added_by TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (file, tag)
);
CREATE INDEX IF NOT EXISTS content_tags_tag ON content_tags (tag);

-- Signed draft previews (worker/src/draft-preview.js): a snapshot of the draft as it was when
-- the link was made, served at /preview/draft/<id>.<expiry>.<signature> until it expires or is
-- revoked. The signature is made with DRAFT_PREVIEW_KEY and is never stored.
CREATE TABLE IF NOT EXISTS draft_previews (
  id TEXT PRIMARY KEY,
  file TEXT NOT NULL,
  collection TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS draft_previews_file ON draft_previews (file, expires_at);

-- The menu builder's working copy (worker/src/site-menu.js). Publishing commits it to
-- src/data/site-menu.json, which src/lib/site-chrome.ts reads at build time.
CREATE TABLE IF NOT EXISTS site_menu_drafts (
  id TEXT PRIMARY KEY CHECK (id = 'main'),
  menu TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT,
  published_commit TEXT
);

-- SEO link checker (migration 0013): the seo-links site job's pass, each link's latest answer, and
-- the pages each link appears on (worker/src/seo-links.js).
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

-- Security history, separate from analytics, admin roles and Discord age verification.
CREATE TABLE IF NOT EXISTS auth_access_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  surface TEXT NOT NULL CHECK(surface IN ('admin','community')),
  provider TEXT NOT NULL CHECK(provider IN ('github','discord','google','unknown')),
  outcome TEXT NOT NULL CHECK(outcome IN ('attempt','success','denied','failure','mfa','logout','access','revoked','blocked')),
  account_id TEXT,
  registered TEXT NOT NULL CHECK(registered IN ('yes','no','unknown')),
  membership TEXT NOT NULL CHECK(membership IN ('yes','no','pending','unknown')),
  session_ref TEXT,
  device TEXT NOT NULL,
  os TEXT NOT NULL,
  browser TEXT NOT NULL,
  ip_prefix TEXT,
  ip_cipher TEXT,
  country TEXT,
  asn INTEGER,
  network TEXT,
  vpn TEXT NOT NULL CHECK(vpn IN ('detected','not-detected','unknown')),
  evidence TEXT NOT NULL,
  flagged INTEGER NOT NULL DEFAULT 0 CHECK(flagged IN (0,1))
);
CREATE INDEX IF NOT EXISTS auth_access_events_at ON auth_access_events(at);
CREATE INDEX IF NOT EXISTS auth_access_events_surface_id ON auth_access_events(surface,id);
CREATE INDEX IF NOT EXISTS auth_access_events_account ON auth_access_events(account_id,id);
CREATE TABLE IF NOT EXISTS community_accounts (
  discord_id TEXT PRIMARY KEY,
  registered_at TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  blocked_at TEXT
);
CREATE TABLE IF NOT EXISTS community_sessions (
  session_ref TEXT PRIMARY KEY,
  discord_id TEXT NOT NULL REFERENCES community_accounts(discord_id),
  expires_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS community_sessions_account ON community_sessions(discord_id);
CREATE INDEX IF NOT EXISTS community_sessions_expiry ON community_sessions(expires_at);
