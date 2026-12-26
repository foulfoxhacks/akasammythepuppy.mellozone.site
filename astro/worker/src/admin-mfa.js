// The console's second sign-in step (2026-12-26): after GitHub, Discord or Google, an authenticator
// code, a passkey or a backup code. Any one of them passes; Sammy chose "both, you choose each time".
//
// - Nothing changes until a factor is enrolled. With none, signing in works as before.
// - The factors are kept sealed (sealed.js, ADMIN_GRANT_KEY) in ADMIN_GRANTS under one key. The
//   console never holds them: it asks the creator Worker's backend (admin-connections.js /mfa/*).
// - Authenticator codes are TOTP (RFC 6238: HMAC-SHA1, 30 seconds, 6 digits), accepted one step
//   either side, and a code's step can't be used twice.
// - Passkeys are WebAuthn with attestation "none". The browser hands over the public key in SPKI
//   form (getPublicKey()), so no CBOR is parsed here; only the fixed layout of authenticator data.
// - Backup codes are ten single-use codes, stored as SHA-256 hashes, shown once.
// - ADMIN_MFA_OFF=true on the Worker switches the step off: the way back in if every factor and
//   backup code is lost. It is set only in the Cloudflare dashboard, never from the console.

import { base64url, encoder, fromBase64url, seal, unseal } from './sealed.js';

export const FACTORS_KEY = 'mfa:factors';
export const TOTP_PENDING_KEY = 'mfa:totp-pending';
export const REGISTER_CHALLENGE_KEY = 'mfa:webauthn:register';
export const authChallengeKey = (nonce) => `mfa:webauthn:auth:${nonce}`;
export const attemptsKey = (nonce) => `mfa:attempts:${nonce}`;
export const PENDING_TTL_SECONDS = 600;
export const CHALLENGE_TTL_SECONDS = 300;
export const MAX_ATTEMPTS = 5;
export const BACKUP_CODE_COUNT = 10;
const STEP_MS = 30000;
const ALGORITHMS = new Set([-7, -257]);

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(bytes) {
  let bits = 0, value = 0, out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const char of clean) {
    const index = B32.indexOf(char);
    if (index < 0) throw new TypeError('Not base32.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}

const random = (length) => crypto.getRandomValues(new Uint8Array(length));
const sha256 = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof bytes === 'string' ? encoder.encode(bytes) : bytes));
const hex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const same = (a, b) => a.length === b.length && a.every((value, index) => value === b[index]);

// ---------------------------------------------------------------------------- TOTP

export const newTotpSecret = () => base32Encode(random(20));

export async function hotp(secret, counter) {
  const key = await crypto.subtle.importKey('raw', base32Decode(secret), {name: 'HMAC', hash: 'SHA-1'}, false, ['sign']);
  const message = new Uint8Array(8);
  let rest = counter;
  for (let index = 7; index >= 0; index -= 1) { message[index] = rest % 256; rest = Math.floor(rest / 256); }
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, message));
  const offset = digest[19] & 15;
  const number = ((digest[offset] & 127) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(number % 1000000).padStart(6, '0');
}

/** The step a code matches (now, or one either side), or null. A step at or before `lastStep` never matches. */
export async function verifyTotp(secret, code, now = Date.now(), lastStep = -1) {
  const digits = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(digits)) return null;
  const current = Math.floor(now / STEP_MS);
  for (const step of [current - 1, current, current + 1]) {
    if (step <= lastStep) continue;
    if (await hotp(secret, step) === digits) return step;
  }
  return null;
}

/** The otpauth:// address an authenticator app reads (as a QR code or a link). */
export const otpauthUri = (secret, account = 'foulfoxhacks') =>
  `otpauth://totp/${encodeURIComponent(`Sammy admin:${account}`)}?secret=${secret}&issuer=${encodeURIComponent('Sammy admin')}&algorithm=SHA1&digits=6&period=30`;

// ---------------------------------------------------------------------------- backup codes

const normaliseBackup = (code) => String(code ?? '').toLowerCase().replace(/[^a-z2-7]/g, '');

/** Ten fresh codes ("abcde-fghij"), and the hashes to keep. */
export async function newBackupCodes(count = BACKUP_CODE_COUNT) {
  const codes = Array.from({length: count}, () => {
    const text = base32Encode(random(7)).slice(0, 10).toLowerCase();
    return `${text.slice(0, 5)}-${text.slice(5)}`;
  });
  return {codes, hashes: await Promise.all(codes.map(async (code) => hex(await sha256(normaliseBackup(code)))))};
}

