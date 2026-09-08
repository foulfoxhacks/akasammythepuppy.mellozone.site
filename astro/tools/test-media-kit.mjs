import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PLATFORMS,KIT_PLATFORMS,AUDIENCE_PLATFORM_COUNT,OTHER_PROFILES,numberValue,audience,audienceBreakdown,status,MAX_AGE,mergeSnapshot,fresh,sourceLabel} from '../src/data/media-kit.mjs';
import {collect,mergeMetrics} from './poll-media-kit.mjs';
import {average,requireIdentity,collectors,demographicRows} from './media-kit-collectors.mjs';
const date = '2026-09-07T12:00:00.000Z';
const ig = PLATFORMS[0];
test('audience bars use current comparable counts on one scale, never converting missing or stale values to zero',()=>{
 const now=Date.parse(date),m={value:0,sampledAt:date,current:true};
 const source={platforms:{instagram:{metrics:{followers:m}},bluesky:{metrics:{followers:{...m,value:83}}},twitch:{metrics:{followers:{...m,value:25,current:false}}},reddit:{metrics:{karma:{...m,value:999}}}}};
 const chart=audienceBreakdown(source,now);assert.equal(chart.rows.length,10);assert.equal(chart.max,83);
 assert.equal(chart.rows.find(r=>r.id==='instagram').value,0);assert.equal(chart.rows.find(r=>r.id==='twitch').value,null);assert.equal(chart.rows.find(r=>r.id==='youtube').value,null);
 assert.equal(audienceBreakdown(source,now+MAX_AGE+1).rows.every(r=>r.value===null),true);
});

test('saved-page counters retain owner-supplied attribution, date and X following coverage',()=>{
 const observed=Date.parse(date),metric={value:1200,sampledAt:date,current:true,precision:'rounded',source:{kind:'owner_export',url:'https://x.com/akasammythepup'}};
 assert.equal(sourceLabel(metric),'Owner-supplied snapshot');assert.equal(fresh(metric,observed+MAX_AGE+1),false);
 assert.ok(PLATFORMS.find(p=>p.id==='x').metrics.some(m=>m.key==='following'));
 const before={generatedAt:date,platforms:{x:{checkedAt:date,metrics:{following:metric}}}};
 const merged=mergeSnapshot(before,{generatedAt:date,platforms:{x:{checkedAt:date,metrics:{}}}});
 assert.deepEqual(merged.platforms.x.metrics.following,metric);
});

test('third-party public counters retain attribution and expire after ten minutes',()=>{
  const observed=Date.now(),m={value:25,sampledAt:new Date(observed).toISOString(),current:true,source:{kind:'third_party_api',url:'https://decapi.me/twitch/followcount/1453387258?id=true'}};
  assert.equal(fresh(m,observed+300000),true);assert.equal(fresh(m,observed+600001),false);
  assert.equal(sourceLabel(m),'Third-party public counter (cached)');
  assert.equal(audience({platforms:{twitch:{metrics:{followers:m}}}},observed+600001).value,null);
});

