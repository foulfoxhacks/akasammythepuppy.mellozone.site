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

Verification: the delivery, Worker and built test suites, the build and the release audit passed.
