// Operator-assisted OAuth. Private keys, codes and tokens remain in memory.
// The callback Worker stores only short-lived ciphertext encrypted to this CLI.
import {webcrypto,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {Writable} from 'node:stream';
import {setTimeout as delay} from 'node:timers/promises';
import {api,safeFailure} from './media-kit-collectors.mjs';
import {verifyGrant,TIKTOK_CLIENT_KEY,TIKTOK_SCOPES} from './tiktok-grant.mjs';
const origin='https://stratus-social.kc3wca.workers.dev',callback=origin+'/auth/tiktok/callback';
let stage='setup';
async function secret(){
 if(!process.stdin.isTTY)throw Error('tty_required');let muted=false;
 const output=new Writable({write(chunk,encoding,next){if(!muted)process.stdout.write(chunk,encoding);next();}});
 const rl=createInterface({input:process.stdin,output,terminal:true});
 try{const prompt=rl.question('TikTok sandbox client secret (hidden): ');muted=true;return (await prompt).trim();}finally{rl.close();process.stdout.write('\n');}
}
async function gh(args,input=''){
 await new Promise((resolve,reject)=>{
  const p=spawn('gh',args,{stdio:['pipe','pipe','pipe'],windowsHide:true});
  // Do not print command output: it must never echo secret contents.
  p.stdout.resume();p.stderr.resume();p.on('error',()=>reject(Error('github_command_failed')));p.on('close',code=>code===0?resolve():reject(Error('github_command_failed')));p.stdin.on('error',()=>{});p.stdin.end(input);
 });
}
async function main(){
 if(process.argv[2]!=='--publish')throw Error('explicit_publish_required');
 await gh(['api','user']);
 const clientSecret=await secret();
 if(!/^[A-Za-z0-9._~-]{8,2048}$/.test(clientSecret))throw Error('invalid_secret');
 const pair=await webcrypto.subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
 const publicKey=await webcrypto.subtle.exportKey('jwk',pair.publicKey);
 stage='prepare';
 const prepared=await api(origin+'/auth/tiktok/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({publicKey})});
 const ticket=new URL(prepared.authorizeUrl).pathname.split('/').at(-1);
 // Allow one minute of server/local clock skew; the database enforces its own
 // fifteen-minute expiry and this process never polls for longer than that.
 if(!/^[A-Za-z0-9_-]{43}$/.test(ticket)||!/^[A-Za-z0-9_-]{43}$/.test(prepared.pollToken)||!Number.isSafeInteger(prepared.expiresAt)||prepared.expiresAt<=Date.now()||prepared.expiresAt>Date.now()+960000||prepared.authorizeUrl!==origin+'/auth/tiktok/connect/'+ticket||prepared.pollUrl!==origin+'/auth/tiktok/result/'+ticket||prepared.clientKey!==TIKTOK_CLIENT_KEY||prepared.redirectUri!==callback||!Array.isArray(prepared.scopes)||!TIKTOK_SCOPES.every(s=>prepared.scopes.includes(s)))throw Error('invalid_handoff');
 console.log('Open this one-time link and approve the four read-only scopes for @akasammythepuppy:');
 console.log(prepared.authorizeUrl);
 console.log('After verification, this process will store one replacement grant in Actions secrets and run the existing collector. No token will be printed.');
 let envelope;
 stage='awaiting_consent';
 const deadline=Math.min(prepared.expiresAt,Date.now()+900000);
 while(Date.now()<deadline){
  const r=await api(prepared.pollUrl,{headers:{Authorization:`Bearer ${prepared.pollToken}`}});
  if(r.encrypted){envelope=r.encrypted;break;}await delay(3000);
 }
 if(!envelope)throw Error('consent_timed_out');
 stage='decrypt_response';
 const rawKey=await webcrypto.subtle.decrypt('RSA-OAEP',pair.privateKey,Buffer.from(envelope.key,'base64'));
 const aes=await webcrypto.subtle.importKey('raw',rawKey,'AES-GCM',false,['decrypt']);
 const plain=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(envelope.iv,'base64'),additionalData:new TextEncoder().encode(ticket)},aes,Buffer.from(envelope.ciphertext,'base64'));
 const result=JSON.parse(new TextDecoder().decode(plain));if(result.error||typeof result.code!=='string')throw Error('consent_not_granted');
 stage='token_exchange';
 const token=await api('https://open.tiktokapis.com/v2/oauth/token/',{method:'POST',body:new URLSearchParams({client_key:TIKTOK_CLIENT_KEY,client_secret:clientSecret,code:result.code,grant_type:'authorization_code',redirect_uri:callback})});
 stage='verify_account';
 const metrics=await verifyGrant(token),now=Date.now();
 const bundle={version:1,revision:randomUUID(),username:'akasammythepuppy',clientKey:TIKTOK_CLIENT_KEY,clientSecret,accessToken:token.access_token,refreshToken:token.refresh_token,openId:token.open_id,scopes:token.scope.split(','),expiresAt:now+token.expires_in*1000,refreshExpiresAt:now+token.refresh_expires_in*1000};
 // GitHub CLI resolves the repository from this creator repository's checkout.
 stage='save_verified_grant';
 await gh(['secret','set','TIKTOK_RECONNECT_BUNDLE'],JSON.stringify(bundle));
 console.log(JSON.stringify({status:'grant_verified_and_saved',platform:'tiktok',metrics}));
 stage='dispatch_collector';
 await gh(['workflow','run','update-social-feed.yml','--ref','main']);
 console.log('Scheduled collector dispatched. Verify the published metrics and changelog after the run completes.');
}
main().catch(error=>{
 const known=['tty_required','explicit_publish_required','invalid_secret','invalid_handoff','consent_not_granted','consent_timed_out','github_command_failed'];
 const reason=known.includes(error?.message)?error.message:safeFailure(error);
 console.error(`TikTok connection did not complete at ${stage}: ${reason}. No unverified grant was published.`);process.exitCode=1;
});
