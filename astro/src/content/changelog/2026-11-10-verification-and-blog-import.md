---
title: "Search engine verification and blog import in the admin panel"
summary: "Sammy can now add verification codes for Google, Bing and six other services from the admin panel, and import posts from RSS, Atom and JSON feeds into the post editor."
description: "Verification codes for Google, Bing and six more services, and importing posts from RSS, Atom and JSON feeds, now live in the admin panel."
searchTitle: "Verification codes and blog import"
date: 2026-11-10
slug: verification-and-blog-import
keywords:
  - search engine verification
  - RSS import
  - Atom
  - JSON Feed
  - admin panel
  - Sammy The Femboy Puppy
---

Two more parts of the admin panel.

## Search engine verification

Search engines and some platforms prove a site belongs to someone by checking for a code in its
home page. The panel's Settings section now has a field for each one Sammy might use: Google Search
Console, Bing Webmaster Tools, Yandex, Naver, Seznam, Baidu, Pinterest and Facebook. The code or the
whole meta tag a service hands out can be pasted in. The tags go on the home page within about 15
seconds, without a rebuild, and nowhere else.

A code can only contain the characters these services use, so nothing pasted there can change the
page in any other way. A tag pasted into the wrong service's field is caught.

## Importing posts from a feed

The Content section has a new **Import from a feed** page. Give it an RSS, Atom or JSON Feed
address and it lists the posts it finds. **Open in editor** copies one into the post editor as a
new blog post, converted to Markdown: its title, date, topics, summary and full text, with a line
at the end saying where it was first published. Feeds can be saved to check again later.

Nothing is published until Sammy checks the post and confirms, with a tick that's required, that
he wrote it or has permission to republish it in full. The post then goes through the same checks
as any other post, and its commit says where it was imported from.

The conversion keeps headings, links, lists, quotes, code and images. A post's own main heading
becomes a section heading, because the title is already the page's main heading. Scripts, frames
and forms are dropped, and only ordinary web links are kept.

## Verification

- `tools/test-feed-import.mjs` reads sample RSS, Atom and JSON feeds and checks the Markdown a post
  becomes: headings start at level two, scripts and `javascript:` links are gone, relative links
  point back to the original site, and code survives intact.
- `tools/test-site-settings.mjs` checks that a verification code can be pasted bare or as a whole
  meta tag, that nothing else gets through, and that the tags appear on the home page only.
- `tools/test-feed-pages.mjs` runs the real Worker in Miniflare and checks that the codes end the
  home page's head and that no other page changes.
- `tools/test-admin-connections.mjs` checks that a feed is read and remembered, that a post opens in
  the editor with its source, that it won't publish until permission is confirmed, and that its
  commit says where it came from.
- The new screens were checked in Chrome at 1280, 768, 375 and 320 pixels wide, with no sideways
  scrolling, every control labelled and at least 24 pixels.
- The Validate sequence passed before release, including the browser and accessibility suites.
