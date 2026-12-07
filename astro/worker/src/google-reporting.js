// Read-only Google Search Console and GA4 reporting. Credentials are dedicated to reporting,
// separate from admin sign-in. Search Console write scopes are deliberately not requested.
import { readKey } from './admin-keys.js';
import { base64url, encoder, seal, unseal } from './sealed.js';

const CACHE = 'google-reporting:snapshot:v1';
const PROPERTY_CACHE = 'google-reporting:properties:v1';
const PROPERTY_SELECTION = 'google-reporting:property-selection:v1';
const ANALYTICS_PROPERTY_CACHE = 'google-reporting:analytics-properties:v1';
const ANALYTICS_PROPERTY_SELECTION = 'google-reporting:analytics-property-selection:v1';
const SITEMAP_CACHE = 'google-reporting:sitemaps:v1';
const COVERAGE_CACHE = 'google-reporting:coverage:v1';
const SCOPES = 'https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly';
const TOKEN = 'https://oauth2.googleapis.com/token';
const SITE_ORIGIN = 'https://akasammythepuppy.me';
const DAY = 86400000;
const encode = (value) => base64url(encoder.encode(JSON.stringify(value)));
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const isProperty = (value) => /^(?:sc-domain:[a-z0-9.-]+|https:\/\/[a-z0-9.-]+(?::[0-9]+)?\/[^\s?#]*)$/i.test(value);
const day = (time) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(time)).map((part) => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
};

async function digest(value) {
  return base64url(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

async function credentials(env) {
  const [email, key, fallbackSearch, analytics] = await Promise.all(
    ['GOOGLE_REPORTING_EMAIL', 'GOOGLE_REPORTING_PRIVATE_KEY', 'GOOGLE_SEARCH_PROPERTY', 'GOOGLE_GA4_PROPERTY']
      .map((name) => readKey(env, name))
  );
  let selection = null;
  let analyticsSelection = null;
  try { selection = await unseal(env, await env.ADMIN_GRANTS.get(PROPERTY_SELECTION)); } catch {}
  try { analyticsSelection = await unseal(env, await env.ADMIN_GRANTS.get(ANALYTICS_PROPERTY_SELECTION)); } catch {}
  const search = !env.GOOGLE_SEARCH_PROPERTY && selection?.email === email && isProperty(selection?.property)
    ? selection.property : fallbackSearch;
  const ready = Boolean(email && key && isProperty(search));
  const ga = !env.GOOGLE_GA4_PROPERTY && analyticsSelection?.email === email && /^\d{1,20}$/.test(analyticsSelection?.property)
    ? analyticsSelection.property : (/^\d{1,20}$/.test(analytics) ? analytics : '');
  const searchFingerprint = await digest(JSON.stringify([email, key, search]));
  const analyticsFingerprint = await digest(JSON.stringify([email, key, ga]));
  const fingerprint = await digest(JSON.stringify([searchFingerprint, analyticsFingerprint]));
  return {email, key, search, analytics: ga, ready, fingerprint, searchFingerprint, analyticsFingerprint};
}

async function requestJson(url, options = {}, label = 'Google API', fetcher = fetch) {
  const response = await fetcher(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error(label + ' HTTP ' + response.status);
  if (response.status === 204) return {};
  return response.json();
}

const authHeaders = (token) => ({authorization: 'Bearer ' + token, accept: 'application/json'});

export async function googleAccessToken(c, fetcher = fetch, now = Date.now()) {
  const der = c.key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(der), (value) => value.charCodeAt(0)),
    {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'},
    false,
    ['sign']
  );
  const iat = Math.floor(now / 1000);
  const unsigned = encode({alg: 'RS256', typ: 'JWT'}) + '.' + encode({
    iss: c.email, scope: SCOPES, aud: TOKEN, iat, exp: iat + 3600
  });
  const jwt = unsigned + '.' + base64url(await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned)
  ));
  const answer = await requestJson(TOKEN, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt
    })
  }, 'Google authorization', fetcher);
  if (typeof answer.access_token !== 'string' || !answer.access_token) {
    throw new Error('Google did not issue an access token');
  }
  return answer.access_token;
}

