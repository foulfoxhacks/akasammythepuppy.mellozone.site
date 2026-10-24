import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contentCollectors,CONTENT_OWNERS,CONTENT_URLS} from './content-collectors.mjs';
import {collectors} from './media-kit-collectors.mjs';
import {publishContent} from './poll-platform-content.mjs';
import {validateContent,contentModes,rankContent,contentCoverage} from '../src/data/platform-content.mjs';
import {platformContent,socialPoller} from '../worker/src/social-poller.js';
import worker from '../worker/src/worker.js';
import {KIT_PLATFORMS} from '../src/data/media-kit.mjs';
const now=Date.now(),date=new Date(now).toISOString();
const fixture=()=>({version:1,platform:'tiktok',username:CONTENT_OWNERS.tiktok,status:'current',observedAt:date,source:{kind:'authorized_api',url:CONTENT_URLS.tiktok},coverage:'recent_sample',sampleSize:2,interactionFields:['likes','comments','shares'],posts:[100,200].map((views,i)=>({id:String(i+1),url:`https://www.tiktok.com/@akasammythepuppy/video/${i+1}`,title:`Fixture ${i+1}`,publishedAt:date,metrics:{views,likes:i,comments:0,shares:0},interactions:i,change:null}))});

test('TikTok samples include share counts and preserve unavailable values, with no private fields',async()=>{
 const provider=contentCollectors({}, {tiktok:'PRIVATE'},async(url,options)=>{
  assert.match(url,/share_count/);assert.equal(JSON.parse(options.body).max_count,20);
  return Response.json({data:{videos:[{id:'1',title:'Fixture',share_url:'https://www.tiktok.com/@akasammythepuppy/video/1?is_copy_url=1',create_time:now/1000,view_count:0,like_count:2,comment_count:3,private:'SECRET'}]},error:{code:'ok'}});
 });
 const posts=await provider.tiktok();assert.deepEqual(posts[0].metrics,{views:0,likes:2,comments:3,shares:null});assert.doesNotMatch(JSON.stringify(posts),/SECRET|PRIVATE|is_copy_url/);
});
test('Facebook personal profile never invokes a Page adapter; unconfigured Reddit stays disconnected',()=>{
 const providers=contentCollectors({FACEBOOK_PAGE_ACCESS_TOKEN:'PRIVATE',FACEBOOK_PAGE_ID:'123'},{});assert.equal(providers.facebook,null);assert.equal(providers.reddit,null);
});
test('Kick app tokens return only current stream counters, not stream keys or paid subscriber totals',async()=>{
 for(const live of [false,true]){
  const env={KICK_CLIENT_ID:'id',KICK_CLIENT_SECRET:'SECRET'};
  const fetcher=async url=>String(url).includes('/oauth/token')?Response.json({access_token:'PRIVATE'}):Response.json({data:[{slug:'akasammythepuppy',broadcaster_user_id:123,active_subscribers_count:88,stream_title:'Fixture stream',stream:{is_live:live,viewer_count:12,start_time:date,key:'PRIVATE',url:'PRIVATE'}}]});
  const metric=await collectors(env,{},fetcher).kick();assert.deepEqual(metric,{viewers:live?12:0});
  const sample=await contentCollectors(env,{},fetcher).kick();assert.equal(sample.length,live?1:0);assert.doesNotMatch(JSON.stringify(sample),/SECRET|PRIVATE|subscribers/);
 }
});
test('Reddit keeps signed net score separate from comments and excludes removed posts',async()=>{
 const data={kind:'t3',data:{name:'t3_abc',author:'LuvzFurrz01998',permalink:'/r/example/comments/abc/test/',title:'Fixture',created_utc:now/1000,score:-2,num_comments:1}};
 const posts=await contentCollectors({REDDIT_ACCESS_TOKEN:'PRIVATE'},{},async(url,options)=>{assert.match(url,/^https:\/\/oauth.reddit.com\//);assert.match(options.headers['User-Agent'],/stratus-social/);return Response.json({data:{children:[data,{...data,data:{...data.data,removed_by_category:'deleted'}}]}});}).reddit();
 assert.equal(posts.length,1);assert.deepEqual(posts[0].metrics,{score:-2,comments:1});
});
test('sample rankings do not invent gains, zeroes, completeness or YouTube engagement scores',()=>{
 const f=validateContent(fixture(),'tiktok',CONTENT_OWNERS.tiktok,now);assert.deepEqual(rankContent(f,'views').map(p=>p.rankValue),[200,100]);assert.ok(!contentModes(f).includes('gainViews'));
 f.posts[0].change={since:new Date(now-3600000).toISOString(),views:50,interactions:0};assert.equal(rankContent(f,'gainViews')[0].rankValue,50);
 f.status='stale';assert.ok(!contentModes(f).includes('gainViews'));
 const yt={...fixture(),platform:'youtube',username:CONTENT_OWNERS.youtube,source:{kind:'public_api',url:CONTENT_URLS.youtube},posts:[] ,sampleSize:0};assert.deepEqual(contentModes(validateContent(yt,'youtube',CONTENT_OWNERS.youtube,now)),['recent','all']);
});

test('every collected record is inspectable, including missing dates and ranking fields',()=>{
 const data=fixture();data.posts=Array.from({length:20},(_,i)=>({...data.posts[0],id:String(i),publishedAt:null,metrics:{views:i===0?null:i,likes:0,comments:null,shares:null}}));data.sampleSize=20;
 assert.equal(rankContent(data,'views').length,10);assert.equal(rankContent(data,'views',20).length,19);
 assert.equal(rankContent(data,'recent',20).length,0);assert.equal(rankContent(data,'all',20).length,20);
 assert.equal(rankContent(data,'all',21).length,0);
 assert.deepEqual(contentCoverage(data),[{key:'views',label:'Views',available:19,total:20},{key:'likes',label:'Likes',available:20,total:20},{key:'comments',label:'Comments',available:0,total:20},{key:'shares',label:'Shares',available:0,total:20}]);
});
test('sample validation rejects expired, foreign and unsafe values; strips unexpected properties',()=>{
 const f=fixture();f.access_token='PRIVATE';f.posts[0].private='SECRET';assert.doesNotMatch(JSON.stringify(validateContent(f,'tiktok',CONTENT_OWNERS.tiktok,now)),/PRIVATE|SECRET|access_token/);
 for(const url of ['https://evil.test/post','javascript:alert(1)','https://www.tiktok.com/p?secret=PRIVATE']){const p=fixture();p.posts[0].url=url;assert.throws(()=>validateContent(p,'tiktok',CONTENT_OWNERS.tiktok,now));}
 assert.throws(()=>validateContent(f,'tiktok','other',now));assert.throws(()=>validateContent(f,'tiktok',CONTENT_OWNERS.tiktok,now+86400001));
 const p=fixture();p.posts[0].metrics.views=-1;assert.throws(()=>validateContent(p,'tiktok',CONTENT_OWNERS.tiktok,now));
});
test('content relay is fixed-owner, bounded and read-only with no caller credentials forwarded',async()=>{
 const env={SOCIAL_POLLER:{fetch:async req=>{assert.equal(req.url,'https://social-poller.internal/v1/content/tiktok/akasammythepuppy');assert.equal(req.headers.get('authorization'),null);assert.equal(req.headers.get('cookie'),null);return Response.json(fixture());}}};
 const req=new Request('https://akasammythepuppy.me/api/social-poller/content/tiktok?url=https://evil.test',{headers:{authorization:'PRIVATE',cookie:'PRIVATE'}});
 assert.equal((await platformContent(req,env,'tiktok')).status,200);assert.equal((await platformContent(req,env,'linkedin')).status,404);
 assert.equal((await platformContent(new Request(req.url,{method:'POST'}),env,'tiktok')).status,405);
 assert.equal(await (await platformContent(new Request(req.url,{method:'HEAD'}),env,'tiktok')).text(),'');
 assert.equal((await platformContent(req,{SOCIAL_POLLER:{fetch:async()=>Response.json({...fixture(),username:'other'})}},'tiktok')).status,503);
});
test('Reddit display capitalization never breaks the normalized content relay identity',async()=>{
 const response=await platformContent(new Request('https://akasammythepuppy.me/api/social-poller/content/reddit'),{SOCIAL_POLLER:{fetch:async req=>{assert.equal(req.url,'https://social-poller.internal/v1/content/reddit/luvzfurrz01998');return Response.json({version:1,platform:'reddit',username:'luvzfurrz01998',status:'connection_required',posts:[]});}}},'reddit');
 assert.equal(response.status,200);assert.equal((await response.json()).status,'connection_required');
});

test('all ten published JSON links resolve through the Worker for GET and HEAD',async()=>{
 for(const p of KIT_PLATFORMS){
  const env={SOCIAL_POLLER:{fetch:async request=>{assert.equal(new URL(request.url).pathname,`/v1/content/${p.id}/${p.handle.slice(1).toLowerCase()}`);return Response.json({version:1,platform:p.id,username:p.handle.slice(1).toLowerCase(),status:'connection_required',posts:[]});}}};
  for(const method of ['GET','HEAD']){
   const response=await worker.fetch(new Request(`https://akasammythepuppy.me/api/social-poller/content/${p.id}`,{method}),env,{});
   assert.equal(response.status,200);assert.equal(response.headers.get('x-robots-tag'),'noindex, follow');
   if(method==='HEAD')assert.equal(await response.text(),'');else assert.equal((await response.json()).platform,p.id);
  }
 }
});
test('scheduled publication keeps samples off disk and reports only bounded status/counts',async()=>{
 const payloads=[],logs=[];
 const results=await publishContent({SOCIAL_POLLER_IMPORT_TOKEN:'p'.repeat(32)}, {},async(url,options)=>{
  if(url==='https://social-poller.kc3wca.workers.dev/v1/import/content'){const data=JSON.parse(options.body);payloads.push(data);return Response.json(data.withdraw?{withdrawn:true}:{accepted:data.posts.length});}
  if(url.includes('bsky'))return Response.json({feed:[]});if(url.includes('github'))return Response.json([]);return Response.json({code:200,results:[]});
 },line=>logs.push(line));
 assert.equal(payloads.length,10);assert.ok(results.every(r=>['published','connection_required'].includes(r.status)));assert.doesNotMatch(logs.join('\n'),/pppp|access_token/);assert.ok(payloads.find(p=>p.platform==='facebook').withdraw);
 await assert.rejects(publishContent({SOCIAL_POLLER_URL:'https://evil.test',SOCIAL_POLLER_IMPORT_TOKEN:'p'.repeat(32)},{}),/configuration/);
});
