# Image audit

Counted from `dist/` on 2026-12-26.

- **1,304 `<img>` tags; every one has `width` and `height`**, which is why CLS was 0 on every route.
- 414 have no `loading` attribute. These are above-the-fold heroes and portraits, which should load
  eagerly, plus small icons. 1,120 have no `srcset`: mostly fixed-size thumbnails, avatars and
  icons. The hero images that need it have it: home serves `scene-hero-portrait-600.webp` to phones
  and `sammy-hero-1920.webp` to desktops.
- Formats: 234 WebP (8.4 MB), 23 JPEG (2.4 MB) and 13 PNG (2.0 MB). No AVIF. The build makes
  WebP and responsive widths (`tools/responsive-media.mjs`, cached in `.astro/media-cache`).
- **43 image files (3.9 MB) are named in no built page.** Examples: `professional/radio-equipment-collection.png`
  (1.0 MB, the page uses its WebP), `site-logo-source-v8.jpg` (370 KB) and `icon-v8-512.png`
  (381 KB). Some are used by the web manifest (`site.webmanifest`), the console report or social
  previews built elsewhere, so they need checking one by one before anything is deleted. They cost
  storage, not page weight: no page downloads them.

## Opportunities, not done

1. **Video grid thumbnails.** `/social/` shows 75 thumbnails at 960 px wide in a grid about 300 px
   wide. They're lazy-loaded, but a 480 px variant with `srcset` would roughly halve the bytes per
   visible card. `tools/convert-video-thumbs.mjs` could write it next to the 960 px file.
2. AVIF for the two hero images. The browsers that support it save about 20–30% more than WebP
   (typical for photos; not measured here). The cost is a second encoder in the build. Free: sharp
   already includes AVIF.
3. Prune or move the 43 unreferenced sources out of `public/` once each is confirmed unused.
