---
title: "The media kit and live status now come from the site itself"
summary: "The media kit's numbers, the recent-post panels and the Twitch live check are now collected by the site's own Worker on its own clock, instead of by the separate social-poller service and GitHub Actions."
description: "The media kit, content samples and Twitch live status are collected by the site Worker, without the social-poller service."
searchTitle: "Social stats move into the site"
date: 2026-12-02
slug: social-stats-move-into-the-site
keywords:
  - website
  - media kit
  - Sammy The Femboy Puppy
---

The second step of folding the social-poller and Stratus Social services into the site, as Sammy
decided on 24 November 2026. The pages look the same; where their numbers come from changed.

## What changed

- **Media kit numbers** (followers, posts, averages and Instagram audience breakdowns) are
  collected by the site's own Worker every other hour, on the clock that already publishes
  scheduled posts and refreshes the social feed. They had been frozen since 17 November, when
  GitHub Actions stopped running. The newest numbers are served at once; a copy without YouTube
  statistics or third-party X counts is saved to the site's repository about once a day, with the
  day it was collected, so the release checks can tell if collection ever stops.
- **Recent-post panels** on the media kit are collected the same way, in the other hours, and
  kept for a day as before. A platform whose access is revoked is withdrawn at once rather than
  showing an old sample.
- **Twitch live status** and the media kit's Twitch and X counters are read by the site from the
  same public counters (DecAPI and FxEmbed) the social-poller used, at most once a minute for each
  Cloudflare location, instead of from the social-poller.
- **Keys:** a YouTube Data API key can be saved on the admin console's Keys page, under Platform
  stats. Instagram, TikTok, Twitch and Kick use the connections already saved in the console.
- The site no longer has a connection to the social-poller service. The GitHub workflow that used
  to refresh all of this is kept only as a slow daily fallback, and stays off while GitHub Actions
  billing is blocked.

## Still to come

- The media kit's history charts are still drawn by Stratus Social. Moving them needs the saved
  metric history copied into the site's database, which waits on Sammy's go-ahead.
- The social-poller and Stratus Social services stay online until Sammy approves removing them.

## Verification

New tests cover the media kit relay, the hourly job, the daily commit, the content store and the
live check against DecAPI's answers. The full release sequence passed: delivery, Worker and
built-page tests, the release audit, the browser, accessibility, text-fit and theme suites against
a local preview, and a Wrangler deploy dry run.
