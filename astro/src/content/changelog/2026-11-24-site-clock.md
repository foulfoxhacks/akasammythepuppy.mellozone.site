---
title: "The site keeps its own schedule"
summary: "Scheduled posts and search-engine notices now run from the site itself, every few minutes, instead of depending on GitHub Actions, which stops whenever the account's billing does."
description: "A Durable Object clock in the site's Worker publishes scheduled posts and notifies IndexNow without GitHub Actions or a cron trigger."
searchTitle: "The site keeps its own schedule"
date: 2026-11-24
slug: site-clock
keywords:
  - website
  - automation
  - Sammy The Femboy Puppy
---

Since about 17 November, GitHub Actions has refused to start any job on this site's repository
because of a billing problem. Everything that ran there stopped: scheduled posts, search-engine
notices, the feed refreshes and the release checks. This release moves the scheduled work into the
site itself, so a problem at GitHub can no longer stop it.

## What changed

- **A clock inside the site.** The site's Worker now has one Durable Object whose alarm fires every
  minute. Each time, it runs whatever is due. It needs no cron trigger (all five on the Cloudflare
  account are taken) and no GitHub Actions, and a job that fails can't stop it.
- **Scheduled posts publish themselves.** A post scheduled in the admin console now goes live within
  about five minutes of its time, in a single commit made through the site's GitHub App. The token
  it uses works on this repository only, can only change its files, and expires within an hour; the
  App's private key is entered once on the console's Keys page and never shown again. The GitHub
  Actions job stays as an hourly fallback.
- **Search engines hear about changes.** Every hour, pages whose sitemap date changed in the last two
  days are sent to IndexNow (Bing and others), each page once per change, in English and all seven
  translations.
- **One place to see it.** The console's System page shows the clock, every job's last run and its
  result, and the dashboard says whether the clock is running. Retention clean-up of old audit and
  session records now runs on the same clock instead of waiting for an outside scheduler.

## Verification

New tests cover the clock (an alarm is always set again, even after a failure, and a browser can't
pose as it), the GitHub App token (both key formats GitHub issues sign a token GitHub can verify, and
the key never leaves the Worker), publishing (due posts go out in one commit that fails safely if
the branch moved, waiting and unreadable ones are left alone, and the day's run is recorded), IndexNow
(each change sent once) and the job runner (two overlapping alarms run a job once). The full release
sequence ran before deployment.
