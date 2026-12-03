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
