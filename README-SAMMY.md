# Sammy Creator Page V15

This build extends V6 with a real portfolio/content structure rather than generic project cards.

## V15 highlights

### LLM discovery, sitemap metadata, and shared layout polish

V15 aligns `llms.txt` with the current llms.txt v2 proposal: one H1, a short blockquote summary, curated H2 file lists, and standard Markdown links. Each indexable HTML page now has a clean `.md` companion plus `rel="alternate" type="text/markdown"` and `rel="describedby"` discovery links.

The XML sitemap now includes explicit `lastmod`, `changefreq`, and `priority` values for every canonical HTML page while retaining image entries. `lastmod` is kept as the meaningful freshness signal; `changefreq` and `priority` are included as protocol metadata for compatible consumers even though Google Search ignores them.

The footer is now one identical component across Home, About, Work, Community, Schedule, Connect, and the 404 page. V15 also smooths mobile anchor navigation, long-link wrapping, page rhythm, and Connect/Schedule small-screen behavior. Shared assets are fingerprinted as `site-v15.min.css` and `site-v15.js`.

### Connect refinement carried forward

The Connect page remains the shorter editorial directory introduced in V13: primary watch/post channels, an elsewhere directory, build/listen, Mello Zone, and contact/identity verification. The fox mark is a watermark rather than a separate hero card, and social/gaming identities use compact rails instead of repeated card-like blocks.


- Fully merges the former Story route into `about.html`; `story.html` is intentionally removed with no redirect or compatibility stub.
- About is now the single canonical personal/profile page and combines present-day identity with the full furry, VRChat, community, and creator journey.
- Story is removed from every navigation surface, footer, sitemap entry, and LLM route inventory.
- About uses an editorial memoir layout with large dates, typography breaks, photography, and line-based sections rather than repeated cards.
- Shared frontend assets are fingerprinted as `site-v15.min.css` and `site-v15.js`.

- Community page redesigned into a more editorial, photographic layout rather than repeated boxed cards.
- Community hero now uses an explicit VRChat group photograph so the lead image stays visibly present.
- Discord server widget is embedded as a live community window with the public member/voice-channel view.
- Platform presence, standards, future goals, and entry paths use line-based editorial layouts instead of repeated card grids.
- Mello Zone blog cache remains locally rendered and is restyled into a magazine-like feature + secondary story layout.

- Homepage Latest Content shows one TikTok, one Instagram, and one Bluesky item when available.
- Work page keeps the six-item mixed latest feed, then adds Streaming, community-night photos, Progressive Geek recommendation, VRChat avatar portfolio carousels, Development, Community Projects, and Music & Experiments.
- Ten VRChat avatar portfolio entries use the supplied screenshots/reference art and local optimized WebP assets.
- Development highlights SEO-INDEX VariScripts, Mello Zone, UnityCord Presence, TikCord Presence, and PearConnect Song Requests.
- Music uses a curated non-Short YouTube carousel rather than six heavy embedded players.
- Social feed generator retains the newest item from each source in addition to the mixed newest-six cache.
- GitHub Actions workflow is updated to Node 24-native checkout/setup actions.

# Sammy The Femboy Puppy: Big Picture rebuild

This package is a full static rebuild of HTML5 UP's **Big Picture** around the Sammy creator-site brief.

## What is implemented

- Cinematic one-page homepage with exactly **1 H1 + 6 H2 sections**.
- Existing crawl-friendly `.html` routes preserved: `about.html`, `work.html`, `community.html`, `schedule.html`, and `connect.html`.
- Self-canonical URLs, explicit robots meta, Open Graph, Twitter cards, `ProfilePage`/`Person` JSON-LD, breadcrumbs on secondary pages, `robots.txt`, and `sitemap.xml` with image entries plus lastmod/changefreq/priority metadata.
- Direct, crawlable HTML links to Mello Zone and key official creator/community destinations.
- Meaningful image `alt` and selected `title` attributes where the image is content. Decorative full-screen art intentionally uses `alt=""`.
- No meta keywords. Google does not use the keywords meta tag for ranking.
- No Google Fonts, Font Awesome, jQuery, Scrollex, Scrolly, Poptrox, browser.js, or breakpoints.js.
- One CSS file and one small native JavaScript file.
- Responsive WebP art, explicit width/height, eager high-priority hero, lazy below-the-fold images, reduced-motion support, accessible nav, focus states, skip link, and mobile navigation.
- `_headers` and `.htaccess.example` include optional `X-Robots-Tag` and security/cache headers.
- `lighthouserc.json` records performance targets.
- `tools/audit.py` checks HTML structure, Markdown companions, llms.txt v2 shape, sitemap metadata, internal targets, and exact footer consistency before deploy.

## Replace the temporary art

The current `assets/images/*-768.webp`, `*-1280.webp`, and `*-1920.webp` files are lightweight branded placeholder art so the finished layout can be previewed immediately. Replace each size with the real Sammy/Mello artwork while keeping filenames and aspect ratio if you want zero HTML changes.

