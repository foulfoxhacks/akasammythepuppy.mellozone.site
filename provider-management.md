# Provider management specification

**Status:** proposed, 2026-11-27. The M1 deliverable named in the Mello Zone Control blueprint
(section 14). Nothing below is built yet unless it says **exists**. Progress is recorded in
`expansion.md`; security invariants there apply here unchanged.

This specification extends what the site already has instead of replacing it:

| Exists today | Where | What it does |
|---|---|---|
| Integration registry | `astro/worker/src/integration-registry.js` | Declarative catalogue: id, name, category, status, auth type, scopes, capabilities. Metadata only. Tested against the real connections (`tools/test-integration-registry.mjs`). |
| OAuth connections | `astro/worker/src/admin-connections.js` (`PLATFORMS`) | TikTok, Twitch, Instagram (Meta), Kick: authorize and token endpoints, scopes, PKCE, identity check, refresh. Grants sealed in `ADMIN_GRANTS` (`sealed.js`). `usableGrant` refreshes near expiry. |
| Credential groups | `astro/worker/src/admin-keys.js` (`KEY_GROUPS`) | Discord and Google sign-in, GitHub App. Fields with patterns, secret/multiline/file flags; sealed in `ADMIN_GRANTS`; a Worker variable always wins; secrets shown only by their last four. |
| Connection test | `astro/worker/src/github-app.js` (`testApp`) | Fresh token, names the repository reached, plain reason on 401/404, no credential in the answer. |
| Console pages | `admin/src/pages/admin/connections.astro`, `keys.astro`, `social.astro` | Separate pages per mechanism. |

The goal is one **Integrations** department in the console that shows every provider from the
registry, its credentials, its connection, its capabilities and its health, built on those modules.

## 1. Registry

The registry stays declarative: no endpoints, no code, no callbacks, enforced by the field
allowlists in `validateIntegrationDefinition`. It gains three optional fields, each a reference to
reviewed code rather than behaviour:

| Field | Type | Meaning |
|---|---|---|
| `credentialGroup` | id or null (**exists**) | The `KEY_GROUPS` entry holding this provider's app credentials (client ID and secret, API key). Must exist (tested). |
| `connection` | id or null | The `PLATFORMS` entry for this provider's account grant. Defaults to `id` for implemented OAuth providers (tested today by id). |
| `adapter` | id or null | The reviewed module that implements its capabilities and test (section 5). `null` while planned. |

Rules:

- `status: 'implemented'` requires a `connection` or `credentialGroup` that exists, and an `adapter`
  once adapters exist. A provider can't be marked implemented by editing metadata alone.
- Capability states stay as they are (`supported`, `limited`, `requires_scope`, `unverified`,
  `planned`). `requirement` names the scope or review a capability needs, in plain words.
- The registry is code. Adding or changing a provider is a reviewed commit with tests, never a
  console form.

## 2. Credential schema

App credentials live in `KEY_GROUPS`; the registry only points at a group. Each field already has:

| Property | Meaning |
|---|---|
| `name` | Environment-style name, e.g. `GITHUB_APP_ID`. Unique across all groups. |
| `label`, `hint` | What the person sees and where to find the value. |
| `pattern` | What a valid value looks like; anything else is refused before storage. |
| `secret` | Never sent back to the browser; shown as "saved, ending in `abcd`". |
| `multiline`, `file` | A textarea, and an optional file picker (`.pem`) used when the box is empty. |

Additions:

- `expires` (optional): how to tell when the credential lapses (a fixed lifetime, or read from a
  test), so the credential inventory (Security Center) can warn before it does.
- `rotation` (optional): what rotating means for that provider, shown beside the Clear button.

Storage stays as it is: sealed with `ADMIN_GRANT_KEY` in `ADMIN_GRANTS`, a Worker variable takes
priority, a change needs a sign-in from the last 15 minutes, and the audit record names the fields
changed, never their values. No credential is ever written to D1.

## 3. Provider lifecycle

One state per provider, computed, never stored as a free-form field:

| State | Condition | Shown as |
|---|---|---|
| `planned` | Registry status `planned`. | Grey, "Not available yet". |
| `needs-credentials` | Implemented, its credential group isn't complete. | Prompt to open its credentials. |
| `not-connected` | Credentials complete, no account grant (`missing`). | Connect button. |
| `connected` | Grant `connected` and the last test passed or none has run. | Green. |
| `expiring` | Grant `expiring` (refresh credential lapses within 14 days, **exists**). | Amber, with the date. |
| `degraded` | The last test or the last scheduled use failed, grant still present. | Amber, with the failure. |
| `expired` / `unreadable` | Grant states that **exist** today. | Red, reconnect. |
| `disabled` | Registry status `disabled`. | Grey; no job uses it. |