/** The hashes left once `code` is used, or null if it isn't one of them. */
export async function useBackupCode(hashes, code) {
  const clean = normaliseBackup(code);
  if (clean.length !== 10) return null;
  const hash = hex(await sha256(clean));
  return hashes.includes(hash) ? hashes.filter((item) => item !== hash) : null;
}

// ---------------------------------------------------------------------------- storage

const EMPTY = Object.freeze({totp: null, passkeys: [], backup: []});

export async function readFactors(env) {
  try {
    const stored = await env.ADMIN_GRANTS.get(FACTORS_KEY);
    const value = stored ? await unseal(env, stored) : null;
    return value ? {totp: value.totp ?? null, passkeys: value.passkeys ?? [], backup: value.backup ?? []} : {...EMPTY, passkeys: [], backup: []};
  } catch {
    // A sealed value that can't be opened is not "no factors": refusing is safer than skipping the step.
    return {broken: true, totp: null, passkeys: [], backup: []};
  }
}

export const writeFactors = async (env, factors) => env.ADMIN_GRANTS.put(FACTORS_KEY, await seal(env, {totp: factors.totp, passkeys: factors.passkeys, backup: factors.backup}));

/** Whether signing in needs the second step: a factor is enrolled and the step isn't switched off. */
export function stepRequired(env, factors) {
  if (String(env.ADMIN_MFA_OFF ?? '') === 'true') return false;
  return Boolean(factors.broken || factors.totp || factors.passkeys.length);
}

/** What the console may show: which factors exist, never a secret. */
export const factorSummary = (env, factors) => ({
  required: stepRequired(env, factors),
  switchedOff: String(env.ADMIN_MFA_OFF ?? '') === 'true',
  broken: Boolean(factors.broken),
  totp: factors.totp ? {addedAt: factors.totp.addedAt} : null,
  passkeys: factors.passkeys.map(({id, name, addedAt, lastUsedAt}) => ({id, name, addedAt, lastUsedAt: lastUsedAt ?? null})),
  backupLeft: factors.backup.length
});

// ---------------------------------------------------------------------------- WebAuthn

export function relyingParty(origin) {
  const url = new URL(origin);
  return {id: url.hostname, origin: url.origin, name: 'Sammy admin'};
}

export async function registrationOptions(rp, login, passkeys, challenge = base64url(random(32))) {
  return {
    challenge,
    rp: {id: rp.id, name: rp.name},
    user: {id: base64url(await sha256(`admin:${login}`)), name: login, displayName: 'Sammy'},
    pubKeyCredParams: [{type: 'public-key', alg: -7}, {type: 'public-key', alg: -257}],
    authenticatorSelection: {residentKey: 'preferred', userVerification: 'preferred'},
    attestation: 'none',
    excludeCredentials: passkeys.map(({id}) => ({type: 'public-key', id})),
    timeout: 120000
  };
}

export const authenticationOptions = (rp, passkeys, challenge = base64url(random(32))) => ({
  challenge,
  rpId: rp.id,
  allowCredentials: passkeys.map(({id}) => ({type: 'public-key', id})),
  userVerification: 'preferred',
  timeout: 120000
});

function clientData(encoded, type, challenge, rp) {
  let data;
  try { data = JSON.parse(new TextDecoder().decode(fromBase64url(encoded))); } catch { return 'The browser’s answer couldn’t be read.'; }
  if (data.type !== type) return 'The browser answered a different request.';
  if (data.challenge !== challenge) return 'The passkey request expired. Try again.';
  if (data.origin !== rp.origin || data.crossOrigin === true) return 'The passkey answered for another site.';
  return null;
}

/** Flags and counter from authenticator data, after checking it is for this site. */
async function authenticatorData(encoded, rp) {
  let bytes;
  try { bytes = fromBase64url(encoded); } catch { return {error: 'The passkey’s data couldn’t be read.'}; }
  if (bytes.length < 37) return {error: 'The passkey’s data is too short.'};
  if (!same(bytes.slice(0, 32), await sha256(rp.id))) return {error: 'The passkey belongs to another site.'};
  const flags = bytes[32];
  if (!(flags & 1)) return {error: 'The passkey wasn’t confirmed on the device.'};
  const counter = ((bytes[33] << 24) | (bytes[34] << 16) | (bytes[35] << 8) | bytes[36]) >>> 0;
  return {bytes, flags, counter};
}

