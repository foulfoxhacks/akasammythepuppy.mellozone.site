import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import { toolFetch } from './lib/http.mjs';
import { entryRoute } from './lib/entry-route.mjs';
import { archiveNoindex } from '../src/lib/search-inventory.mjs';

const BASE='https://akasammythepuppy.me';
// The key whose file the site serves: public/2150d09272f847bba1debc471304f896.txt. IndexNow
// accepts a submission first and checks the key file later, so a key without its file fails quietly.
// Until 2026-11-10 this named a key that had no file.
const KEY='2150d09272f847bba1debc471304f896';
const KEY_LOCATION=`${BASE}/${KEY}.txt`;
const BATCH_LIMIT=100;

function sitemapCanonicalUrls(xml){
  try {
    xml ??= readFileSync(new URL('../public/sitemap.xml',import.meta.url),'utf8');
    if(!/<urlset(?:\s|>)/.test(xml)||!/<\/urlset>/.test(xml)) throw new Error('Invalid sitemap');
    return [...xml.matchAll(/<loc>(https:\/\/akasammythepuppy\.me\/[^<]*)<\/loc>/g)].map((match)=>match[1]);
  } catch {
    return [];
  }
}

function slugify(value){
  return String(value||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
}

// Where a changed entry is served, or null when it has no page: a draft, or a file that was deleted
// (the sitemap comparison below reports the address that went away).
function publishedRoute(section,name){
  let source;
  try {
    source=readFileSync(new URL(`../src/content/${section}/${name}`,import.meta.url),'utf8');
  } catch (error) {
    if(error.code==='ENOENT') return null;
    throw error;
  }
  return entryRoute(section,name,source);
}

function gitDiffFiles(from,to){
  try {
    return execFileSync('git',['diff','--name-only',from,to],{encoding:'utf8'})
      .trim().split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

function changedFiles(){
  const override=String(process.env.INDEXNOW_CHANGED_FILES||'').trim();
  if(override) return override.split(/[\r\n,]+/).map((file)=>file.trim()).filter(Boolean);
  const before=String(process.env.GITHUB_EVENT_BEFORE||'').trim();
  const after=String(process.env.GITHUB_EVENT_AFTER||process.env.GITHUB_SHA||'HEAD').trim();
  if(before&&!/^0+$/.test(before)&&after){
    const files=gitDiffFiles(before,after);
    if(files.length) return files;
  }
  return gitDiffFiles('HEAD^','HEAD');
}

function pauseIsActive(){
  if(process.env.INDEXNOW_BYPASS_PAUSE==='1') return false;
  const value=String(process.env.INDEXNOW_PAUSE_UNTIL||'').trim();
  if(!value) return false;
  const until=Date.parse(value);
  return Number.isFinite(until)&&Date.now()<until;
}

const routeMap=new Map([
  ['src/page-source/home.html','/'],
  ['src/page-source/about.html','/about/'],
  ['src/page-source/work.html','/work/'],
  ['src/page-source/community.html','/community/'],
  ['src/page-source/schedule.html','/schedule/'],
  ['src/page-source/connect.html','/connect/'],
  ['src/page-source/live.html','/live/'],
  ['src/pages/press.astro','/press/'],
  ['src/page-source/privacy.html','/privacy/'],
  ['src/page-source/terms.html','/terms/'],
  ['src/page-source/trust.html','/trust/'],
  ['src/page-source/stream-rules.html','/stream-rules/'],
  ['src/page-source/conduct.html','/conduct/'],
  ['src/page-source/do-not-share.html','/do-not-share/'],
  ['src/page-source/report.html','/report/'],
  ['src/page-source/gdpr.html','/trust/gdpr/'],
  ['src/page-source/responsible-ai.html','/trust/responsible-ai/'],
  ['src/page-source/coppa.html','/trust/coppa/'],
  ['src/page-source/now.html','/now/'],
  ['src/page-source/avatars.html','/avatars/'],
  ['src/page-source/buttons.html','/buttons/'],
  ['src/page-source/guestbook.html','/guestbook/'],
  ['src/pages/media-kit.astro','/media-kit/'],
  ['src/pages/projects/index.astro','/projects/'],
  ['src/pages/accounts.astro','/accounts/'],
  ['src/data/accounts.json','/accounts/'],
  ['src/data/identity.json','/accounts/'],
  ['src/pages/timeline.astro','/timeline/'],
  ['src/data/milestones.json','/timeline/'],
  ['src/pages/social.astro','/social/'],
  ['src/pages/social/posts.astro','/social/posts/']
]);

const sitemapUrls=sitemapCanonicalUrls();
// Compare the exact preceding deployment inventory, never infer deletions from a failed read.
function previousSitemap(){
  const before=String(process.env.GITHUB_EVENT_BEFORE||'').trim();
  if(!before||/^0+$/.test(before)||process.env.INDEXNOW_CHANGED_FILES) return null;
  try {
    const xml=execFileSync('git',['show',before+':astro/public/sitemap.xml'],{encoding:'utf8'});
    const urls=sitemapCanonicalUrls(xml);
    return urls.length ? urls : null;
  } catch { return null; }
}
const forceBaseline=process.env.INDEXNOW_FORCE_BASELINE==='1';
const urls=new Set(forceBaseline?sitemapUrls:[]);
const oldSitemap=forceBaseline?null:previousSitemap();
const current=new Set(sitemapUrls);
const removed=new Set(oldSitemap&&current.size?oldSitemap.filter(url=>!current.has(url)):[]);
if(oldSitemap&&current.size) for(const url of current) if(!oldSitemap.includes(url)) urls.add(url);

for(const changedFile of changedFiles()){
  if(forceBaseline) break;
  const file=changedFile.startsWith('astro/')?changedFile.slice(6):changedFile;

  if(routeMap.has(file)) urls.add(BASE+routeMap.get(file));

  const projectPage=file.match(/^src\/pages\/projects\/([^/]+)\.astro$/);
  if(projectPage&&projectPage[1]!=='index'){
    const slug=slugify(projectPage[1]);
    if(slug){
      urls.add(`${BASE}/projects/`);
    }
  }

  const sourceEntry=file.match(/^src\/content\/(blog|changelog)\/([^/]+\.md)$/);
  if(sourceEntry){
    const section=sourceEntry[1];
    const route=publishedRoute(section,sourceEntry[2]);
    urls.add(`${BASE}/${section}/`);
    if(route) urls.add(BASE+route);
  }

  if(file==='src/pages/blog/index.astro') urls.add(`${BASE}/blog/`);
  if(file==='src/pages/changelog/index.astro') urls.add(`${BASE}/changelog/`);

  // Deliberately do not fan shared templates, sitemap regeneration, cache/social
  // refreshes, or live-status updates out to the whole site. The sitemap remains
  // the complete inventory; IndexNow is reserved for substantively changed URLs.
}

for(const url of urls) if(archiveNoindex(new URL(url).pathname)) urls.delete(url);
for(const url of removed) urls.add(url);

if(!urls.size){
  console.log('[indexnow] no substantively changed canonical URLs');
  process.exit(0);
}

if(pauseIsActive()&&!forceBaseline){
  console.log(`[indexnow] automatic submissions paused until ${process.env.INDEXNOW_PAUSE_UNTIL}; ${urls.size} candidate URL(s) not submitted`);
  process.exit(0);
}


if(process.env.INDEXNOW_DRY_RUN==='1'){
  console.log(`[indexnow] dry run ${urls.size} URL(s):\n${[...urls].join('\n')}`);
  process.exit(0);
}

const candidates=[...urls];
for(let offset=0;offset<candidates.length;offset+=BATCH_LIMIT){
  const batch=candidates.slice(offset,offset+BATCH_LIMIT);
  const res=await toolFetch('https://api.indexnow.org/indexnow',{
    method:'POST',
    headers:{'content-type':'application/json; charset=utf-8'},
    body:JSON.stringify({host:'akasammythepuppy.me',key:KEY,keyLocation:KEY_LOCATION,urlList:batch})
  });
  if(!res.ok) throw new Error(`[indexnow] ${res.status}; ${offset} accepted, ${candidates.length-offset} remaining: ${(await res.text()).slice(0,500)}`);
  console.log(`[indexnow] accepted batch of ${batch.length} URL(s)`);
}
console.log(`[indexnow] submitted ${urls.size} URL(s)`);