Key sets:

- `sammy-hero-*` : homepage hero
- `sammy-about-*` : About Me section
- `sammy-live-*` : Watch Me Live
- `sammy-content-*` : creator/content section
- `mello-zone-community-*` : community section
- `sammy-projects-*` : development/projects
- `sammy-links-*` : optional connect art
- `social-card-v8.jpg` : 1200x630 social share card

For real artwork, preserve meaningful alt text on content images. Full-screen section backgrounds are presentation-only and should generally remain `alt=""` because the nearby HTML already contains the useful text.

## Link notes

The build includes the official links currently used in the site outline, including Mello Zone, its Discord/Telegram redirect subdomains, Twitch, Bluesky, X, VRChat group, and the creator hub. Add any additional platform link only after verifying the exact public URL.

## Static audit

Run from the site directory:

```bash
python3 tools/audit.py
```

The homepage audit should report **H1=1 and H2=6**.

## Local preview

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/`.

## Deployment headers

`_headers` works on hosts that support the Netlify/Cloudflare Pages style header file. If your server is Apache, review `.htaccess.example` and rename it only if your host supports those directives. The HTML robots meta remains the authoritative page-level fallback either way.

## License

The original Big Picture template is by HTML5 UP and is used under its CC BY 3.0 license. `LICENSE.txt` is preserved and the footer retains design attribution.

## V5 live-layout fix

V5 fingerprints the shared stylesheet and JavaScript as `site-v5.css` and `site-v5.js` and adds cache-busting query values in HTML. This was required because the V4 homepage HTML could be served alongside a stale cached `main.css`, which made the new creator-scene markup appear mostly unstyled while older inner pages still looked correct. CSS and JavaScript cache headers are now set to revalidate, while images retain a seven-day cache.

## V6 live social feed

The homepage `Latest Content` section and the top of `work.html` now share a six-item local feed generated from TikTok, Instagram, and Bluesky.

See `SOCIAL-FEED-SETUP.md` for the GitHub Actions secrets/variables and first-run steps.

The public site loads only `assets/data/social-feed.json` and locally cached previews. API credentials never ship to the browser.


## V8 identity + About update

- Uses the supplied orange/red fox artwork as the site-wide brand mark, favicon, app icon, and social card identity.
- Rebuilds `about.html` around Sammy's personal path from placement and discovering the furry fandom through community leadership experiments and the creation of Mello Zone.
- The former Story material is now merged into `about.html`; there is no separate Story route.

## V10 community expansion

- Rebuilds `community.html` around why Mello Zone exists, how Discord, VRChat, Telegram, and the public website fit together, and what kind of community experience Sammy is trying to build.
- Adds clearer public boundaries around 18+ SFW participation, consent, privacy, moderation, the Safety Center, and private reporting routes.
- Adds a locally cached Mello Zone blog section backed by JSON Feed with an RSS fallback.
- Adds `.github/workflows/update-community-feed.yml`, `tools/poll-mellozone-blog.mjs`, `assets/data/mellozone-blog.json`, and `assets/community-cache/`.
- The browser never calls the upstream blog feed directly. GitHub Actions refreshes the local cache every six hours.
- Social and community feed writers share one GitHub Actions concurrency group to reduce push collisions.

See `COMMUNITY-FEED-SETUP.md` for the feed architecture and manual run commands.

## V11 About + Story merge

- `about.html` is the only canonical biography/profile route.
- `story.html` is deleted and intentionally returns the normal site 404 when requested.
- No redirect, meta refresh, JavaScript redirect, or rewrite is included for the retired Story URL.
- The site-wide inner navigation is now Home, About, Work, Community, Schedule, Connect, and Join Discord.


## V12 schedule and identity update

- Rebuilt Schedule as an editorial broadcast/planning page around the public Google Calendar, certainty levels, recurring activity types, iCalendar subscription, Twitch, Kick, and Discord.
- Rebuilt Connect as the canonical first-party identity directory rather than a card-based Linktree substitute.
- Added Kick, secondary TikTok @alphapupsammy, Reddit, personal VRChat, Steam, and PlayStation.
- Updated X to @akasammythepuppy and removed Linktree, Beacons, and the legacy X handle from public site files.
- Expanded Person.sameAs and rel=me identity signals.

## V15 discovery and layout consistency

- `llms.txt` follows the current llms.txt v2 proposal and links to curated Markdown companions for each primary page.
- Added `index.md`, `about.md`, `work.md`, `community.md`, `schedule.md`, and `connect.md`.
- Primary HTML pages advertise both the Markdown alternate and `/llms.txt`.
- Sitemap entries now carry `lastmod`, `changefreq`, and `priority`; Google uses accurate `lastmod` but ignores the other two fields.
- Unified the footer markup and responsive layout across every HTML page.
- Updated optional host cache policies for fingerprinted CSS/JS and static images. Hosts such as GitHub Pages may not consume `_headers`, so cache behavior must still be verified at the serving layer.
