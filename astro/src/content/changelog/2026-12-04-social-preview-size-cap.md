---
title: "Social preview images kept under 300 KB"
summary: "Cached social feed previews are re-encoded or left out when they would exceed the release audit's 300 KB limit."
date: 2026-12-04
slug: social-preview-size-cap
category: improvement
keywords:
  - social feed
  - images
  - release checks
---

A Bluesky preview committed by the site clock on 4 December was 405 KB, larger than the 300 KB the release audit allows. The audit check failed and blocked every change until it was fixed.

The build now re-encodes any cached preview over 300 KB, including WebP images that already have their dimensions. It lowers the quality first, then the size. If an image still cannot fit, the post shows without a picture and the deploy continues. The oversized preview was replaced with a 250 KB copy at 960 × 960 pixels.

The release audit also rejected the status page's changelog links. The Worker draws those pages on request, so they are not part of the static build. The audit now checks those links against the Worker's own list of status pages. Status alerts queued by a check are now delivered in the same run instead of a minute later.

Verification: the delivery, Worker and built test suites, the build and the release audit passed.
