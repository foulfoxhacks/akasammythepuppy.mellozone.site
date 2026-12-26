// The Security page's sign-in step panel (components/SignInSteps.astro). The factors themselves
// live in the creator Worker (astro/worker/src/admin-mfa.js) and are changed only through its
// backend (/mfa/*), which needs a sign-in from the last 15 minutes for every change.
import { backendAnswer, failureText, BackendError } from './backend.js';

export const REAUTH = '/admin/reauth?next=%2Fadmin%2Fsecurity';

export const MFA_ACTIONS = new Set(['totp-start', 'totp-confirm', 'totp-remove', 'passkey-options', 'passkey-add', 'passkey-remove', 'backup-new']);

const PATHS = {
  'totp-start': '/mfa/totp/start',
  'totp-confirm': '/mfa/totp/confirm',
  'totp-remove': '/mfa/totp/remove',
  'passkey-options': '/mfa/passkey/options',
  'passkey-add': '/mfa/passkey/add',
  'passkey-remove': '/mfa/passkey/remove',
  'backup-new': '/mfa/backup/new'
};

// What the audit log records: the change, never a key, code or passkey.
const AUDIT = {
  'totp-confirm': { action: 'mfa.totp.add', target: 'authenticator app' },
  'totp-remove': { action: 'mfa.totp.remove', target: 'authenticator app' },
  'passkey-add': { action: 'mfa.passkey.add', target: 'passkey' },
  'passkey-remove': { action: 'mfa.passkey.remove', target: 'passkey' },
  'backup-new': { action: 'mfa.backup.renew', target: 'backup codes' }
};

function bodyFor(action, form) {
  if (action === 'totp-confirm') return { code: String(form.get('code') ?? '') };
  if (action === 'passkey-remove') return { id: String(form.get('id') ?? '') };
  if (action === 'passkey-add') {
    let answer = null;
    try { answer = JSON.parse(String(form.get('answer') ?? '')); } catch {}
    return { answer, name: String(form.get('name') ?? '').slice(0, 40) };
  }
  return {};
}

/**
 * Makes one change and says what the page should do: {redirect}, {json} (the passkey options the
 * page's script asks for), or {message|error, shown, audit, status}.
 */
export async function mfaChange(env, request, action, form) {
  const { status, data } = await backendAnswer(env, request, PATHS[action], { method: 'POST', body: bodyFor(action, form) });
  const stale = status === 403 && data?.error === 'stale_sign_in';
  if (action === 'passkey-options') {
    if (stale) return { json: { error: 'stale_sign_in', reauth: REAUTH }, status: 403 };
    return status === 200 ? { json: data } : { json: { error: 'The passkey request couldn’t start.' }, status: 502 };
  }
  if (stale) return { redirect: REAUTH };
  if (status !== 200 || !data) {
    return { error: failureText(new BackendError(data?.error ?? '', status), 'That change couldn’t be saved just now. Try again in a minute.'), status: status >= 400 && status < 500 ? status : 502 };
  }
  const audit = AUDIT[action] ?? null;
  if (action === 'totp-start') return { shown: { totp: { secret: data.secret, uri: data.uri } } };
  const codes = Array.isArray(data.codes) ? data.codes : null;
  const messages = {
    'totp-confirm': 'Authenticator app added. Signing in now asks for its code, a passkey or a backup code.',
    'totp-remove': 'Authenticator app removed.',
    'passkey-add': `Passkey “${data.name ?? 'Passkey'}” added.`,
    'passkey-remove': 'Passkey removed.',
    'backup-new': 'New backup codes made. The old ones no longer work.'
  };
  return { message: messages[action], shown: codes ? { codes } : null, audit };
}
