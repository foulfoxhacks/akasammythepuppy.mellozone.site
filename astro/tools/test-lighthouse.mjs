import fs from 'node:fs/promises';
import path from 'node:path';
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';
import { siteFetch } from './lib/http.mjs';

const base = process.argv[2] || 'https://akasammythepuppy.me';
const label = process.argv[3] || 'live';
const fetchSite = siteFetch(base);
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple report label');
const output = path.resolve('.astro/regression', label);
await fs.mkdir(output, {recursive:true});
// Confirm the origin is actually serving before measuring. A Lighthouse run against a dead or
// dying server does not error: it returns real-looking but degraded scores, which reads as a site
// regression. One run during this audit reported best-practices 96 and SEO 92 on the home page
// purely because the preview had exited part-way through.
const preflight = await fetchSite(base, { redirect: 'manual' })
  .catch((error) => { throw new Error(`${base} is not serving (${error.message}); start the preview with npm run preview and retry rather than trusting the scores`); });
if (!preflight.ok) throw new Error(`${base} answered ${preflight.status} before measuring; fix the origin rather than trusting the scores`);

const sitemap = await (await fetchSite(new URL('/sitemap.xml',base))).text();
const selected = process.argv[4]?.split(',');
const discovered = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname);
// A sitemap that fails to load, or loads with no <loc> entries, must not read as a pass:
// without this guard the run measures nothing and still exits 0.
if (discovered.length === 0) throw new Error(`No routes found in ${new URL('/sitemap.xml',base).href}; refusing to report a Lighthouse pass over zero pages`);
const routes = discovered.filter(route=>!selected||selected.includes(route));
if (routes.length === 0) throw new Error(`None of the requested routes (${process.argv[4]}) are in the sitemap`);
let results = [];
try { results = JSON.parse(await fs.readFile(path.join(output,'lighthouse-summary.json'),'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
for (const route of routes) {
  if (results.some(r=>r.route===route)) continue;
  const profile = await fs.mkdtemp(path.join(output,'chrome-'));
  // LIGHTHOUSE_CHROME_FLAGS lets a container or CI runner add flags it needs (for example
  // --no-sandbox when the runner executes as root) without changing the default local run.
  const extraFlags = (process.env.LIGHTHOUSE_CHROME_FLAGS || '').split(/\s+/).filter(Boolean);
  // --force-dark-mode makes the browser prefer a dark colour scheme, so "match my device" resolves
  // to the designed dark theme; headless Chrome otherwise reports a light preference.
  const chrome = await launch({userDataDir:profile,chromePath:process.env.CHROME_PATH,chromeFlags:['--headless','--disable-gpu','--no-first-run','--force-dark-mode',...extraFlags]});
  try {
    const {lhr} = await lighthouse(new URL(route,base).href, {port:chrome.port,output:'json',logLevel:'error',onlyCategories:['performance','accessibility','best-practices','seo'],extraHeaders:{DNT:'1','Sec-GPC':'1'}});
    const scores = Object.fromEntries(Object.entries(lhr.categories).map(([k,v])=>[k,Math.round(v.score*100)]));
    const metrics = Object.fromEntries(['first-contentful-paint','largest-contentful-paint','total-blocking-time','cumulative-layout-shift','speed-index'].map(k=>[k,lhr.audits[k]?.numericValue]));
    const failed = Object.entries(lhr.audits).filter(([,a])=>a.score!==null&&a.score<1).map(([id,a])=>({id,score:a.score,display:a.displayValue}));
    const item = {route,scores,metrics,failed,runtimeError:lhr.runtimeError,warnings:lhr.runWarnings};
    results.push(item);
    await fs.writeFile(path.join(output,`${route.replaceAll('/','-') || 'home'}-lighthouse.json`),JSON.stringify(lhr));
    await fs.writeFile(path.join(output,'lighthouse-summary.json'),JSON.stringify(results,null,2));
    console.log(JSON.stringify(item));
  } finally {await chrome.kill();}
}
if (results.some(r=>r.runtimeError||Object.values(r.scores).some(s=>s<90))) process.exitCode=1;
