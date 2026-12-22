---
title: "Sixteen projects, and PearConnect's new home"
summary: "The project hub now lists sixteen reviewed projects, up from six, and every PearConnect link points to the BetterYTS repository, where PearConnect now lives."
date: 2026-12-22
slug: sixteen-projects
category: improvement
keywords:
  - projects
  - PearConnect
  - BetterYTS
---

The project records in `src/data/projects.json`, which the [project hub](/projects/) and foulfoxhacks.dev both read, were reviewed against every public repository on GitHub on December 21, 2026.

## New projects

Ten projects joined the six already listed: BetterYTS, MelloGram, MelloCord, ExpandVRC Companion, OpenRadio Network, BetterYTS Music, BetterYTS for VRChat, SyncifyX, Ametherian and Mello Zone for Android. Each record is pinned to the commit it was reviewed at, and takes its features, requirements, install steps, limits and license from the repository's README or the project's own site.

Their pictures are screenshots of each project's own site or store listing, captured December 21, 2026, except SyncifyX's, which has no screenshots: its picture is the matching flow from its README, drawn and labelled as a diagram. A record can now state its picture's size (`imageWidth`, `imageHeight`) instead of relying on the size rules in `src/lib/projects.ts`.

## PearConnect

PearConnect's standalone repository no longer exists. PearConnect now lives in the BetterYTS repository under `apps/pearconnect`, at 0.3.0-beta.6. Its record, the Work page, the press kit and their translations now link there, and its website link, which no longer answers, is removed. Its release record now names that repository's real `pearconnect-v0.3.0-beta.6` release (November 24, 2026), in the release's own words.

## The hub

The [project hub](/projects/) took its categories from a fixed list of four, so projects in any other category were left off. It now takes them from the records, in the order the records list them, so every project appears. The Work page keeps its cards for the projects it already featured; the newer projects are on the hub and on foulfoxhacks.dev.

## Checks

The crawler-signal snapshot (`tools/indexing-surface.json`) was updated on purpose: the only crawler-facing difference was `press.md`, whose PearConnect link now points at the BetterYTS repository.

The project, press and delivery tests were updated for the sixteen records and run before publishing: `npm run test:delivery`, `npm run build`, `npm run test:built` and `npm run test:worker`.
