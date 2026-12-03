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
