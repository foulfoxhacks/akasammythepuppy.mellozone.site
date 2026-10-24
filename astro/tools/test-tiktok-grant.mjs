import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {api} from './media-kit-collectors.mjs';
test('OAuth errors expose only allowlisted categories, never raw credentials or descriptions',async()=>{
 for(const [error,code] of [['invalid_client','credential_rejected'],['invalid_grant','authorization_code_rejected'],['invalid_scope','scope_required'],['access_denied','consent_not_granted']]){
  await assert.rejects(api('https://open.tiktokapis.com/v2/oauth/token/',{},async()=>Response.json({error,error_description:'PRIVATE_TOKEN_AND_CODE'},{status:400})),e=>e.code===code&&!e.message.includes('PRIVATE'));
 }
});
import {activateReconnect,reconnectBundle,verifyGrant,TIKTOK_SCOPES,TIKTOK_CLIENT_KEY} from './tiktok-grant.mjs';
const now=Date.now();
const bundle=()=>({version:1,revision:randomUUID(),username:'akasammythepuppy',clientKey:TIKTOK_CLIENT_KEY,clientSecret:'test-client-secret',accessToken:'test-access-token',refreshToken:'test-refresh-token',openId:'test-open-identifier',scopes:TIKTOK_SCOPES,expiresAt:now+3600000,refreshExpiresAt:now+86400000});
const profile={open_id:'test-open-identifier',username:'akasammythepuppy',follower_count:0,following_count:10,video_count:20,likes_count:30};
test('replacement grant must verify full scopes, identity and counts before touching working state',async()=>{
 const b=bundle(),env={TIKTOK_RECONNECT_BUNDLE:JSON.stringify(b),SOCIAL_FEED_STATE_KEY:'test-configured'},state={tiktok:{accessToken:'OLD'},instagram:{accessToken:'KEEP'}};
 await assert.rejects(activateReconnect(state,env,async()=>Response.json({data:{user:{...profile,username:'other'}}}),now));assert.equal(state.tiktok.accessToken,'OLD');
 await activateReconnect(state,env,async()=>Response.json({data:{user:profile}}),now);assert.equal(state.tiktok.accessToken,b.accessToken);assert.equal(state.tiktok.grantRevision,b.revision);assert.equal(state.instagram.accessToken,'KEEP');
 await activateReconnect(state,env,async()=>{throw Error('Revision must not reimport an older token');},now);
 assert.throws(()=>reconnectBundle(JSON.stringify({...b,scopes:['video.list']})));await assert.rejects(activateReconnect({}, {...env,SOCIAL_FEED_STATE_KEY:''}));
});
test('expired staging token is refreshed and verified, but expired refresh grant is rejected',async()=>{
 const b={...bundle(),expiresAt:now-1000},token={access_token:'NEW-ACCESS-TOKEN',refresh_token:'NEW-REFRESH-TOKEN',open_id:b.openId,scope:TIKTOK_SCOPES.join(','),expires_in:3600,refresh_expires_in:86400},state={};
 await activateReconnect(state,{TIKTOK_RECONNECT_BUNDLE:JSON.stringify(b),SOCIAL_FEED_STATE_KEY:'test'},async(url,options)=>{if(url.includes('/oauth/')){assert.equal(options.body.get('client_secret'),b.clientSecret);assert.equal(options.redirect,'error');return Response.json(token);}return Response.json({data:{user:profile}});},now);
 assert.equal(state.tiktok.accessToken,token.access_token);
 await assert.rejects(activateReconnect({}, {TIKTOK_RECONNECT_BUNDLE:JSON.stringify({...b,refreshExpiresAt:now-1}),SOCIAL_FEED_STATE_KEY:'test'},async()=>{throw Error('Must not fetch');},now));
});
test('grants without account scope or complete verified statistics are not published',async()=>{
 const token={access_token:'TEST-ACCESS-TOKEN',refresh_token:'TEST-REFRESH-TOKEN',open_id:profile.open_id,scope:TIKTOK_SCOPES.join(','),expires_in:3600,refresh_expires_in:86400};
 await assert.rejects(verifyGrant({...token,scope:'video.list'},async()=>{throw Error('Must not fetch');}));
 await assert.rejects(verifyGrant(token,async()=>Response.json({data:{user:{...profile,likes_count:null}}})));
 assert.deepEqual(await verifyGrant(token,async()=>Response.json({data:{user:profile}})),{followers:0,following:10,posts:20,likes:30});
});
