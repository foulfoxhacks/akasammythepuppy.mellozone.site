---
title: "Home title sized for every screen, and sign-in retries"
summary: "The home page title now fits shorter windows and sets the same on Windows, and the admin sign-in tries again once when GitHub briefly limits it."
date: 2026-12-26
slug: hero-sizing-and-sign-in
keywords:
  - home page
  - responsive design
  - Windows
  - admin sign-in
  - GitHub
---

The home page title was sized by the width of the window alone. On a wide screen with a browser's toolbars and the taskbar taking height, it filled the whole first screen and pushed the introduction and buttons out of sight. It also broke differently by platform. The title uses the visitor's own system font, and Windows' Segoe UI sets heavy capitals wider than the limit allowed for, so "Sammy The" split onto two lines and the title ran to four.

The title is now capped by the window's height as well as its width. Its line length is set relative to the type itself, so it breaks the same way on Windows, macOS and Linux. Measured at 1913 × 877, the title, introduction, tagline and buttons all fit on the first screen; before, the buttons ended below it at 1440 × 760, 1366 × 650 and 1280 × 620. Large screens are unchanged. The Windows rendering itself couldn't be measured from the build machine, which has no Segoe UI.

Signing in to the admin console could fail with "GitHub answered with HTTP 429 instead of a token." GitHub sends that when too many sign-in requests come from one network, and the site's Worker shares Cloudflare's. It doesn't use up the sign-in code, so the site now waits briefly and asks once more. If GitHub still refuses, the page says GitHub is limiting sign-ins and to try again in a minute.
