---
title: "Social archive, SEO history, alert rules and a local status demo"
searchTitle: "Social archive, SEO history and alert rules"
summary: "A /social/ page lists recent posts by platform with how each was last synced. The console keeps a daily SEO history, alert rules are separate from channels, and a local demo runs the status system end to end."
description: "A social archive with each platform's last sync, daily SEO history in the console, alert rules apart from channels, and a local status demo."
date: 2026-12-04
slug: social-archive-seo-history-alert-rules
category: improvement
keywords:
  - social archive
  - social feed
  - SEO history
  - alert rules
  - status monitoring
  - admin console
---

The new [social archive](/social/) lists every post in the site's social snapshot, grouped by platform. Each platform says when the poller last checked it and whether that check used the platform's official API or a fallback copy kept from an earlier fetch. The snapshot does not record whether YouTube answered through its Data API or its public feed, so the YouTube line says that.

In the admin console, a daily job stores the SEO page's numbers (pages checked, pages in the root sitemap, pages flagged, and the SEO, GEO and AEO averages) and keeps 400 days of them. The SEO page draws each one as a sparkline. Alert rules are now separate from channels: a rule matches events, monitors and repositories and sends them to the channels it names. Each channel's own filters still work as before. Migration 0007 adds both tables.

A script, `tools/demo-status-e2e.mjs`, runs the status system against a local database. A failing monitor opens an incident, its alert reaches a stub webhook, and the incident is resolved when the site recovers. Every request stays on the machine.

Verification: the Worker, delivery and built test suites, the build, the release audit, and the console's unit and built tests passed. The demo ran to completion against a local D1.
