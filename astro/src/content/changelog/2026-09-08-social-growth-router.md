---
title: "Social growth router on Connect"
summary: "Connect now routes visitors by intent, sending discovery out to creator, community, project, and partner surfaces instead of acting as a flat link list."
date: 2026-09-08
slug: social-growth-router-on-connect
keywords: ["creator discovery", "social growth", "Mello Zone", "creator network", "community discovery"]
---

## Turning the directory into a router

The existing [Connect page](/connect/) keeps its verified social-profile directory and canonical identity signals, but now opens with a rendered, server-side growth router. Visitors can choose a path for watching live content, following short-form feeds, exploring developer projects, or entering the Mello Zone community without creating another public search route.

## Mutual discovery instead of a one-way funnel

The router also points outward to Mello Zone's Featured Creators and Partnered Communities. Those links are intentional: the creator property should help people discover independent creators and communities where there is an actual editorial or partnership relationship, not only redirect every visitor back toward Sammy-owned accounts.

The Mello Zone destinations remain independent properties with their own community rules, staff, identity, and boundaries. The creator page does not imply endorsement beyond the published feature or partnership relationship.

## Search and rendering boundary

No new canonical route, sitemap entry, robots rule, or client-only navigation layer was introduced. The router is authored directly into the existing `/connect/` source and is present in rendered HTML. The Markdown mirror exposes the same high-level discovery paths.

Verification results are recorded in the active regression log after the production release checks complete.
