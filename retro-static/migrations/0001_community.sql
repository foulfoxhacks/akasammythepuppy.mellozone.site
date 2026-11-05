-- The shared hit counter and the Foxxo Fetch boards.
-- Nothing here identifies a visitor: no addresses, no fingerprints, only three chosen initials.

CREATE TABLE counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0
);

-- One row per game. The Worker deletes rows once they expire, so this table stays small.
CREATE TABLE runs (
  token TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('classic', 'daily')),
  day TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX runs_by_expiry ON runs (expires_at);

-- day and week are UTC dates: the date of the run, and the Monday of the week it was posted in.
CREATE TABLE scores (
  id INTEGER PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('classic', 'daily')),
  initials TEXT NOT NULL CHECK (length(initials) = 3),
  score INTEGER NOT NULL CHECK (score > 0),
  day TEXT NOT NULL,
  week TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX scores_all_time ON scores (mode, score DESC, id);
CREATE INDEX scores_by_week ON scores (mode, week, score DESC, id);
CREATE INDEX scores_by_day ON scores (mode, day, score DESC, id);
