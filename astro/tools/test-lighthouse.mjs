import fs from 'node:fs/promises';
import path from 'node:path';
import lighthouse from 'lighthouse';
import { launch } from 'chrome-launcher';

const base = process.argv[2] || 'https://akasammythepuppy.me';
const label = process.argv[3] || 'live';
if (!/^[a-z0-9-]+$/.test(label)) throw new Error('Use a simple report label');
const output = path.resolve('.astro/regression', label);
await fs.mkdir(output, {recursive:true});
const sitemap = await (await fetch(new URL('/sitemap.xml',base))).text();
const selected = process.argv[4]?.split(',');
const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]).pathname).filter(route=>!selected||selected.includes(route));
let results = [];
try { results = JSON.parse(await fs.readFile(path.join(output,'lighthouse-summary.json'),'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
for (const route of routes) {
  if (results.some(r=>r.route===route)) continue;
  const profile = await fs.mkdtemp(path.join(output,'chrome-'));
  const chrome = await launch({userDataDir:profile,chromePath:process.env.CHROME_PATH,chromeFlags:['--headless','--disable-gpu','--no-first-run']});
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
