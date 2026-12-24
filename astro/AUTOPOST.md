# Autopost

The site's own clock sends a week of text posts to Bluesky, to X once its keys are saved, and to
TikTok as photo posts once the TikTok posting connection is made.
No GitHub Actions, no third-party scheduler: the `autopost` job in `worker/src/site-jobs.js` runs
every 5 minutes inside the creator Worker.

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
   `public/autopost/<id>.jpg` for each TikTok post. Look at the cards, then commit all of it.
3. The deploy that ships that commit starts sending. **Committing is the approval:** read the week
   before you push it.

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
hashtags as the caption. An existing card is never redrawn; delete it to redraw it.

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
