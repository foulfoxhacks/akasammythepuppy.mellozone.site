---
title: "Status page matched to current projects"
summary: "The status monitor now checks ExpandVRC and three more releases, hears from the site's own jobs, drops a duplicate check and closes stale incidents."
date: 2026-12-26
slug: status-monitor-projects
keywords:
  - status page
  - uptime monitoring
  - projects
  - heartbeats
---

The status monitor was compared with the projects the site lists and with what is actually deployed on Cloudflare.

**Added**
- ExpandVRC's website (`expandvrc.foulfoxhacks.dev`), on the public status page.
- The MelloGram web client, checked privately.
- Release checks for SyncifyX, Mello Zone for Android and BetterYTS for VRChat, which publish GitHub releases.

**The site's own jobs now report in.** Five monitors had sat paused since they were set up, because nothing sent them a heartbeat: scheduled publishing, the social feed, the daily SEO snapshot, the status clock itself, and the new autopost. The site clock now records a heartbeat after every run of each job. A failed run or a missed one marks the monitor down. They stay private.

**Removed:** a second copy of the Ametherian website check. The PearConnect website check stays paused and private, since PearConnect has no website.

**Closed:** three private incidents from December 7, left open on release checks that were paused because those projects publish no GitHub release.

One public incident stays open, and correctly so: Stratus Social's address answers with a Cloudflare error because its Worker is no longer deployed.
