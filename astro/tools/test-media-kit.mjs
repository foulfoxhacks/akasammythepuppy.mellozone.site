import test from 'node:test';
import assert from 'node:assert/strict';
import {reportMetrics,REPORT_METRICS} from '../src/data/media-kit.mjs';
import fs from 'node:fs/promises';
import {PLATFORMS,KIT_PLATFORMS,AUDIENCE_PLATFORM_COUNT,OTHER_PROFILES,numberValue,audience,audienceBreakdown,status,MAX_AGE,mergeSnapshot,fresh,sourceLabel,historyMetrics} from '../src/data/media-kit.mjs';
import {collect,mergeMetrics,durableSnapshot} from './poll-media-kit.mjs';
import {average,requireIdentity,collectors,demographicRows,api,CollectionError,safeFailure} from './media-kit-collectors.mjs';
import {contentCollectors} from './content-collectors.mjs';
const date = '2026-09-07T12:00:00.000Z';
const ig = PLATFORMS[0];
test('history defaults prefer real TikTok sample observations instead of missing followers',()=>{
 const tt=PLATFORMS.find(p=>p.id==='tiktok');const choices=historyMetrics(tt,{metrics:{followers:{value:null},averageViews:{value:0,sampledAt:date}}});
 assert.equal(choices[0].key,'averageViews');assert.equal(choices[0].available,true);assert.equal(choices.find(m=>m.key==='followers').available,false);
});
test('transient YouTube and community X data cannot enter durable Git snapshots or aggregate audience calculations',()=>{
 const m={value:999,sampledAt:date,current:true};const source={version:1,generatedAt:date,platforms:{youtube:{checkedAt:date,metrics:{followers:m}},instagram:{metrics:{followers:{...m,value:1}}},x:{metrics:{followers:{...m,source:{kind:'third_party_api'}}}}}};
 const durable=durableSnapshot(source);assert.equal(durable.platforms.youtube.metrics.followers.value,null);assert.equal(durable.platforms.x.metrics.followers.value,null);assert.equal(source.platforms.youtube.metrics.followers.value,999);
 assert.equal(audience({platforms:{youtube:source.platforms.youtube,instagram:source.platforms.instagram}},Date.parse(date)).value,1);
 const youtube=audienceBreakdown(source,Date.parse(date)).rows.find(p=>p.id==='youtube');
 assert.equal(youtube.value,999);assert.equal(youtube.barValue,null);
 assert.equal(audienceBreakdown(source,Date.parse(date)+31*86400000).rows.find(p=>p.id==='youtube').value,null);
});
test('source withdrawal cannot be overwritten by an older public metric in the browser',()=>{
 const previous={generatedAt:date,platforms:{x:{checkedAt:date,metrics:{followers:{value:5,sampledAt:date,current:true}}}}};
 const next={generatedAt:date,platforms:{x:{checkedAt:date,withheld:true,metrics:{followers:{value:null,sampledAt:null,current:false}}}}};
 assert.equal(mergeSnapshot(previous,next).platforms.x.metrics.followers.value,null);
});
test('sanitized collector diagnostics distinguish scopes and API configuration without echoing bodies',async()=>{
 for(const [body,status,expected] of [[{error:{code:'scope_not_authorized',message:'SECRET'}},200,'scope_required'],[{error:{errors:[{reason:'accessNotConfigured'}],message:'SECRET'}},403,'api_not_enabled'],[{error:{message:'SECRET'}},401,'authorization_required'],[{error:{details:[{reason:'API_KEY_INVALID'}],message:'SECRET'}},400,'credential_rejected'],[{error:{details:[{reason:'SERVICE_DISABLED'}],message:'SECRET'}},403,'api_not_enabled'],[{error:{code:190,message:'SECRET'}},400,'authorization_required']]){
  await assert.rejects(api('https://example.test',{},async()=>Response.json(body,{status})),e=>safeFailure(e)===expected&&!e.message.includes('SECRET'));
 }
 assert.equal(safeFailure(Error('PRIVATE_TOKEN')),'upstream_unavailable');
 const diagnostics=[];await collectors({}, {tiktok:'SECRET'},async url=>String(url).includes('/video/list/')?Response.json({data:{videos:[{share_url:'https://www.tiktok.com/@akasammythepuppy/video/1',like_count:1,view_count:2,comment_count:0}]}}):Response.json({error:{code:'scope_not_authorized'}}),(...r)=>diagnostics.push(r)).tiktok();
 assert.ok(diagnostics.some(r=>r[1]==='account_statistics'&&r[2]==='scope_required'));assert.doesNotMatch(JSON.stringify(diagnostics),/SECRET/);
});
test('audience bars use current comparable counts on one scale, never converting missing or stale values to zero',()=>{
 const now=Date.parse(date),m={value:0,sampledAt:date,current:true};
 const source={platforms:{instagram:{metrics:{followers:m}},bluesky:{metrics:{followers:{...m,value:83}}},twitch:{metrics:{followers:{...m,value:25,current:false}}},reddit:{metrics:{karma:{...m,value:999}}}}};
 const chart=audienceBreakdown(source,now);assert.equal(chart.rows.length,9);assert.equal(chart.max,83);
 assert.equal(chart.rows.find(r=>r.id==='instagram').value,0);assert.equal(chart.rows.find(r=>r.id==='twitch').value,25);assert.equal(chart.rows.find(r=>r.id==='twitch').barValue,null);assert.equal(chart.rows.find(r=>r.id==='youtube').value,null);
 assert.equal(audienceBreakdown(source,now+MAX_AGE+1).rows.every(r=>r.barValue===null),true);
});

