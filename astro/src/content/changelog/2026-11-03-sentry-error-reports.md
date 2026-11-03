---
title: "Sentry error reports, after a release that broke"
summary: "The first Sentry release stopped every scheduled update for three days and was rolled back. It is reverted, and Sentry is back for server errors and, with Analytics consent, browser errors, without IP addresses, cookies, headers or query strings, as the privacy policy now says."
description: "A Sentry release broke every scheduled update and was rolled back. It is reverted, and Sentry is back without IP addresses, cookies, headers or query strings."
date: 2026-11-03
updated: "2026-11-03"
slug: sentry-error-reports
keywords:
  - Sentry
  - error monitoring
  - Cloudflare Workers
  - privacy policy
  - Sammy The Femboy Puppy
---

On 31 October five commits added Sentry error monitoring to the site. Production broke the same
day, and the Worker was rolled back from the Cloudflare dashboard to the release before them.
The commits stayed on `main`, so every scheduled update failed from then on: the social, Mello
Zone and live-status feeds, and the weekly health report. This release undoes them and brings
Sentry back the way it works.

## What went wrong

- **The Worker threw on every request.** It called `Sentry.init()`, which the Cloudflare SDK does
  not have; the SDK wraps the Worker's handler instead. The Worker tests failed on it, and every
  scheduled update runs them.
- **The project guides would have stopped being indexed.** The same change replaced the list of
  project pages the Worker serves as indexable with a malformed path. The rollback kept it from
  reaching visitors.
- **The dependency audit failed.** The Sentry package for Cloudflare pulls in Wrangler, whose
  bundled `undici` had a high-severity advisory.
- **Every page's sitemap date moved to 31 October** with no change to any page. The build dates a
  page by hashing its sources, and a Windows checkout with CRLF line endings hashed differently
  from Linux, so every page looked changed.
- **The browser code never ran.** Nothing imported it.

## What changed

- **Reverted** to the release production was already serving.
- **Line endings:** `.gitattributes` checks text out with LF on every machine, and the sitemap
  date hash ignores line endings, so a page's date follows its content and not the checkout.
- **Server errors** go to Sentry through the SDK's `withSentry` wrapper, and one request in ten is
  timed. A report holds what failed, the page address, and the browser's user agent and time zone.
  The IP address, cookies, other headers, the query string and anything a visitor sent are turned
  off, which the SDK otherwise collects by default. Errors still fail the request exactly as before.
- **Browser errors** go to Sentry only after a visitor allows Analytics in the cookie bar, never
  with Global Privacy Control or Do Not Track, and only from the site's own scripts. Its library
  is built from the pinned `@sentry/browser` package and served from the site, like the cookie
  bar's; it sets no cookies. There is no session replay.
- **The cookie bar asks everyone again**, because Analytics now includes Sentry. Its Analytics
  description says so, in all eight languages.
- **The privacy policy** names Sentry in its summary, under hosting and security for server
  errors, and under analytics for browser errors, in all eight languages. It is dated
  3 November 2026.
- **Wrangler** moves to 4.153.0, the oldest release with the fixed `undici`.

## Verification

- A test sends real error and timing reports through a capturing transport, with a query string,
  cookie, IP address, custom header and body in the request, and none of them reach the report. It
  also confirms that nothing is sent without a DSN and that an error still fails the request.
- The Worker with Sentry runs in the Workers runtime: pages, feed endpoints and the 404 answer as
  before, and the eight feed-page tests pass in Miniflare.
- The production dependency audit passes again, with nothing at high severity.
- The Validate workflow's checks passed on this machine: `test:delivery`, `test:feeds`, the build,
  `check:feeds`, `test:worker`, `audit.py`, `test:built`, `test:browser` and `test:a11y`.
- Not checked before release: a report arriving in Sentry from production, which needs this release
  to be live. Browser reporting cannot load on a local preview by design.
