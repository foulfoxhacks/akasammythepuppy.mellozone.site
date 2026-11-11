# The Foxxo Den

Sammy's retro site, live at **https://retro.akasammythepuppy.me/**. It is plain HTML, CSS and JavaScript with no build step, so `site/` is served exactly as it sits here. The only things it reaches out for are the two live side boxes, the Cloudflare Web Analytics beacon, and (once its Google publisher ID is set up) one Google AdSense slot on `/arcade`.

| | |
| --- | --- |
| Worker | `akasammythepuppy-retro-static`: static assets, plus `worker/` for `/api/*` only |
| Database | D1 `retro-den`, schema in `migrations/` |
| Served folder | `site/` |
| Art generator | `tools/` (not deployed) |

## Run it locally

```powershell
cd retro-static
npm ci
npm run check     # every reference resolves, nothing loads from another host
npm run preview   # http://localhost:8789, with the real asset handling and headers
```

## Deploy

Every push to `main` that changes `retro-static/` deploys: the Worker is connected to this repository with Workers Builds (root directory `/retro-static`, build `npm run check`, deploy `npx wrangler deploy`, watching `retro-static/*`). The `name` in `wrangler.jsonc` must stay that Worker's name.

For a manual deploy:

```powershell
cd retro-static
npm run deploy
```

If that stops with `fetch failed`, Node is probably trying a flaky IPv6 route to Cloudflare. Prefer IPv4 for that terminal and run it again:

```powershell
$env:NODE_OPTIONS = "--dns-result-order=ipv4first"
```

## Edit it

| To change | Edit |
| --- | --- |
| Page text | `site/home.html`, `about.html`, `ref.html`, `zone.html`, and so on |
| What's New log | `site/home.html`, the `.log` block |
| Gallery photos | `site/gallery.html` (copy one `<button>` block per photo) |
| Colors for the whole site | the `:root` block at the top of `site/css/base.css` |
| Away messages, moods, assistant tips | the `EDIT ME` block at the top of `site/js/den.js` |
| To-do list, buddy list, ticker text | `site/index.html` |
| Music | the `TUNES` list at the top of `site/js/amp.js` |

To add a page: copy any page, add a link to the `#nav` block in `index.html`, and add its name to `PAGES` in `js/den.js`.

## Search

Each page is a real page at its own clean URL (`/about`, `/gallery`, and so on) with its own title, description, canonical, social tags and structured data. Opened directly, a page shows a small nav and an "Enter the full Den" button; inside the shell that nav is hidden.

When you add a page, give it the same head tags and add it to `site/sitemap.xml`. `npm run check` fails if a page is missing any of these. `/secret` and the 404 stay out of search, and `/home` points its canonical at `/`.

## Backend: hit counter and Foxxo Fetch boards

`worker/worker.js` answers `/api/hit`, `/api/runs` and `/api/scores`. Every other path is served straight from `site/` by the assets layer, so the site still works if the API is down; `site/js/community.js` shows a calm fallback instead.

- The game's scoring rules are mirrored in `worker/rules.js`, which rejects scores impossible for the time played. `npm run test:worker` fails if they drift from `site/js/fetch.js`.
- Nothing stored identifies a visitor: only three chosen initials, scores, dates and one running total. The rate limit uses a hash of the connecting address and keeps nothing.
- **Schema changes:** add a new numbered file to `migrations/`, then run `npx wrangler d1 migrations apply retro-den --remote` **before** pushing. Workers Builds deploys the code but never runs migrations.

## Live side boxes

`site/js/live.js` runs the two live boxes. Discord comes from Lanyard, and Spotify comes from the poller at `https://foulfoxhacks.dev/api/spotify/recent`, which allows this hostname by name (`RETRO_SITE_ORIGIN` in `dev/worker/src/spotify.js`). If the site ever moves hostnames, change that too. Either box falls back to a plain message if its source is down.

## Visit counts, the ad slot and the tip jar

These are the only outside scripts AGENTS.md rule 21 allows, and `npm run check` holds them to it. The beacon and the tip jar are live. The AdSense slot is allowed but not added yet: it waits for Sammy's publisher ID and ad unit.

