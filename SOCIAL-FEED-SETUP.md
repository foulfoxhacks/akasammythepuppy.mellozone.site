# Sammy Social Feed Setup

The site now contains a free, repository-native social poller for **TikTok + Instagram + Bluesky**.

## What it does

Every hour, `.github/workflows/update-social-feed.yml` runs `tools/poll-social-feed.mjs`.

The poller:

1. Reads recent public TikTok videos through TikTok's official Display API when configured.
2. Reads recent Instagram media through the official Instagram API when configured.
3. Reads recent Bluesky posts through the public `app.bsky.feed.getAuthorFeed` endpoint with no Bluesky secret required.
4. Merges all available items by publication time.
5. Keeps the newest six.
6. Downloads their preview images into `assets/social-cache/` so the public site does not depend on expiring social-media CDN URLs.
7. Writes `assets/data/social-feed.json`.
8. Commits only the generated feed/cache files when they changed.

If TikTok or Instagram is not configured yet, that source is skipped without breaking the other feeds. If a configured source temporarily fails, the last cached items for that platform are preserved.

## GitHub Actions permission

In GitHub:

1. Open **Settings → Actions → General**.
2. Under **Workflow permissions**, allow **Read and write permissions**.
3. Save.

The workflow itself requests only `contents: write` so it can commit the local feed cache.

## Repository variables

Go to **Settings → Secrets and variables → Actions → Variables** and add:

- `BLUESKY_HANDLE` = `akasammythepuppy.mellozone.site`
- `TIKTOK_USERNAME` = `akasammythepuppy`
- `INSTAGRAM_API_VERSION` = `v25.0`

The code also has those creator handles as defaults, so only the API-version variable may need changing later when Meta advances versions.

## Bluesky

Bluesky needs no credential for public author-feed reads. The poller uses:

`https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed`

It requests `posts_no_replies`, excludes repost entries, and builds canonical `bsky.app` post URLs.

## TikTok

TikTok requires your own developer app and creator authorization.

Your TikTok app needs:

- Login Kit
- Display API
- `user.info.basic`
- `video.list`

Add these **GitHub Actions secrets**:

- `TIKTOK_CLIENT_KEY`
- `TIKTOK_CLIENT_SECRET`
- `TIKTOK_REFRESH_TOKEN`

`TIKTOK_ACCESS_TOKEN` is optional. The poller prefers refreshing from the refresh token because TikTok access tokens expire quickly.

TikTok can rotate the refresh token. V6 can persist the newest token in an encrypted repository state file when `SOCIAL_FEED_STATE_KEY` is configured.

## Instagram

The official Instagram API requires an Instagram **Professional** account (Creator or Business).

For the Instagram Login route, the app needs at least:

- `instagram_business_basic`

Add these **GitHub Actions secrets**:

- `INSTAGRAM_ACCESS_TOKEN`
- `INSTAGRAM_USER_ID` (optional; if omitted the poller uses `me`)

Use a long-lived Instagram User access token. When encrypted state is enabled, the poller stores the current token and attempts a refresh after roughly 30 days so it does not quietly age out.

## Encrypted token state

This is strongly recommended for TikTok because refresh tokens may rotate.

Generate a random 32-byte key locally:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the 64-character output and create this GitHub Actions secret:

- `SOCIAL_FEED_STATE_KEY`

The workflow never commits the key or plaintext tokens. It stores token state in `assets/data/social-token-state.enc.json`, encrypted with AES-256-GCM. A public repository can expose that encrypted blob without exposing the token unless the secret key is also compromised.

## First run

After secrets are configured:

1. Open **Actions** in GitHub.
2. Select **Update social feed**.
3. Choose **Run workflow**.
4. Wait for the job to finish.
5. Confirm that `assets/data/social-feed.json` contains items.

The workflow then runs at minute 17 of each hour.

## Public page behavior

Both the homepage **Latest Content** section and `work.html` load the same local JSON cache. The browser does not contact TikTok, Instagram, or Bluesky directly.

If the cache is empty or unavailable, crawlable direct links to all three platforms remain visible.

## Files involved

- `.github/workflows/update-social-feed.yml`
- `tools/poll-social-feed.mjs`
- `assets/data/social-feed.json`
- `assets/data/social-token-state.enc.json` (created after token state is persisted)
- `assets/social-cache/`
- `assets/js/site-v6.js`
- `assets/css/site-v6.css`
