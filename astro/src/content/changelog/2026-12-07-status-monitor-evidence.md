---
title: "Status checks and heartbeat incident handling"
summary: "Heartbeat checks wait for call-ins, and Cloudflare minor incidents show as degraded."
description: "Registry sync preserves real outages and check history while correcting provider and heartbeat monitoring."
date: 2026-12-07
slug: status-monitor-evidence
keywords:
  - status monitoring
  - heartbeats
  - Cloudflare
---
<!-- coderabbit-ai-generated:v1 -->


Heartbeat monitors without tokens no longer create failed checks. Creating or rotating a token gives the sender its full first call window. The monitor keeps that window if it is edited, paused, or resumed while waiting for its first call.

The manual registry sync closes an automatic incident only when it pauses a heartbeat that has no recorded call-in and the incident belongs solely to that monitor. The pause and incident update save together. Check history and daily totals stay in place.

Cloudflare's minor status now shows as Degraded, and the registry schedules a creator robots.txt check every 15 minutes. Regression tests exercise the provider states, token deadline, incident rollback and retry, and the cases where an incident must stay open.
