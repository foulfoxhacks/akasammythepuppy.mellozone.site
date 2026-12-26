# Autopost

The site's own clock sends a week of text posts to Bluesky, to X once its keys are saved, and to
TikTok as photo posts once the TikTok posting connection is made.
No GitHub Actions, no third-party scheduler: the `autopost` job in `worker/src/site-jobs.js` runs
every 5 minutes inside the creator Worker.

## The console page

**Engagement → Autopost** in the admin console (`/admin/autopost`) is the control panel:

- **Switches:** pause everything, switch a platform off or on, and set the daily posting times
  (9:00, 12:00, 15:00 and 18:00 New York time by default; between one and eight, 8 AM or later,
  45 minutes apart). They are saved in the Worker's FEEDS store and apply on the clock's next run,
  with no build. A platform switched off writes nothing to `autopost_log`, so switching it back on
  within 3 hours still sends the post.
- **Posting rules**, saved with the switches: posts a day an imported week must have (4 by
  default), days off (nothing is sent on those weekdays; their posts wait and are skipped as late
  once the late limit passes), how many hours late a missed post may still go out (3), how many
  sends one run of the clock may make (2), and the platforms a new post starts with (Bluesky).
- **Weeks:** each week's state (draft or approved), its posts and how many were sent. "Start the
  week of …" creates a draft for this week or next.
- **Import a week from JSON:** choose a week's file or paste it. It's checked like a committed
  week, must have the posts a day the rules ask for on each of its seven days, and every post must
  still be ahead. It comes in as a draft unless "Approve it on import" is ticked. "Replace it"
  overwrites an existing week, except an approved week that has already started. The panel shows
  the format with an example. A week's page shows the week as JSON, to edit elsewhere and import
  again.
- **Copy a week:** starts a new draft week from an earlier one (same days, times, platforms and
  text, every post switched on), to edit before approving.
- **A week's page** (`/admin/autopost/<Monday>`): every post by day, with its platforms, what was
  sent, a link to the sent post and its figures. Add a post, edit any field (day, time, words,
  hashtags, platforms), switch a post off, delete it, **Approve and send this week**, return it to
  draft, or **Move to posting times**, which lines each day's posts up with the posting times
  (a day with more posts than times is left alone).
- **Figures:** likes, reposts, replies and quotes for each sent Bluesky post, from Bluesky's
  public AppView, kept for 30 minutes. Bluesky shows no view counts. X's counters need a paid API
  plan, and TikTok keeps autoposted photos private until it audits the posting app, so neither is
  read yet.

Every change on a week's page is one commit of the week's file **and** the regenerated bundle,
made with your GitHub sign-in, so `npm run check:autopost` keeps passing. The week is checked
against the rules below before anything is committed.

## Drafts and approval

A week with `"status": "draft"` is checked like any other but never reaches the bundle, so nothing
in it is sent. "Approve and send this week" commits `"status": "approved"`. A post with
`"off": true` stays in its week but is never sent. A week with no `status` is approved, as the
first week was.

## Feeding it a week

1. Write `src/data/autopost/YYYY-MM-DD.json`, named for the **Monday** the week starts:

   ```json
   {
     "version": 1,
     "week": "2026-12-28",
     "timezone": "America/New_York",
     "lang": "en",
     "posts": [
       {
         "id": "mon-1228-morning",
         "at": "2026-12-28T09:30",
         "text": "good morning!! puppy is awake :3",
         "tags": ["furry", "FurrySky"],
         "platforms": ["bluesky", "x"]
       }
     ]
   }
   ```

   - `at` is New York wall-clock time; daylight saving is handled.
   - `tags` are written without `#` and are added after a blank line. Bluesky turns them into
     clickable tag facets. Keep hashtags out of `text`.
   - `platforms` defaults to `["bluesky"]`. Add `"tiktok"` to send the post as a TikTok photo
     card (see below).
   - `id` must be unique and must never be reused: it is how the clock knows a post was sent.
2. Run `npm run prebuild` (or `node tools/autopost-queue.mjs && node tools/autopost-cards.mjs`).
   It checks the week, writes `worker/src/generated/autopost-queue.js`, and draws a card in
   `public/autopost/<id>-<hash>.jpg` for each TikTok post, named for the post's words so an edited
   post gets a new card. Look at the cards, then commit all of it. A card that is missing (a post
   added or edited in the console) is drawn by the build before the site deploys;
   `check:autopost` only reports it.
