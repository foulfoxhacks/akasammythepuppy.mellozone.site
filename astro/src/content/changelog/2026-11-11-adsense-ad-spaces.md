---
title: "Ad spaces for Google AdSense"
summary: "Blog and changelog pages now have room for Google AdSense ads, after each post and after the lists, and nowhere else. Ads load only for visitors who allow marketing, and Sammy turns them on from the admin panel."
description: "Blog and changelog pages have room for Google AdSense ads after posts and lists, shown only with marketing consent and switched on from the admin panel."
searchTitle: "AdSense ad spaces"
date: 2026-11-11
slug: adsense-ad-spaces
keywords:
  - Google AdSense
  - ads
  - privacy
  - Sammy The Femboy Puppy
---

Sammy asked for ads in places that don't get in the way of reading or getting around the site.

## Where ads can go

- After a blog post or changelog entry, before the links to the older and newer one.
- After the blog list and the changelog list.

Nowhere else: not inside an article, not in the navigation, not on the home page, the live page, the
legal pages or any other page. Each ad sits in a box marked **Advertisement**.

## Consent first

Ads count as marketing. Until a visitor allows marketing in the cookie banner, nothing loads from
Google for ads and the ad spaces stay hidden, so there's no empty gap. With Global Privacy Control or
Do Not Track, no ad loads at all. Because ads are a new kind of marketing, everyone is asked about
cookies again once, and the banner, the privacy policy's new **Advertising** section and the GDPR
page say what AdSense receives. The new wording is translated into all seven languages.

## Turned on from the admin panel

Ads start **off**. The admin panel's Settings page has a new Ads section: a switch, the publisher ID
(already filled in from ads.txt) and one ad unit for each place. An ad unit can be pasted as its
number or as the whole code AdSense gives you. A place with no unit shows nothing.

## Security

Google supports AdSense with a security policy built on per-response codes, but those would break
this site's caching, which keeps a page and only checks that it's unchanged. So the blog and
changelog pages allow Google's ad hosts by name instead, and no other page does. Google notes those
hosts can change; if one is ever blocked, it shows in the browser's console.

## Verification

- `tools/test-site-settings.mjs` checks the ad settings: a unit number or a pasted ad code is
  accepted, anything else is refused, ads need a unit before they can be turned on, they start off,
  and only blog and changelog pages get ad spaces.
- `tools/test-feed-pages.mjs` serves real built pages with ads on: one hidden, labelled ad space on
  each blog and changelog page, with the right unit, and the home, about, live and privacy pages
  exactly as built. With ads off, or a place without a unit, pages are exactly as built.
- `tools/test-admin-connections.mjs` saves ads from Settings with a pasted ad code, and keeps what
  was typed when a unit is wrong.
- `tools/test-worker.mjs` checks that only blog and changelog pages allow Google's ad hosts, with
  no unsafe script sources, and that the Worker and the cookie banner agree on the new consent
  version.
- The Validate sequence passed before release, including the browser and accessibility suites.
