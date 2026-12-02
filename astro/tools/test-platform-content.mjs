import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contentCollectors,CONTENT_OWNERS,CONTENT_URLS} from './content-collectors.mjs';
import {collectors} from './media-kit-collectors.mjs';
import {CONTENT_KEY,contentView,nextRecord,normalizeContent,refreshContent} from '../worker/src/social-metrics.js';
import {validateContent,contentModes,rankContent,contentCoverage} from '../src/data/platform-content.mjs';
import {platformContent} from '../worker/src/social-metrics.js';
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
// The site's own store: one FEEDS key holds every platform's latest and previous sample.
const store=(records={})=>{const data={[CONTENT_KEY]:JSON.stringify(records)};return {data,get:async key=>data[key]??null,put:async(key,value)=>{data[key]=value;}};};
const sample=(views,at)=>normalizeContent('tiktok',[1,2].map(i=>({id:String(i),url:`https://www.tiktok.com/@akasammythepuppy/video/${i}`,title:`Fixture ${i}`,publishedAt:new Date(at-60000).toISOString(),metrics:{views:views*i,likes:i,comments:0,shares:0}})),{kind:'authorized_api',url:CONTENT_URLS.tiktok},at);
test('content relay reads only the stored fixed-owner sample and is read-only',async()=>{
 const env={FEEDS:store({tiktok:{latest:sample(100,now),previous:null}})};
 const req=new Request('https://akasammythepuppy.me/api/social-poller/content/tiktok?url=https://evil.test',{headers:{authorization:'PRIVATE',cookie:'PRIVATE'}});
 const response=await platformContent(req,env,'tiktok');assert.equal(response.status,200);
 const body=await response.json();assert.equal(body.status,'current');assert.deepEqual(body.posts.map(p=>p.interactions),[1,2]);assert.doesNotMatch(JSON.stringify(body),/PRIVATE|evil/);
 assert.equal((await platformContent(req,env,'linkedin')).status,404);
 assert.equal((await platformContent(new Request(req.url,{method:'POST'}),env,'tiktok')).status,405);
 assert.equal(await (await platformContent(new Request(req.url,{method:'HEAD'}),env,'tiktok')).text(),'');
 const foreign=sample(100,now);foreign.username='other';
 assert.equal((await platformContent(req,{FEEDS:store({tiktok:{latest:foreign,previous:null}})},'tiktok')).status,503);
});
test('a sample older than a day is withdrawn, and the change since the previous sample is real',()=>{
 const earlier=sample(100,now-3600000),later=sample(150,now);
 const record=nextRecord({latest:earlier,previous:null},later,now);
 assert.equal(record.previous.observedAt,earlier.observedAt);
 const view=validateContent(contentView('tiktok',CONTENT_OWNERS.tiktok,record,now),'tiktok',CONTENT_OWNERS.tiktok,now);
 assert.deepEqual(view.posts.map(p=>p.change.views),[50,100]);
 assert.equal(contentView('tiktok',CONTENT_OWNERS.tiktok,record,now+86400001).status,'connection_required');
 assert.equal(nextRecord({latest:sample(1,now-86400000),previous:null},later,now).previous,null,'a day-old sample is not compared');
});
test('normalizing refuses posts that are not Sammy’s or point elsewhere',()=>{
 for(const url of ['https://www.tiktok.com/@someoneelse/video/1','https://evil.test/@akasammythepuppy/video/1','https://www.tiktok.com/@akasammythepuppy/video/1?secret=1']){
  assert.throws(()=>normalizeContent('tiktok',[{id:'1',url,title:'x',publishedAt:null,metrics:{}}],{kind:'authorized_api',url:CONTENT_URLS.tiktok},now),/invalid_content/);
 }
});
test('Reddit display capitalization never breaks the normalized content relay identity',async()=>{
 const response=await platformContent(new Request('https://akasammythepuppy.me/api/social-poller/content/reddit'),{FEEDS:store()},'reddit');
 assert.equal(response.status,200);assert.equal((await response.json()).status,'connection_required');
});

test('all ten published JSON links resolve through the Worker for GET and HEAD',async()=>{
 for(const p of KIT_PLATFORMS){
  const env={FEEDS:store()};
  for(const method of ['GET','HEAD']){
   const response=await worker.fetch(new Request(`https://akasammythepuppy.me/api/social-poller/content/${p.id}`,{method}),env,{});
   assert.equal(response.status,200);assert.equal(response.headers.get('x-robots-tag'),'noindex, follow');
   if(method==='HEAD')assert.equal(await response.text(),'');else assert.equal((await response.json()).platform,p.id);
  }
 }
});
test('the site-clock content run stores bounded samples, keeps nothing private and drops lost access',async()=>{
 const feeds=store({tiktok:{latest:sample(100,now-3600000),previous:null}});
 const fetcher=async url=>{
  if(url.includes('open.tiktokapis.com'))return Response.json({error:{code:'access_token_invalid'}},{status:401});
  if(url.includes('bsky'))return Response.json({feed:[{post:{uri:'at://x/app.bsky.feed.post/abc',author:{handle:'akasammythepuppy.me'},record:{text:'Hello',createdAt:date},likeCount:1,replyCount:0,repostCount:0,quoteCount:0}}]});
  if(url.includes('github'))return Response.json([]);
  return Response.json({code:200,results:[]});
 };
 const line=await refreshContent({FEEDS:feeds},now,{fetcher,tokens:{tiktok:'PRIVATE'},settings:{}});
 const saved=JSON.parse(feeds.data[CONTENT_KEY]);
 assert.equal(saved.tiktok,undefined,'a revoked grant withdraws the stored sample');
 assert.equal(saved.bluesky.latest.posts.length,1);assert.equal(saved.bluesky.latest.source.kind,'public_api');
 assert.match(line,/tiktok authorization_required/);assert.doesNotMatch(JSON.stringify(saved)+line,/PRIVATE/);
});
