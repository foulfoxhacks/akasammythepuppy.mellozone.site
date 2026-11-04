---
title: "Trust and safety pages, and a working report form"
summary: "Eight new pages cover stream rules, conduct, privacy rights, AI use and children's privacy, and the report form is now open. The Terms and Privacy Policy changed to match."
description: "New pages cover stream rules, conduct, GDPR, responsible AI and children's privacy, and the report form is now open. The Terms and Privacy Policy changed too."
searchTitle: "Trust and safety pages"
date: 2026-11-04
updated: "2026-11-04"
slug: trust-and-safety-pages
keywords:
  - trust and safety
  - stream rules
  - GDPR
  - responsible AI
  - Sammy The Femboy Puppy
---

There's now a [Trust and safety](/trust/) hub, linked from the bottom of every page. It gathers
everything about how this site and Sammy's streams keep people safe.

## New pages

| Page | What it covers |
| --- | --- |
| [Stream rules](/stream-rules/) | Chat rules, and a guide for viewers new to these communities |
| [Conduct policy](/conduct/) | Hate, harassment and scams, online and in person |
| [Do not share my information](/do-not-share/) | What's private, and what to do if it's posted |
| [Report a problem](/report/) | The report form |
| [GDPR and your rights](/trust/gdpr/) | Rights for people in the EU and UK |
| [Responsible AI](/trust/responsible-ai/) | Where AI is used on this site |
| [Children's privacy](/trust/coppa/) | The 18+ age rule, and what happens if a child's data arrives |

These pages are in English for now.

## Changes to existing policies

- **The Privacy Policy** no longer says the site has no contact forms. It now explains what the
  report form collects, that Cloudflare Turnstile protects it, and that reports are kept for 12
  months.
- **The Terms of Service** now say who runs the site, set a minimum age of 18,
  and add sections on reports and moderation, copyright complaints, liability and governing law.
  If a translation differs from the English version, the English version applies.

Both are translated into every language the site offers.

## Verification

- `tools/test-report-form.mjs` runs the form in a real browser against the site's real security
  policy. It checks that Turnstile waits until someone uses the form, and that every failure keeps
  what the person wrote and lets them try again.
- The Validate sequence passed before release, including the browser and accessibility suites.
