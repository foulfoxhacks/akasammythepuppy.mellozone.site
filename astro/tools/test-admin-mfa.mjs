// The console's second sign-in step (worker/src/admin-mfa.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, generateKeyPairSync, sign as nodeSign, createHash } from 'node:crypto';
import {
  base32Decode, base32Encode, derToRaw, factorSummary, hotp, newBackupCodes, newTotpSecret, otpauthUri, readFactors, relyingParty,
  stepRequired, useBackupCode, verifyAuthentication, verifyRegistration, verifyTotp, writeFactors, FACTORS_KEY
} from '../worker/src/admin-mfa.js';

const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const rp = relyingParty('https://akasammythepuppy.me');
const kv = () => { const map = new Map(); return {map, get: async (k) => map.get(k) ?? null, put: async (k, v) => { map.set(k, v); }, delete: async (k) => { map.delete(k); }}; };

test('TOTP matches RFC 6238 and refuses reused, stale and malformed codes', async () => {
  const secret = base32Encode(new TextEncoder().encode('12345678901234567890'));
  assert.equal(await hotp(secret, 1), '287082', 'RFC 6238 SHA-1 vector at T=59 (last six digits of 94287082)');
  assert.equal(await hotp(secret, Math.floor(1111111109 / 30)), '081804');
  const now = 1111111109 * 1000;
  const step = await verifyTotp(secret, '081804', now);
  assert.equal(step, Math.floor(1111111109 / 30));
  assert.equal(await verifyTotp(secret, '081804', now, step), null, 'a code works once');
  assert.equal(await verifyTotp(secret, '081804', now + 5 * 60000), null, 'an old code expires');
  assert.equal(await verifyTotp(secret, '08180', now), null);
  assert.deepEqual([...base32Decode(base32Encode(new Uint8Array([1, 2, 3, 250])))], [1, 2, 3, 250]);
  assert.match(newTotpSecret(), /^[A-Z2-7]{32}$/);
  assert.match(otpauthUri('ABC'), /^otpauth:\/\/totp\/Sammy%20admin%3Afoulfoxhacks\?secret=ABC&issuer=Sammy%20admin/);
});

test('backup codes work once each and are stored only as hashes', async () => {
  const {codes, hashes} = await newBackupCodes();
  assert.equal(codes.length, 10);
  assert.ok(codes.every((code) => /^[a-z2-7]{5}-[a-z2-7]{5}$/.test(code)));
  assert.ok(hashes.every((hash) => /^[0-9a-f]{64}$/.test(hash) && !codes.includes(hash)));
  const left = await useBackupCode(hashes, codes[3].toUpperCase().replace('-', ' '));
  assert.equal(left.length, 9);
  assert.equal(await useBackupCode(left, codes[3]), null);
  assert.equal(await useBackupCode(hashes, 'nope'), null);
});

test('factors are sealed, and the step is required only once one is enrolled', async () => {
  const env = {ADMIN_GRANTS: kv(), ADMIN_GRANT_KEY: 'cd'.repeat(32)};
  const none = await readFactors(env);
  assert.equal(stepRequired(env, none), false);
  await writeFactors(env, {totp: {secret: 'JBSWY3DPEHPK3PXP', lastStep: 0, addedAt: '2026-12-26'}, passkeys: [], backup: ['x']});
  assert.ok(!env.ADMIN_GRANTS.map.get(FACTORS_KEY).includes('JBSWY3DPEHPK3PXP'), 'the secret is sealed');
  const saved = await readFactors(env);
  assert.equal(saved.totp.secret, 'JBSWY3DPEHPK3PXP');
  assert.equal(stepRequired(env, saved), true);
  assert.equal(stepRequired({...env, ADMIN_MFA_OFF: 'true'}, saved), false, 'the dashboard switch is the way back in');
  const summary = factorSummary(env, saved);
  assert.ok(!JSON.stringify(summary).includes('JBSWY3DPEHPK3PXP'));
  assert.equal(summary.backupLeft, 1);
  env.ADMIN_GRANTS.map.set(FACTORS_KEY, 'garbage');
  assert.equal(stepRequired(env, await readFactors(env)), true, 'unreadable factors never skip the step');
});

