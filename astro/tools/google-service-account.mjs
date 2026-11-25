import crypto from 'node:crypto';
import { toolFetch } from './lib/http.mjs';
function b64url(input){return Buffer.from(input).toString('base64url');}
export async function getGoogleAccessToken(serviceAccountJson, scopes){
  const sa=typeof serviceAccountJson==='string'?JSON.parse(serviceAccountJson):serviceAccountJson;
  const now=Math.floor(Date.now()/1000);
  const header=b64url(JSON.stringify({alg:'RS256',typ:'JWT'}));
  const claim=b64url(JSON.stringify({iss:sa.client_email,scope:scopes.join(' '),aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));
  const unsigned=`${header}.${claim}`;
  const signature=crypto.sign('RSA-SHA256',Buffer.from(unsigned),sa.private_key).toString('base64url');
  const assertion=`${unsigned}.${signature}`;
  const res=await toolFetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
  if(!res.ok) throw new Error(`Google token request failed ${res.status}: ${(await res.text()).slice(0,500)}`);
  return (await res.json()).access_token;
}
