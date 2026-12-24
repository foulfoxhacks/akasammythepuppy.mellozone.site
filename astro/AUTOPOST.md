# Autopost

The site's own clock sends a week of text posts to Bluesky (and to X, once its keys are saved).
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
   - `platforms` defaults to `["bluesky"]`.
   - `id` must be unique and must never be reused: it is how the clock knows a post was sent.
2. Run `npm run prebuild` (or `node tools/autopost-queue.mjs`). It checks the week and writes
   `worker/src/generated/autopost-queue.js`. Commit both files.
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

## Keys

Admin console → **Keys → Autopost**:

- **Bluesky:** your handle and an **app password** (bsky.app → Settings → Privacy and security →
  App passwords). Never your account password.
- **X (optional):** API key and secret, plus an access token and secret from a developer app set to
  Read and Write. Posting needs an X API plan that allows it; until all four keys are saved, X is
  skipped.

## Stopping it

- Fastest: in the `FEEDS` KV namespace, set `autopost:paused` to `true`. Delete the key to resume.
- Or set the Worker variable `AUTOPOST_PAUSED=true`.
- To drop one post, delete it from the week's file and redeploy. Posts already sent are never
  touched.

## What it can't do

TikTok and Instagram have no API for text posts, so they stay manual. Threads could be added
later through Meta's Threads API, which needs an approved Meta app.
