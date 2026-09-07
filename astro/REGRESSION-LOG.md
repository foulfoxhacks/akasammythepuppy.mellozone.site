# Screaming Frog follow-up regression log

## 2026-09-07 — browser verification and targeted fixes

Baseline: `cb89683` on `main`. Production Worker before this change:
`94be54c5-d25d-4784-b1f4-872795c00e9b`.

Scope: correct the supplied X identity, fill the unpopulated audit areas with
independent tests, and repair verified defects. Preserve authored copy, all
15 canonical routes, static primary content, existing integrations, crawler
policy, image originals, and the historical release.

### Baseline evidence

- All 15 production pages: HTTP 200, one H1, self-canonical, index/follow HTML
  and response directives, and parseable JSON-LD. No missing image alt attributes.
- 12 origin/path redirects and five discovery endpoints pass `check:live`.
- Supplied and production robots policies match after CRLF/LF normalization.
- Homepage DevTools trace: unthrottled LCP 334 ms, CLS 0, no CrUX field data.
  Render-blocking estimated savings: 0 ms; no change planned for this finding.
- Screaming Frog's accessibility, rendered-HTML, PageSpeed and schema-validation
  results were not populated. Their blank reports are not pass evidence.
- Confirmed: old X URL unavailable, no HTML Content Security Policy, changelog
  description only "Changelog", and five larger images without responsive variants.
- Existing limitation: the Schedule calendar requires sign-in. Do not change
  calendar sharing permissions or publish private events during this work.

### Change and verification ledger

| Change | Risk / guard | Result |
| --- | --- | --- |
| X identity to `https://x.com/akasammythepup` | Update links, visible handle, `rel=me`, structured identity and discovery documents together. | Release audit and browser metadata checks pass; other platform handles unchanged. |
| Independent browser / accessibility / structured-data tests | Raw diagnostic artifacts stay ignored under `.astro/`; tests must expose skipped or incomplete checks. | Final local run: 15 routes, zero failures; 60 width checks, 30 axe runs, and 30 no-JS/failed-script page checks. |
| Keyboard and landmark fixes | Retain visible copy and appearance. | Back-to-top is inside main; photo strips focus and scroll with ArrowRight; labeled groups and ASCII graphic have valid roles. |
| Navigation startup | Preserve each stylesheet's breakpoint and menu focus behavior. | Removed full-page `getComputedStyle` layout flush. Navigation unit tests and all 15 browser menu checks pass. |
| Content Security Policy | Test existing resources, embeds, analytics and interactions before enforcement; no changes to CAPI or sharing permissions. | Exact inline hashes generated after HTML optimization. All local HTML passes; normal-visitor Meta/Clarity loaders execute with zero CSP violations/exceptions. Test measurement submissions were stubbed. |
| Optional embeds | Keep destinations and sharing permissions; provide no-JS links. | No iframe requests before activation; Discord and calendar load after keyboard activation and receive focus. |
| Responsive image variants | Build-time only, retain original sources and dimensions; verify visual clarity and actual byte savings. | Five targeted image sources have 640px variants 30.4–60.3% smaller. Screenshot/artwork review completed. Existing optimized homepage image retained. |
| Script caching | Do not serve new HTML with old immutable script URLs. | Build emits content-hashed URLs for all three first-party bundles; identity/idempotence tests pass. Old source bundles remain available. |
| Metadata | Keep route intent and creator identity; no fabricated articles or keyword padding. | Changelog description expanded; long article search titles shortened without changing visible headlines. Sparse Blog left intact. |
| Release | Build, release audit, Worker and delivery tests before deployment; production checks after deployment. | Build, Python audit, Worker tests, 14 delivery tests, dry run and full production checks pass. See results below. |

### Test coverage and limitations

- Baseline axe found six failing route/viewport combinations: homepage landmark,
  Work keyboard scrolling, and Community keyboard scrolling. Final local run has
  zero violations in the tested WCAG A/AA and best-practice rules. Only contrast
  review items remain, because gradients/pseudo-elements cannot be resolved by axe.
  Screenshots were reviewed, but this is **not** a full assistive-technology or
  contrast-conformance certification.
- Schema checks cover JSON parsing, current Schema.org vocabulary, creator and
  publisher relationships, dates and ordered breadcrumbs. They do not validate
  every domain/range combination or guarantee Google rich-result eligibility.
- Viewports: 320, 390, 768 and 1440 CSS pixels. The 320px check covers the reflow
  width of a 1280px desktop at 400% zoom; it is not a claim to have tested every
  browser's native zoom implementation.
- Manual visual checks: homepage feed badges/cards, desktop Connect directory,
  Work gallery, reduced-size reference artwork, Discord and calendar load panels.
- Calendar activation still receives Google's existing HTTP 401/sign-in response.
  No calendar sharing was changed. Instagram remains an explicit pending source;
  no fabricated feed items were inserted to disguise the missing connection.
