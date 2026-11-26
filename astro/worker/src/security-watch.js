// The security watch: every package version the repository installs (generated/dependency-inventory.js,
// from the lockfiles of astro/, admin/, dev/, social-poller/ and retro-static/) checked against
// public vulnerability databases by the site's own clock (site-jobs.js), so a newly published
// advisory for something already deployed shows up in the console without anyone running a scan.
//
// - OSV (api.osv.dev) answers which versions have advisories. It aggregates the GitHub Advisory
//   Database and the npm ecosystem's entries, and lists each one's CVE aliases and fixed versions.
// - NVD (services.nvd.nist.gov) gives each CVE's CVSS base score and severity.
// - CISA's Known Exploited Vulnerabilities catalog marks a CVE that is being exploited in the wild,
//   with the date CISA set for fixing it. It is read as text and searched, never parsed whole, to
//   stay inside a Workers Free invocation's CPU time.
//
// Each run makes at most about a dozen requests (Workers Free allows 50 per invocation, shared with
// the other jobs on the clock). Advisory details and NVD answers are cached in KV, so a later run
// carries on where the last stopped. The report in KV `security:report` is what the console shows.
// Nothing here sends anything about visitors: only package names and versions leave the Worker.

import inventory from './generated/dependency-inventory.js';

export const REPORT_KEY = 'security:report';
const VULN_PREFIX = 'security:vuln:';
const NVD_PREFIX = 'security:nvd:';
const KEV_KEY = 'security:kev';
export const MAX_DETAILS = 8;
export const MAX_NVD = 3;
const VULN_TTL = 7 * 86400;
const NVD_TTL = 3 * 86400;
const KEV_TTL = 86400;
const TIMEOUT_MS = 15000;
const OSV = 'https://api.osv.dev/v1';
const NVD = 'https://services.nvd.nist.gov/rest/json/cves/2.0';
export const KEV_URL = 'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';
const USER_AGENT = 'akasammythepuppy-security-watch (+https://akasammythepuppy.me/)';
const RANK = {CRITICAL: 4, HIGH: 3, MODERATE: 2, MEDIUM: 2, LOW: 1};

const getJson = async (url, init = {}) => {
  const response = await fetch(url, {...init, headers: {accept: 'application/json', 'user-agent': USER_AGENT, ...init.headers}, signal: AbortSignal.timeout(TIMEOUT_MS)});
  if (!response.ok) throw new Error(`${new URL(url).host} answered HTTP ${response.status}`);
  return response.json();
};

const projectsOf = (mask) => inventory.projects.filter((_, index) => mask & (1 << index));

/** The packages to check: registry packages only; the rest are reported as unchecked. */
export function packagesToCheck(rows = inventory.packages) {
  const checked = [];
  const unchecked = [];
  for (const [name, version, mask, dev, registry] of rows) {
    (registry ? checked : unchecked).push({name, version, projects: projectsOf(mask), dev: Boolean(dev)});
  }
  return {checked, unchecked};
}

/** OSV's batch answer: which of the packages have advisories, as {index: [ids]}. */
export async function osvMatches(packages) {
  const found = new Map();
  for (let start = 0; start < packages.length; start += 1000) {
    const slice = packages.slice(start, start + 1000);
    const data = await getJson(`${OSV}/querybatch`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({queries: slice.map(({name, version}) => ({package: {name, ecosystem: 'npm'}, version}))})
    });
    (data.results ?? []).forEach((result, offset) => {
      const ids = (result?.vulns ?? []).map((vuln) => String(vuln.id)).filter((id) => /^[A-Za-z0-9-]{3,60}$/.test(id));
      if (ids.length) found.set(start + offset, ids);
    });
  }
  return found;
}

