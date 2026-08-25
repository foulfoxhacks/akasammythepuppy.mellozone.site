import {execFileSync} from 'node:child_process';

const BASE='https://akasammythepuppy.mellozone.site';
const KEY='94ef0777735348ce92c756eed9e46e92';
const KEY_LOCATION=`${BASE}/${KEY}.txt`;

function gitDiffFiles(from, to){
  try {
    return execFileSync('git',['diff','--name-only',from,to],{encoding:'utf8'})
      .trim().split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

function changedFiles(){
  const before=String(process.env.GITHUB_EVENT_BEFORE||'').trim();
  const after=String(process.env.GITHUB_EVENT_AFTER||process.env.GITHUB_SHA||'HEAD').trim();
  if (before && !/^0+$/.test(before) && after) {
    const files=gitDiffFiles(before,after);
    if (files.length) return files;
  }
  return gitDiffFiles('HEAD^','HEAD');
}

const map=new Map([
  ['index.html','/'],
  ['about/index.html','/about/'],
  ['work/index.html','/work/'],
  ['community/index.html','/community/'],
  ['schedule/index.html','/schedule/'],
  ['connect/index.html','/connect/'],
  ['live/index.html','/live/']
]);

const urls=new Set();
for(const file of changedFiles()){
  if(map.has(file)) urls.add(BASE+map.get(file));
  if(file.startsWith('assets/data/social-')){
    urls.add(BASE+'/');
    urls.add(BASE+'/work/');
  }
  if(file==='assets/data/mellozone-blog.json'||file.startsWith('assets/community-cache/')){
    urls.add(BASE+'/community/');
  }
  if(file==='assets/data/live-status.json'||file==='video-sitemap.xml'){
    urls.add(BASE+'/live/');
  }
}

if(!urls.size){
  console.log('[indexnow] no canonical URLs changed');
  process.exit(0);
}

const body={
  host:'akasammythepuppy.mellozone.site',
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
