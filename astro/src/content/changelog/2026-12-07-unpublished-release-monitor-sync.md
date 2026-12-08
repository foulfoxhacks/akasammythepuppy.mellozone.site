---
title: "Correct unpublished release monitor synchronization"
summary: "Registry sync pauses release checks that are waiting for a stable GitHub release."
description: "Pause unpublished stable-release monitors without hiding genuine failures or removing check history."
date: 2026-12-07
slug: unpublished-release-monitor-sync
keywords:
  - status monitoring
  - GitHub releases
  - registry sync
---

The release registry now synchronizes the enabled setting for Ametherian, ExpandVRC Core, OpenRadio and SEO-INDEX VariScripts. Their latest stable release endpoints returned HTTP 404, so the checks remain paused and private until a stable release is available. Website monitoring remains independent.

The explicit registry sync preserves existing check history and does not treat HTTP 404 as success. Regression tests cover previously enabled release checks and retained check records. Validation is tracked in the feature pull request.
