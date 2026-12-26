---
title: "Stratus Social is back, served by the site itself"
summary: "Stratus Social, offline since December 19, is answered by the site's own Worker again, which also brings back the media kit's history charts."
date: 2026-12-26
slug: stratus-social-moves-into-the-site
keywords:
  - Stratus Social
  - media kit
  - history charts
  - status page
---

Stratus Social (`stratussocial.mellozone.site`) showed a Cloudflare error from December 19 on, and the status page reported it down. It was a separate Worker that took every number it showed from this site's Worker. That Worker was no longer deployed. Because the media kit's "History & display styles" section embeds Stratus's charts, it was showing an empty frame.

This finishes moving the social services into the site, which began on December 2. The site's Worker now answers Stratus's address itself, running Stratus's own code unchanged. The pages, the developer API, the embeddable widgets and the 60-reads-a-minute limit are as they were. The history comes from the same database as before, so nothing had to be copied.

**Differences:** files the site serves before its Worker code runs are the same on both addresses. So `robots.txt` and `sitemap.xml` on Stratus's address are the creator site's, and its IndexNow key file is no longer served.

**Verification:** new tests check that Stratus's address gets Stratus's pages, headers and API, that its data connection reaches only the public data paths, and that Stratus paths aren't answered on the creator site's address. The full Worker, delivery, build, built-page and release-audit checks pass. The status page's Stratus monitor should recover once the address is live.
