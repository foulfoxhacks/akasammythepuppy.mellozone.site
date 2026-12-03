---
title: "Connection status in the provider catalogue"
summary: "The provider catalogue shows the existing platform grant status alongside capabilities and connection diagnostics."
date: 2026-12-03
slug: provider-catalogue-status
category: improvement
keywords:
  - admin console
  - platform connections
  - integrations
---
<!-- coderabbit-ai-generated:v1 -->

The private provider catalogue now shows the state of each implemented platform's existing grant and links to its connection settings. It reports when the status cannot be read and highlights providers whose endpoints are unverified.

<!-- coderabbit-ai-generated:v1 -->

<!-- coderabbit-ai-generated-section:v1:58632284015b6d6d144980c8fb00cddd32ed21fa2748e756a82ae1546455a8c2 -->

The catalogue also groups credential readiness and lists each provider's capabilities, direction and requirements. It shows whether the OAuth application credentials are configured and which requested scopes are recorded with an existing grant. Some providers do not return scope details, so recorded scopes are not a guarantee of current access.

Reserved instance labels still do not authorize additional accounts. Platform capability entries describe the implementation and do not guarantee that a connected account has all permissions.

<!-- /coderabbit-ai-generated:v1 -->
