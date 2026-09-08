import {pathToFileURL} from 'node:url';
import {contentCollectors,CONTENT_OWNERS,CONTENT_URLS} from './content-collectors.mjs';
import {loadMediaKitTokens} from './poll-social-feed.mjs';
import {safeFailure} from './media-kit-collectors.mjs';

// Runs after token refresh. Current post samples never touch Git or local files.
export async function publishContent(env,tokens,fetcher=fetch,report=console.log) {
 const origin=env.SOCIAL_POLLER_URL||'https://social-poller.kc3wca.workers.dev';
 if(origin!=='https://social-poller.kc3wca.workers.dev'||!env.SOCIAL_POLLER_IMPORT_TOKEN||env.SOCIAL_POLLER_IMPORT_TOKEN.length<32)throw Error('Publisher configuration missing');
 const endpoint=origin+'/v1/import/content';
 const send=async data=>{
  const body=JSON.stringify(data);if(Buffer.byteLength(body)>65536)throw Error('Payload too large');
  const response=await fetcher(endpoint,{method:'POST',redirect:'error',headers:{authorization:`Bearer ${env.SOCIAL_POLLER_IMPORT_TOKEN}`,'content-type':'application/json'},body,signal:AbortSignal.timeout(15000)});
  try{if(!response.ok)throw Error('Publication failed');const result=await response.json();if(data.withdraw?result.withdrawn!==true:result.accepted!==data.posts.length)throw Error('Invalid acknowledgement');}finally{await response.body?.cancel().catch(()=>{});}
 };
 const results=[];
 for(const [platform,collect] of Object.entries(contentCollectors(env,tokens,fetcher))){
  const username=CONTENT_OWNERS[platform];
  if(!collect){await send({platform,username,withdraw:true});report(`${platform}: connection required; no content published`);results.push({platform,status:'connection_required'});continue;}
  try{
   const posts=await collect();if(!Array.isArray(posts)||posts.length>20)throw Error('Invalid sample');
   const kind=platform==='x'?'third_party_api':['github','bluesky','youtube'].includes(platform)?'public_api':'authorized_api';
   await send({version:1,platform,username,observedAt:new Date().toISOString(),source:{kind,url:CONTENT_URLS[platform]},coverage:'recent_sample',posts});
   report(`${platform}: published ${posts.length} recent content records`);results.push({platform,status:'published',count:posts.length});
  }catch(error){
   const reason=safeFailure(error);
   if(['authorization_required','permission_denied','scope_required','identity_mismatch'].includes(reason))await send({platform,username,withdraw:true});
   report(`${platform}: ${reason}; no fabricated replacement`);results.push({platform,status:reason});
  }
 }
 return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const results=await publishContent(process.env,await loadMediaKitTokens());if(results.some(r=>!['published','connection_required'].includes(r.status)))process.exitCode=1;}
 catch{console.error('Content publication failed; no credentials or upstream bodies logged.');process.exitCode=1;}
}
