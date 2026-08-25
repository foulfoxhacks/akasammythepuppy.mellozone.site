# V17 search/discovery automation setup

## 1. Deploy the Cloudflare edge Worker

Run `SETUP-V17-EDGE.ps1`. It prompts for the Meta CAPI token securely and deploys the Worker route in front of the GitHub Pages origin.

## 2. Search Console watchdog and livestream Indexing API

Create a Google Cloud service account with the required APIs enabled. Add its email to the relevant Search Console property. Store the complete service-account JSON as the GitHub Actions secret:

`GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON`

Optionally set repository variable `GSC_SITE_URL` to the exact Search Console property string. For a URL-prefix property use `https://akasammythepuppy.mellozone.site/`; for a domain property use the exact `sc-domain:` value shown in Search Console.

## 3. Automated Twitch live detection

Create a Twitch developer application and add these GitHub Actions secrets:

- `TWITCH_CLIENT_ID`
- `TWITCH_CLIENT_SECRET`

The `update-live-status.yml` workflow checks Twitch every ten minutes. It only writes the repository when live status changes. When Google service-account credentials are available, live/offline transitions also notify the Google Indexing API for `/live/`.

## 4. IndexNow

No new secret is required. The existing IndexNow key file is public by design. `indexnow.yml` submits changed canonical URLs after pushes to `main`.