async function cached(env, key, fingerprint, maxAge, now) {
  try {
    const value = await unseal(env, await env.ADMIN_GRANTS.get(key));
    if (value?.fingerprint === fingerprint && Number.isFinite(Date.parse(value.fetchedAt)) &&
        now - Date.parse(value.fetchedAt) < maxAge) return value;
  } catch {}
  return null;
}

async function saveCache(env, key, fingerprint, value, now, expirationTtl = null) {
  const record = {...value, fingerprint, fetchedAt: new Date(now).toISOString()};
  const options = expirationTtl ? {expirationTtl} : undefined;
  await env.ADMIN_GRANTS.put(key, await seal(env, record), options);
  return record;
}

async function listProperties(c, token, fetcher) {
  const result = await requestJson(
    'https://www.googleapis.com/webmasters/v3/sites',
    {headers: authHeaders(token)},
    'Search Console properties',
    fetcher
  );
  return (result.siteEntry ?? [])
    .filter((item) => typeof item.siteUrl === 'string' && isProperty(item.siteUrl))
    .map((item) => ({siteUrl: item.siteUrl, permissionLevel: String(item.permissionLevel ?? 'unknown')}))
    .sort((a, b) => a.siteUrl.localeCompare(b.siteUrl));
}

export async function googlePropertiesStatus(env, {now = Date.now()} = {}) {
  const c = await credentials(env);
  let saved = null;
  if (c.email && c.key) saved = await cached(env, PROPERTY_CACHE, await digest(c.email), 24 * 60 * 60 * 1000, now);
  return {
    configured: Boolean(c.email && c.key),
    locked: Boolean(env.GOOGLE_SEARCH_PROPERTY),
    selected: c.search,
    properties: saved?.properties ?? [],
    fetchedAt: saved?.fetchedAt ?? null
  };
}

export async function refreshGoogleProperties(env, {fetcher = fetch, now = Date.now()} = {}) {
  const c = await credentials(env);
  if (!c.email || !c.key) return {error: 'Configure the Google reporting service account first'};
  try {
    const token = await googleAccessToken(c, fetcher, now);
    const properties = await listProperties(c, token, fetcher);
    const record = await saveCache(env, PROPERTY_CACHE, await digest(c.email), {properties}, now);
    return {message: 'Search Console properties refreshed', properties, selected: c.search, fetchedAt: record.fetchedAt};
  } catch (error) {
    return {error: /^Search Console properties HTTP [0-9]{3}$/.test(error?.message ?? '') ? error.message : 'Google Search Console properties could not be read'};
  }
}

export async function selectGoogleProperty(env, property, {fetcher = fetch, now = Date.now()} = {}) {
  const c = await credentials(env);
  if (!c.email || !c.key) return {error: 'Configure the Google reporting service account first'};
  if (env.GOOGLE_SEARCH_PROPERTY) return {error: 'The Search Console property is fixed by the Worker environment. Change it there before selecting another property.'};
  if (typeof property !== 'string' || !isProperty(property)) return {error: 'Choose a valid Search Console property'};
  const result = await refreshGoogleProperties(env, {fetcher, now});
  if (result.error) return result;
  if (!result.properties.some((item) => item.siteUrl === property)) {
    return {error: 'That property is not accessible to the configured service account'};
  }
  await env.ADMIN_GRANTS.put(PROPERTY_SELECTION, await seal(env, {
    email: c.email, property, at: new Date(now).toISOString()
  }));
  await Promise.all([CACHE, SITEMAP_CACHE, COVERAGE_CACHE].map((key) => env.ADMIN_GRANTS.delete(key)));
  return {message: 'Active Search Console property changed to ' + property, selected: property};
}

