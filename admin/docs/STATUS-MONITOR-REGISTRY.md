# Status monitor JSON registry

The status system is runtime-backed by the `creator-site` Cloudflare D1 database. The authoritative live records remain in:

- `status_monitors`: current monitor definitions and settings
- `status_state`: current state and last result
- `status_checks`: recent check history
- `status_daily`: time-weighted daily uptime totals
- `status_incidents`: incident history

The version-controlled manifest is:

`admin/src/lib/status-monitor-registry.json`

## How changes flow

1. Edit the JSON manifest and validate it through `admin/tools/test-status-registry.mjs`.
2. Merge and deploy the Creator Site changes.
3. Open `/admin/status`.
4. Select **Import JSON registry** to add missing monitor IDs.
5. Select **Sync JSON-managed settings** to apply only the fields explicitly listed in a definition's `sync_fields` array.
6. The site clock runs enabled checks on their configured intervals. A synced monitor is made due for a fresh check.

The JSON file is not mounted as a live runtime file. D1 remains the runtime store. A normal import is add-only and never overwrites existing IDs. The separate sync action is an explicit, auditable update operation limited to the per-monitor `sync_fields` allowlist. A manual admin edit is not written back to JSON; if a field is listed in `sync_fields`, the next explicit sync will restore the JSON value for that field.

## Safe sync behavior

- Only existing, active monitors with a non-empty `sync_fields` array can be updated.
- The sync planner validates the resulting monitor through the same `checkMonitor` rules used by the manual editor.
- Fields not listed in `sync_fields` remain as currently configured in D1.
- Retired monitors are skipped and are not restored.
- Monitor state, check history, daily totals and incident relationships are preserved. The update only writes monitor configuration columns.
- Updated monitors are scheduled for a fresh check.
- Invalid definitions are reported and not updated.
- The registry import and sync actions are separately written to the admin audit log.
- No D1 migration is needed.

## GitHub release probes

The four project release monitors use GitHub's browser-facing `/releases/latest` pages as HTTP probes. The status Worker received HTTP 403 responses from the unauthenticated GitHub REST API endpoints, even though the repositories have public latest-release records. The HTML release pages avoid relying on the REST API's unauthenticated request allowance. Their first probe after sync must still be reviewed in the live admin dashboard.

Only these fields are synchronized for the four release monitors: `kind`, `target`, `method`, `expect_status`, `json_path`, and `json_expect`. Their enabled state, visibility, interval, name, ownership and impact remain as currently configured in D1.

## Verification states

Each monitor includes a `verification_status` and evidence note:

- `verified`: endpoint or release metadata was checked and is safe to schedule.
- `verified_paused`: endpoint is valid but deliberately left paused for review.
- `route_confirmed_needs_live_test`: route is present in code but needs a real probe from the monitoring Worker.
- `needs_live_test`: candidate domain is known but could not be independently verified.
- `requires_instrumentation`: a heartbeat sender or safe health endpoint must be implemented first.
- `awaiting_first_release`: GitHub has no public latest release yet.

Unverified services are added paused and private. Heartbeat monitors remain paused until their sender exists and has been tested. External provider monitors are private so an upstream provider incident is not presented as an outage of the creator platform.

## Retirement and scope

The `retire` list retires `critterverse-dns` if it is still active. Retirement preserves its check history and incidents; it does not hard-delete the record.

The status page currently lives at `https://akasammythepuppy.me/status/`; `status.akasammythepuppy.me` is configured as an alias that redirects there. The proposed `status.foulfoxhacks.dev` host is not present in the current Creator Worker custom-domain routes and is therefore not imported.

DNS candidates are listed separately in the JSON file. Their record types must be verified before enabled DNS checks are added. Local desktop/mobile features are not treated as hosted services; their release distribution or real hosted APIs are monitored instead.

## Validation

Run from `admin/`:

```sh
npm run test:unit
npm run build
npm run test:built
```

The tests verify schema compatibility, unique IDs, add-only import behavior, explicit sync field boundaries, preservation of check history, paused/private defaults for unverified services, and the CritterVerse exclusion.