`degraded` is new: today a failing platform only shows on the page that uses it (for example the
Social feed page). The lifecycle reads the last test result and the last job outcome
(`jobs.last_status`) so a provider fails in one place.

## 4. Capability permissions

- A capability is usable only when its state is `supported` or `limited` **and** the stored grant's
  scopes include its `requirement` when that is a scope. The console shows the gap ("needs
  `user.info.stats`; reconnect to grant it") instead of an error later.
- A job or page asks `integrationCapability(provider, capability)` plus the grant before using a
  provider. Unknown or unavailable capabilities return nothing; metrics are never filled with zero.
- Console permissions stay route-level (`admin/src/lib/permissions.js`): reading integrations needs
  `settings:read:all`, changing credentials or connecting needs `settings:manage:all` and a recent
  sign-in.

## 5. Testing contract

Every adapter exports one function:

```js
/** Never throws. Never returns a credential, token or raw response body. */
export async function testProvider(env, {now}) {
  return {
    ok: true,                     // every required check passed
    checks: [                     // fixed ids per provider, in order
      {id: 'credentials', status: 'pass' | 'fail' | 'skip', ms: 12, detail: 'plain words'},
      {id: 'identity',    status: 'pass', ms: 210, detail: 'Signed in as @akasammythepuppy'}
    ]
  };
}
```

- At most 5 outbound requests, each with a timeout, only to that provider's own hosts.
- Detail text is built from status codes and the provider's error code, passed through the same
  `scrub()` used by the social feed (`access_token=`, `key=`, `token=`, Bearer values blanked),
  and capped at 200 characters.
- Results are stored in D1 `integration_checks` (blueprint section 6): provider, check id, status,
  milliseconds, detail, time. 30 days kept. This table needs a migration (rule 29) before the
  release that uses it.
- `testApp` (GitHub App) is the reference implementation and moves behind this contract unchanged.
- Each adapter ships offline tests with stubbed `fetch`, where any unexpected host fails the test.

## 6. Console behaviour

One page, **Integrations** (`/admin/integrations`), replacing the separate Keys and Connections
entries in the sidebar once it has their features (both pages stay reachable until then).

- **Directory:** a card per registry provider, grouped by category, showing lifecycle state,
  account identity when connected, and capability badges. Planned providers are listed but can't
  be configured.
- **Expandable editor** (one open at a time): credentials (the `KEY_GROUPS` form, unchanged
  behaviour), connection (Connect, Reconnect, Forget), capabilities with what each needs, and
  **Test** with the last results and their history.
- **Empty, loading and error states** use the console's `State` component; an error shows the
  request id.
- **No script needed** for any of it: forms post and the page redraws, as today, so rule 28's hashed
  CSP holds.

## 7. Routes and permissions

| Console route | GET | POST | Audit action |
|---|---|---|---|
| `/admin/integrations` | `settings:read:all` | `settings:manage:all` | `integrations.credentials`, `integrations.test`, `integrations.forget` |

Backend routes in the creator Worker, session required, as every backend route:

| Backend route | Method | Does |
|---|---|---|
| `/integrations` | GET | Registry, lifecycle state, credential state (no values), grant identity and scopes, last test. |
| `/integrations/test` | POST | Runs one provider's `testProvider` (once a minute per provider). |

Credential saves and connections keep their existing routes (`/keys/save`, `/keys/clear`, the
Connections OAuth flow) so nothing that works today is rewritten. `CONSOLE_PATHS` gains
`integrations`; deploy the console before the push (rule 29).

## 8. Order of work

1. Registry fields `connection` and `adapter`, with tests (no behaviour change).
2. `/integrations` backend read model and the console page, read-only, reusing the existing state
   functions.
3. `testProvider` contract: move `testApp` behind it, add TikTok, Twitch, Instagram and Kick tests;
   `integration_checks` migration.
4. Editor actions on the page (credentials, connect, test), then retire the separate sidebar
   entries.
5. M2: Facebook Pages adapter, then YouTube, Discord and the others, each through this contract.

## Open questions for Sammy

- **YouTube:** the social feed reads YouTube's public feed today. A YouTube Data API key would add
  statistics; it would be a new credential group. Wanted?
- **Facebook Pages:** publishing needs Meta app review for `pages_manage_posts`. Start with reading
  (Page profile, posts, insights) and add publishing after review?
- **Instagram:** currently shows as not connected on the Social feed page. Reconnect it, so the
  first adapter tests have a live account to verify against?