export async function googleAnalyticsPropertiesStatus(env, {now = Date.now()} = {}) {
  const c = await credentials(env);
  const saved = c.email && c.key
    ? await cached(env, ANALYTICS_PROPERTY_CACHE, await digest(c.email), 24 * 60 * 60 * 1000, now)
    : null;
  return {
    configured: Boolean(c.email && c.key),
    locked: Boolean(env.GOOGLE_GA4_PROPERTY),
    selected: c.analytics,
    properties: saved?.properties ?? [],
    fetchedAt: saved?.fetchedAt ?? null
  };
}

export async function refreshGoogleAnalyticsProperties(env, {fetcher = fetch, now = Date.now()} = {}) {
  const c = await credentials(env);
  if (!c.email || !c.key) return {error: 'Configure the Google reporting service account first'};
  try {
    const token = await googleAccessToken(c, fetcher, now);
    const properties = [];
    let pageToken = '';
    for (let page = 0; page < 10; page++) {
      const query = new URLSearchParams({pageSize: '200'});
      if (pageToken) query.set('pageToken', pageToken);
      const result = await requestJson(
        'https://analyticsadmin.googleapis.com/v1beta/accountSummaries?' + query,
        {headers: authHeaders(token)},
        'GA4 properties',
        fetcher
      );
      for (const account of result.accountSummaries ?? []) {
        for (const property of account.propertySummaries ?? []) {
          const id = String(property.property ?? '').match(/^properties\/(\d{1,20})$/)?.[1];
          if (id) properties.push({
            id,
            name: String(property.displayName ?? id),
            type: String(property.propertyType ?? 'PROPERTY'),
            account: String(account.displayName ?? account.account ?? '')
          });
        }
      }
      pageToken = String(result.nextPageToken ?? '');
      if (!pageToken) break;
    }
    properties.sort((a, b) => a.name.localeCompare(b.name));
    const record = await saveCache(env, ANALYTICS_PROPERTY_CACHE, await digest(c.email), {properties}, now);
    return {message: 'Google Analytics properties refreshed', properties, selected: c.analytics, fetchedAt: record.fetchedAt};
  } catch (error) {
    return {error: /^GA4 properties HTTP [0-9]{3}$/.test(error?.message ?? '') ? error.message : 'Google Analytics properties could not be read'};
  }
}

export async function selectGoogleAnalyticsProperty(env, property, {fetcher = fetch, now = Date.now()} = {}) {
  const c = await credentials(env);
  if (!c.email || !c.key) return {error: 'Configure the Google reporting service account first'};
  if (env.GOOGLE_GA4_PROPERTY) return {error: 'The GA4 property is fixed by the Worker environment. Change it there before selecting another property.'};
  if (typeof property !== 'string' || !/^\d{1,20}$/.test(property)) return {error: 'Choose a valid numeric GA4 property ID'};
  const result = await refreshGoogleAnalyticsProperties(env, {fetcher, now});
  if (result.error) return result;
  if (!result.properties.some((item) => item.id === property)) {
    return {error: 'That GA4 property is not accessible to the configured service account'};
  }
  await env.ADMIN_GRANTS.put(ANALYTICS_PROPERTY_SELECTION, await seal(env, {
    email: c.email, property, at: new Date(now).toISOString()
  }));
  await env.ADMIN_GRANTS.delete(CACHE);
  return {message: 'Active GA4 property changed to ' + property, selected: property};
}

function normalizeSitemap(item) {
  return {
    path: String(item.path ?? ''),
    lastSubmitted: item.lastSubmitted ?? null,
    lastDownloaded: item.lastDownloaded ?? null,
    isPending: item.isPending === true,
    isSitemapsIndex: item.isSitemapsIndex === true,
    contents: (item.contents ?? []).map((entry) => ({
      type: String(entry.type ?? ''),
      submitted: number(entry.submitted),
      indexed: number(entry.indexed),
      warnings: number(entry.warnings),
      errors: number(entry.errors)
    }))
  };
}

