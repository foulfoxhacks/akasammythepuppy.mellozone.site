---
title: "Every video gets its own page and video sitemap entry"
summary: "The social archive now keeps every YouTube, TikTok and Instagram video, each on its own page, and the video sitemap lists them for search."
date: 2026-12-26
slug: video-archive
keywords:
  - video sitemap
  - social archive
  - YouTube
  - TikTok
  - Instagram
---

The social archive linked out to the platforms, but kept only the 16 latest posts, and the video sitemap was empty. Google couldn't show any of Sammy's videos under this site, and each video disappeared from the site once the feed moved on.

**One page per video.** `/social/videos/<name>/` shows the video, Sammy's caption with its hashtags, the date, and a link to every platform it was posted on. When the same clip went up on YouTube and TikTok with the same caption, it gets one page that lists both, so the site doesn't have near-duplicate pages. Each page ends with the way to more videos, the Connect page and the community.

**Players load only on request.** A page shows a still image from this site until the visitor presses play. Only then does it load the platform's own player (YouTube's no-cookie player, TikTok's or Instagram's). Only these pages may frame those players, and the privacy policy says so.

**The archive.** `src/data/video-archive.json` was rebuilt from all 182 versions of the feed in the repository's history: 75 videos since August, with 66 thumbnails recovered from the commits where they first appeared. The site clock's feed refresh now adds each new video and its thumbnail, within the same three-image budget per run. The build turns thumbnails into WebP. Nothing is removed when a post leaves the feed; only a post on the console's hide list is removed.

**Search.** `/video-sitemap.xml` lists every video that has a thumbnail and a player: the watch page, the thumbnail, the player address, the title and description from Sammy's caption, the date and the hashtags. A live stream entry, when there is one, is kept. The watch pages are in the main sitemap, indexable, and carry a VideoObject. The Social page opens with a grid of all the videos.

Checked with the delivery tests (280), the site Worker's tests (499), the built-site tests (4030), the release audit (248 canonical pages) and a browser check at 390 and 1440 px: no overflow, no console errors, and the player loads on play.

**Follow-up, same day.** Nine videos had no thumbnail, because their posts left the feed before the archive existed, so they were missing from the video sitemap. Five have a YouTube copy, and the feed refresh now fills those from YouTube's own poster address, within the same image budget. The four that are on TikTok only stay out of the video sitemap until a thumbnail exists; their watch pages are unchanged. Checked with the video archive tests (9) and the site Worker's tests (499).