const importKey = (spki, alg) => crypto.subtle.importKey('spki', spki,
  alg === -7 ? {name: 'ECDSA', namedCurve: 'P-256'} : {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);

/**
 * Checks a new passkey (navigator.credentials.create with getPublicKey() and
 * getAuthenticatorData()) and returns the record to keep, or {error}.
 */
export async function verifyRegistration(answer, challenge, rp, {now = Date.now(), name = ''} = {}) {
  const problem = clientData(answer?.clientDataJSON, 'webauthn.create', challenge, rp);
  if (problem) return {error: problem};
  const data = await authenticatorData(answer?.authenticatorData, rp);
  if (data.error) return data;
  if (!(data.flags & 64) || data.bytes.length < 55) return {error: 'The passkey sent no credential.'};
  const idLength = (data.bytes[53] << 8) | data.bytes[54];
  const credential = data.bytes.slice(55, 55 + idLength);
  if (credential.length !== idLength || base64url(credential) !== answer?.rawId) return {error: 'The passkey’s id doesn’t match.'};
  const alg = Number(answer?.publicKeyAlgorithm);
  if (!ALGORITHMS.has(alg)) return {error: 'This passkey uses a kind of key the console doesn’t accept.'};
  try { await importKey(fromBase64url(answer.publicKey), alg); } catch { return {error: 'The passkey’s public key couldn’t be read.'}; }
  return {passkey: {
    id: answer.rawId, publicKey: answer.publicKey, alg, counter: data.counter,
    name: String(name || 'Passkey').replace(/[^\p{L}\p{N} ._'’-]/gu, '').slice(0, 40) || 'Passkey',
    addedAt: new Date(now).toISOString()
  }};
}

/** An ECDSA signature from DER (what WebAuthn sends) to raw r||s (what WebCrypto checks). */
export function derToRaw(der, size = 32) {
  if (der[0] !== 0x30) throw new TypeError('Not a DER signature.');
  let offset = 2;
  const part = () => {
    if (der[offset] !== 0x02) throw new TypeError('Not a DER integer.');
    const length = der[offset + 1];
    let value = der.slice(offset + 2, offset + 2 + length);
    offset += 2 + length;
    while (value.length > size && value[0] === 0) value = value.slice(1);
    if (value.length > size) throw new TypeError('Integer too long.');
    const padded = new Uint8Array(size);
    padded.set(value, size - value.length);
    return padded;
  };
  const r = part();
  const s = part();
  const raw = new Uint8Array(size * 2);
  raw.set(r);
  raw.set(s, size);
  return raw;
}

/** Checks a passkey sign-in; returns {passkeys} with its counter and last use updated, or {error}. */
export async function verifyAuthentication(answer, challenge, rp, passkeys, {now = Date.now()} = {}) {
  const passkey = passkeys.find((item) => item.id === answer?.rawId);
  if (!passkey) return {error: 'That passkey isn’t one of the console’s.'};
  const problem = clientData(answer?.clientDataJSON, 'webauthn.get', challenge, rp);
  if (problem) return {error: problem};
  const data = await authenticatorData(answer?.authenticatorData, rp);
  if (data.error) return data;
  if (data.counter !== 0 && passkey.counter !== 0 && data.counter <= passkey.counter) return {error: 'This passkey looks copied: its counter went backwards.'};
  let valid = false;
  try {
    const key = await importKey(fromBase64url(passkey.publicKey), passkey.alg);
    const signed = new Uint8Array([...data.bytes, ...await sha256(fromBase64url(answer.clientDataJSON))]);
    const signature = fromBase64url(answer.signature);
    valid = passkey.alg === -7
      ? await crypto.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, key, derToRaw(signature), signed)
      : await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed);
  } catch {
    valid = false;
  }
  if (!valid) return {error: 'The passkey’s signature didn’t check out.'};
  return {passkeys: passkeys.map((item) => item.id === passkey.id ? {...item, counter: data.counter, lastUsedAt: new Date(now).toISOString()} : item)};
}