function authData({counter = 0, credential = null, publicKeyFlags = 0x05} = {}) {
  const parts = [createHash('sha256').update(rp.id).digest(), Buffer.from([credential ? publicKeyFlags | 0x40 : publicKeyFlags]), Buffer.from([counter >>> 24, (counter >>> 16) & 255, (counter >>> 8) & 255, counter & 255])];
  if (credential) parts.push(Buffer.alloc(16), Buffer.from([credential.length >> 8, credential.length & 255]), credential);
  return Buffer.concat(parts);
}
const client = (type, challenge, origin = rp.origin) => Buffer.from(JSON.stringify({type, challenge, origin, crossOrigin: false}));

test('a passkey registers and signs in, and a wrong site, challenge, signature or counter is refused', async () => {
  const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve: 'P-256'});
  const credential = Buffer.from('credential-id-0001');
  const registration = {
    rawId: b64u(credential), publicKeyAlgorithm: -7,
    publicKey: b64u(publicKey.export({type: 'spki', format: 'der'})),
    authenticatorData: b64u(authData({credential})),
    clientDataJSON: b64u(client('webauthn.create', 'reg-challenge'))
  };
  const {passkey} = await verifyRegistration(registration, 'reg-challenge', rp, {name: 'Phone <script>'});
  assert.equal(passkey.name, 'Phone script');
  assert.match((await verifyRegistration(registration, 'other', rp)).error, /expired/);
  assert.match((await verifyRegistration({...registration, clientDataJSON: b64u(client('webauthn.create', 'reg-challenge', 'https://evil.example'))}, 'reg-challenge', rp)).error, /another site/);
  assert.match((await verifyRegistration({...registration, publicKeyAlgorithm: -8}, 'reg-challenge', rp)).error, /kind of key/);

  const signIn = (counter, challenge = 'auth-challenge', key = privateKey) => {
    const data = authData({counter});
    const clientData = client('webauthn.get', challenge);
    const signature = nodeSign('sha256', Buffer.concat([data, createHash('sha256').update(clientData).digest()]), key);
    return {rawId: b64u(credential), authenticatorData: b64u(data), clientDataJSON: b64u(clientData), signature: b64u(signature)};
  };
  const ok = await verifyAuthentication(signIn(5), 'auth-challenge', rp, [passkey], {now: Date.parse('2026-12-26T12:00:00Z')});
  assert.equal(ok.error, undefined);
  assert.equal(ok.passkeys[0].counter, 5);
  assert.equal(ok.passkeys[0].lastUsedAt, '2026-12-26T12:00:00.000Z');
  assert.match((await verifyAuthentication(signIn(5), 'auth-challenge', rp, ok.passkeys)).error, /counter went backwards/);
  assert.match((await verifyAuthentication(signIn(6), 'stale', rp, ok.passkeys)).error, /expired/);
  const other = generateKeyPairSync('ec', {namedCurve: 'P-256'}).privateKey;
  assert.match((await verifyAuthentication(signIn(7, 'auth-challenge', other), 'auth-challenge', rp, ok.passkeys)).error, /signature/);
  assert.match((await verifyAuthentication({...signIn(8), rawId: 'unknown'}, 'auth-challenge', rp, ok.passkeys)).error, /isn’t one/);
});

test('DER signatures convert to raw r||s, stripping and padding', () => {
  const der = Uint8Array.from([0x30, 8, 0x02, 2, 0x00, 0x81, 0x02, 2, 0x01, 0x02]);
  const raw = derToRaw(der, 4);
  assert.deepEqual([...raw], [0, 0, 0, 0x81, 0, 0, 1, 2]);
});
