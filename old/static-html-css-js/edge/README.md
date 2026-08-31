# Sammy creator production Worker source

This directory contains the source for the single production Worker defined by
the repository-root `wrangler.jsonc`:

`akasammythepuppy-mellozone-site`

The Worker uses Cloudflare Static Assets through `env.ASSETS`. It provides:

- lightweight crawler request logging in Cloudflare Worker logs; and
- the same-origin `/api/meta/events` endpoint for Meta Conversions API events.

The Meta Conversions API token is a Worker secret and must never be committed to this repository.

There is intentionally no Wrangler configuration in this directory. Do not add
one. All Wrangler commands must use `../wrangler.jsonc` so a second Worker,
`workers.dev` hostname, or code-managed custom-domain route cannot be created by
accident.

## Deploy

Run `SETUP-V17-EDGE.ps1` from the site repository root. The script validates the
production Worker name, `workers_dev = false`, and the `ASSETS` binding before it
allows Wrangler to continue.