/** The parts of an OSV advisory the console needs, for the affected package. */
export function summarizeAdvisory(vuln, packageName) {
  const aliases = Array.isArray(vuln.aliases) ? vuln.aliases : [];
  const cve = [vuln.id, ...aliases].find((id) => /^CVE-\d{4}-\d{4,}$/.test(id)) ?? null;
  const fixed = [];
  for (const affected of vuln.affected ?? []) {
    if (affected.package?.name !== packageName) continue;
    for (const range of affected.ranges ?? []) for (const event of range.events ?? []) if (event.fixed) fixed.push(String(event.fixed));
  }
  const severity = String(vuln.database_specific?.severity ?? '').toUpperCase() || null;
  return {
    id: String(vuln.id),
    cve,
    summary: String(vuln.summary ?? vuln.details ?? '').replace(/\s+/g, ' ').trim().slice(0, 200),
    severity: RANK[severity] ? severity : null,
    fixed: [...new Set(fixed)].slice(0, 4),
    url: `https://osv.dev/vulnerability/${encodeURIComponent(String(vuln.id))}`
  };
}

/** NVD's answer for one CVE: CVSS (4.0, then 3.1, then 3.0) and NVD's copy of the KEV fields. */
export function summarizeNvd(data) {
  const cve = data?.vulnerabilities?.[0]?.cve;
  if (!cve) return null;
  const metric = ['cvssMetricV40', 'cvssMetricV31', 'cvssMetricV30'].map((key) => cve.metrics?.[key]?.find((entry) => entry.type === 'Primary') ?? cve.metrics?.[key]?.[0]).find(Boolean);
  const score = Number(metric?.cvssData?.baseScore);
  return {
    score: Number.isFinite(score) ? score : null,
    severity: metric?.cvssData?.baseSeverity ? String(metric.cvssData.baseSeverity).toUpperCase() : null,
    version: metric?.cvssData?.version ?? null,
    kev: cve.cisaExploitAdd ? {added: cve.cisaExploitAdd, due: cve.cisaActionDue ?? null, action: String(cve.cisaRequiredAction ?? '').slice(0, 200)} : null
  };
}

/** CISA's entry for a CVE, found in the catalog's text without parsing the whole catalog. */
export function kevEntry(text, cve) {
  const at = text.indexOf(`"cveID": "${cve}"`) >= 0 ? text.indexOf(`"cveID": "${cve}"`) : text.indexOf(`"cveID":"${cve}"`);
  if (at < 0) return null;
  const start = text.lastIndexOf('{', at);
  const end = text.indexOf('}', at);
  try {
    const entry = JSON.parse(text.slice(start, end + 1));
    return {added: entry.dateAdded ?? null, due: entry.dueDate ?? null, action: String(entry.requiredAction ?? '').slice(0, 200), ransomware: entry.knownRansomwareCampaignUse === 'Known'};
  } catch { return {added: null, due: null, action: '', ransomware: false}; }
}

async function cached(env, key) {
  try { return JSON.parse(await env.FEEDS?.get(key) ?? 'null'); } catch { return null; }
}
const remember = (env, key, value, ttl) => env.FEEDS?.put(key, JSON.stringify(value), {expirationTtl: ttl});

