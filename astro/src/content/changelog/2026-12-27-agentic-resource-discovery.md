---
title: "Agentic resource discovery"
summary: "Published a well-known ARD manifest with a read-only creator reference skill for public source discovery."
date: 2026-12-27
slug: agentic-resource-discovery
keywords:
  - agentic resource discovery
  - creator references
  - public information
---

- Published `/.well-known/ard.json` and a public creator-reference Agent Skill for locating and citing official creator information. The manifest uses a domain-anchored identifier, a standard skill media type, and four representative queries.
- The resource is static and read-only: no MCP or A2A server, private data access, account actions, or training permissions are introduced.
- Both resources are marked noindex, follow; existing canonical URLs, search and training crawler policy, and the curated sitemap are unchanged.
- Build regression coverage checks the manifest structure, referenced skill, headers and sitemap exclusion. Full CI and production verification are required before release.
