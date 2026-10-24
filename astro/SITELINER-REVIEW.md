# Siteliner follow-up — September 5, 2026 (America/New_York)

Source: the supplied scan completed September 6, 2026 at 00:29:56 UTC.
It found 15 pages, 7% duplicate content, 8% common content, and 85% unique
content. Those figures describe that scan, not a new post-fix Siteliner scan.

## Findings and decisions

| Finding | Verification and action |
| --- | --- |
| www server error | The hostname had no DNS record. Added the proxied CNAME and permanent redirect described below. |
| HTTP versus HTTPS status mismatch | HTML already used a correct 308 redirect. Static assets and robots.txt still returned HTTP 200 over HTTP; the edge rule now covers those requests too. HTTPS remains 200. Different redirect/final status codes are intentional. |
| Changelog listing: 63% matching words | The listing and articles share their authored titles and summaries. Keep those useful summaries, the substantive entry bodies, and self-canonicals; do not hide or rewrite text to game the score. |
| Primary pages: 4–13% matching words | Keep first-party material and shared identity/navigation. No page consolidation is justified by these percentages alone. |
| Blog is empty | Surface the existing supplied description in the page body. No fabricated post, new route, word-count filler, or automatic noindex. A genuine authored announcement remains the next content step. |

## Cloudflare-owned canonical redirect

The active site is still deployed from `astro/` to
`akasammythepuppy-creator-astro`. The following zone resources run before the
Worker and asset service; `wrangler deploy` does not provision or replace them.
No browser redirect or JavaScript dependency was added. The existing Worker
HTTP redirect remains a fallback for HTML.

Zone: `akasammythepuppy.me` (`ef56bbcb0a6d40e109f27e2fac719a0d`).

- DNS: proxied CNAME `www.akasammythepuppy.me` → `akasammythepuppy.me`, automatic TTL.
- DNS record ID: `4f14a77e3254499998bbe6d445e03f27`.
- Single Redirect ruleset: `98b3df4934574a1ba02e87bc9500e304`.
- Rule ID: `3ba134cc62224af5ae01d9cfef2f80d9`; ref: `sammy_www_to_canonical`.
- Phase: `http_request_dynamic_redirect`.

```json
{
  "ref": "sammy_www_to_canonical",
  "description": "Canonical HTTPS non-www redirect for pages and static assets, preserving path and query",
  "expression": "(http.host eq \"www.akasammythepuppy.me\") or (http.host eq \"akasammythepuppy.me\" and not ssl)",
  "action": "redirect",
  "action_parameters": {
    "from_value": {
      "status_code": 308,
      "target_url": {
        "expression": "concat(\"https://akasammythepuppy.me\", http.request.uri.path)"
      },
      "preserve_query_string": true
    }
  },
  "enabled": true
}
```

If restoring this configuration, inspect the existing DNS record and entry-point
ruleset first. Update the identified rule or append it to the existing ruleset;
never replace unrelated rules. Only create the ruleset if the phase has none.
Do not add www as another indexable Worker custom domain. Rollback is limited
to this rule and this new DNS record; leave apex DNS, mail, crawler policy,
certificates, and unrelated rules unchanged.

## Repeatable checks

From `astro/`:

```sh
npm run build
python tools/audit.py
npm run test:worker
npm run test:delivery
npm run check:live
```

`check:live` is read-only and uses the built sitemap. It verifies all 15
canonical pages, indexing response headers, 12 origin/path redirect cases
(including query strings, media and robots.txt), and five discovery endpoints.
It runs after deployment, not before deployment in CI, because production may
still contain the preceding release. A local resolver can retain a negative
www answer briefly after record creation; do not weaken assertions to conceal
that failure. Public DNS and HTTPS certificate/redirect checks can be used to
distinguish resolver propagation from a broken edge configuration.

The local release audit also verifies unique titles/descriptions, one H1,
self-canonicals, index/follow metadata, creator/publisher structured data,
internal links and fragments, image alternatives, and sitemap coverage.

## Verification results

- Build, 15-page release audit, Worker suite, and all 12 delivery tests passed.
- Live sitemap pages all returned 200 with index/follow headers. A separate
  rendered-HTML inspection found one H1 and a self-canonical per page, unique
  titles/descriptions, no missing image alt attributes, and no broken internal
  fragments.
- All 15 pages fit a 390px viewport without page-level horizontal overflow or
  top-level JavaScript exceptions. Blog also fit 360px, 768px, and 1440px.
- Blog and Changelog scored 100 for mobile Lighthouse Accessibility, Best
  Practices, and SEO. These are not Performance-category scores. Changelog's
  separate unthrottled lab trace recorded LCP 338 ms and CLS 0, with no field
  performance data available.
- The installed Lighthouse 13.4.1 CLI also tested the deployed Blog page with
  mobile simulation: Performance 100, Accessibility 100, Best Practices 100,
  SEO 100; FCP 0.9 s, LCP 1.7 s, TBT 0 ms, CLS 0, Speed Index 1.2 s. These are
  one-run lab measurements, not a guarantee for every device or visit.
- All canonical pages, four apex HTTP redirects, and five discovery endpoints
  passed the normal live check. Public Cloudflare and Google DNS returned the
  new www address. All eight www HTTP/HTTPS cases passed using that public DNS
  address with normal TLS hostname/certificate validation. The local resolver
  retained its earlier negative answer during verification; those ordinary
  local-resolution checks still failed and are not reported as passes.
- Deployed Worker version: `94be54c5-d25d-4784-b1f4-872795c00e9b`.

### Separate outstanding calendar issue

The Schedule page's Google Calendar iframe returned 401 and displayed a Google
sign-in prompt in a fresh browser context. The surrounding page still returned
200 and remained indexable. This is not a duplicate-content problem. Calendar
sharing was not changed: making a calendar public can disclose event details
and needs the owner's decision or a replacement public calendar URL.

## Scope boundaries

- Preserve all 15 routes, Sammy's wording, and the historical release.
- No changes to robots.txt content or Cloudflare Managed Robots settings.
- No additions to client JavaScript, image downloads, frameworks, or fonts.
- No claimed improvement to Siteliner percentages without a new scan.
- These checks validate delivery and metadata, not guaranteed Google/Bing indexing.
