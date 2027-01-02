---
title: "Quicker ways to watch, and a more private site"
summary: "The home page now opens with a TikTok LIVE button and links to Twitch, YouTube and TikTok. The live page no longer says nothing is live when it cannot see TikTok, and the sites publish less personal background."
description: "TikTok LIVE, Twitch, YouTube and TikTok links at the top of the home page, an honest live status, and less personal background on the site."
date: 2027-01-01
slug: find-sammy-faster
keywords:
  - TikTok LIVE
  - live status
  - privacy
---

## What changed

- **Home page.** The first screen has a "Watch on TikTok LIVE" button, followed by Twitch, YouTube
  and TikTok links. The two buttons that were there before are still there, just below.
- **Live page.** The site can check Twitch, but TikTok does not always answer. The page used to say
  "Nothing is live right now" either way. It now says no live stream was detected, explains that it
  can't always see TikTok LIVE, and points there. The change is in all eight languages.
- **Less personal background.** The Work page no longer lists past employers or education, and the
  site names only the creator persona and the public contact addresses. Credential titles stay.
- **Media kit.** Removed two links that no longer worked.
- **Security.** Updated the WebSocket library used by the build tools and the admin site to its
  patched releases, and removed an embed address the site no longer uses from its security policy.

## Checks

- A new check allows only the agreed names and public mailboxes, and no phone number or postal
  address on the contact pages.
- The video archive check read an image tag as ending at a ">" inside its description. It now reads
  the whole tag.
- Delivery, Worker, feed and built-output tests and the release audit passed on a local build. The
  package audit reports no known vulnerabilities.
- In a browser: 50 pages with no failures, 254 responsive and accessibility checks, text fit and
  light and high-contrast colours on 123 pages, and the live badge, forms and floating buttons.
- The separate interactions check still stops at the community photo gallery and at a tracking
  script it expects before consent. It stops in the same places on the previous live version.
