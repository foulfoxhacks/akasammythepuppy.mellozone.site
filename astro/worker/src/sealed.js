// Encrypting what the Worker keeps in KV, so a leaked namespace listing is not a leak of its contents.
// Platform grants and reports both go through here. Same scheme as the social-token-state file the
// poller already writes.

export const encoder = new TextEncoder();
export const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const fromBase64url = (value) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function aesKey(hex) {
  if (!/^[0-9a-f]{64}$/i.test(String(hex || ''))) throw new Error('ADMIN_GRANT_KEY must be 64 hex characters');
  const raw = Uint8Array.from(hex.match(/../g).map((byte) => Number.parseInt(byte, 16)));
  return crypto.subtle.importKey('raw', raw, {name: 'AES-GCM'}, false, ['encrypt', 'decrypt']);
}

export async function seal(env, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await aesKey(env.ADMIN_GRANT_KEY), encoder.encode(JSON.stringify(value)));
  return JSON.stringify({v: 1, iv: base64url(iv), data: base64url(data)});
}

export async function unseal(env, stored) {
  if (!stored) return null;
  const wrapper = JSON.parse(stored);
  if (wrapper.v !== 1 || !wrapper.iv || !wrapper.data) return null;
  const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromBase64url(wrapper.iv)}, await aesKey(env.ADMIN_GRANT_KEY), fromBase64url(wrapper.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
