# Sammy The Femboy Puppy's Static Portfolio

A multi-page GitHub Pages portfolio for a furry, VRChat, streaming, and community creator. It uses only static HTML, CSS, and a small amount of vanilla JavaScript.

The site uses an immersive VRChat portrait hero, a shared sticky top navigation, a compact mobile menu, restrained neon accents, and individualized pages for About, Creator Work, Mello Zone, Story, Schedule, and Connect.

## Files

- `index.html` - SEO-focused home page and route directory
- `about.html` - biography, interests, and creator profile
- `work.html` - VRChat, streaming, development, Spotify, Twitch, and art
- `community.html` - Mello Zone overview, values, and live status
- `story.html` - timeline, inspiration, boundaries, and future vision
- `schedule.html` - Google Calendar, iCalendar, and event links
- `connect.html` - official creator, social, community, and contact links
- `404.html` - static no-index error page
- `robots.txt` - crawler access and sitemap location
- `sitemap.xml` - canonical static page inventory
- `style.css` - editorial dark-neon layout, top navigation, responsive grids, and accessible states
- `script.js` - current year, mobile menu, Discord/Lanyard presence, and server status
- `assets/profile.jpg` - full-size profile image used for entity/schema references
- `assets/profile-hero.jpg` - optimized hero background derived from the profile image
- `assets/profile-thumb.jpg` - optimized avatar/favicon thumbnail
- `assets/og-image.jpg` - 1200x630 social preview image for Open Graph and X/Twitter cards
- `assets/sammy-pride-preview.jpg` - optimized artwork preview for the Work page
- `assets/social/` - local footer social icons
- `README.md` - setup and deployment notes

## Customize

Open the relevant HTML page and replace or adjust the profile details:

- `Sammy The Femboy Puppy`
- Bio text and Mello Zone wording
- `assets/profile.jpg`
- TikTok URL
- Twitch URL
- YouTube URL
- Discord invite URL
- Instagram/X/Facebook URLs
- GitHub URL
- Beacons and Mello Zone Community Site URLs
- Bluesky profile URL
- Discord presence user ID
- VRChat group link
- Google Calendar embed and public iCalendar link
- Spotify profile and recently played image URL
- Footer icon links and files in `assets/social/`
- Email/contact link
- Keep Android Open banner query parameters near the top of `index.html`

Current X/Twitter profile: `https://x.com/akasammythepup`.

Open `style.css` to customize:

- Accent colors in the `:root` section
- Profile/avatar scene background and focal position
- Section spacing and content grids
- Desktop top navigation and mobile menu spacing
- Button, link, and repeated-item styling
- Keep Android Open banner blue/cyan override in the `android-banner-slot` section

## Keep Android Open Banner

The site includes the self-contained Keep Android Open countdown banner:

```html
<script defer src="https://keepandroidopen.org/banner.js?id=keep-android-open-banner&size=minimal&animation=off&hidebutton=off"></script>
```

The banner is inserted into `#keep-android-open-banner`, then recolored in `style.css` with the blue/cyan site theme. Change the query parameters in `index.html` if you want a different size, language, close button, link, or animation setting.

## Static SEO

Every indexable page includes:

- A unique `<title>` and meta description
- Canonical and `hreflang` URLs
- Open Graph title, description, URL, and image
- X/Twitter large-image card metadata
- Page-specific JSON-LD structured data
- Visible page-specific quick-answer sections
- FAQPage JSON-LD that matches visible page content
- Index/follow crawler directives

When adding or removing a page, update `sitemap.xml`, `llms.txt`, the shared navigation in each HTML file, and the page's canonical/Open Graph URL. `robots.txt` points search engines to the sitemap and notes the IndexNow key file. `404.html` uses `noindex, follow` so error pages are not indexed.

## Live Integrations

- Discord user ID: `1200276108474601534`.
- Lanyard presence uses `https://api.lanyard.rest/v1/users/1200276108474601534` when available and displays status, shared activity, and active Discord platforms.
- If Lanyard returns unavailable data, the page shows a clear status fallback.
- Mello Zone server status uses Discord server ID `1483048984745345099`.
- Server widget JSON endpoint: `https://discord.com/api/guilds/1483048984745345099/widget.json`.
- The page reads the public Discord widget JSON with vanilla JavaScript and shows a plain fallback if browser/CORS rules block it.
- VRChat group link: `https://vrchat.com/home/group/grp_1741e680-d563-4c53-a784-b17af5954a54`.
- Public Google Calendar embed uses calendar ID `6d045b98b8597cf55bd5cb77a89142013ea29d64094ac925afd5aceca5329af9@group.calendar.google.com`.
- Only the public calendar/iCalendar link should be used in this static site. Do not publish private calendar feed URLs.
- Spotify profile link: `https://open.spotify.com/user/2z4kruowiuhpf3w0vvhmhdpoz`.
- Spotify recently played image: `https://spotify-recently-played-readme.vercel.app/api?user=2z4kruowiuhpf3w0vvhmhdpoz&count=5&width=500&unique=true`.
- Spotify user profiles do not currently work as direct Spotify embeds. Use an artist, album, playlist, track, show, or episode embed URL if you want an iframe.
- Do not put a Spotify client secret in this static site. GitHub Pages is frontend-only, so secrets would be visible to visitors. Use a backend or serverless function if you later want Spotify Web API data.

## Link References

This version uses public details from:

- `https://beacons.ai/akasammythepuppy`
- `https://mellozone.site/`
- `https://bsky.app/profile/akasammythepuppy.mellozone.site`

The layout takes structural inspiration from compact creator portfolios: a strong character-led first viewport, concise navigation, and a focused identity statement. The deeper editorial sections and Mello Zone presentation are original to this site.

## Twitch Embed

The Twitch iframe currently uses:

```text
https://player.twitch.tv/?channel=akasammythepuppy&parent=akasammythepuppy.github.io&parent=akasammythepuppy.mellozone.site
```

The live page also includes `parent=akasammythepuppy.mellozone.site` for the custom domain. Replace `akasammythepuppy` with your Twitch channel name and replace the parent domains with the exact domains that host the site.

Twitch embeds require the `parent` parameter to match the site domain. This project is currently served through `https://akasammythepuppy.mellozone.site/`.

## Deploy To GitHub Pages

1. Create a GitHub Pages repository, or use the existing `akasammythepuppy.mellozone.site` repository.
2. Add these files to the repository root.
3. Commit and push to GitHub.
4. In GitHub, open the repository settings.
5. Go to **Pages**.
6. Under **Build and deployment**, choose **Deploy from a branch**.
7. Select the branch, usually `main`, and the root folder.
8. Save the settings.

GitHub Pages will publish the site after the first deployment finishes.

## Local Preview

You can open `index.html` directly in a browser. No package manager, install step, or build command is required.

---

(c) 2026 Nexium Development Group, LLC // Aleksandr Freyermuth. All Rights Reserved.
This repository is source-available for viewing purposes only.
No permission is granted to copy, modify, redistribute, or create derivative works without prior written authorization.
