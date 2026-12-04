---
title: "Status alerts sent in the same check run"
summary: "A status alert raised by a check is now sent in the same run, instead of waiting a minute for the next one."
date: 2026-12-04
slug: status-alert-timing
category: improvement
keywords:
  - status page
  - alerts
  - release checks
---

When a status check found a service down, its alert was queued at the moment the check finished. The run then sent only the alerts that were due when it started, so a new alert waited for the next run, about a minute later. Alerts raised during a run are now sent in that same run.

One of the status page's test files used the site's old hostname as sample data, which the release check that guards against that hostname rejected. The sample now uses a different repository name.

Verification: the delivery, Worker and built test suites, the build and the release audit passed.
