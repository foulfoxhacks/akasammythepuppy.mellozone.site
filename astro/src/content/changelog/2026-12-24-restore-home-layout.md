---
title: "The home page and inner pages are back to their December 18 layout"
searchTitle: "Home and inner pages restored to the December 18 layout"
summary: "The December 18–24 section shrinking is undone. The home feed no longer repeats a cross-posted video, and Watch me live points to TikTok LIVE."
date: 2026-12-24
slug: restore-home-layout
keywords:
  - layout restore
  - home page
  - TikTok LIVE
---

Sammy reported that the page reduction broke the site and asked for the unbroken version back. Between December 18 and 24, eight changes shrank the home page and the inner pages: a shorter opening scene, smaller headings, square phone photos, sections squeezed to fit one screen, copy folded behind a **Show more** button on tablets and phones, a single heading scale, and then fixes for the problems those caused (the overlapping About card, the split title, the clipped NOW label).

The stylesheets, the home page and the site script are now back to the version of December 18, 07:18 UTC (commit `e627f89`), the last one before the reduction. No other commit had changed those files in between, so nothing else is lost. The section text is shown in full again on every screen size, the phone crops of the scene photos are no longer used, and the sitewide spacing and page titles are back to their earlier sizes.

Three fixes from those days that were not part of the reduction stay:

- the phone header at 320–390px, where the name ran under the language and display buttons;
- the About page's NOW label and the phone language list (December 24);
- each page keeps its own primary image in its structured data, instead of mixing it with the share card (December 18).

The changelog index stays grouped by month.

## Home page

- **Watch me live** said "Twitch is the main place to catch it live," and its Go watch button opened Twitch. It now says TikTok LIVE is the main place, every Wednesday and Friday at 9 PM Eastern, and the button opens TikTok LIVE, as the Live and Schedule pages have said since this morning. The sentence is translated into all seven languages.
- **Latest Creator Content** showed the same video twice when it was posted to TikTok and YouTube with the same caption. Each card in the row is now a different post: a platform whose newest post repeats one already in the row shows its next newest. The build and the browser script pick the cards the same way, and the browser script no longer assumes Instagram is connected.
- `llms.txt`, `live.md` and `schedule.md`, the plain-text summaries for search and AI tools, called Twitch the primary livestream profile. They now name TikTok LIVE and its schedule, and keep Twitch and Kick as official channels.

Verification: `test:delivery` 266, `build`, `test:worker` 444, `test:built` 2983, the release audit (161 pages), `test:browser`, and `test:a11y` (responsive 0 failures of 486, text fit and themes on 239 routes, header fit 136) passed. Three checks failed along the way and were fixed: the Show more button's words were still listed as script text; at 320px one changelog title's long word ("PearConnect's") broke mid-word at the restored title size, so article titles are a little smaller on narrow phones; and the footer's room for the corner Ko-fi and Discord buttons had been reverted with the reduction and is back.

The feed's heading still names Instagram, which is not connected; YouTube fills the third card until it is. That wording is Sammy's and is unchanged.
