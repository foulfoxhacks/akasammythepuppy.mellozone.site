---
title: "Admin console media library with checked uploads and alt text"
searchTitle: "Admin console media library"
summary: "The admin console has a media library: checked image uploads with metadata removed, smaller copies, required alt text, usage, unused images and a size limit."
description: "Phase 4 of the admin console: an R2-backed media library with type checks, metadata stripping, browser-made variants, alt text, usage tracking and a quota."
date: 2026-12-24
slug: admin-media-library
keywords:
  - admin console
  - media library
  - image uploads
  - alt text
  - R2
---

The admin console has a media library, under Content. Images are uploaded from the browser. Each one is checked by its first bytes, not its name: JPEG, PNG, WebP, AVIF and GIF are taken, and SVG is refused because it can carry script. Before anything is sent, the browser redraws the image through a canvas, which removes camera and location data and turns the photo the way the camera meant. The browser also makes WebP copies 640, 1280 and 1920 pixels wide, because the site uses no Queues or paid image transforms. The console checks again, refusing any original or copy that still has an EXIF, GPS or XMP block. Each file is stored in the R2 bucket `creator-media` under the SHA-256 of its bytes, so the same image is never stored twice.

An image can't be used until it has alt text. Until then its address, `/media/<hash>`, answers "not found". Once it has alt text, the site's Worker serves it with its own content type, `nosniff`, a sandboxing policy and a one-year cache, because an address can only ever name the same bytes. Alt text can be changed later, and each change goes in the audit log.

The library can be searched by name or alt text, filtered by type, use and alt text, and shown as a grid or a list. Each image's page shows its address, a Markdown snippet, its smaller copies and where it is used. Usage comes from the build report, which now lists every `/media/` address in blog and changelog files (drafts included), the record files and the built pages. A variant's use counts for its image. The Unused media page lists images nothing uses and deletes them after a second click, checking the report again first; when the report can't be read, nothing is deleted. A size limit (2 GB by default, 50 MB to 10 GB) appears as a meter, and an upload that would pass it is refused. Every upload, alt text change, deletion and limit change is audited.

Until the bucket exists and migration 0012 is applied, the Media pages say "Media storage is not set up yet" and list what is missing. Redirects can't start at `/media/`.

Verification: console `test:unit` 45 of 45 (5 new), `build`, `test:built` 84 of 84 (7 new: upload, refusals, quota, alt text, usage, deletion and the limit, with a real R2 bucket in Miniflare) and `wrangler deploy --dry-run`. Site `test:delivery` 266 of 266, `build`, `test:worker` 457 of 457 (13 new in `tools/test-media.mjs`: type sniffing, EXIF, GPS and XMP detection, sizes, key format, the quota, the usage scan and the public `/media/` route with a stand-in R2 bucket), `test:built` 2995 of 2995, `tools/audit.py` (162 pages) and `wrangler deploy --dry-run`. Not tried against a real bucket, which doesn't exist yet. `test:browser` and `test:a11y` were not run locally.