export async function googleSitemapsStatus(env, {now = Date.now()} = {}) {
  const c = await credentials(env);
  const saved = c.ready ? await cached(env, SITEMAP_CACHE, c.searchFingerprint, 24 * 60 * 60 * 1000, now) : null;
  return {configured: c.ready, property: c.search, sitemaps: saved?.sitemaps ?? [], fetchedAt: saved?.fetchedAt ?? null};
}

export async function refreshGoogleSitemaps(env, {fetcher = fetch, now = Date.now()} = {}) {
  const c = await credentials(env);
  if (!c.ready) return {error: 'Configure Google reporting credentials and a Search Console property first'};
  try {
    const token = await googleAccessToken(c, fetcher, now);
    const url = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(c.search) + '/sitemaps';
    const result = await requestJson(url, {headers: authHeaders(token)}, 'Search Console sitemaps', fetcher);
    const sitemaps = (result.sitemap ?? []).map(normalizeSitemap).filter((item) => item.path);
    const record = await saveCache(env, SITEMAP_CACHE, c.searchFingerprint, {property: c.search, sitemaps}, now);
    return {message: 'Google sitemap inventory refreshed', property: c.search, sitemaps, fetchedAt: record.fetchedAt};
  } catch (error) {
    return {error: /^Search Console sitemaps HTTP [0-9]{3}$/.test(error?.message ?? '') ? error.message : 'Google Search Console sitemap inventory could not be read'};
  }
}

function urlBelongsToProperty(value, property) {
  let target;
  try { target = new URL(value); } catch { return false; }
  if (target.protocol !== 'https:' || target.username || target.password || target.hash) return false;
  if (property.startsWith('sc-domain:')) {
    const domain = property.slice('sc-domain:'.length).toLowerCase();
    return target.hostname.toLowerCase() === domain || target.hostname.toLowerCase().endsWith('.' + domain);
  }
  try {
    const prefix = new URL(property);
    const prefixPath = prefix.pathname.endsWith('/') ? prefix.pathname : prefix.pathname + '/';
    return target.origin === prefix.origin && (target.pathname === prefix.pathname || target.pathname.startsWith(prefixPath));
  } catch {
    return false;
  }
}

function normalizeInspection(result) {
  const index = result?.indexStatusResult ?? {};
  const rich = result?.richResultsResult ?? {};
  return {
    inspectionResultLink: result?.inspectionResultLink ?? null,
    verdict: index.verdict ?? 'UNKNOWN',
    coverageState: index.coverageState ?? 'Not reported',
    robotsTxtState: index.robotsTxtState ?? 'UNKNOWN',
    indexingState: index.indexingState ?? 'UNKNOWN',
    pageFetchState: index.pageFetchState ?? 'UNKNOWN',
    lastCrawlTime: index.lastCrawlTime ?? null,
    googleCanonical: index.googleCanonical ?? null,
    userCanonical: index.userCanonical ?? null,
    sitemaps: Array.isArray(index.sitemap) ? index.sitemap.slice(0, 20) : [],
    referringUrls: Array.isArray(index.referringUrls) ? index.referringUrls.slice(0, 20) : [],
    richResults: (rich.detectedItems ?? []).slice(0, 20).map((item) => ({
      richResultType: item.richResultType ?? 'Unknown',
      items: (item.items ?? []).slice(0, 10).map((entry) => ({
        name: entry.name ?? '',
        issues: (entry.issues ?? []).slice(0, 10).map((issue) => ({
          issueMessage: issue.issueMessage ?? '',
          severity: issue.severity ?? ''
        }))
      }))
    }))
  };
}

async function inspectWithToken(c, token, url, fetcher) {
  const answer = await requestJson(
    'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',
    {
      method: 'POST',
      headers: {...authHeaders(token), 'content-type': 'application/json'},
      body: JSON.stringify({inspectionUrl: url, siteUrl: c.search, languageCode: 'en-US'})
    },
    'URL Inspection',
    fetcher
  );
  return normalizeInspection(answer.inspectionResult);
}