| | Where | Value to change |
| --- | --- | --- |
| Cloudflare Web Analytics | the last `<script>` before `</body>` on every `site/*.html` page | the `token` in `data-cf-beacon`, from Cloudflare dashboard > Web Analytics |
| Google AdSense (when added) | `site/arcade.html` only: the loader in `<head>` and the `<ins class="adsbygoogle">` slot; `site/js/ads.js` fills it | the `ca-pub-` publisher ID (in both places) and `data-ad-slot`, the ad unit from AdSense > Ads > By ad unit |
| Tip jar | the `TIP JAR` button on `site/arcade.html` and `site/links.html` | its `href` |

- Once the slot is in, `/arcade` gets its own policy block in `site/_headers` that adds Google's ad, consent and ad-quality domains. Every other page keeps the site-wide policy, which adds only the beacon. Google doesn't publish a host list for its ad code, so if ads stop filling, the browser console names the blocked host: add it to the `/arcade` block and to `GOOGLE_AD_SOURCES` in `tools/check-site.mjs`.
- Keep AdSense Auto ads off for this site, so the one slot stays the only ad. EEA, UK and Swiss visitors get Google's consent message, switched on in AdSense > Privacy & messaging.
- `ads.txt` and `app-ads.txt` for the Google publisher ID go on the root domain, in `astro/public/`, in the same change as the slot.
- `npm run check` fails while any `PLACEHOLDER` value is left in a page, when ad markup is incomplete, and when `_headers` widens the policy for a page without an ad, so a missing ID never deploys.
- The Y2K9 web beta under `site/arcade/y2k9-beta/` is generated by the game repository's `tools/publish-beta.mjs`, which adds the beacon to it.
- What visitors are told about all of this is on `/y2k9-privacy`, in the section `#den`.

## Tools people can use

- `/maker` builds 88x31 buttons and 150x20 blinkies in the browser and exports GIF and PNG through `site/js/gif.js`.
- `/adopt` customizes a pixel foxxo and exports a GIF, a certificate and a snippet. `/embed/pet` is the live widget other sites can frame, which is why `site/_headers` has its own `/embed/*` block.
- The guestbook lives on the main site at https://akasammythepuppy.me/guestbook/, so there is one moderation queue. This site only links to it.

## Rules the site depends on

- `site/_headers` sets the Content Security Policy. Scripts must stay in external files, `frame-src` must stay `'self'` because the shell shows every page in an iframe (only `/arcade` adds Google's ad frames), and `connect-src` lists the only hosts `live.js` and the Web Analytics beacon may reach.
- `html_handling` must stay `auto-trailing-slash`. `js/page.js` reads the page name from the last path segment, which is empty with a trailing slash.
- The 404 page must stay `404.html`, the name `not_found_handling` looks for.
- Never send a page into the shell with a JavaScript redirect. Search engines would drop it from their index.

## Good to know

- Pet stats, high scores, boop counts and the visit counter are saved in each visitor's own browser. Nothing is shared between visitors, and the counter only counts that visitor's own visits.
- Sound only starts after a click, because browsers block autoplay. All the music is synthesized live, so there are no audio files.
- The WIGGLE switch stops every animation. Visitors whose system asks for reduced motion start with it off.
- Falling objects change with the season: leaves, snow, flowers, then stars.

## Secrets

Type `awoo`. Click the UFO. Try to close the fake browser. Enter the Konami code. Type `secret` in the address bar. Find the faint paw print in the footer.

## Redrawing the art

Everything in `site/img` is generated by the Python scripts in `tools/`, which need Pillow. The colors for Sammy and Mello are at the top of `tools/sprites.py`.

```powershell
python tools/make_assets.py path\to\folder-of-source-screenshots
```

The screenshot folder is only needed to rebuild the gallery photos. Without it, that step is skipped.

## Credits

Fonts: Press Start 2P, VT323 and Silkscreen, all under the SIL Open Font License (licenses are in `site/fonts`).
