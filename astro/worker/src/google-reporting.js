// Read-only Google reporting using a dedicated service account. No admin login tokens are reused.
import { readKey } from './admin-keys.js';
import { base64url, encoder, seal, unseal } from './sealed.js';

const CACHE = 'google-reporting:snapshot:v1';
const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly';
const TOKEN = 'https://oauth2.googleapis.com/token';
const day = (time) => new Date(time).toISOString().slice(0,10);
const encode = (value) => base64url(encoder.encode(JSON.stringify(value)));
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;

async function config(env) {
  const [email, key, search, analytics] = await Promise.all(['GOOGLE_REPORTING_EMAIL','GOOGLE_REPORTING_PRIVATE_KEY','GOOGLE_SEARCH_PROPERTY','GOOGLE_GA4_PROPERTY'].map(name => readKey(env,name)));
  const ready = Boolean(email && key && /^(sc-domain:[a-z0-9.-]+|https:\/\/[a-z0-9.-]+(?::[0-9]+)?\/[^\s?#]*)$/i.test(search));
  const ga = /^\d{1,20}$/.test(analytics) ? analytics : '';
  const fingerprint = base64url(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify([email,key,search,ga]))));
  return {email,key,search,analytics:ga,ready,fingerprint};
}

async function requestJson(url, options, label, fetcher) {
  const response = await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error(label+' HTTP '+response.status);
  return response.json();
}

export async function googleAccessToken(c, fetcher = fetch, now = Date.now()) {
  const der = c.key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  const key = await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(der),v=>v.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const iat = Math.floor(now/1000);
  const unsigned = encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:c.email,scope:SCOPES,aud:TOKEN,iat,exp:iat+3600});
  const jwt = unsigned+'.'+base64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(unsigned)));
  const answer = await requestJson(TOKEN,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt})},'Google authorization',fetcher);
  if (typeof answer.access_token !== 'string' || !answer.access_token) throw new Error('Google did not issue an access token');
  return answer.access_token;
}

export async function googleReports(c, token, fetcher = fetch, now = Date.now()) {
  // Three-day lag and final data for Search Console. Same date range for both reports.
  const endDate = day(now-3*86400000);
  const startDate = day(now-30*86400000);
  const headers = {authorization:'Bearer '+token,'content-type':'application/json'};
  const post = (url,body,label) => requestJson(url,{method:'POST',headers,body:JSON.stringify(body)},label,fetcher);
  const searchUrl = 'https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(c.search)+'/searchAnalytics/query';
  const query = (dimensions,rowLimit) => post(searchUrl,{startDate,endDate,dimensions,rowLimit,dataState:'final',type:'web'},'Search Console',fetcher);
  const scRow = row => ({clicks:number(row.clicks),impressions:number(row.impressions),ctr:number(row.ctr),position:number(row.position)});
  const results = {startDate,endDate,search:null,analytics:null,errors:{}};
  const sc = async () => {
    const [totals,daily,queries,pages] = await Promise.all([query([],1),query(['date'],31),query(['query'],25),query(['page'],25)]);
    results.search = {totals:totals.rows?.length?scRow(totals.rows[0]):null,daily:(daily.rows??[]).map(row=>({date:row.keys[0],...scRow(row)})),queries:(queries.rows??[]).map(row=>({key:row.keys[0],...scRow(row)})),pages:(pages.rows??[]).map(row=>({key:row.keys[0],...scRow(row)}))};
  };
  const ga = async () => {
    if (!c.analytics) return;
    const url = 'https://analyticsdata.googleapis.com/v1beta/properties/'+c.analytics+':runReport';
    const metrics = ['activeUsers','sessions','screenPageViews'].map(name=>({name}));
    const report = dimensions => post(url,{dateRanges:[{startDate,endDate}],metrics,dimensions,limit:31},'GA4',fetcher);
    const [totals,daily] = await Promise.all([report([]),report([{name:'date'}])]);
    const rowValues = row => Object.fromEntries(metrics.map(({name},i)=>[name,number(row.metricValues?.[i]?.value)]));
    results.analytics = {totals:totals.rows?.length?rowValues(totals.rows[0]):null,daily:(daily.rows??[]).map(row=>({date:row.dimensionValues[0].value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),...rowValues(row)}))};
  };
  const safeError = (error,label) => new RegExp('^'+label+' HTTP [0-9]{3}$').test(error?.message??'') ? error.message : label+' could not be read';
  await Promise.all([sc().catch(error=>{results.errors.search=safeError(error,'Search Console');}),ga().catch(error=>{results.errors.analytics=safeError(error,'GA4');})]);
  return results;
}

export async function googleStatus(env) {
  const c = await config(env);
  let snapshot = null;
  if (c.ready) {
    try {
      const saved = await unseal(env,await env.ADMIN_GRANTS.get(CACHE));
      if (saved?.fingerprint===c.fingerprint) snapshot=saved.report;
    } catch { /* Unreadable cache never becomes fabricated data. */ }
  }
  return {configured:c.ready,searchProperty:c.search,analyticsProperty:c.analytics,snapshot};
}

export async function refreshGoogle(env,{fetcher=fetch,now=Date.now()}={}) {
  const c = await config(env);
  if (!c.ready) return {error:'Configure Google reporting keys first'};
  const previous = (await googleStatus(env)).snapshot;
  if (previous && now-Date.parse(previous.fetchedAt)<300000) return {error:'Reports were requested recently; use the saved report for now'};
  let token;
  try { token=await googleAccessToken(c,fetcher,now); } catch (error) {
    return {error:/^Google authorization HTTP [0-9]{3}$/.test(error?.message??'')?error.message:'Google authorization failed; check the service account key'};
  }
  const report = {...await googleReports(c,token,fetcher,now),fetchedAt:new Date(now).toISOString()};
  // Preserve the last successful snapshot if both requested providers fail.
  if (!report.search && !report.analytics) return {error:Object.values(report.errors).join('; ')||'No reports returned'};
  await env.ADMIN_GRANTS.put(CACHE,await seal(env,{fingerprint:c.fingerprint,report}));
  return {message:'Google reporting snapshot saved',report};
}
