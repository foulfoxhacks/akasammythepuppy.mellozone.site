# Growth plan: traffic that turns into follows, Discord joins and work enquiries

Status: proposal, 2026-12-26. Nothing here that adds or changes public wording is built until
Sammy approves it (AGENTS.md rule 3). Items marked **built** are already live.

## Principles

- **One clear next step per page.** Each page leads to one main action (follow, join the Discord,
  watch, get in touch) and at most two others. The existing "where next" links
  (`src/lib/page-flow.ts`) already do this; the plan sharpens what each page asks for.
- **Urgency only from real facts.** The FTC's 2022 report on dark patterns names fake countdowns,
  false scarcity and invented activity counts as deceptive. Every urgency signal here comes from
  data the site already reads: whether Sammy is live, when the next scheduled stream starts, and
  how many people are in the Discord right now.
- **Warm visitors first.** People who reach the site already know Sammy from a video. They follow
  and join more readily than cold audiences, so the site's job is to give them the next step at
  the moment they're interested.

## What's built

- **Live badge** (built): when Sammy is live on Twitch or TikTok, the site says so, from the
  platforms' own signals (`worker/src/live-status.js`).
- **Video archive** (built 2026-12-26): every video has a watch page with "Watch, like and follow"
  links to the platforms, and the video sitemap brings search traffic to those pages.
- **Autopost** (built 2026-12-26): four posts a day at 9, 12, 3 and 6, with figures per post, to
  keep Bluesky, X and TikTok active between streams.
- **Platform links** (built 2026-12-26): one place to change an invite or handle, so no page keeps
  a dead link.

## Proposals (need approval)

1. **Next stream countdown.** On the home, Live, Schedule and Community pages: "Next TikTok LIVE in
   2 days, 4 hours: Wednesday at 9 PM Eastern", from the schedule the site already publishes.
   During a stream it turns into the live badge. Real, and it gives a reason to come back.
   *Needs: Sammy's wording.*
2. **Discord members and who's online.** Discord's public invite endpoint returns the server's
   member count and how many are online now, without a key. Show "N members · M online now" next
   to every Discord button, refreshed every few minutes and hidden if Discord doesn't answer.
   It's honest social proof: a busy server is a reason to join now. *Needs: Sammy's OK to show the
   figures.*
3. **One "join the pack" block.** One shared component across Community, Connect, Live and every
   watch page: the Discord counts, the next stream, and the follow buttons for the platform the
   visitor came from (from the referrer, when it is shown). *Needs: wording.*
4. **Watch pages lead to the next video.** After the player: "More like this", with the newer and
   older videos (already there) plus up to three with the same hashtags, so a search visitor
   watches more than one. No new wording.
5. **Work enquiries.** On Work and Projects, a single "Work with me" panel with what Sammy builds,
   the Mello Zone and developer-site links, and the contact form. Availability ("taking projects in
   January") only when Sammy sets it in the console. *Needs: Sammy's wording and availability.*
6. **Autopost rhythm.** Of the four daily posts: one community question (replies lift reach on
   Bluesky and X), one relatable or identity post, one VRChat post, and one call to action that
   alternates between the Discord, the next stream and the site's video pages. The draft week of
   January 4 follows this pattern.
7. **Measure it.** The console's Autopost page shows likes, reposts, replies and quotes per Bluesky
   post. Once `CF_ANALYTICS_TOKEN` is saved, the Analytics page adds visits by page and by
   referrer, which shows which posts send people to the site.

## Hashtags

Your first week used `furry`, `VRChat`, `FurrySky`, `TikTokLive`, `pup`, `furryfandom`,
`VRChatFurry` and `SmallCreator`. Bluesky's furry feeds mostly key off art and fursuit tags
(`furryart`, `fursuit`, `commsopen`), which don't fit text posts, so the draft keeps two tags
per post from that list, plus `webdev` on development posts. No published 2026 study ranks furry
tags, so the Autopost figures are the test: after two weeks, keep the tags whose posts do best.

## Posting times

Buffer's analysis of 3 million Bluesky posts finds weekday evenings strongest (6 to 9 PM).
SocialPilot's finds weekday mornings strongest. Sprout Social's 2026 X data favours noon to 6 PM
from Tuesday to Thursday. 9 AM, noon, 3 PM and 6 PM covers all three, and the times can be changed
in the console once your own figures show a pattern.

## Sources

- FTC, *Bringing Dark Patterns to Light* (staff report, September 2022):
  https://www.ftc.gov/system/files/ftc_gov/pdf/P214800%20Dark%20Patterns%20Report%209.14.2022%20-%20FINAL.pdf
- Discord, *Growing your server with social media*: https://discord.com/community/growing-your-server-with-social-media
- Buffer, *The best time to post on Bluesky in 2026*: https://buffer.com/resources/best-time-to-post-on-bluesky/
- SocialPilot, *The best time to post on Bluesky in 2026*: https://www.socialpilot.co/insights/best-time-to-post-on-bluesky
- Sprout Social, *Best times to post on X in 2026*: https://sproutsocial.com/insights/best-times-to-post-on-Twitter/
- Google, *Video indexing report* (the video must be the page's main content): https://support.google.com/webmasters/answer/9495631
