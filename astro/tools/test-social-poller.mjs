import {test} from 'node:test';
import assert from 'node:assert/strict';
import {socialPoller} from '../worker/src/social-poller.js';
const date=new Date().toISOString();
const body={version:1,generatedAt:date,platforms:Object.fromEntries(['instagram','tiktok','youtube','twitch','bluesky','x','github'].map(id=>[id,{metrics:{followers:{value:0,sampledAt:date,current:true}}}]))};
const request=new Request('https://akasammythepuppy.me/api/social-poller/media-kit?url=https://untrusted.example',{headers:{authorization:'private',cookie:'private'}});
test('relay uses a fixed binding URL without visitor headers',async()=>{
 const response=await socialPoller(request,{SOCIAL_POLLER:{fetch:async req=>{assert.equal(req.url,'https://social-poller.internal/v1/media-kit/akasammythepuppy');assert.equal(req.headers.get('authorization'),null);assert.equal(req.headers.get('cookie'),null);return Response.json(body);}}});
 assert.equal(response.status,200);assert.equal(response.headers.get('x-metrics-source'),'social-poller');assert.equal(response.headers.get('x-robots-tag'),'noindex, follow');assert.deepEqual(await response.json(),body);
});
test('missing, failing, oversized and malformed service snapshots retain the static JSON fallback',async()=>{
 for(const fetcher of [undefined,async()=>{throw Error('offline');},async()=>Response.json({version:0}),async()=>new Response('x'.repeat(65537),{headers:{'content-type':'application/json'}}),async()=>Response.json({...body,generatedAt:'2100-01-01'})]){
  const response=await socialPoller(request,{SOCIAL_POLLER:fetcher?{fetch:fetcher}:undefined,ASSETS:{fetch:async req=>{assert.equal(new URL(req.url).pathname,'/assets/data/media-kit.json');return Response.json(body);}}});
  assert.equal(response.status,200);assert.equal(response.headers.get('x-metrics-source'),'saved-snapshot');assert.deepEqual(await response.json(),body);
 }
});
test('relay supports HEAD, refuses writes, and fails explicitly if both sources fail',async()=>{
 assert.equal((await socialPoller(new Request(request.url,{method:'POST'}),{})).status,405);
 const env={ASSETS:{fetch:async()=>Response.json(body)}};
 const head=await socialPoller(new Request(request.url,{method:'HEAD'}),env);assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal((await socialPoller(request,{ASSETS:{fetch:async()=>new Response(null,{status:404})}})).status,503);
});
