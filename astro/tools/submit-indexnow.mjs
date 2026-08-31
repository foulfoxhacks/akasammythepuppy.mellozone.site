import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const BASE='https://akasammythepuppy.me';
const KEY='94ef0777735348ce92c756eed9e46e92';
const KEY_LOCATION=`${BASE}/${KEY}.txt`;

function sitemapCanonicalUrls(){
  try {
    const xml=readFileSync(new URL('../public/sitemap.xml',import.meta.url),'utf8');
    return [...xml.matchAll(/<loc>(https:\/\/akasammythepuppy\.me\/[^<]*)<\/loc>/g)].map((match)=>match[1]);
  } catch {
    return [];
  }
}

function slugify(value){
  return String(value||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
}

function gitDiffFiles(from, to){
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
  if (before && !/^0+$/.test(before) && after) {
    const files=gitDiffFiles(before,after);
    if (files.length) return files;
  }
  return gitDiffFiles('HEAD^','HEAD');
}

const map=new Map([
  ['src/page-source/home.html','/'],
  ['src/page-source/about.html','/about/'],
  ['src/page-source/work.html','/work/'],
  ['src/page-source/community.html','/community/'],
  ['src/page-source/schedule.html','/schedule/'],
  ['src/page-source/connect.html','/connect/'],
  ['src/page-source/live.html','/live/']
]);

const urls=new Set();
for(const changedFile of changedFiles()){
  const file=changedFile.startsWith('astro/')?changedFile.slice(6):changedFile;
  if(map.has(file)) urls.add(BASE+map.get(file));
  if(file.startsWith('src/pages/blog/')) urls.add(BASE+'/blog/');
  if(file.startsWith('src/pages/changelog/')) urls.add(BASE+'/changelog/');
  const sourceEntry=file.match(/^src\/content\/(blog|changelog)\/([^/]+)\.md$/);
  if(sourceEntry){
    const section=sourceEntry[1];
    urls.add(`${BASE}/${section}/`);
    for(const url of sitemapCanonicalUrls().filter((candidate)=>candidate.startsWith(`${BASE}/${section}/`))) urls.add(url);
    const fallbackSlug=slugify(sourceEntry[2]);
    if(fallbackSlug) urls.add(`${BASE}/${section}/${fallbackSlug}/`);
  }
  if(file==='public/sitemap.xml') for(const url of sitemapCanonicalUrls()) urls.add(url);
  if(file.startsWith('public/assets/data/social-')){
    urls.add(BASE+'/');
    urls.add(BASE+'/work/');
  }
  if(file==='public/assets/data/mellozone-blog.json'||file.startsWith('public/assets/community-cache/')){
    urls.add(BASE+'/community/');
  }
  if(file==='public/assets/data/live-status.json'||file==='public/video-sitemap.xml'){
    urls.add(BASE+'/live/');
  }
  if(file.startsWith('src/components/')||file==='astro.config.mjs') for(const url of sitemapCanonicalUrls()) urls.add(url);
}

if(!urls.size){
  console.log('[indexnow] no canonical URLs changed');
  process.exit(0);
}

const body={
  host:'akasammythepuppy.me',
  key:KEY,
  keyLocation:KEY_LOCATION,
  urlList:[...urls]
};

if(process.env.INDEXNOW_DRY_RUN==='1'){
  console.log(`[indexnow] dry run ${urls.size} URL(s):\n${[...urls].join('\n')}`);
  process.exit(0);
}

const res=await fetch('https://api.indexnow.org/indexnow',{
  method:'POST',
  headers:{'content-type':'application/json; charset=utf-8'},
  body:JSON.stringify(body)
});
if(!res.ok){
  throw new Error(`[indexnow] ${res.status} ${(await res.text()).slice(0,500)}`);
}
console.log(`[indexnow] submitted ${urls.size} URL(s):\n${[...urls].join('\n')}`);
