-- Non-secret labels for future provider connections. Creating one does not authorize a grant.
CREATE TABLE IF NOT EXISTS connection_instances (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  label TEXT NOT NULL CHECK(length(label) BETWEEN 1 AND 80),
  created_at TEXT NOT NULL,
  UNIQUE(provider, label COLLATE NOCASE)
);
