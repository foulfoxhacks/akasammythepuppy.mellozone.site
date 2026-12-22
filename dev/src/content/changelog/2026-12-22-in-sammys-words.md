---
title: "In Sammy's words, with every project"
summary: "The site now introduces Sammy in Sammy's own words, lists sixteen projects with the six in focus first, and has a new logo and a social card for every page."
description: "foulfoxhacks.dev now uses Sammy's own words, lists sixteen projects, and has a new winking-fox logo and per-page social cards."
date: 2026-12-22
slug: in-sammys-words
keywords:
  - foulfoxhacks.dev
  - projects
  - logo
  - social cards
  - SEO
---

The rebuild described its own design more than it described Sammy. This revision puts Sammy's own
words in front and brings the project list up to date.

## Words

- **The opening** now introduces Sammy in the words of Sammy's GitHub profile: an independent developer,
  furry creator and community builder, and the four areas the work crosses (software, web and
  infrastructure, social VR, creator ecosystems). The bill of materials, the plate labels and the
  caption under the 3D mask are gone. The mask stays, as a picture.
- **How I work** replaces "Where the tools come from". It keeps the question most of the projects
  start with, then the four principles from the profile: research before rebuilding, design for the
  whole experience, treat security as a feature, verify the result.
- **The things I'm building**, a heading from the profile, shows the six projects in focus, each with its screenshot.
  **The project collection** lists the rest by category, under the same note the profile carries:
  not every repository is a finished product.
- Contact now opens with what Sammy is open to collaborating on, and the footer signs off with
  "Small creators can build big things."
- Project pages no longer show a drawing of "their" plate, and the directory no longer marks each
  entry with one. The plate names are gone from the drawing on the 404 page too.
- About's language table counts each public repository once (PearConnect and BetterYTS share one)
  and leaves out forks.

## Projects

Sixteen projects, up from six, each reviewed against its repository on December 21, 2026:
BetterYTS, MelloGram, MelloCord, ExpandVRC Companion, OpenRadio Network, BetterYTS Music, BetterYTS
for VRChat, SyncifyX, Ametherian and Mello Zone for Android are new. Their pictures are screenshots
of each project's own site or store listing, except SyncifyX, which has none, so its page shows
the matching flow from its README, drawn and labelled as a diagram.

PearConnect's standalone repository is gone: it now lives in the BetterYTS repository under
`apps/pearconnect`, at 0.3.0-beta.6. Its page, install steps and links follow it there, and its
dead website link is removed. The same dead repository link is fixed on the creator site.

ExpandVRC's source is private, so its page links the public feedback repository and says so.

## Footer and section seams

- **Recently played** is now a strip of its own above the footer: album art, title, artist and
  when each track played, scrolling slowly across the page. It pauses while you point at it or tab
  into it, can be scrolled by hand, and holds still for visitors who ask for reduced motion. Until
  tracks load, it shows a link to the Spotify profile.
- **The footer** opens with a dark band: two slanted stripes, copper over phosphor, the winking fox
  in a copper ring at their edge, and the sign-off "Small creators can build big things." beside
  Contact and GitHub buttons. Below it are the logo, email and a row of round platform icons (the
  same icons as the creator site's footer), then four link groups (Building, Site, Elsewhere with
  each platform's icon, Feeds), and a base line that reads "Made with ❤️ by Sammy The Femboy
  Puppy", with a link back to the top.
- **Between home sections**, the same stripes form a seam, each one tilted differently, some with
  the colours swapped, one steeper, with a thin dashed line that drifts the other way. As a seam
  scrolls into view its bands slide in from opposite sides.
- **Lists step in.** Projects, principles, the four worlds, capability rows, log entries and footer
  groups slide in from the left as they scroll into view; items in the same row arrive one after
  another. This and the seams are CSS scroll-driven animation: browsers without it, and visitors
  who ask for reduced motion, see everything in place, and the text is in the HTML either way.
- **No counters.** The "of 16 projects" and "capabilities · languages" notes on the home page, the
  revision count on the changelog, the project count on releases and the repository count on
  About are gone. The project directory's filter still says how many projects match a search.
- The settings panel and the recently played strip no longer use headings, so the page's own
  heading comes first in the outline.

## Page sizing

Every page was checked at 360, 768 and 1440 pixels wide for anything wider than the screen. Four
project pages overflowed on a phone: long GitHub addresses in release notes (MelloGram), hash
tables in release notes (BetterYTS Music, BetterYTS for VRChat), a long `vcc://` address
(BetterYTS for VRChat) and an unbroken line in SyncifyX's install steps. Long addresses now break where they must, and tables in release
notes scroll inside their own box. After the fix, no page overflows at any of the three widths.

## Logo and social cards

The site has its own logo now: the winking fox, on the header, the footer, the About page and the
tab icon. The creator site keeps its own art.

Every page has its own social card, generated from the page's title and description by
`npm run brand` (`tools/build-brand-images.mjs`), in the site's fonts and colours. A blog post or
changelog entry uses its section's card.

## Search

An SEO audit of the new build (technical, structured data, sitemap and agent readiness) led to:

- Project pages describe each project as a `SoftwareApplication`, and also as
  `SoftwareSourceCode` only where the source is public. A license appears only where the
  repository has a license file, a version only where a release has one, and `dateModified` is
  the repository's last push.
- A project page offers a release feed only when the project has releases.
- `/about` without its slash now answers with a permanent redirect (301), not a temporary one (307).
- `llms.txt` leads with the developer introduction, and leaves out repositories that are part of a
  listed project or are still empty.
- Shorter titles for the home page and the project directory.

## Checks

`npm run test:worker`, `npm run build` and `npm run test:built` passed before this was published,
and the browser suite ran against a local preview.
