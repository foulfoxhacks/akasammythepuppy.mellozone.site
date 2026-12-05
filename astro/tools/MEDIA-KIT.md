# Active media kit operations

`/media-kit/` is static, indexable HTML with a dated build-time fallback from
`public/assets/data/media-kit.json`. While visible it checks the fixed
`/api/social-poller/media-kit` relay every five minutes; this is not continuous
real-time access to every platform. The site Worker collects the aggregates itself
(`worker/src/social-metrics.js`, the `social-metrics` job on the site clock, every other hour)
and keeps the full snapshot in the FEEDS KV namespace; Twitch and X public counters are added
when the relay is read (`worker/src/public-counters.js`). Once a day the durable part is committed
to `public/assets/data/media-kit.json` with its `polledAt`. YouTube totals and third-party X
counts stay out of Git. `update-social-feed.yml` is only a slow daily fallback, off while GitHub
Actions billing is blocked. Upstream caches can introduce delays.

Each totals run also stores the freshly read numbers of that durable part in D1 (`social_daily`,
migration 0008, `worker/src/social-history.js`): one reading per platform, number and day, kept
400 days, for the console's Audience charts. Live viewer counts and sample likes are not kept.

## Connections

| Platform | Data supported | Required configuration |
| --- | --- | --- |
| Bluesky | Followers, follows, posts | Public API, fixed approved handle |
| GitHub | Followers, follows, public repositories, complete public-repository star sum | Public API, fixed approved login; Actions passes its ephemeral `GITHUB_TOKEN` only to fixed GitHub requests |
| Instagram | Followers, following, posts, recent-post likes and average likes/comments; approved aggregate demographics | Meta Facebook Login for Business system-user grant; verified Instagram asset ID is carried from the Worker; Facebook Graph API mode is the default; demographics require the separate insights permission |
| TikTok | Followers, following, public video total, lifetime likes, sampled video averages | `user.info.profile` for username, `user.info.stats` for totals, `video.list` for samples; the app must have the scopes and the user must reauthorize them. Refresh alone cannot expand an existing grant. |
| Twitch | Snapshot live viewers; optional follower total | Existing app client ID/secret; optional **user** `TWITCH_ACCESS_TOKEN` for followers |
| YouTube | Public subscribers (rounded/hidden as reported), videos, views | Optional restricted `YOUTUBE_API_KEY` with Data API enabled |
| X | Followers, following, posts | Enrolled creator's FxEmbed public counters, read by the site Worker when the relay is read; optional official adapter requires both `X_BEARER_TOKEN` and explicit `X_ENABLE_PAID_READS=true` spending authorization. Paid reads are not enabled. |

Store credentials in GitHub Actions secrets, never public JSON, source, URLs pasted
into issues, or a browser bundle. Do not purchase API plans automatically. User
tokens can expire; the page preserves original observation dates when access fails.
The metric collector reads encrypted TikTok/Instagram state **after** the existing
feed poller refreshes it. It never rotates those tokens itself. Its normal run command
is `node astro/tools/poll-media-kit.mjs` from repository root.

Facebook, secondary TikTok, Reddit and gaming/listener profiles still need their
own supported authorization/integration; primary TikTok authorization cannot access
the secondary account. Kick's read-only channel connector supplies concurrent
viewers, not follower totals. Facebook is a personal profile, not a Page. Spotify
is a listener profile, not an artist account.

TikTok Sandbox changes must be applied and the intended account added as a target
user. Login Kit must then request a new grant for `user.info.basic`,
`user.info.profile`, `user.info.stats` and `video.list` with an exactly registered
HTTPS redirect URI. Adding app scopes does not change an existing token's scopes.
Do not replace the working production credentials/token state with sandbox
credentials before a separately tested grant exists. Sandbox setup is not
production approval for a public multi-creator application.

### Operator-assisted TikTok reconnection

The Stratus main origin is `https://stratussocial.mellozone.site`. Login Kit must
retain the exact registered callback
`https://stratus-social.kc3wca.workers.dev/auth/tiktok/callback` (no trailing slash).
Apply all four sandbox scopes and add the intended account as a sandbox target.

From the repository root, run `node astro/tools/connect-tiktok.mjs --publish`
in an interactive terminal with GitHub CLI authenticated to this repository.
Enter the sandbox client secret at the hidden prompt and open the printed
one-time consent link. Keep this process open for setup only. The callback stores
only ciphertext encrypted to an in-memory operator key for at most fifteen
minutes; a browser cookie and single-use state protect the response. No platform
access/refresh tokens or client secrets are stored in that callback database.

After checking the exact owner and all four account totals, the process saves
one atomic `TIKTOK_RECONNECT_BUNDLE` Actions secret and dispatches the existing
workflow. Its first step verifies/adopts the revision into the existing encrypted
token state. Repeated runs do not reuse the initial, potentially rotated refresh
token. Subsequent collection remains hourly on Actions, independent of the local
terminal. A successful callback page alone does not prove that token exchange or
publication succeeded; verify the workflow and the live media-kit data afterward.

