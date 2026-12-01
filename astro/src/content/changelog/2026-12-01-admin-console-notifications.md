---
title: "Notifications in the admin console"
summary: "The admin console now has one place that lists everything needing attention across the site, worst first, with a count in the sidebar."
description: "A notification centre in the admin console: failed jobs and builds, a stopped clock, security advisories and messages waiting, worst first."
searchTitle: "Notifications in the admin console"
date: 2026-12-01
slug: admin-console-notifications
keywords:
  - website
  - admin console
  - Sammy The Femboy Puppy
---

Problems on the site used to show up in different places: a failed job on the System page, an advisory
on the Security page, a broken build only in Cloudflare's dashboard. The admin console now gathers
them on one Notifications page, worst first, with a count beside it in the sidebar.

## What it lists

- **Needs action:** a scheduled job that failed, the site's own clock stopping, a known-exploited
  vulnerability in an installed package, or a Worker whose latest build failed.
- **Worth a look:** high or critical advisories, a security watch that hasn't run for a day, and
  scheduled posts that can't publish themselves until their keys are added.
- **For your information:** guestbook messages and reports waiting.

Each item links to the page where it's dealt with, and disappears by itself once it's fixed: nothing
is stored or needs dismissing. The sidebar's count includes only what needs action or a look, and is
worked out from the site's own database without asking any other service.

## Verification

New tests cover each source, the order, a database that can't be read (reported, never taken as all
clear), failed builds linked to their logs, escaped text, and links limited to console pages. The full
release sequences for the site and the console ran before deployment.