- Lighthouse measurements are mobile lab runs, with DNT/GPC enabled, not CrUX
  field data. Normal-visitor analytics were tested separately. Loading external
  embeds after activation may still incur their own cookies and performance costs.

### Regression catches during implementation

- Release audit initially rejected the corrected X handle because its expectation
  still named the former handle; updated the identity assertion.
- Initial localhost preview inherited the production host and redirected to itself.
  Use explicit `--host 127.0.0.1`; production routing was not changed.
- Rebuilding can briefly stop the local asset watcher. Only results obtained from
  a responding preview were accepted.
- A menu test pressed Enter before a queued resize event; the event correctly
  closed the menu. Waiting for the resize to settle removed the test race. The
  complete 15-route rerun then passed.
- Worker tests import the generated CSP manifest. CI now runs those tests after
  the build, while pure delivery tests still run before the build.

### Reproduction

Run from `astro/`, on a clean checkout with `npm ci`:

```text
npm run build
python tools/audit.py
npm run test:worker
npm run test:delivery
npx wrangler dev --ip 127.0.0.1 --host 127.0.0.1 --port 8787
```

In a second terminal, with Chrome installed:

```text
npm run test:browser -- http://127.0.0.1:8787 local-review
npm run test:interactions -- http://127.0.0.1:8787 local-review
npm run test:lighthouse -- http://127.0.0.1:8787 local-lighthouse
npx wrangler deploy --dry-run
```

Set `CHROME_PATH` if Lighthouse cannot find Chrome. Use a fresh Lighthouse label
for each code version: the script resumes completed pages within an existing
label. Run performance tests without competing browser tests. Raw results,
screenshots, and isolated Chrome profiles stay under ignored `.astro/regression/`.
After deployment run `npm run check:live` and repeat the browser/Lighthouse tests
against the canonical HTTPS origin with fresh labels.

### Production verification — 2026-09-07

Worker version: `ae340d92-f7ac-4e1f-a9ef-ef98af341842`.

- All 15 canonical routes, 12 redirect cases, and five discovery endpoints pass.
- Production browser suite: zero failures, JavaScript exceptions or CSP violations.
- All 60 viewport checks, 30 axe runs and 30 no-JS/failed-script page checks pass.
- Keyboard carousel and opt-in embed tests pass; analytics-loader smoke passes with measurement requests stubbed.
- Supplied robots policy matches production after CRLF/LF normalization. Normalized SHA-256: `48683f37131f468420a3f5ae56274ddba4758869345dd8c9a5df11863170f91f`.
- All 15 mobile Lighthouse runs: Accessibility **100**, Best Practices **100**, SEO **100**; Performance **96–100**. Small score fluctuations are lab variability, not a promise of identical future results.
- Work TBT: **492 → 39 ms**. Community LCP: **10.16 → 1.69 seconds**; its Best Practices score improved **77 → 100** before optional embed activation.
- Source images, historical release, canonical routes and robots policy were not changed.

| Route | Baseline performance | Production performance | Production LCP (s) | Production TBT (ms) |
| --- | ---: | ---: | ---: | ---: |
| / | 96 | 96 | 2.68 | 69 |
| /about/ | 99 | 98 | 2.34 | 0 |
| /work/ | 85 | 96 | 2.68 | 39 |
| /community/ | 66 | 99 | 1.69 | 0 |
| /schedule/ | 96 | 100 | 1.39 | 0 |
| /live/ | 100 | 99 | 2.21 | 9 |
| /connect/ | 100 | 99 | 1.70 | 0 |
| /blog/ | 100 | 98 | 2.28 | 0 |
| /changelog/ | 98 | 100 | 1.69 | 0 |
| /changelog/rendering-resilience-and-build-rendered-social-feeds/ | 99 | 100 | 1.39 | 4 |
| /changelog/astro-and-cloudflare-worker-release/ | 99 | 99 | 1.99 | 0 |
| /changelog/creator-search-identity-and-indexing-governance/ | 100 | 100 | 1.39 | 0 |
| /changelog/portfolio-creator-systems-and-professional-evidence/ | 100 | 99 | 1.97 | 0 |
| /changelog/creator-page-redesign-and-local-social-feed/ | 99 | 100 | 1.39 | 2 |
| /changelog/creator-site-foundation/ | 99 | 100 | 1.39 | 17 |

Low-priority image-delivery/render-blocking diagnostics remain on some pages; these are recorded in the raw reports. No speculative critical-CSS or additional lossy-image rewrite was introduced solely to erase every diagnostic.

### Recovery

Do not roll back unrelated changes or rewrite Git history. If production delivery
regresses, use the previously recorded Worker version as the recovery target,
then correct the specific commit with a forward fix. Re-run the failed check and
the full release suite before redeploying.
