-- Content workflow, saved views, tags, signed draft previews and the menu builder's draft
-- (admin/README.md, phases 3 and 5b). Only adds tables; every page that reads them says plainly
-- when this migration hasn't been applied yet.

-- Review state of a draft: draft, in review or approved, with who moved it last and when.
-- Scheduled and published are read from the file itself (draft, publishAt), never stored here.
-- `file` is the path under astro/src/content/, such as blog/2026-12-24-a-post.md.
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