export async function inspectGoogleUrl(env, value, {fetcher = fetch, now = Date.now(), force = false} = {}) {
  const c = await credentials(env);
  if (!c.ready) return {error: 'Configure Google reporting credentials and a Search Console property first'};
  if (typeof value !== 'string' || value.length > 2048 || !urlBelongsToProperty(value, c.search)) {
    return {error: 'Enter an HTTPS URL that belongs to the selected Search Console property'};
  }
  const url = new URL(value).href;
  const cacheKey = 'google-reporting:inspection:' + await digest(c.searchFingerprint + ':' + url);
  if (!force) {
    const saved = await cached(env, cacheKey, c.searchFingerprint, 30 * 60 * 1000, now);
    if (saved?.inspection) return {inspection: saved.inspection, cached: true};
  }
  try {
    const token = await googleAccessToken(c, fetcher, now);
    const inspection = await inspectWithToken(c, token, url, fetcher);
    await saveCache(env, cacheKey, c.searchFingerprint, {url, inspection}, now, 30 * 60);
    return {inspection, cached: false};
  } catch (error) {
    return {error: /^URL Inspection HTTP [0-9]{3}$/.test(error?.message ?? '') ? error.message : 'Google URL Inspection could not be completed'};
  }
}

async function sitemapUrls(env) {
  const root = new URL('/sitemap.xml', SITE_ORIGIN).href;
  const origin = new URL(SITE_ORIGIN).origin;
  const visited = new Set();
  const urls = new Set();
  async function readMap(address, depth) {
    if (depth > 2 || visited.has(address) || visited.size >= 12) return;
    let parsed;
    try { parsed = new URL(address); } catch { return; }
    if (parsed.origin !== origin) return;
    visited.add(address);
    const request = new Request(address);
    const response = env.ASSETS?.fetch ? await env.ASSETS.fetch(request) : await fetch(address, {redirect: 'error', signal: AbortSignal.timeout(12000)});
    if (!response.ok) throw new Error('Site sitemap HTTP ' + response.status);
    const xml = await response.text();
    if (/<sitemapindex[\s>]/i.test(xml)) {
      const children = [...xml.matchAll(/<sitemap\b[\s\S]*?<loc>([\s\S]*?)<\/loc>[\s\S]*?<\/sitemap>/gi)]
        .map((match) => match[1].replace(/&amp;/g, '&').trim());
      for (const child of children) await readMap(child, depth + 1);
    } else {
      const entries = [...xml.matchAll(/<url\b[\s\S]*?<loc>([\s\S]*?)<\/loc>[\s\S]*?<\/url>/gi)];
      for (const entry of entries) {
        const loc = entry[1].replace(/&amp;/g, '&').trim();
        if (urlBelongsToProperty(loc, 'sc-domain:akasammythepuppy.me')) urls.add(new URL(loc).href);
      }
    }
  }
  await readMap(root, 0);
  return [...urls].sort();
}

async function readCoverage(env, fingerprint) {
  try {
    const value = await unseal(env, await env.ADMIN_GRANTS.get(COVERAGE_CACHE));
    return value?.fingerprint === fingerprint && Array.isArray(value.items) ? value : {fingerprint, items: []};
  } catch {
    return {fingerprint, items: []};
  }
}

export async function googleCoverageStatus(env) {
  const c = await credentials(env);
  if (!c.ready) return {configured: false, property: c.search, total: 0, inspected: 0, remaining: 0, items: []};
  const coverage = await readCoverage(env, c.searchFingerprint);
  return {
    configured: true,
    property: c.search,
    total: coverage.total ?? 0,
    inspected: coverage.items.length,
    remaining: Number.isFinite(coverage.remaining) ? coverage.remaining : Math.max(0, (coverage.total ?? 0) - coverage.items.length),
    fetchedAt: coverage.fetchedAt ?? null,
    items: coverage.items.slice(-100).reverse()
  };
}

