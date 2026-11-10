// The poller's side of the admin grant store. The contract that matters: the store is optional,
// a failure there is never a failure of the run, and the destination is pinned.

import assert from 'node:assert/strict';
import test from 'node:test';
import {adminGrant, adminAccessToken, grantEndpoint} from './platform-grants.mjs';

const TOKEN = 'p'.repeat(48);
const env = {ADMIN_GRANT_ENDPOINT: 'https://akasammythepuppy.me', ADMIN_POLLER_TOKEN: TOKEN};
const reply = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
const notes = () => { const lines = []; return {lines, report: (line) => lines.push(line)}; };

test('an unconfigured store is simply absent, not an error', async () => {
  for (const partial of [{}, {ADMIN_GRANT_ENDPOINT: 'https://akasammythepuppy.me'}, {ADMIN_POLLER_TOKEN: TOKEN}]) {
    assert.equal(grantEndpoint(partial), null);
    assert.equal(await adminGrant('tiktok', partial, async () => { throw new Error('must not be called'); }), null);
  }
});

test('the destination is pinned to the canonical origin', async () => {
  for (const origin of ['http://akasammythepuppy.me', 'https://evil.example', 'https://user:pass@akasammythepuppy.me', 'https://akasammythepuppy.me.evil.example']) {
    assert.throws(() => grantEndpoint({...env, ADMIN_GRANT_ENDPOINT: origin}), /must be https:\/\/akasammythepuppy\.me/, origin);
    const log = notes();
    assert.equal(await adminGrant('tiktok', {...env, ADMIN_GRANT_ENDPOINT: origin}, async () => { throw new Error('must not be called'); }, log.report), null);
    assert.match(log.lines.join(' '), /must be https/);
  }
  assert.throws(() => grantEndpoint({...env, ADMIN_POLLER_TOKEN: 'short'}), /too short/);
});

test('a grant is requested for the right platform with the bearer token', async () => {
  const seen = [];
  const token = await adminAccessToken('twitch', env, async (request, init) => {
    seen.push({url: String(request), authorization: init.headers.authorization, redirect: init.redirect});
    return reply({platform: 'twitch', accessToken: 'tw-access', scopes: ['moderator:read:followers'], identity: 'akasammythepuppy'});
  });
  assert.equal(token, 'tw-access');
  assert.equal(seen[0].url, 'https://akasammythepuppy.me/admin/api/grant/twitch');
  assert.equal(seen[0].authorization, `Bearer ${TOKEN}`);
  assert.equal(seen[0].redirect, 'error', 'a redirect must not carry this token somewhere else');
});

test('Instagram asset metadata survives the grant handoff', async () => {
  const grant = await adminGrant('instagram', env, async () => reply({
    platform: 'instagram', accessToken: 'ig-access', accountId: '17800000000000000',
    tokenType: 'SYSTEM_USER', identity: 'akasammythepuppy', scopes: ['instagram_basic']
  }));
  assert.equal(grant.accessToken, 'ig-access');
  assert.equal(grant.accountId, '17800000000000000');
  assert.equal(grant.tokenType, 'SYSTEM_USER');
});

test('every unusable answer falls back rather than throwing, and says why', async () => {
  for (const [status, body, expected] of [
    [401, {error: 'unauthorized'}, /rejected ADMIN_POLLER_TOKEN/],
    [404, {error: 'unknown_platform'}, /does not know this platform/],
    [503, {error: 'not_configured'}, /not configured/],
    [409, {error: 'not_connected'}, /no usable grant \(not_connected\)/],
    [409, {error: 'refresh_failed'}, /no usable grant \(refresh_failed\)/],
    [200, {}, /returned no token/]
  ]) {
    const log = notes();
    assert.equal(await adminGrant('tiktok', env, async () => reply(body, status), log.report), null, `${status} must fall back`);
    assert.match(log.lines.join(' '), expected);
  }
});

test('an unreachable store is a warning, not a failed run', async () => {
  const log = notes();
  assert.equal(await adminGrant('tiktok', env, async () => { throw new Error('connect ETIMEDOUT'); }, log.report), null);
  assert.match(log.lines.join(' '), /unreachable \(connect ETIMEDOUT\); falling back/);
});

test('a store that hands back a refresh token is refused loudly', async () => {
  // The whole design is that the long-lived credential stays in the Worker. If that ever stops
  // being true, this must be a crash and not a convenience.
  await assert.rejects(
    () => adminGrant('tiktok', env, async () => reply({accessToken: 'a', refreshToken: 'leaked'})),
    /must never return a refresh token/
  );
});

test('a platform name is not a path', async () => {
  await assert.rejects(() => adminGrant('../secrets', env, async () => reply({})), /Unexpected platform name/);
  await assert.rejects(() => adminGrant('tik tok', env, async () => reply({})), /Unexpected platform name/);
});
