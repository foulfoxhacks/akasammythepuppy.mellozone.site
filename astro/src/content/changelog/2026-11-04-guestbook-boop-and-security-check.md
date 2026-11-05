---
title: "A guestbook, a snoot to boop, and a security check"
summary: "The site now has a moderated guestbook and a boop counter on Sammy's art, and the admin area starts with a security check."
description: "The site now has a moderated guestbook and a boop counter on Sammy's art, and the admin area starts with a Cloudflare Turnstile security check."
searchTitle: "A guestbook and a boop counter"
date: 2026-11-04
updated: "2026-11-04"
slug: guestbook-boop-and-security-check
keywords:
  - guestbook
  - boop counter
  - Cloudflare Turnstile
  - Cloudflare D1
  - Sammy The Femboy Puppy
---

Three small things that make the site feel more like somebody's home.

## The guestbook

The [guestbook](/guestbook/) is open. Every message waits for Sammy to read it before it appears, so
nothing goes public on its own. It's protected by Cloudflare Turnstile, and it stores the name and
message you enter, with no IP address.

The [Privacy Policy](/privacy/) and [Terms of Service](/terms/) changed to cover it, in every language.

## Boop the snoot

There's a snoot to boop on the [now page](/now/#boop). The counter stores one running total and
nothing about who booped.

## A security check for the admin area

Signing in to the admin area now starts with a security check, which runs Cloudflare Turnstile and
shows the request's real Ray ID. It can't be skipped, and a pass from the report form or guestbook
doesn't count. GitHub sign-in still follows it.

## Verification

- `tools/test-community-features.mjs` runs the Worker's real routes. It checks that a message stays
  hidden until it's approved, can't run as HTML in the admin page, and that the security check can't
  be skipped or passed with another form's token.
- `tools/test-guestbook-form.mjs` runs the guestbook and the boop in a real browser against the
  site's real security policy.
- The Validate sequence passed before release, including the browser and accessibility suites.
