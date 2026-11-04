---
title: "Groundwork for a report form"
summary: "The server side of a report form is in place, with a private inbox behind it. The form itself isn't public yet."
description: "The server side of a report form is in place, with bot protection, encrypted storage and a private inbox. The form itself isn't public yet."
date: 2026-11-04
updated: "2026-11-04"
slug: report-form-groundwork
keywords:
  - report form
  - Cloudflare Turnstile
  - Cloudflare Workers
  - Email Routing
  - Sammy The Femboy Puppy
---

The site doesn't have a public report form yet, but the part behind it is built and waiting for its
page. The Privacy Policy will change on the day the form appears, not before.

## How a report is handled

A report has to pass a Cloudflare Turnstile check first, so bots can't fill the inbox. It's then
encrypted and saved before anything else happens, so a failed email can't lose it. Sammy gets an
email, and the report waits in a private inbox in the admin area.

Only what the person writes is kept, along with their email address if they choose to give one. The
IP address isn't stored with the report, and report text never reaches a log.

## Why the email comes from another domain

Another provider handles mail for akasammythepuppy.me, and Cloudflare's free sending needs a domain
of its own. So the notifications come from foulfoxhacks.dev. That also means the person reporting
gets no automatic reply.

## Verification

- `tools/test-report.mjs` runs the Worker's real route against stand-ins for Turnstile, storage and
  email. It covers failed checks, tokens from other sites, rate limits, a failed email and report
  text that tries to run as HTML in the inbox.
- The Validate sequence passed before release, including the browser and accessibility suites.
