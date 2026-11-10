import { numberValue } from '../src/data/media-kit.mjs';

// Only explicit aggregate fields can leave this module. Never persist API bodies,
// account IDs, tokens, follower lists, private demographics or raw error messages.
export class CollectionError extends Error { constructor(code) { super(code); this.code=code; } }
export const safeFailure = error => error instanceof CollectionError ? error.code : 'upstream_unavailable';
// Attach the ephemeral Actions token only to fixed api.github.com routes.
// The shared HTTP client rejects redirects and does not add authentication.
export const githubHeaders = env => ({Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10',...(env.GITHUB_TOKEN?{Authorization:`Bearer ${env.GITHUB_TOKEN}`}:{})});
export async function api(url, options = {}, fetcher = fetch) {
  const response = await fetcher(url, {...options, redirect:'error', signal:AbortSignal.timeout(15000), headers:{'User-Agent':'Sammy-MediaKit/1.0 (+https://akasammythepuppy.me/media-kit/)',...options.headers}});
  const reader=response.body?.getReader();let text='',size=0;const decoder=new TextDecoder();
  try {
    if(Number(response.headers.get('content-length'))>2097152)throw new CollectionError('invalid_response');
    if(reader)while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>2097152)throw new CollectionError('invalid_response');text+=decoder.decode(part.value,{stream:true});}
    let body;try{body=JSON.parse(text+decoder.decode());}catch{throw new CollectionError('invalid_response');}
    const code=body?.error?.code,reason=body?.error?.errors?.[0]?.reason,detail=body?.error?.details?.find(d=>typeof d.reason==='string')?.reason;
    // Token endpoints use a string error; never expose raw descriptions.
    if(body?.error==='invalid_client')throw new CollectionError('credential_rejected');
    if(body?.error==='invalid_grant')throw new CollectionError('authorization_code_rejected');
    if(body?.error==='invalid_scope')throw new CollectionError('scope_required');
    if(body?.error==='access_denied')throw new CollectionError('consent_not_granted');
    if(code==='scope_not_authorized'||code==='scope_permission_missed')throw new CollectionError('scope_required');
    if(['access_token_invalid','invalid_token','access_token_expired',190].includes(code)||response.status===401)throw new CollectionError('authorization_required');
    if(detail==='API_KEY_INVALID'||reason==='keyInvalid')throw new CollectionError('credential_rejected');
    if(reason==='accessNotConfigured'||reason==='SERVICE_DISABLED'||detail==='SERVICE_DISABLED')throw new CollectionError('api_not_enabled');
    if(reason==='quotaExceeded'||response.status===429||response.status===403&&response.headers.get('x-ratelimit-remaining')==='0')throw new CollectionError('quota_or_rate_limited');
    if(!response.ok||body.error&&code!=='ok')throw new CollectionError(response.status===403?'permission_denied':'upstream_unavailable');
    return body;
  } finally {await reader?.cancel().catch(()=>{});}
}
export function average(items, field) {
  if (!Array.isArray(items) || !items.length) return null;
  const values = items.map(item=>numberValue(item[field]));
  if (values.some(v=>v === null)) return null;
  return Math.round(values.reduce((a,b)=>a+b,0) / values.length * 10) / 10;
}
export function requireIdentity(actual, expected) {
  if (String(actual || '').toLowerCase() !== expected.toLowerCase()) throw new CollectionError('identity_mismatch');
}

export async function kickChannel(env,fetcher=fetch,administered=null) {
 const token=administered||env.KICK_ACCESS_TOKEN||(await api('https://id.kick.com/oauth/token',{method:'POST',body:new URLSearchParams({grant_type:'client_credentials',client_id:env.KICK_CLIENT_ID,client_secret:env.KICK_CLIENT_SECRET})},fetcher)).access_token;
 if(typeof token!=='string'||!token)throw new CollectionError('authorization_required');
 const channel=(await api('https://api.kick.com/public/v1/channels?slug=akasammythepuppy',{headers:{Authorization:`Bearer ${token}`}},fetcher)).data?.[0];
 requireIdentity(channel?.slug,'akasammythepuppy');
 return channel; // Internal only. Callers must allowlist fields; never log this object.
}