3. The deploy that ships that commit starts sending. **Committing a week without `"status":
   "draft"` is the approval:** read the week before you push it, or commit it as a draft and
   approve it in the console.

`npm run check:autopost` enforces these rules (shared with the Worker in
`worker/src/autopost-rules.js`):

- 300 characters for Bluesky and 280 for X, counted with tags included, the way each platform
  counts.
- At most 4 tags, each well formed.
- No posts before 8 AM.
- Posts at least 45 minutes apart.
- At most 8 posts a day.
- No duplicate ids or texts, and every time inside the named week.

## What the clock does

- Sends each due (post, platform) **once**. It claims a row in the D1 table `autopost_log`
  (migration `0010`) before sending, so overlapping runs can't double-post.
- Sends at most 2 posts per run, so a backlog drains over a few runs instead of flooding.
- Skips any post more than 3 hours late (for example, the Worker was down or the week was pushed
  late) and logs it as `skipped`.
- Retries a failed send after 20 minutes, up to 3 attempts. The failure detail is a short reason,
  never a credential.
- Leaves a post that is stuck as `sending` (the Worker died mid-send) unsent rather than risk a
  double post. Check Bluesky and delete the row to resend it.
- Skips a platform until its keys are saved and says so on the System page ("Waiting for x keys").
- While nothing is due, signs in to Bluesky once a day without posting, and the System page shows
  "Bluesky sign-in ok" or "failed" with the date and the next post's time. A wrong or revoked app
  password shows up there before the first post fails. Only the result is kept (FEEDS key
  `autopost:bluesky-signin`), never the password.

## Keys

Admin console → **Keys → Autopost**:

- **Bluesky:** your handle and an **app password** (bsky.app → Settings → Privacy and security →
  App passwords). Never your account password.
- **X (optional):** API key and secret, plus an access token and secret from a developer app set to
  Read and Write. X sells API access as prepaid credits; until all four keys are saved and the account has
  credit, X is skipped. Third-party "X APIs" that post for you need your login cookies: not used.

## TikTok photo posts

TikTok has no text posts. A post that lists `tiktok` goes out as a one-photo post: its card
(the text, large, on a purple-pink gradient, with the handle at the foot) plus the full text and
hashtags as the caption. An existing card is never redrawn; editing the words gives the post a new card file (the old one stays until deleted).

Setup, once, in the [TikTok developer portal](https://developers.tiktok.com/):

1. Create a **separate app** for posting (keep the read app as it is). Add **Login Kit** and the
   **Content Posting API** with **Direct Post** on, and the scopes `user.info.basic` and
   `video.publish`. Sandbox mode is fine to start; add your account as a target user.
2. Redirect URI: `https://akasammythepuppy.me/admin/oauth/tiktokpost/callback`.
3. Under URL properties, verify the prefix `https://akasammythepuppy.me/autopost/`. TikTok only
   pulls photos from verified addresses.
4. Save the app's client key and secret on the Worker as `TIKTOK_POST_CLIENT_KEY` and
   `TIKTOK_POST_CLIENT_SECRET`, then connect **TikTok posting** on the console's Connections page.

**Until TikTok audits the app, every post it sends is private** ("only me"). The clock asks TikTok
which privacy levels the account may use and posts publicly only once TikTok offers that. The
sandbox is for proving the flow and recording the audit demo, not for reach.

## Stopping it

- Fastest: in the `FEEDS` KV namespace, set `autopost:paused` to `true`. Delete the key to resume.
- Or set the Worker variable `AUTOPOST_PAUSED=true`.
- To drop one post, delete it from the week's file and redeploy. Posts already sent are never
  touched.

## What it can't do

- **Facebook, personal profile:** Meta has had no API for posting to a personal profile since
  2018. Only a Facebook Page can be posted to automatically. Without a Page, Facebook stays manual.
- **Instagram, personal account:** Meta's API posts only to professional accounts. A **Creator**
  account counts: it is free, switched on in the app (Settings, Account type and tools), keeps the
  same profile, handle and followers, and is not a Business account. With it, the "Instagram API
  with Instagram Login" posts without a Facebook Page. Instagram takes photos, not text, so it
  would reuse the TikTok cards. Not built yet: it waits for Sammy's decision to switch.
- No tool that posts with an account's login or cookies is used for any platform.
- Threads, Mastodon and a Discord webhook could be added later.
