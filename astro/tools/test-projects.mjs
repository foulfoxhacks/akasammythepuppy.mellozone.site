import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import sharp from 'sharp';
const read = file => fs.readFile(new URL('../'+file,import.meta.url),'utf8');
const projects=JSON.parse(await read('src/data/projects.json'));
const SITE='https://akasammythepuppy.me';
const expected=['seo-index-variscripts','pearconnect','tikcord','unitycord','rank-math-nextjs','sdrnova-t25'];
const graph=html=>JSON.parse(html.match(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)?.[1]||'null')['@graph'];

test('six deliberately authored projects have complete pinned source evidence',()=>{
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

test('each guide exposes source, install, license and review content without JavaScript',async()=>{
  for(const p of projects){
    const url=`${SITE}/projects/${p.slug}/`;
    const html=await read(`dist/projects/${p.slug}/index.html`);
    for(const id of ['overview','screenshots','features','install','documentation','license','releases','reference'])assert.ok(html.includes(`id="${id}"`),`${p.slug}: missing ${id}`);
    assert.ok(html.includes(p.commit));
    assert.ok(html.includes(p.repository));
    assert.ok(html.includes(`datetime="${p.reviewed}"`));
    assert.ok(html.includes(`href="${p.repository}/blob/${p.commit}/${p.licensePath}"`));
    assert.ok(!html.includes('site-motion'),`${p.slug}: no entrance motion runtime`);
    const nodes=graph(html),page=nodes.find(n=>n['@id']===url+'#page'),software=nodes.find(n=>n['@id']===url+'#software');
    assert.deepEqual(page.mainEntity,{'@id':software['@id']});
    assert.equal(software['@type'],'SoftwareSourceCode');
    assert.equal(software.codeRepository,p.repository);
    assert.equal(page.lastReviewed,p.reviewed);
    assert.ok(!software.aggregateRating&&!software.offers,'Do not invent ratings or offers');
    assert.ok(html.includes('srcset='),'Responsive local media must be generated');
    // Images are named for the day they were captured (src/lib/projects.ts).
    const image=await fs.readFile(new URL(`../public/assets/images/projects/${p.slug}-${p.imageDate??'20260907'}.webp`,import.meta.url));
    assert.ok(image.length<160_000,'Project image exceeds reviewed budget');
    assert.equal((await sharp(image).metadata()).format,'webp');
  }
});

test('hub, navigation, source cards and sitemap link the project references',async()=>{
  const hub=await read('dist/projects/index.html'),work=await read('dist/work/index.html');
  const sitemap=await read('dist/sitemap.xml');
  const urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
  for(const p of projects){
    const path=`/projects/${p.slug}/`;
    assert.ok(hub.includes(`href="${path}"`));
    assert.ok(urls.includes(SITE+path));
    if(p.slug!=='rank-math-nextjs')assert.ok(work.includes(`href="${path}"`));
  }
  for(const url of urls){
    const route=new URL(url).pathname;
    const html=await read(`dist${route}index.html`);
    const primary=html.match(/<nav\b[^>]*id="site-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(primary?.includes('href="/projects/"'),`${route}: primary project link`);
    assert.equal((primary.match(/href="\/projects\/"/g)||[]).length,1);
  }
  const catalog=graph(hub).find(n=>n['@type']==='ItemList');
  assert.deepEqual(catalog.itemListElement.map(n=>n.url),projects.map(p=>`${SITE}/projects/${p.slug}/`));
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
