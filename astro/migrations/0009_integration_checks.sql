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
