# Mello Zone community blog feed

V10 keeps a locally cached Mello Zone article feed to `community.html`.

Visitors never call `mellozone.site/blog/feed.json` directly. GitHub Actions fetches the feed, normalizes a small article record, and writes:

```text
assets/data/mellozone-blog.json
```

The page then reads that local JSON file. This avoids browser CORS dependencies and keeps the last successful article set available if the upstream feed is temporarily unavailable.

## Sources

Primary:

```text
https://mellozone.site/blog/feed.json
```

Fallback:

```text
https://mellozone.site/blog/feed.xml
```

The poller accepts standard JSON Feed fields and falls back to a small dependency-free RSS parser.

## GitHub Actions

Workflow:

```text
.github/workflows/update-community-feed.yml
```

Schedule: every six hours at minute 43, plus manual `workflow_dispatch`.

No secrets are required.

Manual run:

```powershell
gh workflow run update-community-feed.yml `
  --repo "foulfoxhacks/akasammythepuppy.mellozone.site"
```

Watch the newest run:

```powershell
$repo = "foulfoxhacks/akasammythepuppy.mellozone.site"
$runId = gh run list --repo $repo --workflow update-community-feed.yml --limit 1 --json databaseId --jq '.[0].databaseId'
gh run watch $runId --repo $repo --exit-status
gh run view $runId --repo $repo --log
```

Expected output includes either:

```text
[community-feed] source: JSON Feed
[community-feed] wrote ... item(s) to assets/data/mellozone-blog.json
```

or, when the JSON endpoint cannot be used:

```text
[community-feed] JSON Feed failed: ...
[community-feed] source: RSS fallback
```

If neither source can be fetched and a previous cache exists, the poller preserves the existing cache instead of blanking the Community page.

## Images

The poller may cache a feed-provided article image into:

```text
assets/community-cache/
```

Only images served from `mellozone.site` or one of its subdomains are cached. External editorial images are intentionally not copied into this repository.

## Concurrency

The social feed and community feed workflows share the `sammy-content-feed-writes` concurrency group so two feed bots do not try to push `main` at the same moment.
