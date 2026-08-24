Big Picture by HTML5 UP
html5up.net | @ajlkn
Free for personal and commercial use under the CCA 3.0 license (html5up.net/license)


This is Big Picture, a simple, single page responsive site template by HTML5 UP.

So I've been on a single page kick as of late, partly because I'm lazy, but
mostly because they kick ass for experimentation. In this case, Big Picture
makes heavy use of my (tentatively named and soon to be released) "scrollgress"
and "scrollwatch" jQuery plugins to pull off some interesting effects as you
scroll around the page. In addition to said interesting effects, Big Picture
also includes a nice lightbox-style gallery, styling for basic page elements,
and thoroughly commented code for your editing pleasure (with instructions!
-- see below).

Many thanks to my good friends Felicia Simion (ineedchemicalx.deviantart.com)
and Michael Domaradzki (md.photomerchant.net) for allowing me to use their amazing
photos in Big Picture's demo*.

(* = Not included! Only meant for use with my own on-site demo, so please do NOT
download and/or use any of Felicia's or Michael's work without their explicit
permission!)

AJ
aj@lkn.io | @ajlkn

PS: Not sure how to get that contact form working? Give formspree.io a try (it's awesome).


Instructions:

	Overview:

		Being a single pager, Big Picture should be way simpler to work with than
		some of the heavier stuff I've released in the past. In fact, aside from
		a main page <header> and <footer>, it's pretty much just a stack of "main"
		<section> elements that follow the same basic pattern:

			<section id="foobar" class="main">
				<div class="content container">
					<header>
						<h2>Foobar</h2>
					</header>
					...
				</div>
			</section>

		The section can then be assigned a style class to determine its basic
		look (and, in some cases, its behavior):

			style1
				Centered content with an oversized <h2>. Works best when
				paired with a background image or color.

			style2 left
				Content in a box, anchored to the left side of the window. Works
				best when paired with a background image or color. If you have
				"useSectionTransitions" turned on in your settings, the box will
				slide into view from the left.

			style2 right
				Content in a box, anchored to the right side of the window. Works
				best when paired with a background image or color. If you have
				"useSectionTransitions" turned on in your settings, the box will
				slide into view from the right.

			style3 primary
				Used for generic content. Set against the primary background
				color (default is white).

			style3 secondary
				Used for generic content. Set against the secondary background
				color (default is a light gray).

		Oh, and there are a few (well, two) optional modifier classes you can
		tack on for additional effects:

			dark
				Flips the content's color scheme so it shows up better
				against darker background images and colors.

			fullscreen
				Makes the section fill the entire window (only if "useFullScreen"
				is enabled in your settings).


	Lightbox Gallery:

 		The actual gallery function is powered by my Poptrox plugin. For info on
 		how that works, go here: github.com/ajlkn/jquery.poptrox

		Each image (the '...' bit in the above examples) should look like this:

			<article class="from-(direction)">
				<a href="path/to/fullsize.jpg" class="image fit">
					<img src="path/to/thumbnail.jpg" title="This is the image caption." alt="" />
				</a>
			</article>

		The "from-(direction)" class indicates the direction from which the image should
		slide into view, and can be any of the following:

			from-left
			from-right
			from-bottom
			from-left

		You can also just remove the "from-(direction)" class if you don't want that particular
		image to slide into view (in which case it'll simply fade in).


	Contact Form:

		To get this working, place a script on your server to receive the form data, then
		point the "action" attribute to it (eg. action="http://mydomain.tld/mail.php").
		More on how it all works here: 1stwebdesigner.com/tutorials/custom-php-contact-forms


    Icons:

     	Powered by Font Awesome. Go here for a full listing of all the icons you can use:
     	fontawesome.io


	Other Stuff:

		- If you don't like the way images are tinted, either change "images/overlay.png"
		  to something else, or remove all references to it from css/style.css.


Credits:

	Demo Images:
		Felicia Simion (ineedchemicalx.deviantart.com)
			"The Swallow Song"
			"Mind is a clear stage"
			"The Anonymous Red"
			"The sparkling shell"
			"Carry on"

		Michael Domaradzki (md.photomerchant.net)
			"Vine Country"
			"Airchitecture II"
			"Bent IX"
			"Air Lounge"

	Icons:
		Font Awesome (fontawesome.io)

	Other:
		jQuery (jquery.com)
		Poptrox (github.com/ajlkn/jquery.poptrox)
		Scrollex (github.com/ajlkn/jquery.scrollex)
		Responsive Tools (github.com/ajlkn/responsive-tools)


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


# Sammy Creator Page V8

This build extends V6 with a real portfolio/content structure rather than generic project cards.

## V8 highlights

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
- Existing crawl-friendly `.html` routes preserved: `about.html`, `story.html`, `work.html`, `community.html`, `schedule.html`, and `connect.html`.
- Self-canonical URLs, explicit robots meta, Open Graph, Twitter cards, `ProfilePage`/`Person` JSON-LD, breadcrumbs on secondary pages, `robots.txt`, and `sitemap.xml` with image entries.
- Direct, crawlable HTML links to Mello Zone and key official creator/community destinations.
- Meaningful image `alt` and selected `title` attributes where the image is content. Decorative full-screen art intentionally uses `alt=""`.
- No meta keywords. Google does not use the keywords meta tag for ranking.
- No Google Fonts, Font Awesome, jQuery, Scrollex, Scrolly, Poptrox, browser.js, or breakpoints.js.
- One CSS file and one small native JavaScript file.
- Responsive WebP art, explicit width/height, eager high-priority hero, lazy below-the-fold images, reduced-motion support, accessible nav, focus states, skip link, and mobile navigation.
- `_headers` and `.htaccess.example` include optional `X-Robots-Tag` and security/cache headers.
- `lighthouserc.json` records performance targets.
- `tools/audit.py` checks the static HTML structure before deploy.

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
- Keeps the deeper chronological biography routed to `story.html` while giving About enough context to stand on its own.
