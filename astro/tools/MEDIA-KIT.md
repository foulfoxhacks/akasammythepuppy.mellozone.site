# Active media kit operations

`/media-kit/` is static, indexable HTML with a dated build-time fallback from
`public/assets/data/media-kit.json`. While visible it checks the fixed
`/api/social-poller/media-kit` relay every five minutes; this is not continuous
real-time access to every platform. The hourly `update-social-feed.yml` workflow
collects, validates and publishes aggregates. YouTube totals use only the ignored
`.astro/media-kit-live.json` publisher payload, not immutable Git snapshots.
GitHub scheduling and upstream caches can introduce delays.

## Connections

| Platform | Data supported | Required configuration |
| --- | --- | --- |
| Bluesky | Followers, follows, posts | Public API, fixed approved handle |
| GitHub | Followers, follows, public repositories, complete public-repository star sum | Public API, fixed approved login |
| Instagram | Followers, following, posts, recent-post likes and average likes/comments; approved aggregate demographics | Existing professional-account token; username must match; insights require appropriate permission; optional `INSTAGRAM_USER_ID`, `INSTAGRAM_API_VERSION`, `INSTAGRAM_AUTH_MODE=facebook` |
| TikTok | Followers, following, public video total, lifetime likes, sampled video averages | `user.info.profile` for username, `user.info.stats` for totals, `video.list` for samples; the app must have the scopes and the user must reauthorize them. Refresh alone cannot expand an existing grant. |
| Twitch | Snapshot live viewers; optional follower total | Existing app client ID/secret; optional **user** `TWITCH_ACCESS_TOKEN` for followers |
| YouTube | Public subscribers (rounded/hidden as reported), videos, views | Optional restricted `YOUTUBE_API_KEY` with Data API enabled |
| X | Followers, following, posts | Enrolled creator's scheduled FxEmbed public counters in Social Poller; optional official adapter requires both `X_BEARER_TOKEN` and explicit `X_ENABLE_PAID_READS=true` spending authorization. Paid reads are not enabled. |

Store credentials in GitHub Actions secrets, never public JSON, source, URLs pasted
into issues, or a browser bundle. Do not purchase API plans automatically. User
tokens can expire; the page preserves original observation dates when access fails.
The metric collector reads encrypted TikTok/Instagram state **after** the existing
feed poller refreshes it. It never rotates those tokens itself. Its normal run command
is `node astro/tools/poll-media-kit.mjs` from repository root.

Facebook, secondary TikTok, Kick, LinkedIn, Reddit and gaming/listener profiles are
explicit directory entries, not working analytics connectors. They need their own
supported authorization/integration; primary TikTok authorization cannot access the
secondary account. Spotify is a listener profile, not an artist account.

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
