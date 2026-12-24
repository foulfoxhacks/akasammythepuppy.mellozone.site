# Design audit — akasammythepuppy.me (creator site, `astro/`)

Date: 2026-12-24. Build: the restored December 18 layout (`8f78e56`) plus the fixes listed under
"Fixed in this pass". Reviewed against a local `npm run preview` (Worker and built `dist/`), not
production.

## How it was checked

- **Device matrix**, 15 viewports: phones 320×568, 360×800, 390×844, 430×932; tablets 768×1024,
  1024×768, 820×1180, 834×1194, 1194×834, 1024×1366; desktops 1280×800, 1366×768, 1440×900,
  1920×1080, 2560×1440. Both themes (dark default, light), `reducedMotion: 'reduce'`,
  `content-visibility` forced visible, the page scrolled through once so lazy images load.
- **35 routes**: the nine canonical routes plus `/projects/`, `/press/`, `/media-kit/`, `/now/`,
  `/social/`, `/accounts/`, `/avatars/`, `/buttons/`, `/conduct/`, `/do-not-share/`,
  `/guestbook/`, `/mellozone/safety/`, `/privacy/`, `/report/`, `/stream-rules/`, `/terms/`,
  `/timeline/`, `/trust/` and its three children, one blog entry (`/blog/back-to-streaming/`),
  one changelog entry (`/changelog/restore-home-layout/`), `/de/`, `/ja/about/` and the 404.
  That is 1,050 page loads.
- **Measured on every load**: sideways overflow, elements past the viewport edge, clipped text,
  broken images, overlapping text blocks, one H1, touch targets (24px minimum, with WCAG 2.5.8's
  spacing exception; 44px flagged on phones), first-party console errors, header position after
  scrolling.
- **States, at all 15 viewports and both themes**: cookie banner on first visit, corner buttons
  after the cookie choice, mobile menu opened (and closed with Escape), language menu opened,
  Display settings opened, home page scrolled 2,500px.
- **Keyboard**: 40 Tab presses on `/`, `/connect/` and `/live/` at 1366 and 390px, recording the
  focused element and its outline.
- **Extra passes**: text touching the viewport edge at 320/390/768/1024px; horizontal scrollers
  whose content is cut off at 1024/1366/1920px; every internal link in `dist/` (307 unique paths)
  requested from the preview.

Screenshots are under `astro/.astro/design-audit/` (ignored by Git, `astro/.astro/` in
`.gitignore`):

- `shots/<route>--<W>x<H>--<theme>[-full].png`: one per load; `-full` is a full-page capture
  (320, 390, 768, 1024×768, 1366 and 1920 widths), the rest are the first screen.
- `states/<state>--<W>x<H>--<theme>.png`: `cookie`, `after-cookie`, `nav-open`, `lang-open`,
  `display`, `scrolled-home`; `focus-<route>-<n>--<W>.png`.
- `sheets/*.png`: full-page captures cut into columns for review.
- `scan.json` and `states/states.json`: the raw measurements.

Capture artefacts, not defects: in full-page captures the home page's sticky photos (desktop)
and the fixed corner buttons are drawn once at the first-screen position, so the photos look blank
and the buttons appear to sit over text further down. Checked in viewport captures instead.
Third-party hosts the sandbox blocks (Lanyard, Discord, Twitch, Ko-fi, the webring) show their
fallbacks; that is the environment, not the site.

Severity: **High** breaks reading or use at a common size; **Medium** visibly wrong or hard to use;
**Low** polish.

## Results that passed everywhere

- No sideways scroll on any of the 1,050 loads; no element past the viewport edge.
- No broken first-party image; every route has exactly one H1; the header is fixed and at the top
  after scrolling at every size.
- No first-party console error (the only errors are the 404 route's own 404 and blocked
  third-party hosts).
- All 307 internal link targets answer 200.
- Mobile menu: opens below the header, fits the screen at 320×568 (scrolls inside itself when it
  would not), locks the page scroll, and Escape closes it and resets `aria-expanded`.
- Language menu: inside the viewport at every size (the December 24 fix holds).
- Display settings: inside the viewport at every size; scrolls inside itself at 320–390px.
- Cookie banner: full width on phones, buttons 42px tall; on desktop a bottom bar.
- Keyboard order follows the visual order (skip link, brand, nav, language, display, ticker,
  then the page); every focused element has a visible 3px outline or the browser ring.

## Fixed in this pass

