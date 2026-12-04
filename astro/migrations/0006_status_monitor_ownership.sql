-- Who owns a monitor, which environment it watches, and the monitor it depends on (its public page
-- names a public dependency when both are down). Additive: existing monitors get an empty owner,
-- 'production' and no dependency. worker/src/status-monitor.js checks the values and refuses loops.
ALTER TABLE status_monitors ADD COLUMN owner TEXT NOT NULL DEFAULT '';
ALTER TABLE status_monitors ADD COLUMN environment TEXT NOT NULL DEFAULT 'production' CHECK (environment IN ('production', 'staging', 'preview'));
ALTER TABLE status_monitors ADD COLUMN depends_on TEXT NOT NULL DEFAULT '';
