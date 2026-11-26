#!/usr/bin/env node
// The security watch, run on this machine: every package version the repository installs (from
// the lockfiles, regenerated first) against OSV, NVD and CISA's KEV catalog, the same code the site's
// clock runs (worker/src/security-watch.js). Exits 1 when anything is known exploited, critical or
// high, so it can gate a release. Needs network access to api.osv.dev, services.nvd.nist.gov and
// www.cisa.gov. NVD allows few requests without a key, so it repeats until every score is in.

import { buildInventory, render } from './dependency-inventory.mjs';
import fs from 'node:fs/promises';


const generated = new URL('../worker/src/generated/dependency-inventory.js', import.meta.url);
const text = render(await buildInventory());
if ((await fs.readFile(generated, 'utf8').catch(() => '')) !== text) await fs.writeFile(generated, text);
const { runSecurityWatch, securityReport } = await import('../worker/src/security-watch.js');

const store = new Map();
const env = {FEEDS: {get: async (key) => store.get(key) ?? null, put: async (key, value) => { store.set(key, value); }}};
let line = await runSecurityWatch(env);
for (let round = 0; /next run/.test(line) && round < 20; round += 1) {
  await new Promise((resolve) => setTimeout(resolve, 6500));
  line = await runSecurityWatch(env);
}
const report = await securityReport(env);
console.log(`[security] ${line}`);
for (const finding of report.findings) {
  const severity = finding.nvd?.severity ?? finding.severity ?? 'UNRATED';
  console.log(`${finding.kev ? 'EXPLOITED ' : ''}${severity.padEnd(8)} ${finding.name}@${finding.version} ${finding.id}${finding.cve ? ` ${finding.cve}` : ''} fixed: ${finding.fixed.join(', ') || 'none'} (${finding.projects.join(', ')}${finding.dev ? ', build only' : ''})`);
}
if (report.unchecked.length) console.log(`[security] not in any database (watch their repositories): ${report.unchecked.map((pkg) => `${pkg.name}@${pkg.version}`).join(', ')}`);
const blocking = report.findings.filter((finding) => finding.kev || ['CRITICAL', 'HIGH'].includes(finding.nvd?.severity ?? finding.severity));
if (blocking.length) { console.error(`[security] ${blocking.length} exploited, critical or high finding(s).`); process.exitCode = 1; }