/** One run. Returns a short line for the System page and stores the full report for the console. */
export async function runSecurityWatch(env, now = Date.now()) {
  if (!env.FEEDS) return 'No storage for the report.';
  const {checked, unchecked} = packagesToCheck();
  const matches = await osvMatches(checked);
  let detailBudget = MAX_DETAILS;
  let nvdBudget = MAX_NVD;
  const findings = [];
  let pending = 0;
  for (const [index, ids] of matches) {
    const pkg = checked[index];
    for (const id of ids) {
      let advisory = await cached(env, `${VULN_PREFIX}${id}:${pkg.name}`);
      if (!advisory && detailBudget > 0) {
        detailBudget -= 1;
        try {
          advisory = summarizeAdvisory(await getJson(`${OSV}/vulns/${encodeURIComponent(id)}`), pkg.name);
          await remember(env, `${VULN_PREFIX}${id}:${pkg.name}`, advisory, VULN_TTL);
        } catch { advisory = null; }
      }
      if (!advisory) { pending += 1; advisory = {id, cve: null, summary: '', severity: null, fixed: [], url: `https://osv.dev/vulnerability/${encodeURIComponent(id)}`, pending: true}; }
      findings.push({...pkg, ...advisory});
    }
  }

  for (const finding of findings) {
    if (!finding.cve) continue;
    let nvd = await cached(env, `${NVD_PREFIX}${finding.cve}`);
    if (!nvd && nvdBudget > 0) {
      nvdBudget -= 1;
      try {
        nvd = summarizeNvd(await getJson(`${NVD}?cveId=${encodeURIComponent(finding.cve)}`)) ?? {score: null, severity: null, version: null, kev: null};
        await remember(env, `${NVD_PREFIX}${finding.cve}`, nvd, NVD_TTL);
      } catch { nvd = null; }
    }
    if (nvd) finding.nvd = nvd; else pending += 1;
  }

  const cves = [...new Set(findings.map((finding) => finding.cve).filter(Boolean))];
  let kev = await cached(env, KEV_KEY);
  let kevChecked = Boolean(kev);
  if (cves.length && (!kev || cves.some((cve) => !(cve in (kev.entries ?? {}))))) {
    try {
      const response = await fetch(KEV_URL, {headers: {'user-agent': USER_AGENT}, signal: AbortSignal.timeout(TIMEOUT_MS)});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      kev = {checkedAt: new Date(now).toISOString(), entries: Object.fromEntries(cves.map((cve) => [cve, kevEntry(text, cve)]))};
      await remember(env, KEV_KEY, kev, KEV_TTL);
      kevChecked = true;
    } catch { kevChecked = Boolean(kev); }
  }
  for (const finding of findings) {
    const fromCisa = finding.cve ? kev?.entries?.[finding.cve] : null;
    finding.kev = fromCisa ?? finding.nvd?.kev ?? null;
  }

  const rank = (finding) => (finding.kev ? 10 : 0) + Math.max(RANK[finding.nvd?.severity] ?? 0, RANK[finding.severity] ?? 0) + (finding.dev ? 0 : 0.5);
  findings.sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
  const report = {
    checkedAt: new Date(now).toISOString(),
    lockfiles: inventory.lockfiles,
    packages: checked.length,
    unchecked: unchecked.map(({name, version, projects}) => ({name, version, projects})),
    kevCheckedAt: kev?.checkedAt ?? null,
    kevChecked,
    pending,
    findings
  };
  await env.FEEDS.put(REPORT_KEY, JSON.stringify(report));
  const exploited = findings.filter((finding) => finding.kev).length;
  const serious = findings.filter((finding) => ['CRITICAL', 'HIGH'].includes(finding.nvd?.severity ?? finding.severity)).length;
  return `${checked.length} packages: ${findings.length} advisor${findings.length === 1 ? 'y' : 'ies'}${findings.length ? ` (${exploited} exploited, ${serious} high or critical)` : ''}${pending ? `; ${pending} detail${pending === 1 ? '' : 's'} next run` : ''}.`;
}

/** The stored report, for the console. */
export async function securityReport(env) {
  try { return JSON.parse(await env.FEEDS?.get(REPORT_KEY) ?? 'null'); } catch { return null; }
}

export const RUN_GAP_MS = 5 * 60000;

/** The console's Run now: at most once every five minutes, recorded like a clock run. */
export async function runSecurityWatchNow(env, now = Date.now()) {
  const row = await env.SITE_DB?.prepare('SELECT last_run_at FROM jobs WHERE name = ?').bind('security-watch').first().catch(() => null) ?? null;
  if (row?.last_run_at && now - Date.parse(row.last_run_at) < RUN_GAP_MS) return {error: 'The watch ran less than five minutes ago. Try again shortly.'};
  const at = new Date(now).toISOString();
  let status = 'ok';
  let detail;
  try { detail = await runSecurityWatch(env, now); } catch (failure) { status = 'failed'; detail = String(failure?.message ?? failure).slice(0, 200); }
  await env.SITE_DB?.prepare(`INSERT INTO jobs (name, every_minutes, next_run_at, last_run_at, last_status, last_detail) VALUES (?, 360, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET last_run_at = excluded.last_run_at, last_status = excluded.last_status, last_detail = excluded.last_detail`)
    .bind('security-watch', new Date(now + 6 * 3600000).toISOString(), at, status, String(detail).slice(0, 200)).run().catch(() => {});
  return status === 'ok' ? {message: String(detail)} : {error: `The watch failed: ${detail}`};
}
