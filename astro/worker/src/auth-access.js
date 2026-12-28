// Authentication security records, not advertising or fingerprinting. Only the creator Worker
// can decrypt IP addresses. No request URL, arbitrary submitted value, credential or cookie is stored.
import { isIP } from 'node:net';
import { encoder, base64url, fromBase64url } from './sealed.js';

export const MELLO_GUILD = '1483048984745345099';
export const MELLO_INVITE = 'https://discord.gg/9F5WjyaArC';
export const AUTH_NOTICE = 'Sign-in security records include your device and browser type, network, IP address and sign-in result. Full IP addresses are encrypted for 30 days; other security history is kept for 90 days.';
const DAY = 86400000;
const validId = /^\d{17,20}$/;
const validRef = /^[a-f0-9]{64}$/;
const states = new Set(['yes','no','unknown','pending']);
const providers = new Set(['github','discord','google']);
const bounded = (v, max = 120) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').slice(0,max) || null : null;
const cutoff = (now, days) => new Date(now - days * DAY).toISOString();
const iso = now => new Date(now).toISOString();

export function describeClient(request) {
  const ua = (request.headers.get('user-agent') || '').slice(0,512);
  const version = (pattern) => ua.match(pattern)?.[1]?.replaceAll('_','.') || '';
  const os = /Android/i.test(ua) ? `Android ${version(/Android ([\d.]+)/i)}` : /iPhone|iPad/i.test(ua) ? `iOS/iPadOS ${version(/OS ([\d_]+)/i)}` : /Windows NT/i.test(ua) ? `Windows NT ${version(/Windows NT ([\d.]+)/i)}` : /Mac OS X/i.test(ua) ? `macOS ${version(/Mac OS X ([\d_]+)/i)}` : /CrOS/i.test(ua) ? 'ChromeOS' : /Linux/i.test(ua) ? 'Linux' : 'Unknown';
  const browser = /Edg(?:A|iOS)?\//.test(ua) ? `Edge ${version(/Edg(?:A|iOS)?\/([\d.]+)/)}` : /Firefox|FxiOS/.test(ua) ? `Firefox ${version(/(?:Firefox|FxiOS)\/([\d.]+)/)}` : /Chrome|CriOS/.test(ua) ? `Chrome ${version(/(?:Chrome|CriOS)\/([\d.]+)/)}` : /Safari/.test(ua) ? `Safari ${version(/Version\/([\d.]+)/)}` : 'Unknown';
  const model = (request.headers.get('sec-ch-ua-model') || '').match(/^"([a-zA-Z0-9 ._+()-]{1,64})"$/)?.[1];
  const device = model || (/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? ( /Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /Windows|Macintosh|Linux|CrOS/.test(ua) ? 'Computer' : 'Unknown');
  // These are reported hints, not a verified device identifier or hostname.
  return {device, os: os.trim(), browser: browser.trim()};
}

export function networkInfo(request) {
  // Never trust X-Forwarded-For or user-provided VPN/device claims. CF metadata is absent in tests
  // and some internal requests; treat those as unknown, not as a negative detection.
  const cf = request.cf;
  const raw = cf ? (request.headers.get('cf-connecting-ip') || '') : '';
  const kind = isIP(raw);
  const ip = kind ? raw : null;
  let prefix = null;
  if (kind === 4) prefix = `${raw.split('.').slice(0,3).join('.')}.0/24`;
  if (kind === 6) {
    const normalized = new URL(`http://[${raw}]/`).hostname.slice(1,-1);
    const [left,right] = normalized.split('::');
    const a = left ? left.split(':') : [], b = right ? right.split(':') : [];
    const parts = right === undefined ? a : [...a,...Array(8-a.length-b.length).fill('0'),...b];
    prefix = `${parts.slice(0,3).join(':')}::/48`;
  }
  const network = bounded(cf?.asOrganization);
  const country = /^[A-Z]{2}$/.test(cf?.country ?? '') ? cf.country : null;
  const asn = Number.isInteger(cf?.asn) && cf.asn > 0 && cf.asn <= 4294967295 ? cf.asn : null;
  const tor = cf?.country === 'T1';
  const hint = network && /vpn|proxy|hosting|datacenter|data center|cloud computing/i.test(network);
  return {ip, prefix, country, asn, network, vpn: tor ? 'detected' : 'unknown', evidence: tor ? 'Cloudflare Tor network code; not proof of a VPN' : hint ? 'Network organization suggests hosting or proxy; unverified' : 'No reliable VPN signal available'};
}

async function key(env) {
  if (!env.ADMIN_SESSION_KEY) return null;
  const base = await crypto.subtle.importKey('raw',encoder.encode(env.ADMIN_SESSION_KEY),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encoder.encode('akasammythepuppy.me'),info:encoder.encode('auth-access-ip-v1')},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function encryptIp(env, ip) {
  if (!ip || !isIP(ip)) return null;
  const k = await key(env);
  if (!k) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({name:'AES-GCM',iv},k,encoder.encode(ip));
  return `1.${base64url(iv)}.${base64url(data)}`;
}
export async function decryptIp(env, cipher) {
  if (!cipher) return null;
  const [v,iv,data] = cipher.split('.');
  if (v !== '1') return null;
  try { const k = await key(env); if (!k) return null;
    const value = new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:fromBase64url(iv)},k,fromBase64url(data)));
    return isIP(value) ? value : null;
  } catch { return null; }
}

