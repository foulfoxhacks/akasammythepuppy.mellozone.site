---
title: "Google Search Console reporting works again"
summary: "Every Google reporting and index-coverage run had failed before reaching Google, because of a request option the site's Worker doesn't accept. Fixed."
date: 2026-12-26
slug: google-reporting-fix
keywords:
  - Google Search Console
  - Google Analytics
  - admin console
  - bug fix
---

The console's SEO page gets search and index data from Google through a service account. Every daily run had been failing with "Google could not be reached". Google wasn't the problem. Each request asked to fail on any redirect, using an option that Cloudflare Workers accepts only when a setting this site doesn't use is switched on. So the Worker refused every request before it left.

Requests now treat a redirect as an ordinary failed answer, which still refuses redirects without the option. The next daily run should bring the reports back, or show Google's own reason if the service account needs attention.

Other connections send their requests through the site's shared web client, which handles redirects itself and wasn't affected. A new test checks the Google requests and fails if the option comes back anywhere in the Worker.

**Verification:** the Worker tests (514), the delivery checks, a build, the built-page tests and the release audit all pass.
