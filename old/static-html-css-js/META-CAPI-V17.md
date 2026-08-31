# Meta Conversions API V17

V17 adds a same-origin Meta Conversions API endpoint at `/api/meta/events` through the Cloudflare edge Worker.

## Events enabled now

- `PageView`: browser Meta Pixel + server CAPI with the same `event_id`.
- `ViewContent`: one browser + server pair per canonical page view.
- `Contact`: sent when a visitor clicks a `mailto:` link.

## Future hooks already exposed

`window.sammyConversions` exposes `lead()`, `subscribe()`, `search()`, and `leadSubmitted()` helpers, but V17 intentionally does not fire those events unless the corresponding real user action exists. This prevents false conversion data.

## User data

The Worker sends the website event source URL, event name/time/ID, `action_source=website`, client user agent, Cloudflare-provided client IP when available, and `_fbp`/`_fbc` cookies when present. It does not accept raw email, phone, name, date of birth, address, or other direct PII from the browser.

## Deduplication

The browser Pixel and server event use the same event name and event ID.

## Secrets

The Meta CAPI access token is stored only as the Cloudflare Worker secret `META_CAPI_ACCESS_TOKEN`. Never put it into site HTML, JavaScript, GitHub variables, or committed files.

## Test events

Temporarily set `META_TEST_EVENT_CODE` as a Worker secret, validate in Meta Events Manager, then delete it so production events stop being tagged as test traffic.
