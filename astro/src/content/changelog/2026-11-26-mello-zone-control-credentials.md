---
title: "Mello Zone Control adds provider credential management"
summary: "The Keys panel now has expandable provider-specific credential groups, encrypted storage and a safer path for configuring existing OAuth apps and future integrations."
description: "Mello Zone Control extends the existing encrypted credential manager with allowlisted provider schemas and an accessible Cloudflare-style disclosure editor. Facebook Pages credentials are configurable, but Page authorization remains a separate milestone."
date: 2026-11-26
slug: mello-zone-control-provider-credentials
keywords:
  - admin console
  - integrations
  - credential management
  - security
---

Mello Zone Control's first credential-management milestone extends the existing encrypted key manager rather than introducing a second secrets store.

## What changed

- **Expandable key groups.** The Keys page uses native disclosure sections so each provider's settings can be opened independently.
- **Provider-specific schemas.** The panel now has fixed credential groups for TikTok, Twitch, Instagram/Meta, Kick, Facebook Pages, YouTube, X, Reddit, Discord community/bot, Mastodon, Pinterest, Threads, Telegram, LinkedIn, Steam, Patreon and Bluesky.
- **Existing OAuth connections.** TikTok, Twitch, Instagram and Kick now resolve their app credentials through the existing encrypted key manager, while Worker environment values continue to take precedence.
- **Facebook Pages groundwork.** Meta App ID and App secret can be configured. This does not connect a Page or imply that Page Insights or publishing are available; OAuth consent, Page selection, permission checks and token lifecycle are still to come.
- **Security coverage.** Regression tests cover fixed schema mapping, encrypted storage, secret masking, validation, clearing, environment-variable precedence and use of panel-managed TikTok credentials.

## Security and verification

Secrets remain sealed with the existing AES-GCM mechanism and are never returned to the browser in plaintext. Writes still require the existing authenticated admin session, CSRF validation and fresh sign-in. The Worker remains the only secret-bearing service.

The changes are on `feature/mello-zone-control-expansion`, not `main`. No production database migration, production secret change or manual deployment was performed. Tests and builds have been added or extended but have not yet been executed in a local checkout; CI verification is pending.
