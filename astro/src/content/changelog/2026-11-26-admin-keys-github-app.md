---
title: "The admin Keys page can save scheduled publishing again"
summary: "Saving the Scheduled publishing keys in the admin console was always refused with “That change wasn’t recognised”, because the page only accepted key groups named with letters and this one is called github-app. It now accepts every group the site has."
description: "A fix to the admin console's Keys page, which refused to save or clear the Scheduled publishing keys."
searchTitle: "Admin Keys page saves scheduled publishing again"
date: 2026-11-26
slug: admin-keys-github-app
keywords:
  - website
  - admin console
  - Sammy The Femboy Puppy
---

The admin console's Keys page holds the IDs and secrets the console's own features need. One of
them, **Scheduled publishing**, lets the site publish scheduled posts by itself through the
mello-zone-cms GitHub App. Saving it never worked: every attempt came back with “That change wasn’t
recognised.”

## What changed

- **The cause.** The page checked the name of the group being saved against a pattern that allowed
  lowercase letters only. Discord and Google sign-in passed it; Scheduled publishing's group is
  called `github-app`, and the hyphen failed it, so the page refused the change before it reached
  the site. Clearing the group failed the same way.
- **The fix.** The pattern now lives in one place in the console (`admin/src/lib/keys.js`) and
  allows lowercase letters, digits and hyphens. Nothing about how keys are checked, sealed or stored
  changed: the site still decides which groups exist and refuses anything that doesn't look like
  the key it's for.

## Verification

A new console test checks that every group of keys the site has can be saved and cleared, and that
odd names are still refused. The console's unit tests, build, built-output tests and a Wrangler dry
run passed, along with the creator site's release checks.
