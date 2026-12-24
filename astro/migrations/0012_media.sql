-- The media library (admin console, phase 4; worker/src/media.js). Images live in the R2 bucket
-- creator-media (binding MEDIA), each object named by the SHA-256 of its bytes; these tables
-- describe them. An item with empty alt text is not served at /media/ until it has some.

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
