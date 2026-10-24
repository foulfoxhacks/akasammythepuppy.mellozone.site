# Responsive media delivery

The site already resizes cached social images through `tools/image-cache.mjs`. The new `tools/responsive-media.mjs` adds opt-in responsive variants for authored local images during `npm run build`. It uses the existing Sharp build dependency, not a browser script, image proxy, or paid transformation service.

## Opt in deliberately

In a source image element, retain the original `src`, descriptive `alt`, intrinsic `width`/`height`, and appropriate loading priority. Add up to four widths and a `sizes` value describing the actual CSS display size:

```html
<img src="/assets/images/site-logo-512.webp"
     alt="Sammy The Femboy Puppy fox logo" width="512" height="512"
     data-media-widths="192,320,512"
     sizes="(max-width: 600px) 160px, 240px"
     loading="eager" decoding="async" fetchpriority="high" />
```

Do not copy `fetchpriority="high"` onto every image. Reserve it for important above-the-fold imagery; use lazy loading below the fold. Check `sizes` again when changing the image's layout.

## Safeguards

- Accept only local PNG, JPEG, and WebP files under `/assets/images/`. Reject remote sources, SVGs, traversal, unbounded variant counts, and missing `sizes`.
- Skip animated and EXIF-oriented sources. Normalize orientation separately with visual review before opting those images in.
- Preserve aspect ratio and alpha, never enlarge, and retain only derivatives smaller than the original. WebP is lossy at quality 85, so review detailed artwork and text-bearing media before enabling it.
- Leave the original source file untouched. Include it as the largest `srcset` candidate and the `src` fallback for high-density or older browsers.
- Generate variants from the original, never from another derivative. Sharp runs before final HTML metadata and stylesheet optimization.
- Cache derivatives under ignored `.astro/media-cache/`; source bytes, target width, encoding settings, and encoder versions participate in the hash.
- Publish only the build's chosen derivatives under `dist/assets/responsive-media/`. Their content-derived filenames permit one-year immutable caching; changed source media receives new URLs. HTML caching is unchanged.
- Keep the ignored `.astro/media-report.json` as a local review artifact. No source media, cached originals, animation, or video is deleted by this step.

The older `npm run optimize:images` command is a separate social-cache conversion tool; this new build step does not run it.

## Initial result and validation

The Connect emblem's original 512px WebP is 77,350 bytes. The 192px derivative is 9,832 bytes, and the 320px derivative is 21,576 bytes (72% smaller than the original). The browser selects a candidate based on layout and pixel density, so not every visitor receives the same size.

Run `npm run build`, `npm run test:delivery`, `npm run test:worker`, and `python tools/audit.py`. Inspect mobile and desktop images, transparent edges, narrow viewports, high-density displays, and no-JavaScript rendering. Check production response headers and measure again after deployment.

Smaller image transfers can help loading, but no optimizer can guarantee a particular Lighthouse score. Keep the pipeline opt-in and compare actual payloads and rendering metrics. Native [`srcset` and `sizes`](https://web.dev/articles/serve-responsive-images) let the browser select images without adding JavaScript.

### Connect release verification — September 5, 2026

Production mobile Lighthouse 13.4.1, same default mobile settings, one run before and one after:

| Metric | Before | After |
| --- | ---: | ---: |
| Performance | 98 | 98 |
| Accessibility / Best Practices / SEO | 100 / 100 / 100 | 100 / 100 / 100 |
| LCP | 2.4 s | 2.1 s |
| Total blocking time | 0 ms | 0 ms |
| Cumulative layout shift | 0 | 0 |
| Total transfer | 175 KiB | 129 KiB |

These are single lab observations, not field guarantees. Lighthouse produced complete reports with no audit runtime errors or run warnings; the post-run Windows temporary-profile cleanup reported a file-lock error. Reports stay in ignored `.astro/`, outside Git and deployment.

The release build, six delivery/media tests, Worker tests, and 15-page Python release audit passed. Connect retained the exact original main copy and all 29 destinations in order. Width checks at 320, 360, 390, 600, 768, 1024, and 1440px found no page overflow or out-of-bounds content. The professional disclosure and mobile navigation work. Production desktop, mobile at 2x density, and no-JavaScript checks retained visible content and working local images with no JavaScript exceptions. The edge returns the generated media with one-year immutable caching; HTML revalidation and crawler/discovery endpoints are unchanged.
