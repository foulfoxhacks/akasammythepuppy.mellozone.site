---
title: "Edit shared project records in the Control Center"
summary: "The Control Center can now update project summaries, status and lifecycle for the creator project directory and FoulFoxHacks guides."
description: "Edit shared project summaries and status in the private console and choose when the developer site should use an owner-supplied lifecycle."
searchTitle: "Shared Project Manager in the Control Center"
date: 2026-12-02
slug: project-manager
keywords:
  - website
  - admin console
  - FoulFoxHacks
---
<!-- coderabbit-ai-generated:v1 -->


**Records → Projects** gives the existing project guides an editor. The summary and status feed
both the [creator project directory](/projects/) and the [FoulFoxHacks project pages](https://foulfoxhacks.dev/tools/).
The developer site uses GitHub activity to determine lifecycle unless the owner records a decision.

Each save commits the shared project record through the existing GitHub sign-in. Source citations,
project URLs and release history stay with the reviewed guide. If another edit has already changed
the file, the editor asks you to reload the current record before saving.

The verification covers matching the shared record format, rejecting stale edits, and checking
that a successful save is recorded in the console's audit log.