test('independent public refresh cannot downgrade newer build-rendered platform metrics',()=>{
  const recent='2026-09-07T12:00:00Z',old='2026-09-07T10:00:00Z',later='2026-09-07T13:00:00Z';
  const previous={generatedAt:recent,platforms:{instagram:{checkedAt:recent,metrics:{followers:{value:198,sampledAt:recent,current:true}}}}};
  const incoming={generatedAt:later,platforms:{instagram:{checkedAt:old,metrics:{followers:{value:196,sampledAt:old,current:true}}}}};
  assert.equal(mergeSnapshot(previous,incoming).platforms.instagram.metrics.followers.value,198);
  incoming.platforms.instagram.checkedAt=later;
  assert.equal(mergeSnapshot(previous,incoming).platforms.instagram.metrics.followers.sampledAt,recent);
  incoming.platforms.instagram.metrics.followers={value:198,sampledAt:recent,current:false};
  assert.equal(mergeSnapshot(previous,incoming).platforms.instagram.metrics.followers.current,false);
});
test('export-only profiles count only fresh followers and survive a seven-platform fallback',()=>{
 const t=new Date().toISOString();const before={generatedAt:t,platforms:{facebook:{checkedAt:t,metrics:{followers:{value:5,sampledAt:t,current:true}}}}};
 assert.equal(audience(before).value,5);
 assert.equal(mergeSnapshot(before,{generatedAt:t,platforms:{}}).platforms.facebook.metrics.followers.value,5);
 before.platforms.facebook.metrics.followers.current=false;assert.equal(audience(before).value,null);
 assert.equal(KIT_PLATFORMS.length,11);
 assert.equal(AUDIENCE_PLATFORM_COUNT,10);
 before.platforms.reddit={checkedAt:t,metrics:{karma:{value:500,sampledAt:t,current:true}}};
 assert.equal(audience(before).value,null);
});

