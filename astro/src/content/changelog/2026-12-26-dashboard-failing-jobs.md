---
title: "Console dashboard flags failing jobs and silent alerts"
summary: "The dashboard's Needs attention list now names every scheduled job whose last run failed, and warns when no alert channel exists to send outages anywhere."
date: 2026-12-26
slug: dashboard-failing-jobs
keywords:
  - admin console
  - dashboard
  - alerts
  - scheduled jobs
---

Today's checks turned up problems that had been running for days without anyone hearing about them. Google reporting failed on every run, and Stratus Social was down for a week. The site logged each failure, but the console's alert system had no channel to send it to, and the dashboard didn't mention failed jobs.

The dashboard's "Needs attention" list now shows:

- **Each scheduled job whose last run failed**, with its reason and a link to the System page.
- **A warning when no alert channel is set up.** Until a Discord, Slack, email or webhook channel is added on the Webhooks page, outages and failed jobs notify no one. Production had none, and more than 3,000 failure events had gone nowhere.

If part of the site can't be read, the list still names what it couldn't read, beneath the items it shows.

**Verification:** the console's built-page tests (108) cover both items with a failing Google job and no channels. The console's unit tests, build and Wrangler dry run pass.
