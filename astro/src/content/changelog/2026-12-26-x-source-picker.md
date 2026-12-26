---
title: "Choose where the site reads X from"
summary: "The console can now switch the site's X source between Sammy's own FxEmbed, fxtwitter and vxtwitter, or a source Sammy adds."
date: 2026-12-26
slug: x-source-picker
keywords:
  - admin console
  - X
  - FxEmbed
  - vxtwitter
---

X has no free API, so the site reads Sammy's public X profile through a public mirror. It always used fxtwitter, and when fxtwitter stopped answering for this account, the site's X follower count and posts went blank with no way to switch.

**A source picker.** The console's Settings page has a new "Where X is read from" section. A round button picks the source: Sammy's own copy of FxEmbed at embed.foulfoxhacks.dev, fxtwitter.com or vxtwitter.com. Sammy can also add up to five more sources, and change or remove them. A source must be a plain https address; the console refuses local and internal addresses, ports and paths. The choice applies to the next collection, within the hour, and every change is in the console's activity log.

**Each answer is still checked.** Whatever the source, the site only keeps counts that belong to @akasammythepup, checked by name and account number. vxtwitter gives counts but no list of posts, and the site says so instead of showing an empty list as if it were fresh.

**Sammy's own FxEmbed.** A copy of FxEmbed, the open-source project behind fxtwitter, now runs as its own Cloudflare Worker. Links at embed.foulfoxhacks.dev show X posts as previews in Discord and other apps, and the site reads its data from embed-api.foulfoxhacks.dev. It has no X login: it reads only what X shows to anyone logged out. On its first read it returned Sammy's profile with the right account number, 82 followers and 438 posts. X doesn't show logged-out readers a list of recent posts, so post samples stay empty from every source for now.

**Verification.** New tests cover the source list, the address checks, the console form and both kinds of mirror, and fail if a mirror answering for another account is accepted. The site and console checks ran before the push; the results are in the regression log.
