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

## 9. Implementation plan (2026-12-05)

The Platform Integrations page is built in phases. Each phase keeps the one credential store that
exists today: Keys groups (`KEY_GROUPS`, sealed in the site Worker) and OAuth grants
(`ADMIN_GRANTS`). No phase adds a second store.

**Phase 1, built 2026-12-05.**
- Registry: 24 providers. Nine are implemented: TikTok, Twitch, Instagram and Kick through
  connections, YouTube and Bluesky through public APIs, GitHub as a GitHub App, Google (OIDC) and
  Discord (OAuth) through Keys groups. Fifteen are planned, including Custom OAuth, Custom OIDC
  and Custom API. New fields: `connection`, `publicApi`, `feed`, `color`, `glyph` and `docs`.
  An implemented provider must have a connection, a credential group or a public API.
- Console: `/admin/integrations`. A compact table with search, category and state filters,
  column choice, recommendations, and a details row (General, Authentication, Callback,
  Capabilities, Diagnostics). Connect and Reconnect use the existing OAuth flow. There is also a
  sanitized `export.json` with no client IDs, secrets or grants. The page shows non-secret
  identifiers masked, and secrets only as set, a Worker secret, or their last four characters.
- Site visibility: only linked platforms appear on `/social`, the home page and the Work feed.
  Each feed platform can also be switched off (`POST /social/platform`, KV
  `social:platforms-hidden`, audited). A switched-off platform is not fetched.

**Phase 2: instances and environments.** Integration instances (production, staging,
development) with their own callback URLs, created from the existing catalogue page. Editing
credentials from the details row writes to the Keys backend; it is not a new table.

**Phase 3: diagnostics, built 2026-12-10.** `astro/worker/src/provider-tests.js` implements the
section 5 contract for every implemented provider. Connections check credentials, grant, scopes
and account; Bluesky and YouTube read their public endpoints; Keys-group providers check their
credentials; GitHub runs `testApp`. Runs go to D1 `integration_checks` (migration 0009, applied
2026-12-10) for 30 days, with a 30-second cooldown per provider. Routes: `GET
/integrations/checks` and `POST /integrations/test`. The console shows the newest run in
Diagnostics, marks it in the Status column, and lists a failed run among the recommendations.

**Accounts linkage, built 2026-12-10.** Each registry entry carries `hosts`, the web hosts of its
public profiles (not API hosts; nothing fetches them), and `integrationForUrl(url)` matches an
Accounts record to its integration. The Accounts page links an official account to its /social
section when the site shows that platform. The console lists each integration's accounts, filters
by them, and names the platforms with an official account but no integration.

**Facebook Page, built 2026-12-10, moved off business login 2026-12-25 (unproven).** Connection
`facebook` in admin-connections.js uses classic Facebook Login on its own Consumer-type Meta app
(`FACEBOOK_CLIENT_ID`/`SECRET`), asking for its scopes directly, with no Facebook Login for Business
configuration, because Sammy's accounts cannot use a business portfolio. The user token is made
long-lived before the Page token is taken. `inspectFacebookPageGrant` checks the app, both
Page scopes and that the Page is akasammythepuppy (username, link or `FACEBOOK_PAGE_ID`), and stores
only the Page token. The social feed reads `/{page-id}/posts`; the platform stays hidden until
linked. To use it: add the Facebook Login product (not for Business) to that app, add
`https://akasammythepuppy.me/admin/oauth/facebook/callback` as a valid OAuth redirect URI, set the
app's ID and secret on the Worker, then Connect. Instagram moved the same day to Instagram's own
login (`INSTAGRAM_LOGIN_CLIENT_ID`/`SECRET`, scope `instagram_business_basic`).

**Phase 4: M2 adapters.** Facebook Pages, X, Threads, Mastodon and the others, one at a time,
each moving from planned to implemented with a connection or credential group and tests.

**Not built, needs a decision:** custom providers whose endpoints are edited in the console.
The registry deliberately holds no endpoints. A console-entered token or userinfo URL is a
server-side request to an address an admin typed, which is an SSRF risk. If wanted, it needs an
https-only allowlist, DNS checks against private ranges, no redirects, and owner-only
permission. Import is also not built: the registry is code, so only the sanitized export exists.

## Open questions for Sammy

- **YouTube:** the social feed reads YouTube's public feed today. A YouTube Data API key would add
  statistics; it would be a new credential group. Wanted?
- **Facebook Pages:** publishing needs Meta app review for `pages_manage_posts`. Start with reading
  (Page profile, posts, insights) and add publishing after review?
- **Instagram:** not connected, so since 2026-12-05 it is hidden on the Social page and the home
  and Work feeds. Reconnect it to bring it back and give the adapter tests a live account.
- **Custom providers:** allow console-edited endpoints under the safeguards in section 9, or keep
  custom providers as code-reviewed registry entries?