export function demographicRows(payload, dimension) {
  if (!['age','gender','country'].includes(dimension)) return null;
  const entry = payload?.data?.find(p=>p.name==='follower_demographics' && p.period==='lifetime');
  const group = entry?.total_value?.breakdowns?.find(b=>b.dimension_keys?.length===1 && b.dimension_keys[0]===dimension);
  if (!Array.isArray(group?.results) || !group.results.length || group.results.length>300) return null;
  const labels = {M:'Male',F:'Female',U:'Unspecified'};
  const rows = [];
  for (const row of group.results) {
    const key = row.dimension_values?.length===1 ? row.dimension_values[0] : null;
    const count = numberValue(row.value);
    const valid = dimension==='age' ? ['13-17','18-24','25-34','35-44','45-54','55-64','65+'].includes(key) : dimension==='gender' ? Object.hasOwn(labels,key) : /^[A-Z]{2}$/.test(key || '');
    if (!valid || count===null || !Number.isSafeInteger(count) || rows.some(r=>r.key===key)) return null;
    rows.push({key,label:dimension==='gender'?labels[key]:key,count});
  }
  const total = rows.reduce((sum,row)=>sum+row.count,0);
  if (!total) return null;
  // Shares describe only the groups Meta returned; never infer suppressed groups.
  return rows.sort((a,b)=>dimension==='age'?a.key.localeCompare(b.key):b.count-a.count).slice(0,dimension==='country'?10:10).map(({key,label,count})=>({key,label,percent:Math.round(count/total*1000)/10}));
}
export function collectors(env, tokens, fetcher = fetch, report = () => {}) {
  const get = (url, options) => api(url,options,fetcher);
  const bearer = token => ({Authorization:`Bearer ${token}`});
  return {
    kick:tokens.kick||env.KICK_ACCESS_TOKEN||env.KICK_CLIENT_ID&&env.KICK_CLIENT_SECRET?async()=>{
      const channel=await kickChannel(env,fetcher,tokens.kick);
      if(typeof channel.stream?.is_live!=='boolean')throw new CollectionError('invalid_response');
      return {viewers:channel.stream.is_live?numberValue(channel.stream.viewer_count):0};
    }:null,
    bluesky: async () => {
      const p = await get('https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=akasammythepuppy.me');
      requireIdentity(p.handle,'akasammythepuppy.me');
      return {followers:p.followersCount,following:p.followsCount,posts:p.postsCount};
    },
    github: async () => {
      const options={headers:githubHeaders(env)};
      const p = await get('https://api.github.com/users/foulfoxhacks',options);
      requireIdentity(p.login,'foulfoxhacks');
      const result = {followers:p.followers,following:p.following,repositories:p.public_repos};
      try {
        let stars = 0, complete = false;
        for (let page=1;page<=10;page++) {
          const repos = await get(`https://api.github.com/users/foulfoxhacks/repos?type=owner&per_page=100&page=${page}`,options);
          if (!Array.isArray(repos)) throw Error('Invalid repositories');
          for (const repo of repos) {if(repo.private===true)throw Error('Non-public repository');requireIdentity(repo.owner?.login,'foulfoxhacks');const count=numberValue(repo.stargazers_count);if(count===null)throw Error('Missing stars');stars+=count;}
          if (repos.length<100) {complete=true;break;}
        }
        if (complete) result.stars=stars;
      } catch { /* Never claim a partial repository sum is the total. */ }
      return result;
    },
    instagram: tokens.instagram ? async () => {
      const mode = String(tokens.instagramAuthMode || env.INSTAGRAM_AUTH_MODE || 'auto').toLowerCase();
      const host = mode === 'facebook' ? 'graph.facebook.com' : 'graph.instagram.com';
      const version = /^v\d+\.\d+$/.test(env.INSTAGRAM_API_VERSION || '') ? env.INSTAGRAM_API_VERSION : 'v26.0';
      const root = `https://${host}/${version}/${encodeURIComponent(tokens.instagramUserId || env.INSTAGRAM_USER_ID || 'me')}`;
      const options = {headers:bearer(tokens.instagram)};
      const p = await get(root+'?fields=username,followers_count,follows_count,media_count',options);
      requireIdentity(p.username,'akasammythepuppy');
      const result = {followers:p.followers_count,following:p.follows_count,posts:p.media_count};
      try {
        const posts = (await get(root+'/media?fields=id,username,like_count,comments_count&limit=12',options)).data;
        if (!Array.isArray(posts)) throw Error('Invalid sample');
        posts.forEach(post=>requireIdentity(post.username,'akasammythepuppy'));
        Object.assign(result,{sampleLikes:average(posts,'like_count')===null?null:posts.reduce((sum,post)=>sum+numberValue(post.like_count),0),averageLikes:average(posts,'like_count'),averageComments:average(posts,'comments_count'),sampleSize:posts.length});
      } catch { /* Account totals remain usable if media metrics lack permission. */ }
      if (env.MEDIA_KIT_PUBLISH_DEMOGRAPHICS === 'true') {
        result.demographics = {};
        for (const dimension of ['age','gender','country']) {
          try {
            result.demographics[dimension] = demographicRows(await get(root+`/insights?metric=follower_demographics&period=lifetime&metric_type=total_value&timeframe=last_30_days&breakdown=${dimension}`,options),dimension);
          } catch { /* Privacy thresholds and missing insight permissions are not zero. */ }
        }
      }
      return result;
    } : null,
    tiktok: tokens.tiktok ? async () => {
      const options = {headers:bearer(tokens.tiktok)};
      const result = {};
      let verified = false;
      let identity;
      try {
        identity = await get('https://open.tiktokapis.com/v2/user/info/?fields=username',options);
      } catch (error) { report('tiktok','profile',safeFailure(error)); }
      if (identity?.data?.user?.username) {requireIdentity(identity.data.user.username,'akasammythepuppy');verified=true;}
      try {
        const posts = (await get('https://open.tiktokapis.com/v2/video/list/?fields=id,share_url,like_count,comment_count,view_count',{method:'POST',headers:{...options.headers,'Content-Type':'application/json'},body:JSON.stringify({max_count:12})})).data?.videos;
        if (!Array.isArray(posts) || !posts.length) throw Error('No identity-confirmed sample');
        for (const post of posts) {
          const url = new URL(post.share_url);
          if (!['www.tiktok.com','tiktok.com'].includes(url.hostname) || !/^\/@akasammythepuppy\/video\/\d+\/?$/.test(url.pathname)) throw Error('Account identity mismatch');
        }
        verified=true;
        Object.assign(result,{averageViews:average(posts,'view_count'),averageLikes:average(posts,'like_count'),averageComments:average(posts,'comment_count'),sampleSize:posts?.length});
      } catch (error) { report('tiktok','video_sample',safeFailure(error)); }
      if (!verified) throw Error('Account identity not confirmed');
      try {
        const p = (await get('https://open.tiktokapis.com/v2/user/info/?fields=follower_count,following_count,video_count,likes_count',options)).data?.user;
        Object.assign(result,{followers:p?.follower_count,following:p?.following_count,posts:p?.video_count,likes:p?.likes_count});
      } catch (error) { report('tiktok','account_statistics',safeFailure(error)); }
      return result;
    } : null,
    youtube: env.YOUTUBE_API_KEY ? async () => {
      const p = (await get('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&forHandle=akasammythepuppy&key='+encodeURIComponent(env.YOUTUBE_API_KEY))).items?.[0];
      requireIdentity(p?.snippet?.customUrl?.replace(/^@/,''),'akasammythepuppy');
      if(typeof p.id!=='string'||!/^UC[\w-]{22}$/.test(p.id))throw new CollectionError('identity_mismatch');
      return {followers:p.statistics.hiddenSubscriberCount ? null : p.statistics.subscriberCount,posts:p.statistics.videoCount,views:p.statistics.viewCount};
    } : null,
    x: env.X_BEARER_TOKEN && env.X_ENABLE_PAID_READS==='true' ? async () => {
      const p = (await get('https://api.x.com/2/users/by/username/akasammythepup?user.fields=public_metrics',{headers:bearer(env.X_BEARER_TOKEN)})).data;
      requireIdentity(p?.username,'akasammythepup');
      return {followers:p.public_metrics.followers_count,following:p.public_metrics.following_count,posts:p.public_metrics.tweet_count};
    } : null,
    twitch: env.TWITCH_CLIENT_ID && (tokens.twitch || env.TWITCH_ACCESS_TOKEN || env.TWITCH_CLIENT_SECRET) ? async () => {
      // helix/channels/followers returns a total only for a *user* token carrying
      // moderator:read:followers. The client_credentials fallback below can read public stream
      // data but not that, which is why follower totals went stale on 8 September 2026 while
      // viewer counts kept refreshing. A grant connected on /admin/ is the user token.
      const token = tokens.twitch || env.TWITCH_ACCESS_TOKEN || (await get('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'})})).access_token;
      const options = {headers:{...bearer(token),'Client-Id':env.TWITCH_CLIENT_ID}};
      const p = (await get('https://api.twitch.tv/helix/users?login=akasammythepuppy',options)).data?.[0];
      requireIdentity(p?.login,'akasammythepuppy');
      const result = {};
      try {
        const streams = (await get('https://api.twitch.tv/helix/streams?user_id='+encodeURIComponent(p.id),options)).data;
        if (Array.isArray(streams)) result.viewers = streams.length ? streams[0].viewer_count : 0;
      } catch { /* Optional, independently authorized metric. */ }
      // The reference requires a user token; do not pretend app credentials grant it.
      if (env.TWITCH_ACCESS_TOKEN) {
        try { result.followers = (await get('https://api.twitch.tv/helix/channels/followers?first=1&broadcaster_id='+encodeURIComponent(p.id),options)).total; }
        catch { /* Never publish returned individual follower data. */ }
      }
      return result;
    } : null,
  };
}
