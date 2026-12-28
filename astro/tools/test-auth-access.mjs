import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describeClient,networkInfo,encryptIp,decryptIp,recordAuth,listAccess,revealAccessIp,purgeAccess,communityAccount,createCommunitySession,communitySession,moderateAccess,MELLO_GUILD,MELLO_INVITE } from '../worker/src/auth-access.js';
import { restrictedRequest,DEFAULT_CONFIG,BASE,CALLBACK_PATH,STATE_COOKIE,PASS_COOKIE } from '../worker/src/restricted.js';
import { backendRequest } from '../worker/src/admin-connections.js';
import { base64url, encoder } from '../worker/src/sealed.js';

const now=Date.parse('2026-12-28T20:00:00Z'), day=86400000, uid='111111111111111111';
const migration=readFileSync(new URL('../migrations/0016_auth_access_history.sql',import.meta.url),'utf8');
function fixture() {
  const db=new DatabaseSync(':memory:'); db.exec(readFileSync(new URL('./site-db.sql',import.meta.url),'utf8'));
  const store=new Map();
  const env={ADMIN_SESSION_KEY:'synthetic-key-for-unit-tests',RESTRICTED_DISCORD_CLIENT_SECRET:'synthetic-test-only',FEEDS:{get:async k=>store.get(k)??null,put:async(k,v)=>store.set(k,v)},SITE_DB:{prepare(sql){const statement=db.prepare(sql);let args=[];const api={bind(...values){args=values;return api;},async all(){return {results:statement.all(...args)};},async first(){return statement.get(...args)??null;},async run(){return {meta:{changes:Number(statement.run(...args).changes)}};}};return api;},async batch(statements){db.exec('BEGIN');try{const result=[];for(const st of statements)result.push(await st.run());db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}}};
  return {env,db};
}

test('numbered migration is additive and exactly matches reference security table definitions',()=>{
  const db=new DatabaseSync(':memory:'),reference=fixture().db;
  db.exec('CREATE TABLE existing(id INTEGER PRIMARY KEY); INSERT INTO existing VALUES(42);');
  db.exec(migration);db.exec(migration);
  const names=['auth_access_events','community_accounts','community_sessions'];
  for(const name of names) {
    const sql='SELECT sql FROM sqlite_schema WHERE name=?';
    assert.equal(db.prepare(sql).get(name).sql.replaceAll('\r\n','\n'),reference.prepare(sql).get(name).sql.replaceAll('\r\n','\n'));
  }
  assert.equal(db.prepare('SELECT id FROM existing').get().id,42);db.close();reference.close();
});
function req(path='/',headers={}) {
  const r=new Request(`https://akasammythepuppy.me${path}`,{headers:{'cf-connecting-ip':'2001:db8::42','user-agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Version/17.4 Mobile Safari/604.1',...headers}});
  Object.defineProperty(r,'cf',{value:{country:'US',asn:64500,asOrganization:'Example network'}});return r;
}

test('metadata is bounded, browser-reported and uses only CF network metadata; compressed IPv6 masks accurately',()=>{
  assert.deepEqual(describeClient(req()),{device:'iPhone',os:'iOS/iPadOS 17.4',browser:'Safari 17.4'});
  assert.equal(networkInfo(req()).prefix,'2001:db8:0::/48');
  assert.equal(networkInfo(req()).vpn,'unknown');
  assert.equal(networkInfo(new Request('https://example.com',{headers:{'cf-connecting-ip':'192.0.2.1','x-forwarded-for':'192.0.2.2'}})).ip,null);
  assert.equal(networkInfo(req('/',{'cf-connecting-ip':'999.999.999.999'})).ip,null);
});

test('encryption is randomized, authenticated, and absent with no key; no raw-IP list disclosure',async()=>{
  const {env,db}=fixture(),ip='2001:db8::42';
  const a=await encryptIp(env,ip),b=await encryptIp(env,ip);
  assert.notEqual(a,b); assert.ok(!a.includes(ip)); assert.equal(await decryptIp(env,a),ip);
  assert.equal(await decryptIp({...env,ADMIN_SESSION_KEY:'wrong'},a),null);assert.equal(await encryptIp({},ip),null);
  await recordAuth(env,req(),{surface:'community',provider:'discord',outcome:'success',accountId:uid,registered:'yes',membership:'yes'},now);
  const row=db.prepare('SELECT * FROM auth_access_events').get();assert.equal(row.account_id,uid);assert.notEqual(row.ip_cipher,ip);
  const page=await listAccess(env,{surface:'community',outcome:'success'},now);assert.equal(page.rows.length,1);assert.ok(!('ip_cipher' in page.rows[0]));assert.equal(page.rows[0].ip_available,1);
  assert.equal(await revealAccessIp(env,row.id,now),ip);assert.equal(await revealAccessIp(env,row.id,now+31*day),null);
  await purgeAccess(env,now+31*day);assert.equal(db.prepare('SELECT ip_cipher FROM auth_access_events').get().ip_cipher,null);
  await purgeAccess(env,now+91*day);assert.equal(db.prepare('SELECT count(*) n FROM auth_access_events').get().n,0);
});

test('membership registration is idempotent, pending/nonmember creates no account; scoped blocks revoke sessions',async()=>{
  const {env,db}=fixture();
  assert.equal(await communityAccount(env,uid,'pending',now),null);assert.equal(await communityAccount(env,uid,'no',now),null);
  await communityAccount(env,uid,'yes',now);await communityAccount(env,uid,'yes',now+1000);
  assert.equal(db.prepare('SELECT count(*) n FROM community_accounts').get().n,1);
  const sid=await createCommunitySession(env,uid,now+day,now); const pass={uid,sid};
  assert.equal(await communitySession(env,pass,req(),now),true);
  assert.equal(await communitySession(env,{uid},req(),now),false);
  assert.equal(await communitySession(env,{uid:'222222222222222222',sid},req(),now),false);
  await moderateAccess(env,{action:'block',uid},now+10);assert.equal(await communitySession(env,pass,req(),now+11),false);
  await moderateAccess(env,{action:'unblock',uid},now+12);assert.equal(await communitySession(env,pass,req(),now+13),false);
  const newer=await createCommunitySession(env,uid,now+day,now+14);assert.equal(await communitySession(env,{uid,sid:newer},req(),now+15),true);
  await moderateAccess(env,{action:'revoke',ref:newer},now+16);assert.equal(await communitySession(env,{uid,sid:newer},req(),now+17),false);
});

async function callback(env,{status=200,pending=false,roles=DEFAULT_CONFIG.roles.map(r=>r.id)}={}) {
  const calls=[];
  const fetchImpl=async(url,init={})=>{calls.push({url:String(url),method:init.method||'GET'});if(url.endsWith('/oauth2/token'))return Response.json({access_token:'synthetic-not-stored'});if(url.includes('/guilds/'))return Response.json(status===200?{user:{id:uid,username:'test'},pending,roles}:{message:'not a member'},{status});if(url.endsWith('/users/@me'))return Response.json({id:uid,username:'test'});if(url.endsWith('/revoke'))return new Response(null,{status:200});return new Response(null,{status:404});};
  const gate=await restrictedRequest(req(BASE),env,{}, {now,fetchImpl});assert.match(await gate.text(),new RegExp(MELLO_INVITE));
  const login=await restrictedRequest(req('/restricted/login'),env,{}, {now,fetchImpl});const cookie=login.headers.getSetCookie()[0].split(';')[0];const state=new URL(login.headers.get('location')).searchParams.get('state');
  const answer=await restrictedRequest(req(`${CALLBACK_PATH}?code=synthetic-code-123&state=${state}`,{cookie}),env,{}, {now,fetchImpl});
  assert.ok(calls.some(c=>c.url.includes(MELLO_GUILD)));assert.ok(calls.some(c=>c.url.endsWith('/revoke')));assert.ok(calls.every(c=>c.method!=='PUT'));
  return answer;
}

test('real restricted callback checks registration separately from age roles, refuses pending and never silently joins',async()=>{
  for(const [opts,reason,count] of [[{status:404},'not-member',0],[{pending:true},'screening',0],[{roles:[]},'no-role',1]]){
    const {env,db}=fixture();const answer=await callback(env,opts);assert.match(answer.headers.get('location'),new RegExp(`result=${reason}`));assert.equal(db.prepare('SELECT count(*) n FROM community_accounts').get().n,count);assert.ok(!answer.headers.getSetCookie().some(c=>c.startsWith(`${PASS_COOKIE}=`)));assert.ok(!JSON.stringify(db.prepare('SELECT * FROM auth_access_events').all()).includes('synthetic-not-stored'));
  }
  const {env,db}=fixture();const answer=await callback(env);assert.equal(answer.headers.get('location'),BASE);const pass=answer.headers.getSetCookie().find(c=>c.startsWith(`${PASS_COOKIE}=`)).split(';')[0];
  assert.equal(db.prepare('SELECT count(*) n FROM community_sessions').get().n,1);
  const gate=await restrictedRequest(req(BASE,{cookie:pass}),env,{}, {now});assert.match(await gate.text(),/Sign out/);
  await moderateAccess(env,{action:'block',uid},now);const refused=await restrictedRequest(req(BASE,{cookie:pass}),env,{}, {now});assert.match(await refused.text(),/Sign in with Discord/);
});

test('sensitive backend requires genuine current owner session, fresh auth and CSRF, audits before revealing IP',async()=>{
  const {env,db}=fixture(),time=Date.now(),epoch=Math.floor(time/1000),sid='synthetic-admin-session-reference';
  await recordAuth(env,req(),{surface:'community',provider:'discord',outcome:'success',accountId:uid,registered:'yes',membership:'yes'},time);
  db.prepare('INSERT INTO admin_sessions(sid,login,via,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?)').run(sid,'foulfoxhacks','github',new Date(time).toISOString(),new Date(time).toISOString(),new Date(time+day).toISOString());
  const key=await crypto.subtle.importKey('raw',encoder.encode(env.ADMIN_SESSION_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  async function cookie(authAt,login='foulfoxhacks') {const p=base64url(encoder.encode(JSON.stringify({sid,login,via:'github',authAt,exp:epoch+3600,csrf:'synthetic-csrf'})));return `admin_session=${p}.${base64url(await crypto.subtle.sign('HMAC',key,encoder.encode(p)))}`;}
  const call=(cookie,body)=>backendRequest(new Request('https://admin-backend.internal/auth-access',{method:body?'POST':'GET',headers:{cookie:cookie||'','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),env);
  assert.equal((await call('')).status,401); assert.equal((await call(await cookie(epoch,'another-owner'))).status,401);
  const valid=await cookie(epoch),stale=await cookie(epoch-1800);
  const view=await (await call(valid)).json();assert.equal(view.rows.length,1);assert.ok(!JSON.stringify(view).includes('2001:db8::42'));
  const id=view.rows[0].id;
  assert.equal((await call(stale,{action:'reveal',id,csrf:'synthetic-csrf'})).status,403);
  assert.equal((await call(valid,{action:'reveal',id,csrf:'wrong'})).status,403);
  assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='auth-access.reveal'").get().n,0);
  const answer=await call(valid,{action:'reveal',id,csrf:'synthetic-csrf'});assert.equal((await answer.json()).ip,'2001:db8::42');
  assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='auth-access.reveal'").get().n,1);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM audit_log').all()).includes('2001:db8::42'));
  db.prepare('UPDATE admin_sessions SET revoked_at=? WHERE sid=?').run(new Date(time).toISOString(),sid);
  assert.equal((await call(valid)).status,401);
});
