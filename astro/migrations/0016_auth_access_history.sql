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
