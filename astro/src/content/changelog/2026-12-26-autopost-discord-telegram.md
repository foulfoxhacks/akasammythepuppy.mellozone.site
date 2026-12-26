---
title: "Autopost can send to Discord and Telegram"
summary: "The week's autoposts can now also go to a Discord announcement channel and a Telegram channel, each switched on by keys saved in the admin console."
date: 2026-12-26
slug: autopost-discord-telegram
keywords:
  - autopost
  - Discord
  - Telegram
  - admin console
---

The autoposter can now send a post to two more places, alongside Bluesky, X and TikTok.

- **Discord:** a message in one channel, through that channel's webhook. Mentions are switched off for these messages, so a post can never ping @everyone or a role, whatever its text says. The log keeps a link to each message.
- **Telegram:** a message in your channel from a bot that is one of its administrators, with the link preview shown. For a public channel, the log keeps a link to the message.

The Test button on the console's Platform Integrations page checks both without posting anything. For Telegram, it confirms the bot token and that the bot is a channel administrator allowed to post. For Discord, it reads the webhook.

Neither is used until its keys are saved on the console's Keys page, under Autopost. A week only sends to them if its posts list `discord` or `telegram` among their platforms, and each can be switched off on the Autopost page like the others. Discord allows 2,000 characters and Telegram 4,096, well above Bluesky's 300, which still sets the length of a post sent everywhere. Discord and Telegram give a webhook or a bot no view counts, so the console's per-post numbers stay Bluesky-only.

**Verification:** new tests cover the key formats, the messages each sender builds, mentions being switched off, and that a refused Telegram request never shows the bot token. The Worker tests (519), the autopost week checks, the console's tests, a build, the built-page tests and the release audit all pass.
