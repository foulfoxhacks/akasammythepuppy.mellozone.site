# Status monitor JSON registry

The status system is still runtime-backed by the `creator-site` Cloudflare D1 database. The authoritative live records remain in:

- `status_monitors`: current monitor definitions and settings
- `status_state`: current state and last result
- `status_checks`: recent check history
- `status_daily`: time-weighted daily uptime totals
- `status_incidents`: incident history

The version-controlled seed manifest is:

`admin/src/lib/status-monitor-registry.json`

## How changes flow

1. Edit the JSON manifest and validate it through `admin/tools/test-status-registry.mjs`.
2. Merge and deploy the Creator Site changes.
3. Open `/admin/status` and select **Import JSON registry**.
4. The importer validates each entry with the same `checkMonitor` rules used by the manual editor.
5. New records are inserted into D1. The site clock then runs enabled checks on their configured intervals.

The JSON manifest is an **add-only seed registry**, not a live file mount. Once imported, the admin UI remains the control surface for runtime settings. Editing a monitor in the admin UI does not write that edit back to JSON; edit the manifest separately if the intended seed defaults should change.

## Safety behavior

- Existing monitor IDs are skipped, including retired records.
- Existing settings, IDs, uptime history and incident relationships are not overwritten.
- Invalid definitions are reported in the admin result and are not inserted.
- Entries without endpoint verification or required instrumentation are stored paused and private.
- Heartbeat monitors remain paused until their sender exists and has been tested.
- External provider monitors are private so an upstream provider incident is not presented as an outage of the creator platform.
- The `retire` list retires `critterverse-dns` if it is still active. Retirement preserves its check history and incidents; it does not hard-delete the record.
- No D1 migration is needed for this registry.

## Verification states

Each monitor includes a `verification_status` and evidence note:

- `verified`: endpoint or release metadata was checked and is safe to schedule.
- `verified_paused`: endpoint is valid but deliberately left paused for review.
- `route_confirmed_needs_live_test`: route is present in code but needs a real probe from the monitoring Worker.
- `needs_live_test`: candidate domain is known but could not be independently verified.
- `requires_instrumentation`: a heartbeat sender or safe health endpoint must be implemented first.
- `awaiting_first_release`: GitHub has no public latest release yet.

Only `verified` entries are enabled by default. The current manifest also keeps the Cloudflare provider check paused because its public status endpoint reported a minor service degradation during verification on 2026-12-06.

## Scope boundaries

The status page currently lives at `https://akasammythepuppy.me/status/`; `status.akasammythepuppy.me` is configured as an alias that redirects there. The proposed `status.foulfoxhacks.dev` host is not present in the current Creator Worker custom-domain routes and is therefore not imported.

DNS candidates are listed separately in the JSON file. Their record types must be verified before enabled DNS checks are added. Local desktop/mobile features are not treated as hosted services; their release distribution or real hosted APIs are monitored instead.

## Validation

Run from `admin/`:

```sh
npm run test:unit
```

The registry tests verify schema compatibility, unique IDs, add-only behavior, paused/private defaults for unverified services, and the CritterVerse exclusion.
