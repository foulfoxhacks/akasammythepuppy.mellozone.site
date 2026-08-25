# Sammy creator edge worker V17

This Worker sits in front of the existing GitHub Pages origin. It provides:

- real HTTP 301 redirects from the retired `.html` routes;
- `X-Robots-Tag: noindex` plus HTTP canonical links for Markdown mirrors;
- immutable caching for versioned CSS/JS and long caching for images;
- lightweight crawler request logging in Cloudflare Worker logs; and
- the same-origin `/api/meta/events` endpoint for Meta Conversions API events.

The Meta Conversions API token is a Worker secret and must never be committed to this repository.

## Deploy

Run `SETUP-V17-EDGE.ps1` from the site repository root or from the extracted release package.