export async function inspectSitemapBatch(env, {fetcher = fetch, now = Date.now(), limit = 10} = {}) {
  const c = await credentials(env);
  if (!c.ready) return {error: 'Configure Google reporting credentials and a Search Console property first'};
  let urls;
  try { urls = await sitemapUrls(env); } catch (error) {
    return {error: /^Site sitemap HTTP [0-9]{3}$/.test(error?.message ?? '') ? error.message : 'The current site sitemap could not be read'};
  }
  if (!urls.length) return {error: 'The current sitemap did not contain any eligible HTTPS page URLs'};
  const coverage = await readCoverage(env, c.searchFingerprint);
  const previous = new Map(coverage.items.map((item) => [item.url, item]));
  const staleAfter = 7 * DAY;
  const due = urls.filter((url) => {
    const item = previous.get(url);
    const age = item ? now - Date.parse(item.checkedAt) : Infinity;
    return !item || !Number.isFinite(age) || age >= staleAfter || item.error;
  }).slice(0, Math.min(25, Math.max(1, Number(limit) || 10)));
  if (!due.length) {
    const next = {...coverage, fingerprint: c.searchFingerprint, property: c.search, total: urls.length, remaining: 0, fetchedAt: new Date(now).toISOString()};
    await env.ADMIN_GRANTS.put(COVERAGE_CACHE, await seal(env, next));
    return {message: 'All current sitemap URLs have a recent inspection (within seven days).', total: urls.length, inspected: previous.size, remaining: 0, items: coverage.items.slice(-100).reverse()};
  }
  let token;
  try { token = await googleAccessToken(c, fetcher, now); } catch {
    return {error: 'Google authorization failed; check the service account key'};
  }
  const inspected = [];
  for (let offset = 0; offset < due.length; offset += 5) {
    const batch = due.slice(offset, offset + 5);
    const results = await Promise.all(batch.map(async (url) => {
      try {
        return {url, checkedAt: new Date(now).toISOString(), ...await inspectWithToken(c, token, url, fetcher)};
      } catch (error) {
        return {url, checkedAt: new Date(now).toISOString(), error: /^URL Inspection HTTP [0-9]{3}$/.test(error?.message ?? '') ? error.message : 'Inspection failed'};
      }
    }));
    inspected.push(...results);
  }
  const merged = new Map(coverage.items.map((item) => [item.url, item]));
  for (const item of inspected) merged.set(item.url, item);
  const items = [...merged.values()].sort((a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt)).slice(-500);
  const remaining = urls.filter((url) => {
    const item = merged.get(url);
    return !item || item.error || now - Date.parse(item.checkedAt) >= staleAfter;
  }).length;
  const record = {...coverage, fingerprint: c.searchFingerprint, property: c.search, total: urls.length, remaining, items, fetchedAt: new Date(now).toISOString()};
  await env.ADMIN_GRANTS.put(COVERAGE_CACHE, await seal(env, record));
  return {
    message: 'Inspected ' + inspected.length + ' sitemap URLs using Google URL Inspection.',
    total: urls.length,
    inspected: items.length,
    batch: inspected.length,
    remaining,
    items: inspected.reverse()
  };
}

