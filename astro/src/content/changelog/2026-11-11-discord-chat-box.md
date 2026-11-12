---
title: "Discord chat in the corner of every page"
summary: "The Discord button at the bottom right now opens the Mello Zone Discord chat in a panel, loaded from WidgetBot only when a visitor chooses it."
description: "The Mello Zone Discord chat now opens from the Discord button at the bottom right of every page, in a WidgetBot panel that loads only when a visitor chooses it."
searchTitle: "Discord chat panel"
date: 2026-11-11
slug: discord-chat-box
keywords:
  - Discord
  - WidgetBot
  - community chat
  - Mello Zone
  - Sammy The Femboy Puppy
---

Sammy asked for the Discord chat box to work on the site, from the Discord button at the bottom
right, and supplied the WidgetBot channel configuration.

## Where it is

The Discord button in the bottom-right corner of every page, beside the Ko-fi button in the
bottom-left, now opens a **Discord** panel showing the Mello Zone Discord channel in a WidgetBot
window. Reading is open. Sending a message asks the visitor to sign in to Discord, which happens
inside the widget. The button is still an ordinary link to the Discord server, so a visitor without
JavaScript joins exactly as before.

## Loaded only when opened

The panel creates the WidgetBot frame the first time it is opened, so no request reaches WidgetBot
or Discord before that. Reopening keeps the same frame instead of reloading the chat. The Ko-fi panel
works the same way.

## Security

The frame is sandboxed to scripts, forms, same-origin storage and popups, which Discord sign-in
needs. The Worker's frame policy allows `e.widgetbot.io` on every page, because the button is on
every page, and adds no script source: WidgetBot runs inside its own frame and nothing of it runs on
this site. The privacy policy and the GDPR page list the chat panel with the site's other embeds that load
only when opened, and name WidgetBot, which shows the chat, alongside Discord. The Discord member
widget on the [Community](/community/) page is unchanged and still listed.

## Verification

- `tools/test-worker.mjs` checks that every page may frame WidgetBot, that the policy adds no script
  source, and that the Community page gets the same policy as any other page.
- `tools/test-site-floaters.mjs` opens the panel in a browser, checks the channel address, the
  bottom-right position at tablet and phone widths, the one-time load, Escape and the close button,
  focus returning to the Discord button, and no console errors.
- The browser and accessibility suites cover the floater on every route and in every built language.
- The panel's note, which says the chat loads from WidgetBot, is translated into all seven languages.
