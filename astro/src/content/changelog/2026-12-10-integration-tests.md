---
title: "A Test button for each platform integration"
summary: "The admin console can now test each working platform integration and keeps 30 days of results."
date: 2026-12-10
slug: integration-tests
category: improvement
keywords:
  - platform integrations
  - admin console
  - diagnostics
---

Each working platform on the console's Platform integrations page now has a Run test button. A test checks a small fixed list of things for that platform:

- whether its credentials are set;
- for a linked account, whether the account's sign-in grant is still usable, has every permission it needs and belongs to the right account;
- for a public platform, whether its public profile or feed can be read.

Each check reports pass, fail or skipped in plain words. A test sends at most a few requests, only to that platform's own servers, and its results never include a credential or the platform's raw reply. Results are kept for 30 days. The newest run shows in the platform's details, and a failed run is listed among the page's recommendations.

The SEO page also listed its Search Console and Bing links twice; the duplicate row is gone.

Verification: the delivery, Worker and built test suites, the console's tests, the build and the release audit passed.