| # | Severity | Route | Viewports | Screenshot | Finding and fix |
|---|---|---|---|---|---|
| F1 | High | `/` | 1024–2560 | `shots/home--1366x768--dark.png` (before), `sheets/home-1366-light.png` | The About, Watch me live, Community and Projects cards covered part of their photos (columns 1–7 and 6–12 overlapped: 210px at 1366, 296px at 1920). Sammy reported exactly this at 1920px on December 24; the restore brought the overlap back. Now photo 5 columns, card 7 columns, side by side with a 1.5rem gap, so the card and its headings keep their width. |
| F2 | High | `/` | 1194–about 1500 | `sheets/home-1366-light.png` | "CREATOR PROJECTS & DEVELOPMENT" split as "DEVELOPMEN / T" at 1366px (the word is 7.02em; the card's text column is narrower than 7.02 × 5.6rem until about 1500px). The heading now shrinks only as far as the word needs (`clamp(3.7rem, 13.8cqi, 5.6rem)` against the card), and keeps 5.6rem where it fits. `test-text-fit` now also runs at 1366px; it only ran at 1024 and 1440, the two widths either side of this break. |
| F3 | Medium | every page | 320–928 (menu open) | `states/nav-open--390x844--light.png`, `nav-open--768x1024--light.png` | The opened mobile menu let the page behind it show through its links ("ABOUT SAMMY" and the body copy were legible behind Work, Projects, Community). Its background was 98–99% opaque; it is now opaque in all three places it is set. |
| F4 | Medium | every page | 320, 360 (Display settings) | `states/display--320x568--light.png`, `display--360x800--dark.png` | Text size: "Default" ran out of its box (cut to "Defau" at 320px). Under 25rem the radio sits above the word. |
| F5 | Medium | `/accounts/`, `/social/`, `/timeline/` | all | `shots/accounts--1366x768--dark.png` | The breadcrumb was drawn under the fixed header, at x = 0, so it was invisible at every size. The records pages now clear the header and put the breadcrumb on the content edge, like every other page. |
| F6 | Medium | `/community/` | 1024–1500 | `sheets/community-1366-light.png` | The four "Sometimes…" lines needed about 1,500px; on a laptop the fourth was cut mid-sentence behind a thin scrollbar. On screens 64rem and wider they share the row; phones and tablets keep the swipe. |
| F7 | Low | `/schedule/` | 320–640 | `shots/schedule--390x844--dark-full.png` | "Public agenda" and "Google Calendar" touched the screen edges (the calendar shell bleeds past the gutter). The label now keeps .6rem inside. |

## Findings by area (not changed; recommendations need Sammy's approval)

### 1. Visual hierarchy

- **Low**, `/` 1024+, `shots/home--1366x768--light.png`: the hero's two buttons and the floating
  Ko-fi/Discord buttons sit on the same line at 1366×768, so the corner buttons read as part of
  the call to action. Consider raising the corner buttons above the hero fold, or leave as is.
- **Low**, `/work/` 390, `sheets/work-390-dark.png`: the page is 22,300px tall on a phone (14,250px
  at 1920). It reads in order and nothing is broken; noted only because it is three times the
  next longest page. Not a recommendation to shorten it (the reduction was reverted on request).

### 2. Typography

- Heading scale is consistent within each page family: the home scenes (gradient, uppercase,
  5.6rem cap), the inner-page heroes (uppercase, condensed) and the flow pages (sentence case,
  bold). Across families the H2 style changes (uppercase gradient on `/`, sentence case on
  `/about/` and `/community/`, uppercase on `/schedule/`). This is the December 18 design; no
  change recommended without Sammy.
- **Low**, `/` all, `sheets/home-390-dark.png`: feed card titles are hashtag strings
  ("#vrchat #femboy"), set in the same weight as real titles. Content, not layout.
- **Low**, `/about/` 390, `sheets/about-390-dark.png`: the "12.23.2023" watermark sits behind the
  paragraph text. It is `aria-hidden` and low contrast; intentional.
- Line length: body copy stays at or under about 75 characters at 1920 (cards cap at 42rem).
  Line height 1.65–1.78. No widows or orphans worth fixing were seen in headings after F2.

### 3. Spacing rhythm and grid

- **Low**, `/` 390, `sheets/home-390-dark.png`: the feed cards keep a fixed height when stacked,
  so a post with no description (Bluesky "#vrchat #femboy") leaves about 150px of empty card
  above its date. Recommendation: let stacked cards size to content under 40rem.
- **Low**, `/community/` 1366/1920: the partner logo marquee is 16px wider than its box under
  reduced motion (1,328px in 1,312px), so the last logo's edge is cut. It scrolls; harmless.
- Records pages (`/accounts/`, `/social/`, `/timeline/`) now line up with the rest (F5).

### 4. Colour and contrast

- Light and high-contrast themes pass axe colour-contrast on every route (`test-themes`: 240 routes
  at 1280 and 390px). No contrast failure seen in dark captures.
- **Low**, `/` light 1024+, `shots/home--1366x768--light.png`: the hero's "and serial problem-
  solver" line runs over the decorative ring and photo; legible, but the busiest spot on the page.

### 5. Imagery

- No broken, blurred or stretched first-party images. Scene photos use `object-position` focus
  points; no faces were cut off at any size after F1 (the photo is narrower, the crop stays
  centred on the avatars).
- **Low**, `/` all, `sheets/home-390-dark.png`: the YouTube card shows a vertical Short letterboxed
  with blurred side copies (YouTube's own thumbnail). Content, not layout.
- **Low**, `/work/` 390: "Selected YouTube videos" carousel cuts the second card at the right
  edge. Intentional peek with arrow buttons.

### 6. Component consistency

- Buttons: the home page uses square-cornered uppercase `scene-button`s with an arrow; inner pages
  use the same; flow pages (`/about/`, `/community/`) use smaller filled chips ("View the Mello
  Zone community site"). Two button families; consistent within each page. No change without
  Sammy.
- Kickers: uppercase tracked gold/pink kickers everywhere; the about page alternates pink and
  gold by section, which is deliberate.
- Cards: "Where to next?" cards are identical on every page.

### 7. Motion and reveal

- With reduced motion, reveals are off, the Keep Android Open ticker becomes a still,
  swipeable line, and the community marquee becomes a scroller. Correct.
- Full-page captures without forcing `content-visibility` show blank bands where sections have not
  been painted; this is the browser's `content-visibility: auto`, not a fault.

### 8. Focus and keyboard

- **Medium (recommendation)**, every page, phones: header buttons (menu, language, display) are
  36–40px, the corner Ko-fi/Discord buttons and footer social icons 40px, the ticker's close
  button 36×35. All pass WCAG 2.5.8 (24px) but are under the 44px phone target.
- **Low**, inner pages: breadcrumb links are 18px tall ("HOME" 38×18). They pass on spacing but
  are small on phones; padding-block .3rem would make them 24px.
- **Low**, every page 1024+: the ticker's `keepandroidopen.org` link is 12px tall.
- **Low**, phones, `shots/connect--390x844--dark-full.png`, `states/after-cookie--390x844--*`:
  the fixed Ko-fi and Discord corner buttons cover the left/right ends of content as it scrolls
  under them (for example "Open Spotify" on `/connect/`). The footer keeps room for them; the
  body does not. Recommendation: hide them while the mobile menu or a form field is focused, or
  shrink them under 30rem.

### 9. Empty and fallback states

- Discord presence unavailable: the home card shows "UNAVAILABLE — Live Discord presence is
  temporarily unavailable." and `/community/` "Live community status is available through the
  official Mello Zone Discord." Both readable, no layout jump.
- Before the live section scrolls into view: "CHECKING… Live status loads when this section comes
  into view." Fine.
- Embeds (Twitch player, Google Calendar, Discord widget) load only on a button press, with a
  plain link to open them separately. Good.

### 10. Performance-visible issues

- Scene photos and feed images are `loading="lazy"`; on a fast scroll the home photos appear late
  (seen as blank frames in captures taken without scrolling). Recommendation: make the About photo
  (first below the hero) eager.
- Layout shift was not measured in this pass (Lighthouse is not run locally); see the weekly
  report.

### 11. Header and footer across pages

- One header and one footer on every route (from `site-chrome.ts`); the active nav item is marked
  on each canonical page. Header height 103px on phones and tablets, 111px from 58rem (18% of a
  320×568 screen, 8% of 2560×1440).
- **Low**: the home header shows a gradient background until scrolled; inner pages are solid from
  the start. Intentional.

## Copy that needs Sammy (not changed, rule 3)

- `/work/` Streaming section: the first button is "Watch on Twitch", above YouTube and TikTok;
  TikTok LIVE is now the main live home.
- `/work/` Latest Content: "refreshed by GitHub Actions and cached locally". Since December 2 the
  site's own clock refreshes the feed.
- `/` and `/work/` feed kicker "TikTok • Instagram • Bluesky": Instagram is not connected and
  YouTube fills the third card (already logged December 24).
- `/live/` meta description ("…current stream status, Twitch, VRChat…") and the paragraph "the page
  remains a durable reference for the official Twitch and Kick destinations" do not mention
  TikTok LIVE, which the page's own heading now calls the main live home.
- `/schedule/` "Calendar in your pocket" offers "View Twitch schedule" and "Follow on Kick" but no
  TikTok LIVE link.

## Prioritised fix list

1. Done: F1 overlapping home cards (High).
2. Done: F2 "DEVELOPMEN / T" at laptop widths (High), with a 1366px text-fit guard.
3. Done: F3 see-through mobile menu (Medium).
4. Done: F5 invisible breadcrumb on records pages (Medium).
5. Done: F4 Display settings text-size labels at 320/360 (Medium).
6. Done: F6 cut-off community lines on laptops (Medium).
7. Done: F7 schedule label at the screen edge (Low).
8. For Sammy: the live-platform copy above (TikTok LIVE first on `/work/`, `/live/` description,
   `/schedule/` links; the GitHub Actions sentence).
9. For Sammy: corner buttons covering content on phones (hide or shrink under 30rem).
10. For Sammy: phone touch targets to 44px (header buttons, footer icons, ticker close,
    breadcrumbs).
11. For Sammy: stacked feed cards sized to content; eager first scene photo.
