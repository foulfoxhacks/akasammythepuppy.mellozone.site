---
title: "A status page, incident history and alerts"
summary: "akasammythepuppy.me/status/ shows whether each site and project answers, with uptime, incidents and planned maintenance. Sammy gets alerts in Discord, Slack or a signed webhook."
description: "A public status page for Sammy’s sites and projects, with uptime history, incidents, maintenance windows, feeds and alerts run from the admin console."
date: 2026-12-04
slug: status-page-and-alerts
keywords:
  - status page
  - uptime
  - incidents
  - webhooks
  - GitHub
---

The new [status page](/status/) shows whether each of Sammy’s sites and project apps is answering. Each service has its own page with recent checks, response times and 90 days of history, and every figure carries the time it was observed. `status.akasammythepuppy.me` redirects there. Incidents have permanent pages and an Atom feed. Planned maintenance is listed and available as a calendar file. A JSON summary and SVG badges are also available. The [methodology page](/status/methodology/) explains what is measured and what isn’t.

The site’s own clock runs the checks, every two hours by default. A failure is checked again a minute later before it counts, so one dropped request never opens an incident. A visit to the status page never starts a check.

In the admin console, Sammy can add, test, pause and retire monitors and run any check at once. Incidents, updates and maintenance are written there too. Notifications go to Discord, Slack or signed JSON webhooks, each with its own events, wording, mentions and quiet hours. Every delivery is logged, retried with backoff and can be replayed. Timed messages and status digests can be scheduled. GitHub sends events to a separate, signature-checked webhook that forwards them to the chosen channels. Failed site jobs, which were previously only listed in the console, now reach those channels too.