The owner approved public aggregate age, gender and country demographics on
2026-09-07. The workflow enables `MEDIA_KIT_PUBLISH_DEMOGRAPHICS=true`: Instagram
Insights is queried only after the account identity is confirmed, using
`follower_demographics`, lifetime period, total_value, last_30_days timeframe,
and separate age/gender/country breakdowns. Appropriate insights permission is
still required; the existing basic token may not provide it. Only percentages
for recognized groups are published, never individual followers. Percentages
use the returned groups' denominator, may omit restricted/suppressed data and
show no more than ten countries. Missing permissions or privacy-threshold
responses preserve old observation dates, not invented percentages.

No individual follower records, revenue, private stream keys, reach, watch time,
or impression data is published. Other analytics require supported integrations,
documented metric windows/scopes, platform privacy thresholds and dedicated tests.

### Verified connection coverage

The authenticated collection at 2026-09-08T00:24:17.870Z returned all six configured
Instagram counters and all three demographic breakdowns, three TikTok video-sample
averages, the Twitch viewer snapshot, all three Bluesky counters and all four
GitHub counters. TikTok account totals were unavailable; YouTube and X credentials
were not configured. This is partial platform coverage, not a completed connection
to every listed profile. The public JSON and per-metric dates are the ongoing source
of truth; this paragraph records that release's verification only.

## Failure contract

`null` is unavailable, `0` is a real observation. Each metric has `sampledAt` and
`current`; never bump an old metric’s observation date after a failed refresh.
`generatedAt` is the collection time, **not** proof every metric refreshed. Only
successful counts less than six hours old contribute to the audience sum. This
sum excludes YouTube and double-counts people across platforms. YouTube raw totals
display separately and expire after thirty days; the Stratus public YouTube
surface remains disabled pending its redistribution review. Third-party counters
expire after ten minutes without a successful collection.
The overview distinguishes a displayed raw value from a comparison bar: YouTube
and stale values have no bar. TikTok sample views and Kick viewers are supplemental
measurements only. They never fill a missing follower field or affect audience sums.
Sample averages use up to 12 recent posts and lifetime counters, not a 30-day range.
Raw API bodies and error messages must never be published or logged.

Every collection updates the existing media-kit changelog entry in place. Release
changes and measured QA results also belong in `REGRESSION-LOG.md`.

## Primary API references

- [TikTok user fields and scopes](https://developers.tiktok.com/doc/tiktok-api-v2-get-user-info)
- [TikTok video counters](https://developers.tiktok.com/doc/tiktok-api-v2-video-object)
- [Instagram professional API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/)
- [Twitch channel followers](https://dev.twitch.tv/docs/api/reference/#get-channel-followers)
- [YouTube channel statistics](https://developers.google.com/youtube/v3/docs/channels)
- [Bluesky profile endpoint](https://docs.bsky.app/docs/api/app-bsky-actor-get-profile)
- [GitHub users](https://docs.github.com/en/rest/users/users)
- [X user lookup](https://docs.x.com/x-api/users/lookup/quickstart/user-lookup)
## Platform content samples

The site Worker collects these itself (`worker/src/social-metrics.js`, the `social-metrics` job on the site clock, every other hour), using `content-collectors.mjs` with the connections saved in the console and the YouTube key on the Keys page. It fetches at most 20 recent records per configured provider and keeps the allowlisted fields in the FEEDS KV namespace for a day. No raw API bodies, post samples or credentials enter Git. Failed sources remain unavailable or dated, never synthetic; a source that loses its access is withdrawn at once.

The creator relay `/api/social-poller/content/{platform}` is read-only and bound to the existing official account list. Expanded panels automatically request cached samples within 160px of the viewport, with a manual fallback. Refreshes run on a one-minute check, no more often than every five minutes while near the viewport, open and visible. No visitor triggers collection. Sorting is sample-relative; observed gains require two compatible snapshots, not an extrapolated trend. The all-records mode includes missing dates/metrics; the 20-record limit reveals the entire collected sample. Counts of available fields describe coverage, never estimated values. Instagram uses likes/comments; TikTok adds views/shares; YouTube raw views/likes/comments only; X/Bluesky expose available interactions; GitHub stars/forks are separate; Kick covers the current broadcast only. Reddit net score is not likes. Facebook is a personal profile; Page endpoints are not used.

Run `npm run check:media-kit` after deployment. It compares every core/report field and all collected posts/raw metrics to the rendered media kit, verifies missing-connection states, demographics, responsive widths and console, and fails on unmapped ingested metrics. `npm run check:media-kit -- http://127.0.0.1:4321` checks the local static preview using the same live read-only relays. Evidence is saved only under ignored `.astro/regression/media-kit-coverage/` and contains status/coverage rather than post bodies.

Kick uses Actions secrets `KICK_CLIENT_ID` and `KICK_CLIENT_SECRET` for read-only app-token channel requests, or an explicitly supplied `KICK_ACCESS_TOKEN`. Stream URLs/keys and paid-subscriber fields are excluded. Reddit OAuth collection is inactive until an approved `REDDIT_ACCESS_TOKEN` exists. A Bare Devvit project runs inside Reddit; it would need a separately approved external-domain bridge and data-use review, not reuse of its bootstrap token as OAuth. Do not request moderation, content writing or stream-key access for this analytics work.
