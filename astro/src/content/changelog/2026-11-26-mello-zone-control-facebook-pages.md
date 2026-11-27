---
title: "Mello Zone Control adds Facebook Pages authorization"
summary: "Facebook Pages can now be authorized against one configured Page, with Meta app identity, scopes, Page tasks and Page identity verified before the encrypted grant is saved."
description: "The first Facebook Pages adapter adds a secure OAuth consent and Page-token foundation. Insights, Page post collection and publishing remain separate planned capabilities."
date: 2026-11-26
slug: mello-zone-control-facebook-pages
keywords:
  - Facebook Pages
  - Meta Graph API
  - integrations
  - admin console
---

Mello Zone Control now has a first Facebook Pages authorization adapter. It connects one explicitly configured Page rather than treating any Page returned by a Facebook account as an acceptable target.

## Connection and token checks

- The Keys page accepts the Meta App ID, App secret and exact target Page ID.
- The consent flow requests `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`, `pages_manage_posts` and `read_insights`.
- The one-use authorization code is exchanged for a user token, then a long-lived user token. The token is checked against the configured Meta App and the complete requested permission set.
- The adapter retrieves the Page token from `/me/accounts`, requires the Page's `ANALYZE` and `CREATE_CONTENT` tasks, verifies the returned Page ID and name, and stores only the Page access token in the creator Worker's existing encrypted grant store. The user token is not persisted.
- A failed reconnect does not replace an existing working grant.

The registry marks Facebook as **partial**: Page authorization is implemented, while Page Insights, Page post collection and publishing are still planned. A connected Page does not yet mean those data and publishing surfaces are available.

## Meta requirements

Meta may require App Review and Advanced Access when the app is used by people who are not app roles. Page Insights requires the `read_insights` and `pages_read_engagement` permissions and the Page's ANALYZE task. Publishing requires `pages_manage_posts`, `pages_read_engagement`, `pages_show_list` and the Page's CREATE_CONTENT task.

References: [Page Graph API](https://developers.facebook.com/docs/graph-api/reference/page/), [Page Insights setup](https://developers.facebook.com/docs/insights/get-started), [Page Feed publishing](https://developers.facebook.com/docs/graph-api/reference/page/feed/), [Meta Tech Provider permissions](https://developers.facebook.com/docs/development/release/tech-providers/).

## Verification

Regression coverage now includes successful consent, encrypted Page-token storage, missing permissions, missing Page tasks, and a mismatched Page ID. GitHub Actions validation is currently blocked before runner steps start; tests and builds are not claimed as passing. These changes are on `feature/mello-zone-control-expansion`, not `main`. No production database migration, secret change or manual deployment was performed.
