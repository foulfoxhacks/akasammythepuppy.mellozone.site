import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import sharp from 'sharp';
const read = file => fs.readFile(new URL('../'+file,import.meta.url),'utf8');
const projects=JSON.parse(await read('src/data/projects.json'));
const SITE='https://akasammythepuppy.me';
const expected=['betteryts','mellogram','mellocord','expandvrc','openradio-network','seo-index-variscripts','betteryts-music','betteryts-vrchat','pearconnect','tikcord','unitycord','syncifyx','rank-math-nextjs','ametherian','sdrnova-t25','mellozone-android'];
const graph=html=>JSON.parse(html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)?.[1]||'null')['@graph'];

test('deliberately authored projects have complete pinned source evidence',()=>{
  assert.deepEqual(projects.map(p=>p.slug),expected);
  for(const p of projects){
    for(const key of ['name','searchTitle','category','summary','problem','status','statusDetail','repository','install','installNote','license','licensePath','licenseNote','releaseNote','mediaKind','mediaAlt','mediaCaption','mediaSource']) assert.ok(p[key]?.trim(),`${p.slug}: ${key}`);
    assert.match(p.commit,/^[a-f0-9]{40}$/);
    assert.match(p.reviewed,/^\d{4}-\d{2}-\d{2}$/);
    assert.match(p.repository,/^https:\/\/github.com\/foulfoxhacks\/[A-Za-z0-9-]+$/);
    for(const key of ['docs','features','requirements','limitations','languages'])assert.ok(p[key].length,`${p.slug}: ${key}`);
    for(const slug of p.related)assert.ok(expected.includes(slug)&&slug!==p.slug);
    // The guide's <title>. Search results truncate past about 60 characters.
    assert.ok(p.searchTitle.length<=60,`${p.slug}: searchTitle is ${p.searchTitle.length} characters`);
  }
  assert.equal(new Set(projects.map(p=>p.searchTitle)).size,projects.length,'project search titles must be unique');
});

test('project media stays within its reviewed budget',async()=>{
  for(const p of projects){
    // Images are named for the day they were captured (src/lib/projects.ts).
    const image=await fs.readFile(new URL(`../public/assets/images/projects/${p.slug}-${p.imageDate??'20260907'}.webp`,import.meta.url));
    assert.ok(image.length<160_000,'Project image exceeds reviewed budget');
    assert.equal((await sharp(image).metadata()).format,'webp');
  }
});

const WORK_PAGE_CARDS=new Set(['seo-index-variscripts','unitycord','tikcord','pearconnect','sdrnova-t25']);

test('hub, navigation, source cards and sitemap link the project references',async()=>{
  const hub=await read('dist/projects/index.html'),work=await read('dist/work/index.html');
  const sitemap=await read('dist/sitemap.xml');
  const urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  for(const p of projects){
    const guide=`https://foulfoxhacks.dev/tools/${p.slug}/`;
    assert.ok(hub.includes(`href="${guide}"`),`${p.slug}: hub links to the guide on the developer site`);
    assert.ok(!urls.includes(`${SITE}/projects/${p.slug}/`),`${p.slug}: a moved guide stays out of the sitemap`);
    // The Work page carries hand-written cards for the projects it features; the hub and
    // foulfoxhacks.dev list every record. A card for a newer project needs Sammy's own wording.
    if(WORK_PAGE_CARDS.has(p.slug))assert.ok(work.includes(`href="${guide}"`),`${p.slug}: the Work page card links the guide`);
  }
  for(const url of urls){
    const route=new URL(url).pathname;
    const html=await read(`dist${route}index.html`);
    const primary=html.match(/<nav\b[^>]*id="site-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(primary?.includes('href="/projects/"'),`${route}: primary project link`);
    assert.equal((primary.match(/href="\/projects\/"/g)||[]).length,1);
  }
  const catalog=graph(hub).find(n=>n['@type']==='ItemList');
  assert.deepEqual(catalog.itemListElement.map(n=>n.url),projects.map(p=>`https://foulfoxhacks.dev/tools/${p.slug}/`));
});

test('source availability and attribution caveats remain explicit',()=>{
  const unity=projects.find(p=>p.slug==='unitycord'),rank=projects.find(p=>p.slug==='rank-math-nextjs');
  assert.match(unity.licenseNote,/no standalone LICENSE/);
  assert.match(unity.mediaCaption,/not a Unity or Discord runtime screenshot/);
  assert.match(rank.licenseNote,/Rank Math and contributors/);
  assert.match(rank.limitations.join(' '),/not affiliated with, endorsed by or supported by Rank Math/);
  assert.match(rank.mediaCaption,/Actual local dashboard/);
  assert.match(rank.mediaCaption,/account services disconnected/);
  const sdr=projects.find(p=>p.slug==='sdrnova-t25');
  assert.match(sdr.statusDetail,/untested on real hardware/);
  assert.match(sdr.licenseNote,/no standalone LICENSE/);
  assert.match(sdr.licenseNote,/sdrtrunk \(GPL-3\.0\)/);
  assert.match(sdr.limitations.join(' '),/no decryption/);
  assert.match(sdr.mediaCaption,/not a screenshot of the app/);
});