test('unavailable values are not zero; explicit zero remains a real metric',()=>{
  for(const value of [null,undefined,'',true,false,{},[],NaN,Infinity,-1]) assert.equal(numberValue(value),null);
  assert.equal(numberValue(0),0); assert.equal(numberValue('136'),136);
  assert.equal(average([{likes:0},{likes:4}],'likes'),2);
  assert.equal(average([{likes:4},{}],'likes'),null); assert.equal(average([],'likes'),null);
});
test('failed refreshes preserve original dates and exclude stale audience totals',()=>{
  const first = mergeMetrics(ig,{}, {followers:136,posts:10},date,true);
  const next = mergeMetrics(ig,first,null,'2026-09-07T13:00:00.000Z',true);
  assert.equal(next.metrics.followers.value,136); assert.equal(next.metrics.followers.sampledAt,date);
  assert.equal(next.metrics.followers.current,false);
  assert.equal(audience({platforms:{instagram:next}},Date.parse(date)+3600000).value,null);
  assert.equal(status(next,Date.parse(date)+3600000),'Older snapshot');
  assert.equal(audience({platforms:{instagram:first}},Date.parse(date)+MAX_AGE+1).count,0);
});
test('partial refresh does not make retained averages look fresh',()=>{
  const first = mergeMetrics(ig,{}, {followers:136,averageLikes:2,sampleSize:12},date,true);
  const next = mergeMetrics(ig,first,{followers:137},'2026-09-07T13:00:00.000Z',true);
  assert.equal(next.metrics.averageLikes.sampledAt,date); assert.equal(next.metrics.averageLikes.sampleSize,12);
  assert.equal(next.metrics.averageLikes.current,false); assert.equal(next.metrics.followers.current,true);
  assert.equal(audience({platforms:{instagram:next}},Date.parse(date)+3600000).value,137);
});
test('public snapshot only allows defined aggregate fields and sanitizes failures',async()=>{
  const data = await collect({}, {instagram:async()=>({followers:136,access_token:'SECRET',email:'PRIVATE',demographics:{}}),x:async()=>{throw Error('SECRET');}},date);
  assert.doesNotMatch(JSON.stringify(data),/SECRET|PRIVATE|access_token/);
  assert.deepEqual(data.platforms.instagram.demographics.age.rows,[]);
  assert.equal(data.platforms.instagram.metrics.followers.value,136);
  assert.equal(data.platforms.youtube.checkedAt,null);
  assert.equal(data.platforms.x.metrics.followers.value,null);
});
test('provider identity mismatch cannot attach another account’s numbers',async()=>{
  assert.throws(()=>requireIdentity('someoneelse','akasammythepuppy'));
  const providers = collectors({}, {},async()=>new Response(JSON.stringify({login:'someoneelse',followers:99999}),{status:200}));
  await assert.rejects(providers.github());
});
test('collector adapters select platform-specific fields without publishing private bodies',async()=>{
  const providers = collectors({YOUTUBE_API_KEY:'test',X_BEARER_TOKEN:'test'}, {},async url=>new Response(JSON.stringify(String(url).includes('googleapis')?{items:[{id:'UCug0-yBZw7F7CXfIymeBrYQ',statistics:{subscriberCount:'566',hiddenSubscriberCount:true,videoCount:'10',viewCount:'50'}}]}: {data:{username:'akasammythepup',public_metrics:{followers_count:2,tweet_count:3},private:'do-not-publish'}}),{status:200}));
  assert.deepEqual(await providers.youtube(),{followers:null,posts:'10',views:'50'});
  assert.deepEqual(await providers.x(),{followers:2,posts:3});
});
test('media kit has static metrics, approved biography, valid platform coverage, and no third-party widgets',async()=>{
  const html = await fs.readFile(new URL('../dist/media-kit/index.html',import.meta.url),'utf8');
  const press = await fs.readFile(new URL('../src/page-source/press.html',import.meta.url),'utf8');
  const bio = press.match(/id="quick-bio-copy">([^<]+)<\/p>/)[1];
  assert.ok(html.includes(bio));
  for(const p of KIT_PLATFORMS) { assert.ok(html.includes(`id="platform-${p.id}"`)); assert.ok(html.includes(p.url)); }
  for(const id of ['creator-breakdown-title','metric-history','collaboration-brief'])assert.ok(html.includes(`id="${id}"`));
  for(const [,url] of OTHER_PROFILES) assert.ok(html.includes(url));
  assert.match(html,/data-metric="followers"/); assert.match(html,/not unique people/);
  assert.match(html,/No individual follower records/); assert.doesNotMatch(html,/<iframe|<canvas|<script[^>]+src="https?:/);
  assert.equal((html.match(/<h1\b/g)||[]).length,1);
  const json = JSON.parse(html.match(/id="mk-snapshot"[^>]*>([\s\S]*?)<\/script>/)[1]);
  assert.equal(json.version,1);
});

test('demographics accept only permitted aggregate dimensions, never arbitrary account data',()=>{
  const payload = {data:[{name:'follower_demographics',period:'lifetime',total_value:{breakdowns:[{dimension_keys:['gender'],results:[{dimension_values:['M'],value:75},{dimension_values:['F'],value:25}]}]}}]};
  assert.deepEqual(demographicRows(payload,'gender'),[{key:'M',label:'Male',percent:75},{key:'F',label:'Female',percent:25}]);
  assert.equal(demographicRows(payload,'age'),null);
  assert.equal(demographicRows(payload,'city'),null);
  payload.data[0].total_value.breakdowns[0].results[0].dimension_values=['private@example.com'];
  assert.equal(demographicRows(payload,'gender'),null);
});
test('demographic errors preserve the original dated percentage snapshot',()=>{
  const first=mergeMetrics(ig,{}, {demographics:{gender:[{key:'M',label:'Male',percent:75}]}},date,true);
  const second=mergeMetrics(ig,first,{},'2026-09-07T13:00:00.000Z',true);
  assert.equal(second.demographics.gender.sampledAt,date);
  assert.equal(second.demographics.gender.current,false);
  assert.equal(second.demographics.gender.rows[0].percent,75);
});
test('TikTok video metrics remain available with video.list when profile scope is absent',async()=>{
  const providers=collectors({}, {tiktok:'test'},async url=>{
    if(String(url).includes('/video/list/')) return new Response(JSON.stringify({data:{videos:[{id:'1',share_url:'https://www.tiktok.com/@akasammythepuppy/video/1',like_count:5,comment_count:1,view_count:100}]},error:{code:'ok'}}));
    return new Response(JSON.stringify({error:{code:'scope_not_authorized'}}));
  });
  assert.deepEqual(await providers.tiktok(),{averageViews:100,averageLikes:5,averageComments:1,sampleSize:1});
});
