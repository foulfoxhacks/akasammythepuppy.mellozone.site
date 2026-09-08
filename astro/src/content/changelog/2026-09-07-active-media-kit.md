---
title: "An active creator media kit"
summary: "A dedicated media kit with dated platform metrics, recent work, collaboration links, and transparent reporting limits."
date: 2026-09-07
updated: "2026-09-07"
slug: active-media-kit
keywords:
  - Sammy The Femboy Puppy
  - active media kit
  - creator metrics
  - platform analytics
---

The new [media kit](/media-kit/) brings official creator platforms, available audience metrics, selected recent content, and collaboration contact together. The [press page](/press/) remains the source for approved bios, media downloads, attribution, and source references.

## Design and delivery

The page uses a bounded, responsive dark layout with purple accents, existing avatar artwork, readable metric cards, platform jump links, and a print-friendly layout. The approved quick biography is reused without changing the creator’s name or claims. Navigation links connect the media kit with Press, Projects, Work, and Contact.

Primary content and the latest saved numbers are rendered as HTML at build time. Collection runs separately from page requests on the hourly social-feed workflow. A small first-party script checks for newer published JSON every five minutes while the page is visible. It does not embed social widgets, load chart libraries, or call platform APIs from visitors’ browsers.

## What the numbers mean

Every metric has an observation date. Unknown values display a dash, not zero. Failed or partial requests preserve the last successful values with their original dates and mark them as older snapshots. The audience sum includes only successfully refreshed follower/subscriber counts observed within six hours; it is not a count of unique people.

Public Bluesky and GitHub metrics are collected without private credentials. Instagram and TikTok collectors reuse the existing encrypted social-feed authorization after its scheduled refresh. YouTube and X collectors activate only when their API credentials are configured. Twitch stream snapshots use the existing app connection; follower totals require a user token. Other official profiles remain visible with explicit connection limits. No private audience data, individual followers, or demographics are published.

Recent-post averages are labeled as lifetime counters on a sample of up to 12 posts, not 30-day reach or engagement. The old screenshot totals and demographic charts are not treated as current evidence. Community membership is not counted as creator followers.

## Collection record

<!-- METRICS_REFRESH:START -->
Latest collection: 2026-09-07T23:54:54.364Z. Instagram: 0/4 metrics refreshed; TikTok: 0/6 metrics refreshed; YouTube: 0/3 metrics refreshed; Twitch: 0/2 metrics refreshed; Bluesky: 3/3 metrics refreshed; X: 0/2 metrics refreshed; GitHub: 3/3 metrics refreshed. Missing metrics retain their original observation dates.
<!-- METRICS_REFRESH:END -->

## Regression checks

The implementation adds tests for unavailable versus zero values, stale dates, partial failures, account identity, aggregate-only output, static HTML, and indexing headers. The 26-page release audit and 394 local fresh/cached HTTP checks passed, along with the Worker suite, 39 unit/delivery/feed tests, and nine targeted browser behavior checks. The local mobile Lighthouse sample scored 100 for Performance, Accessibility, Best Practices, and SEO, with 1.24-second LCP, zero TBT, and zero layout shift. These are individual laboratory results, not field metrics or an indexing guarantee.
