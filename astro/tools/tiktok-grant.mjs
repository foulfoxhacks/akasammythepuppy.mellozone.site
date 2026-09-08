// A single Actions secret atomically stages a verified replacement grant.
// Nothing from this module may be written to public JSON or console output.
import {api,requireIdentity,CollectionError} from './media-kit-collectors.mjs';
export const TIKTOK_SCOPES=['user.info.basic','user.info.profile','user.info.stats','video.list'];
export const TIKTOK_CLIENT_KEY='sbaw8odgof2gonlx23';
const safeString=v=>typeof v==='string'&&/^[A-Za-z0-9._~-]{8,2048}$/.test(v);
export function reconnectBundle(raw){
 if(!raw)return null;
 let b;try{b=JSON.parse(raw);}catch{throw new CollectionError('invalid_reconnect_bundle');}
 if(b.version!==1||b.username!=='akasammythepuppy'||b.clientKey!==TIKTOK_CLIENT_KEY||![b.clientSecret,b.accessToken,b.refreshToken,b.openId].every(safeString)||!/^[a-f0-9-]{36}$/.test(b.revision||'')||!Number.isSafeInteger(b.expiresAt)||!Number.isSafeInteger(b.refreshExpiresAt)||!Array.isArray(b.scopes)||!TIKTOK_SCOPES.every(s=>b.scopes.includes(s)))throw new CollectionError('invalid_reconnect_bundle');
 return b;
}
export async function verifyGrant(token,fetcher=fetch){
 const granted=typeof token.scope==='string'?token.scope.split(','):[];
 if(!TIKTOK_SCOPES.every(s=>granted.includes(s)))throw new CollectionError('scope_required');
 if(![token.access_token,token.refresh_token,token.open_id].every(safeString)||![token.expires_in,token.refresh_expires_in].every(v=>Number.isSafeInteger(v)&&v>0&&v<=366*86400))throw new CollectionError('invalid_grant');
 const p=(await api('https://open.tiktokapis.com/v2/user/info/?fields=open_id,username,follower_count,following_count,video_count,likes_count',{headers:{Authorization:`Bearer ${token.access_token}`}},fetcher)).data?.user;
 requireIdentity(p?.username,'akasammythepuppy');
 if(p.open_id!==token.open_id||!['follower_count','following_count','video_count','likes_count'].every(k=>Number.isSafeInteger(p[k])&&p[k]>=0))throw new CollectionError('invalid_account_statistics');
 return {followers:p.follower_count,following:p.following_count,posts:p.video_count,likes:p.likes_count};
}
export async function activateReconnect(state,env,fetcher=fetch,now=Date.now()){
 const bundle=reconnectBundle(env.TIKTOK_RECONNECT_BUNDLE);
 if(!bundle)return null;
 if(!env.SOCIAL_FEED_STATE_KEY)throw new CollectionError('state_encryption_required');
 if(state.tiktok?.grantRevision===bundle.revision)return bundle;
 let token={access_token:bundle.accessToken,refresh_token:bundle.refreshToken,open_id:bundle.openId,scope:bundle.scopes.join(','),expires_in:Math.floor((bundle.expiresAt-now)/1000),refresh_expires_in:Math.floor((bundle.refreshExpiresAt-now)/1000)};
 if(token.refresh_expires_in<=0)throw new CollectionError('authorization_required');
 if(token.expires_in<=60)token=await api('https://open.tiktokapis.com/v2/oauth/token/',{method:'POST',body:new URLSearchParams({client_key:bundle.clientKey,client_secret:bundle.clientSecret,grant_type:'refresh_token',refresh_token:bundle.refreshToken})},fetcher);
 await verifyGrant(token,fetcher);
 // Commit only after all required counters and the exact account are verified.
 state.tiktok={accessToken:token.access_token,refreshToken:token.refresh_token,grantRevision:bundle.revision,refreshedAt:new Date(now).toISOString(),expiresIn:token.expires_in,refreshExpiresIn:token.refresh_expires_in};
 return bundle;
}