export async function sessionReference(sid) {
  if (!sid) return null;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(sid)))].map(b=>b.toString(16).padStart(2,'0')).join('');
}

export async function recordAuth(env, request, {surface, provider, outcome, accountId = null, registered = 'unknown', membership = 'unknown', sessionRef = null}, now = Date.now()) {
  if (!env.SITE_DB || request.method === 'HEAD') return false;
  try {
    const d = describeClient(request), n = networkInfo(request);
    // A public login endpoint can be hammered without completing OAuth. Cap repeated anonymous
    // history writes using the existing edge limiter, with a distinct key from form submissions.
    // Successful, identified and session events are never sampled here.
    if (!accountId && n.ip && env.REPORT_LIMIT && ['attempt','failure','denied'].includes(outcome)) {
      const limit = await env.REPORT_LIMIT.limit({key:`auth-history:${surface}:${n.ip}`});
      if (!limit.success) return false;
    }
    const ciphertext = await encryptIp(env,n.ip);
    const account = surface === 'community' ? (validId.test(accountId ?? '') ? accountId : null) : (registered === 'yes' ? bounded(accountId,64) : null);
    await env.SITE_DB.prepare(`INSERT INTO auth_access_events (at,surface,provider,outcome,account_id,registered,membership,session_ref,device,os,browser,ip_prefix,ip_cipher,country,asn,network,vpn,evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(iso(now),surface,providers.has(provider)?provider:'unknown',outcome,account,states.has(registered)&&registered!=='pending'?registered:'unknown',states.has(membership)?membership:'unknown',validRef.test(sessionRef??'')?sessionRef:null,d.device,d.os,d.browser,n.prefix,ciphertext,n.country,n.asn,n.network,n.vpn,n.evidence).run();
    return true;
  } catch { console.warn('Authentication security history write failed'); return false; }
}

export async function communityAccount(env, uid, member, now = Date.now()) {
  if (!env.SITE_DB || !validId.test(uid)) return null;
  if (member === 'yes') await env.SITE_DB.prepare(`INSERT INTO community_accounts(discord_id,registered_at,last_verified_at) VALUES (?,?,?) ON CONFLICT(discord_id) DO UPDATE SET last_verified_at=excluded.last_verified_at`).bind(uid,iso(now),iso(now)).run();
  return env.SITE_DB.prepare('SELECT discord_id,blocked_at FROM community_accounts WHERE discord_id=?').bind(uid).first();
}

export async function createCommunitySession(env, uid, exp, now = Date.now()) {
  const ref = await sessionReference(crypto.randomUUID());
  await env.SITE_DB.prepare('INSERT INTO community_sessions(session_ref,discord_id,expires_at,last_seen_at) VALUES (?,?,?,?)').bind(ref,uid,iso(exp),iso(now)).run();
  return ref;
}

export async function communitySession(env, pass, request, now = Date.now()) {
  // Old passes lack a server-side session; sign in again to get revocation support.
  if (!validRef.test(pass?.sid ?? '')) return false;
  try {
    const row = await env.SITE_DB.prepare(`SELECT s.last_seen_at FROM community_sessions s JOIN community_accounts a ON a.discord_id=s.discord_id WHERE s.session_ref=? AND s.discord_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND a.blocked_at IS NULL`).bind(pass.sid,pass.uid,iso(now)).first();
    if (!row) return false;
    if (Date.parse(row.last_seen_at)<now-60000) {
      const result=await env.SITE_DB.prepare('UPDATE community_sessions SET last_seen_at=? WHERE session_ref=? AND last_seen_at=? AND revoked_at IS NULL').bind(iso(now),pass.sid,row.last_seen_at).run();
      if (result.meta.changes) await recordAuth(env,request,{surface:'community',provider:'discord',outcome:'access',accountId:pass.uid,registered:'yes',membership:'unknown',sessionRef:pass.sid},now);
    }
    return true;
  } catch { return false; }
}

export async function revokeCommunitySession(env, ref, now = Date.now()) {
  if (!env.SITE_DB || !validRef.test(ref??'')) return false;
  const result=await env.SITE_DB.prepare('UPDATE community_sessions SET revoked_at=? WHERE session_ref=? AND revoked_at IS NULL').bind(iso(now),ref).run();
  return Boolean(result.meta.changes);
}

export async function listAccess(env,{before, surface, outcome, account}={},now=Date.now()) {
  const conditions=['at >= ?'], args=[cutoff(now,90)];
  if (Number.isSafeInteger(before)&&before>0) {conditions.push('id < ?'); args.push(before);}
  if (['admin','community'].includes(surface)) {conditions.push('surface=?'); args.push(surface);}
  if (['attempt','success','denied','failure','mfa','logout','access','revoked','blocked'].includes(outcome)) {conditions.push('outcome=?'); args.push(outcome);}
  if (account && /^[\w.-]{1,64}$/.test(account)) {conditions.push('account_id=?'); args.push(account);}
  const {results}=await env.SITE_DB.prepare(`SELECT id,at,surface,provider,outcome,account_id,registered,membership,session_ref,device,os,browser,ip_prefix,country,asn,network,vpn,evidence,flagged,CASE WHEN ip_cipher IS NOT NULL AND at>=? THEN 1 ELSE 0 END AS ip_available FROM auth_access_events WHERE ${conditions.join(' AND ')} ORDER BY id DESC LIMIT 51`).bind(cutoff(now,30),...args).all();
  return {rows:results.slice(0,50),next:results.length>50?results[49].id:null};
}

export async function revealAccessIp(env,id,now=Date.now()) {
  if (!Number.isSafeInteger(id)||id<=0) return null;
  const row=await env.SITE_DB.prepare('SELECT ip_cipher FROM auth_access_events WHERE id=? AND at>=?').bind(id,cutoff(now,30)).first();
  return decryptIp(env,row?.ip_cipher);
}

export async function moderateAccess(env,{action,id,uid,ref},now=Date.now()) {
  if (['flag','unflag'].includes(action) && Number.isSafeInteger(id)&&id>0) {
    return Boolean((await env.SITE_DB.prepare('UPDATE auth_access_events SET flagged=? WHERE id=? AND at>=?').bind(action==='flag'?1:0,id,cutoff(now,90)).run()).meta.changes);
  }
  if (action==='revoke') return revokeCommunitySession(env,ref,now);
  if (['block','unblock'].includes(action)&&validId.test(uid??'')) {
    const statements=[env.SITE_DB.prepare('UPDATE community_accounts SET blocked_at=? WHERE discord_id=?').bind(action==='block'?iso(now):null,uid)];
    if(action==='block') statements.push(env.SITE_DB.prepare('UPDATE community_sessions SET revoked_at=? WHERE discord_id=? AND revoked_at IS NULL').bind(iso(now),uid));
    const result=await env.SITE_DB.batch(statements);
    return Boolean(result[0].meta.changes);
  }
  return false;
}

export async function purgeAccess(env,now=Date.now()) {
  if (!env.SITE_DB) return 'SITE_DB is not bound.';
  await env.SITE_DB.batch([
    env.SITE_DB.prepare('UPDATE auth_access_events SET ip_cipher=NULL WHERE ip_cipher IS NOT NULL AND at<?').bind(cutoff(now,30)),
    env.SITE_DB.prepare('DELETE FROM auth_access_events WHERE at<?').bind(cutoff(now,90)),
    env.SITE_DB.prepare('DELETE FROM community_sessions WHERE expires_at<?').bind(iso(now))
  ]);
  return 'Authentication history retention applied (30-day encrypted IP, 90-day history).';
}
