---
title: "Autopost can test each platform and edit weeks as JSON"
summary: "The console's Autopost page can check or test-post each platform, each week can be edited as JSON in place, and the next draft week has five posts a day."
date: 2026-12-26
slug: autopost-tests-json-editor
keywords:
  - admin console
  - autopost
  - connection tests
  - JSON editor
---

Autopost showed whether a platform's keys were saved, but not whether they worked, so the first sign of a bad key was a failed post. A week's JSON could only be copied out and imported back.

**Test the connections.** A new section on the Autopost page has two buttons for each platform. Check asks the platform whether the saved keys would let a post through, and posts nothing: it signs in to Bluesky, asks TikTok for the posting account, reads the Discord webhook, and confirms the Telegram bot can post in the channel. Send a test post really posts a short test message, with its own picture card for TikTok, and links to it. A failure names the platform's answer and the next step, never a key, and every test post is in the console's activity log.

**Edit a week as JSON.** Each week's page now has the week's JSON in an editor. Saving checks the whole week with the same rules as an import, commits it in one go, and keeps it a draft unless Approve is ticked. If the JSON fails a check, the text stays in the editor to fix.

**Five posts a day.** The posting rules now ask for five posts a day, to match the five daily posting times. The draft week of January 4 gains a 9 PM post each day, with "LIVE now" posts at the start of Wednesday and Friday streams, and every post in it now goes to Discord and Telegram too. The draft is not sent until it is approved.

**Verification.** New tests cover each check, the test post, the console section and the JSON editor. The site and console checks ran before the push; the results are in the regression log.
