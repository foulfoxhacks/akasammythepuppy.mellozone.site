---
title: "From a manual to a portfolio"
summary: "foulfoxhacks.dev is now a developer portfolio: a hero, About me, Projects, Experience, Skills, the blog and changelog, and Contact. A space-themed redesign went live first and was replaced the same day."
description: "foulfoxhacks.dev is now a developer portfolio, with projects, experience, skills, the blog and changelog, and contact on one home page."
date: 2026-11-14
slug: deep-space-redesign
keywords:
  - foulfoxhacks.dev
  - developer portfolio
  - web design
  - redesign
  - developer tools
---

Sammy asked for a full redesign of the developer site, modelled on two developer portfolios. The
first attempt kept the site's manual structure and gave it a space theme with a starfield. It was
live for part of November 14, and it was the wrong brief: Sammy wanted an actual portfolio, and no
space theme. This entry covers the portfolio that replaced it the same day.

## What changed

- **The home page is a portfolio.** It opens on "Sammy, also known as foulfoxhacks", Sammy's intro,
  the logo with "Why am I doing this manually?" in a speech bubble, the live Discord status, and four
  numbers: tools, public repositories, languages and changelog entries.
- **About me** has Sammy's own words on why the tools exist, the six steps of how Sammy builds, and a
  card of facts.
- **Projects** shows every tool as a card with its screenshot, category, status, languages and
  links, followed by the Furry Con Archives case study and the web platforms. Filter buttons narrow
  the list by category.
- **Experience** is a numbered timeline of the work record, beside credentials and education.
- **Skills** has a card for each skill with its tools and evidence, and every language with the
  number of repositories that use it.
- **Blog and changelog** shows the latest posts and changes, and **Contact** closes the page.
- **No more manual.** The section numbers, figure numbers and "The Fox Manual" name are gone from
  the pages. The header says foulfoxhacks, the /tools/ page is called Projects, and page titles end
  in foulfoxhacks.dev.
- **The look** is light or dark, following your device, with the fox's orange as the accent, bold
  Bricolage Grotesque headlines, Inter for text and JetBrains Mono for labels. Display settings
  offer Light, Dark, High contrast and Match my device.

Every address stays the same, and the sitemap lists the same pages as before. All the text comes
from Sammy's existing pages and project records.

## Verification

- `npm run test:worker` (17 checks) and `npm run test:built` (110 checks) pass, as does
  `wrangler deploy --dry-run`.
- The sitemap's URLs were compared with the live sitemap before release: the same 19 pages.
- The home, Projects, tool and About pages were checked through the Worker preview at phone, tablet
  and desktop widths, in light and dark, with no horizontal scrolling and no console errors. The
  project filters were checked: Streaming tools shows the two streaming tools, and Web work shows the
  case study and the three platforms.
- Two things were fixed along the way. On a phone the header's GitHub button wrapped onto a second
  row, so it is hidden there; GitHub is still in the hero and the footer. A long install button on
  tool pages wrapped onto two lines, so it was removed; the install section is still on each page.
