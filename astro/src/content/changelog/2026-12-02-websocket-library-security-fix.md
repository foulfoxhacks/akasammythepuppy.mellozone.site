---
title: "A security fix in the site's build tools"
summary: "The WebSocket library that the site's local preview and page-speed tools use was moved to its patched release, which clears the dependency audit that had been failing every release check since 1 December."
description: "The ws library under the preview and Lighthouse tools moved to its patched versions, clearing advisory GHSA-37g9-w4hg-h9qr."
searchTitle: "WebSocket library security fix"
date: 2026-12-02
slug: websocket-library-security-fix
keywords:
  - website
  - security
  - Sammy The Femboy Puppy
---

Nothing on the pages changed. This is a fix to the tools that build and test the site.

## What changed

- **ws, the WebSocket library**, had an advisory published on 1 December 2026
  (GHSA-37g9-w4hg-h9qr): a peer could exhaust a program's memory by sending pings faster than they
  were answered. The site never serves WebSockets to visitors; the library arrives only with the
  local preview server (Wrangler and Miniflare) and the page-speed tools (Lighthouse and Puppeteer).
- Each copy now uses its patched release, without changing major version: 8.23.1 for Wrangler,
  Miniflare and Puppeteer, and 7.5.14 for Lighthouse, which still needs the version 7 line. The
  admin console's tools got the same 8.23.1 pin.
- The release check's dependency audit, which had failed on every push since the advisory, passes
  again. The Ametherian modules the site already uses for its outbound requests have no WebSocket
  client, so there was nothing of Sammy's own to switch to; and the audit reports nothing else.

## Verification

The dependency audit reports no vulnerabilities in the site or the admin console. The full release
sequence passed: delivery, Worker and built-page tests, the release audit, the browser,
accessibility, text-fit and theme suites against a local preview, and a Lighthouse run through the
patched tools.
