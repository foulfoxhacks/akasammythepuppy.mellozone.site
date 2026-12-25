---
title: "Audit follow-up: connectors, recovery and console actions"
summary: "Fixed a bug hiding why Google reporting fails, made connector states follow saved keys, rehearsed a database restore, and checked every console form."
date: 2026-12-25
slug: audit-connectors-recovery
keywords:
  - admin console
  - integrations
  - backup and recovery
  - Google Search Console
---

The second part of the outside audit's list: the connectors, recovery, the console's actions, and the features left for later. The full record is `AUDIT_STATUS.md` in the repository.

**Connectors.** The site clock's records showed what each platform actually does:
- **Google index coverage** stopped every day with "error is not defined". When Google's sign-in failed, the code dropped the error and then read it. It now reports the failure, and both Google jobs name the reason, such as a rejected key or a timeout, instead of a generic message. A service account key pasted as the whole JSON file, or with its line breaks written as `\n`, is now read correctly, since either one breaks the sign-in.
- **YouTube** statistics showed "Needs permission" even though the API key is saved. A capability that waits on a key now shows Supported once that key is saved, and only then.
- **Instagram** no longer claims its profile and posts work. Its new sign-in through the "Sammy Site Social" app hasn't connected a live account yet, so both show Unverified.
- **Kick** is rejected by Kick itself (`invalid_client`). Its client secret needs to be reset and saved again; there's no code fault.

**Recovery.** The live database was rehearsed read-only. Cloudflare's own export refuses it, because the console's search index is a virtual table. A new script, `astro/tools/d1-backup.mjs`, exports every other table; the search index rebuilds itself within half an hour. The copy restored into an empty database and passed its integrity check. Every table matched the live row counts, apart from three logs that gained rows in the minutes after the copy. Point-in-time restore points exist going back nearly a week. DEPLOY.md now has the full procedure, and the copy was deleted after the check.

**Console actions.** Every form in the console posts to a route that is listed and handled, and every action a form sends is handled by the page it posts to. A new test keeps it that way.

**Configuration saved on the site's Worker:** the draft-preview signing key and the Web Analytics site tag. Analytics still needs a Cloudflare API token from Sammy.

Checked with the site Worker's tests (499), the console's unit tests (67), the site-jobs tests and the release checks.
