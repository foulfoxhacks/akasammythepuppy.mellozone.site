---
title: "Independent admin crawler report build"
summary: "Separated shared crawler-report data access from the creator Worker build to restore independent admin deployment."
date: 2026-12-27
slug: independent-admin-crawler-build
keywords:
  - admin console
  - crawler report
  - build reliability
---

- The admin crawler report reads the shared D1 report and crawler policy definitions without importing the creator Worker or its generated Content Security Policy manifest. The scheduled audit still renders through the creator Worker's real request handler.
- The independent admin build is now checked without creator-generated CSP assets, and shared report changes trigger admin validation. Existing security, permissions, visitor privacy and crawler policies are unchanged.

Validation covers the independent admin build, report and audited restart action, and creator Worker regressions.
