---
title: "Mello Zone Control begins with a security-first integration registry"
searchTitle: "Mello Zone Control integration registry"
summary: "The admin platform expansion starts with a declarative provider catalogue, explicit capability states and tests that reject arbitrary endpoints and executable provider configuration."
description: "The first Mello Zone Control foundation adds a declarative provider catalogue and security tests without changing existing credentials."
date: 2026-11-26
slug: mello-zone-control-integration-registry
keywords:
  - admin console
  - integrations
  - security
  - Cloudflare Workers
---

Mello Zone Control is being expanded into a single place to manage platform connections, credentials,
analytics, diagnostics, webhooks and curated community news. The first change is deliberately small:
establish a provider catalogue before building more integrations on top of the existing fixed lists.

## What changed

- **A declarative integration registry.** The creator Worker now has a metadata-only catalogue for
  the existing TikTok, Twitch, Instagram and Kick providers, Facebook Pages as planned, and a list
  of future providers. It does not contain tokens, provider URLs, executable hooks or user-supplied
  code.
- **Honest capability states.** Capabilities can be supported, limited, require a permission,
  unverified or planned. Facebook Page Insights and publishing remain planned until their Meta
  permissions, account assets and implementation are validated.
- **Security boundary tests.** New offline tests check provider identifiers, categories, auth types,
  scopes, duplicate capabilities, immutable registry records and rejection of endpoint or executable
  fields. The tests are included in the creator Worker's test suite.
- **A progress ledger.** The repository's expansion.md records the approved scope, security
  invariants, files touched, verification state and remaining milestones.

Existing OAuth handling, credential encryption, environment-variable precedence, admin routes and
production data have not been changed by this foundation step.

## Verification

The new test file is wired into npm run test:worker. Execution of the repository's full test suites
and deployment checks remains pending; no passing result is claimed here. No production deployment
or remote database migration was performed.
