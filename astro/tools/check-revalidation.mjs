// Exercise the HTTP cache paths omitted by fresh-navigation-only audits.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertIndexable } from './check-canonical-delivery.mjs';
import { siteFetch } from './lib/http.mjs';

const base = process.argv[2] || 'https://akasammythepuppy.me';
const label = process.argv[3] || 'revalidation';
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Use a simple report label');
const directory = path.resolve('.astro/regression', label);
await fs.mkdir(directory, { recursive: true });
const INDEX = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const report = { base, date:new Date().toISOString(), checks:[], failures:[] };
const fetchSite = siteFetch(base);
const get = (url, init = {}) => fetchSite(url, {redirect:'manual',signal:AbortSignal.timeout(15000),...init});
const sitemap = await (await get(new URL('/sitemap.xml',base))).text();
const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
assert.ok(routes.length >= 9);

for (const route of routes) {
  const url = new URL(route,base).href;
  for (const agent of ['Sammy-Revalidation-Check/1.0','Googlebot','bingbot']) {
    let etag;
    for (const mode of ['GET','HEAD','conditional GET','conditional HEAD','markdown accept']) {
      const entry = { route, agent, mode };
      try {
        const headers = { 'user-agent':agent };
        if (mode.startsWith('conditional')) { assert.ok(etag,'Fresh page must provide an ETag'); headers['if-none-match']=etag; }
        if (mode === 'markdown accept') headers.accept='text/markdown';
        const response = await get(url,{method:mode.endsWith('HEAD')?'HEAD':'GET',headers});
        const body = await response.text();
        Object.assign(entry,{status:response.status,robots:response.headers.get('x-robots-tag'),etag:response.headers.get('etag'),type:response.headers.get('content-type')});
        assert.equal(entry.robots,INDEX,'HTTP indexing policy must not change on revalidation');
        if (mode.startsWith('conditional')) {
          assert.equal(response.status,304,'Must exercise a real cache revalidation, not another fresh 200');
          assert.equal(body,'');
          assert.equal(entry.etag?.replace(/^W\//,''),etag.replace(/^W\//,''),'ETag revision must stay unchanged');
        } else if (mode === 'HEAD') {
          assert.equal(response.status,200); assert.equal(body,'');
        } else {
          assertIndexable(url,response,body);
          if (mode === 'GET') etag=entry.etag;
        }
      } catch (error) { entry.error=error.message; report.failures.push(entry); }
      report.checks.push(entry);
    }
  }
  console.log(`${route}: ${report.failures.filter(f=>f.route===route).length} failures across 15 request variants`);
  await fs.writeFile(path.join(directory,'revalidation.json'),JSON.stringify(report,null,2));
}

// A missing page must stay missing, including when a browser supplies an ETag.
for (const route of ['/missing-revalidation-check/','/changelog/missing-revalidation-check/']) {
  for (const method of ['GET','HEAD']) {
    const response=await get(new URL(route,base),{method,headers:{'if-none-match':'"nonexistent"'}});
    await response.body?.cancel();
    const entry={route,method,status:response.status,robots:response.headers.get('x-robots-tag')};
    if (entry.status!==404||entry.robots!=='noindex, follow') report.failures.push(entry);
    report.checks.push(entry);
  }
}
await fs.writeFile(path.join(directory,'revalidation.json'),JSON.stringify(report,null,2));
console.log(`${report.checks.length} HTTP checks; ${report.failures.length} failures. Report: ${directory}`);
process.exitCode=report.failures.length?1:0;
