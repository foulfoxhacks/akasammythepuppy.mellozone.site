# Social Poller module and Stratus Social change discipline

- `social-poller/src/index.ts` is imported by `astro/worker/src/worker.js`. The old Worker config is rollback-only during cutover; its Cron Triggers are removed, and it must be deleted after live verification.
- Stratus Social remains a separate public Worker and calls the creator Worker through the `COLLECTOR` service binding.
- The creator Worker's SiteClock owns public profile refresh schedules and Stratus TikTok handoff retention. Do not add Cron Triggers for those jobs.
- Preserve the existing `SNAPSHOTS` KV and `HISTORY` D1 data until a separately tested storage migration is approved.
- No platform credentials, imported private payloads, IP addresses or browser state in Git.
- Accept only explicit platform/username inputs. Never turn lookup into an arbitrary-URL proxy.
- Verify profile identity. Preserve source, precision, metric scope and observation time.
- Unknown values are null, not zero. Errors must not make old values look current.
- No login, CAPTCHA, paywall or anti-bot circumvention. Public-page adapters require permission and crawler-policy checks.
- General searches must never expose another creator's private analytics.
- Before merging: `npm test`, `npm run check`, and `npm run build` in this folder; run the creator Worker unit and built-output suites too.
- Preserve creator canonical routes, rendered content and indexability when integrating.
