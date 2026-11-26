---
title: "robots.txt now keeps training crawlers out, as its policy says"
summary: "The robots.txt group for AI model-training and bulk-dataset crawlers said Allow: /, the opposite of the policy written at the top of the file. It now says Disallow: / and carries the same ai-train=no signal as every other group."
description: "The robots.txt group for AI training and bulk-dataset crawlers now disallows the site, matching the file's stated policy."
searchTitle: "robots.txt now keeps training crawlers out"
date: 2026-11-26
slug: robots-training-crawlers
keywords:
  - website
  - robots.txt
  - Sammy The Femboy Puppy
---

The top of this site's `robots.txt` has always said that the site is reserved from dedicated
model-training and bulk-dataset crawlers. The group that names those crawlers said the opposite:
`Allow: /`, without the `ai-train=no` content signal that every other group carries. A crawler
that matches a named group ignores the general `*` group, so these crawlers got an unconditional
allow. The 2026-11-25 SEO audit found the mismatch.

## What changed

- **The training group now says `Disallow: /`.** That covers `GPTBot`, `ClaudeBot`, `anthropic-ai`,
  `Claude-Web`, `CCBot`, `Google-Extended`, `Applebot-Extended`, `Amazonbot`, `meta-externalagent`,
  `Bytespider`, `cohere-training-data-crawler`, the AI2 crawlers, `DigitalOceanGenAICrawler`,
  `img2dataset` and `laion-huggingface-processor`.
- **It carries the same content signal as every other group**:
  `search=yes,ai-train=no,use=reference`.
- **Nothing else changes.** Search engines, AI search and user-directed agents (Googlebot, Bingbot,
  Applebot, OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot and the rest),
  link previews and SEO tools keep their own groups and stay allowed. `Google-Extended` and
  `Applebot-Extended` are training controls only, so blocking them doesn't change Google or Apple
  search.

## Verification

The release audit now checks that the main training crawlers are refused, alongside its existing
check that search and AI-search crawlers can reach every page and asset. The built `robots.txt` is
still byte-identical to the source, and the live file is compared with it after deployment.
