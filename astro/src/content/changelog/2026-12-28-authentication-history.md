---
title: "Authentication security and access history"
summary: "Added scoped authentication records and community membership verification with an optional Discord invitation."
date: 2026-12-28
slug: authentication-history
keywords:
  - authentication security
  - access history
  - community membership
---

- Added owner-visible authentication history with outcome, reported device and operating system, browser, registration and membership status, and network metadata. Full IP addresses are encrypted, with a 30-day retention window and audited recent-sign-in-only access; remaining history expires after 90 days.
- Added local community registration for verified Mello Zone members, independently of the restricted section's existing age-verified roles. Non-members can choose to accept the official Discord invitation and sign in again after completing screening; no automatic role assignment or administrator enrollment.
- Added scoped community session revocation and access blocking, review flags, and a pre-sign-in privacy notice. No external VPN lookup or fingerprinting is used. A network privacy signal is not proof of a VPN.
- The numbered database migration and full release validation are required before deployment.