test('overview surfaces real TikTok and Kick metrics without substituting them for followers',()=>{
 const m={value:0,sampledAt:date,current:true};
 const snapshot={platforms:{tiktok:{metrics:{averageViews:{...m,value:1376,sampleSize:12}}},kick:{metrics:{viewers:m}}}};
 const rows=audienceBreakdown(snapshot,Date.parse(date)).rows;
 assert.equal(rows.find(r=>r.id==='tiktok').value,null);assert.match(rows.find(r=>r.id==='tiktok').supplemental,/Average video views: 1,376.*12 videos/);
 assert.match(rows.find(r=>r.id==='kick').supplemental,/Live viewers: 0/);assert.equal(rows.find(r=>r.id==='kick').barValue,null);
 assert.equal(audience(snapshot,Date.parse(date)).value,null);
 assert.equal(audienceBreakdown(snapshot,Date.parse(date)+MAX_AGE+1).rows.find(r=>r.id==='tiktok').supplemental,null);
});

test('GitHub Actions authentication stays on fixed public GitHub reads and private repositories are excluded',async()=>{
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push({url,init});
  if(url.includes('bsky'))return Response.json({handle:'akasammythepuppy.me',followersCount:0});
  if(url.includes('/repos?'))return Response.json([{id:1,private:false,owner:{login:'foulfoxhacks'},stargazers_count:2,forks_count:0,html_url:'https://github.com/foulfoxhacks/public',name:'public',created_at:date},{id:2,private:true,name:'PRIVATE-REPOSITORY',owner:{login:'foulfoxhacks'},stargazers_count:999}]);
  return Response.json({login:'foulfoxhacks',followers:4,following:8,public_repos:1});
 };
 const env={GITHUB_TOKEN:'synthetic-test-token'},providers=collectors(env,{},fetcher);
 const profile=await providers.github();assert.equal(profile.followers,4);assert.equal(profile.stars,undefined);
 await providers.bluesky();const posts=await contentCollectors(env,{},fetcher).github();assert.equal(posts.length,1);
 assert.doesNotMatch(JSON.stringify({profile,posts}),/synthetic-test-token|PRIVATE-REPOSITORY/);
 for(const {url,init} of calls){assert.equal(init.headers.Authorization,url.startsWith('https://api.github.com/')?'Bearer synthetic-test-token':undefined);assert.equal(init.redirect,'error');}
 await assert.rejects(api('https://api.github.com/users/foulfoxhacks',{},async()=>Response.json({message:'SENSITIVE'},{status:403,headers:{'x-ratelimit-remaining':'0'}})),e=>safeFailure(e)==='quota_or_rate_limited');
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
 assert.equal(KIT_PLATFORMS.length,10);
 assert.equal(AUDIENCE_PLATFORM_COUNT,8);
 before.platforms.reddit={checkedAt:t,metrics:{karma:{value:500,sampledAt:t,current:true}}};
 assert.equal(audience(before).value,null);
});

test('core coverage ignores extra reports while every supported report is renderable and selectable',()=>{
 const definition={metrics:[{key:'followers',label:'Followers'}]},source={metrics:{followers:{value:1,sampledAt:date,current:true}}};
 for(const key of Object.keys(REPORT_METRICS))source.metrics[key]={value:0,sampledAt:date,current:true,scope:'2026-09-01/2026-09-07'};
 assert.equal(status(source,Date.parse(date),definition.metrics),'Updated snapshot');
 assert.equal(reportMetrics(source).length,8);assert.equal(historyMetrics(definition,source).length,9);
 source.metrics.watchSeconds.value=null;source.metrics.privateToken={value:100};
 assert.equal(reportMetrics(source).length,7);assert.ok(!historyMetrics(definition,source).some(m=>m.key==='privateToken'));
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
  const providers = collectors({YOUTUBE_API_KEY:'test',X_BEARER_TOKEN:'test',X_ENABLE_PAID_READS:'true'}, {},async url=>new Response(JSON.stringify(String(url).includes('googleapis')?{items:[{id:'UCug0-yBZw7F7CXfIymeBrYQ',snippet:{customUrl:'@akasammythepuppy'},statistics:{subscriberCount:'566',hiddenSubscriberCount:true,videoCount:'10',viewCount:'50'}}]}: {data:{username:'akasammythepup',public_metrics:{followers_count:2,following_count:4,tweet_count:3},private:'do-not-publish'}}),{status:200}));
  assert.deepEqual(await providers.youtube(),{followers:null,posts:'10',views:'50'});
  assert.deepEqual(await providers.x(),{followers:2,following:4,posts:3});
  assert.equal(collectors({X_BEARER_TOKEN:'configured-but-not-approved'},{}).x,null);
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
