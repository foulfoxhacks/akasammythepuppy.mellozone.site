---
title: "Private event ledger for site job failures"
summary: "The console can inspect internal job failure events recorded by the existing site clock."
date: 2026-12-03
slug: internal-job-events
category: improvement
keywords:
  - admin console
  - site clock
  - event ledger
---
<!-- coderabbit-ai-generated:v1 -->

The site clock can record an internal event when a scheduled site job fails. The private console's Internal events page lists those failures without including job error text or credentials.

This is the first part of an event outbox. External destinations, subscriptions and delivery are not configured. Events are retained until a separate retention process is added.