export async function googleReports(c, token, fetcher = fetch, now = Date.now()) {
  // Search Console data commonly arrives with a 2–3 day delay. Keep a 90-day daily history.
  const rangeDays = 90;
  const endDate = day(now - 3 * DAY);
  const [endYear, endMonth, endDay] = endDate.split('-').map(Number);
  const startDate = new Date(Date.UTC(endYear, endMonth - 1, endDay - (rangeDays - 1))).toISOString().slice(0, 10);
  const headers = {...authHeaders(token), 'content-type': 'application/json'};
  const post = (url, body, label) => requestJson(url, {
    method: 'POST', headers, body: JSON.stringify(body)
  }, label, fetcher);
  const searchUrl = 'https://www.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(c.search) + '/searchAnalytics/query';
  const query = (dimensions, rowLimit) => post(searchUrl, {
    startDate, endDate, dimensions, rowLimit, dataState: 'final', type: 'web'
  }, 'Search Console');
  const scRow = (row) => ({
    clicks: number(row.clicks),
    impressions: number(row.impressions),
    ctr: number(row.ctr),
    position: number(row.position)
  });
  const results = {startDate, endDate, rangeDays, search: null, analytics: null, errors: {}};
  const sc = async () => {
    const [totals, daily, queries, pages, countries, devices] = await Promise.all([
      query([], 1), query(['date'], 1000), query(['query'], 25),
      query(['page'], 25), query(['country'], 25), query(['device'], 10)
    ]);
    const rows = (response) => (response.rows ?? []);
    results.search = {
      totals: rows(totals).length ? scRow(rows(totals)[0]) : null,
      daily: rows(daily).map((row) => ({date: row.keys[0], ...scRow(row)})),
      queries: rows(queries).map((row) => ({key: row.keys[0], ...scRow(row)})),
      pages: rows(pages).map((row) => ({key: row.keys[0], ...scRow(row)})),
      countries: rows(countries).map((row) => ({key: row.keys[0], ...scRow(row)})),
      devices: rows(devices).map((row) => ({key: row.keys[0], ...scRow(row)}))
    };
  };
  const ga = async () => {
    if (!c.analytics) return;
    const url = 'https://analyticsdata.googleapis.com/v1beta/properties/' + c.analytics + ':runReport';
    const metrics = ['activeUsers', 'sessions', 'screenPageViews'].map((name) => ({name}));
    const report = (dimensions) => post(url, {
      dateRanges: [{startDate, endDate}], metrics, dimensions, limit: 1000
    }, 'GA4');
    const [totals, daily] = await Promise.all([report([]), report([{name: 'date'}])]);
    const rowValues = (row) => Object.fromEntries(metrics.map(({name}, index) => [
      name, number(row.metricValues?.[index]?.value)
    ]));
    results.analytics = {
      totals: totals.rows?.length ? rowValues(totals.rows[0]) : null,
      daily: (daily.rows ?? []).map((row) => ({
        date: row.dimensionValues[0].value.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'),
        ...rowValues(row)
      }))
    };
  };
  const safeError = (error, label) => new RegExp('^' + label + ' HTTP [0-9]{3}$').test(error?.message ?? '')
    ? error.message : label + ' could not be read';
  await Promise.all([
    sc().catch((error) => { results.errors.search = safeError(error, 'Search Console'); }),
    ga().catch((error) => { results.errors.analytics = safeError(error, 'GA4'); })
  ]);
  return results;
}

export async function googleStatus(env) {
  const c = await credentials(env);
  let snapshot = null;
  if (c.ready) {
    try {
      const saved = await unseal(env, await env.ADMIN_GRANTS.get(CACHE));
      if (saved?.fingerprint === c.fingerprint) snapshot = saved.report;
    } catch { /* Unreadable cache never becomes fabricated data. */ }
  }
  return {
    configured: c.ready,
    searchProperty: c.search,
    analyticsProperty: c.analytics,
    snapshot,
    coverage: await googleCoverageStatus(env)
  };
}

export async function refreshGoogle(env, {fetcher = fetch, now = Date.now()} = {}) {
  const c = await credentials(env);
  if (!c.ready) return {error: 'Configure Google reporting keys first'};
  const previous = (await googleStatus(env)).snapshot;
  if (previous && now - Date.parse(previous.fetchedAt) < 300000) {
    return {error: 'Reports were requested recently; use the saved report for now'};
  }
  let token;
  try { token = await googleAccessToken(c, fetcher, now); } catch (error) {
    return {error: /^Google authorization HTTP [0-9]{3}$/.test(error?.message ?? '')
      ? error.message : 'Google authorization failed; check the service account key'};
  }
  const report = {...await googleReports(c, token, fetcher, now), fetchedAt: new Date(now).toISOString()};
  if (!report.search && !report.analytics) {
    return {error: Object.values(report.errors).join('; ') || 'No reports returned'};
  }
  await env.ADMIN_GRANTS.put(CACHE, await seal(env, {fingerprint: c.fingerprint, report}));
  return {message: 'Google reporting snapshot saved (90 days)', report};
}
