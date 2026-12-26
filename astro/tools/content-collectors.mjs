// Fixed enrolled creator sources. No browser cookies, arbitrary URL fetches,
// private message bodies, individual followers or upstream response logging.
import {api,requireIdentity,kickChannel,githubHeaders} from './media-kit-collectors.mjs';
const clean=(value,limit=200)=>String(value||'').replace(/[\x00-\x1f]/g,' ').trim().slice(0,limit);
const n=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:typeof value==='string'&&/^\d+$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):null;
const iso=value=>Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
const post=(id,url,title,publishedAt,metrics)=>({id:String(id),url,title:clean(title)||`Post ${id}`,publishedAt:iso(publishedAt),metrics});
const bearer=token=>({Authorization:`Bearer ${token}`});
export const CONTENT_OWNERS={instagram:'akasammythepuppy',tiktok:'akasammythepuppy',youtube:'akasammythepuppy',twitch:'akasammythepuppy',bluesky:'akasammythepuppy.me',x:'akasammythepup',github:'foulfoxhacks',facebook:'akasammythepuppy',kick:'akasammythepuppy',reddit:'luvzfurrz01998'};
export const CONTENT_URLS={instagram:'https://www.instagram.com/akasammythepuppy',tiktok:'https://www.tiktok.com/@akasammythepuppy',youtube:'https://www.youtube.com/@akasammythepuppy',twitch:'https://www.twitch.tv/akasammythepuppy',bluesky:'https://bsky.app/profile/akasammythepuppy.me',x:'https://x.com/akasammythepup',github:'https://github.com/foulfoxhacks',facebook:'https://www.facebook.com/akasammythepuppy',kick:'https://kick.com/akasammythepuppy',reddit:'https://www.reddit.com/user/luvzfurrz01998'};
export function contentCollectors(env,tokens,fetcher=fetch){
 const get=(url,options)=>api(url,options,fetcher);
 return {
  tiktok:tokens.tiktok?async()=>{
   const p=await get('https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,create_time,share_url,view_count,like_count,comment_count,share_count',{method:'POST',headers:{...bearer(tokens.tiktok),'Content-Type':'application/json'},body:JSON.stringify({max_count:20})});
   if(!Array.isArray(p.data?.videos))throw Error('Invalid sample');
   return p.data.videos.map(v=>{const u=new URL(v.share_url);if(!['www.tiktok.com','tiktok.com'].includes(u.hostname)||!new RegExp(`^/@akasammythepuppy/video/${String(v.id)}/*$`).test(u.pathname)||!/^\d+$/.test(String(v.id)))throw Error('Identity mismatch');return post(v.id,`https://www.tiktok.com/@akasammythepuppy/video/${v.id}`,v.title||v.video_description,new Date(v.create_time*1000).toISOString(),{views:n(v.view_count),likes:n(v.like_count),comments:n(v.comment_count),shares:n(v.share_count)});});
  }:null,
  instagram:tokens.instagram?async()=>{
   const mode=String(tokens.instagramAuthMode||env.INSTAGRAM_AUTH_MODE||'auto').toLowerCase(),host=mode==='facebook'?'graph.facebook.com':'graph.instagram.com',version=/^v\d+\.\d+$/.test(env.INSTAGRAM_API_VERSION||'')?env.INSTAGRAM_API_VERSION:'v26.0';
   const userId=tokens.instagramUserId||env.INSTAGRAM_USER_ID||'me';
   const p=await get(`https://${host}/${version}/${encodeURIComponent(userId)}/media?fields=id,username,caption,permalink,timestamp,like_count,comments_count&limit=20`,{headers:bearer(tokens.instagram)});
   if(!Array.isArray(p.data))throw Error('Invalid sample');
   return p.data.map(v=>{requireIdentity(v.username,'akasammythepuppy');const u=new URL(v.permalink);return post(v.id,u.origin+u.pathname,v.caption,v.timestamp,{likes:n(v.like_count),comments:n(v.comments_count)});});
  }:null,
  youtube:env.YOUTUBE_API_KEY?async()=>{
   const root='https://www.googleapis.com/youtube/v3/',key='&key='+encodeURIComponent(env.YOUTUBE_API_KEY);
   const channel=(await get(root+'channels?part=snippet,contentDetails&forHandle=akasammythepuppy'+key)).items?.[0];requireIdentity(channel?.snippet?.customUrl?.replace(/^@/,''),'akasammythepuppy');
   const playlist=channel?.contentDetails?.relatedPlaylists?.uploads;if(typeof playlist!=='string'||!/^UU[\w-]{22}$/.test(playlist))throw Error('Invalid playlist');
   const items=(await get(root+'playlistItems?part=contentDetails&maxResults=20&playlistId='+encodeURIComponent(playlist)+key)).items;
   if(!Array.isArray(items))throw Error('Invalid sample');if(!items.length)return [];
   const ids=items.map(v=>v.contentDetails?.videoId);if(ids.some(id=>typeof id!=='string'||!/^[\w-]{11}$/.test(id)))throw Error('Invalid IDs');
   const videos=(await get(root+'videos?part=snippet,statistics&id='+ids.join(',')+key)).items;if(!Array.isArray(videos))throw Error('Invalid sample');
   return videos.map(v=>{requireIdentity(v.snippet?.channelId,channel.id);if(!ids.includes(v.id))throw Error('Unexpected video');return post(v.id,`https://www.youtube.com/watch?v=${v.id}`,v.snippet.title,v.snippet.publishedAt,{views:n(v.statistics?.viewCount),likes:n(v.statistics?.likeCount),comments:n(v.statistics?.commentCount)});});
  }:null,
  bluesky:async()=>{
   const p=await get('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=akasammythepuppy.me&filter=posts_no_replies&limit=20');if(!Array.isArray(p.feed))throw Error('Invalid sample');
   return p.feed.filter(v=>!v.reason&&v.post?.author?.handle==='akasammythepuppy.me').map(v=>{const p=v.post,id=p.uri.split('/').pop();return post(id,`https://bsky.app/profile/akasammythepuppy.me/post/${id}`,p.record?.text,p.record?.createdAt,{likes:n(p.likeCount),comments:n(p.replyCount),reposts:n(p.repostCount),quotes:n(p.quoteCount)});});
  },
  github:async()=>{
   const p=await get('https://api.github.com/users/foulfoxhacks/repos?type=owner&sort=updated&per_page=20',{headers:githubHeaders(env)});if(!Array.isArray(p))throw Error('Invalid sample');
   return p.filter(v=>v.private!==true).map(v=>{requireIdentity(v.owner?.login,'foulfoxhacks');return post(v.id,v.html_url,v.name,v.created_at,{stars:n(v.stargazers_count),forks:n(v.forks_count)});});
  },
  twitch:env.TWITCH_CLIENT_ID&&(tokens.twitch||env.TWITCH_ACCESS_TOKEN||env.TWITCH_CLIENT_SECRET)?async()=>{
   const token=tokens.twitch||env.TWITCH_ACCESS_TOKEN||(await get('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:env.TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'})})).access_token;
   const options={headers:{...bearer(token),'Client-Id':env.TWITCH_CLIENT_ID}};
   const user=(await get('https://api.twitch.tv/helix/users?login=akasammythepuppy',options)).data?.[0];requireIdentity(user?.login,'akasammythepuppy');
   const videos=(await get('https://api.twitch.tv/helix/videos?first=20&user_id='+encodeURIComponent(user.id),options)).data;if(!Array.isArray(videos))throw Error('Invalid sample');
   return videos.map(v=>{requireIdentity(v.user_id,user.id);return post(v.id,v.url,v.title,v.published_at,{views:n(v.view_count)});});
  }:null,
  // X_SOURCE_BASE and X_SOURCE_STYLE come from the console's X source setting (worker/src/x-source.js);
  // a vxTwitter-style source has no list of posts.
  x:async()=>{
   const base=/^https:\/\/[a-z0-9.-]+$/i.test(env.X_SOURCE_BASE||'')?env.X_SOURCE_BASE:'https://api.fxtwitter.com';
   if((env.X_SOURCE_STYLE||'fx')!=='fx')throw Error('Source has no post list');
   const p=await get(base+'/2/profile/akasammythepup/statuses?count=20');if(p.code!==200||!Array.isArray(p.results))throw Error('Public source unavailable');
   return p.results.filter(v=>v.type==='status'&&v.author?.screen_name?.toLowerCase()==='akasammythepup'&&v.author?.id==='1818144246383149056'&&v.author?.protected===false).map(v=>post(v.id,`https://x.com/akasammythepup/status/${v.id}`,v.text,v.created_at,{likes:n(v.likes),comments:n(v.replies),reposts:n(v.reposts),quotes:n(v.quotes)}));
  },
  // Confirmed personal profile: Page credentials must never be substituted.
  facebook:null,
  reddit:env.REDDIT_ACCESS_TOKEN?async()=>{
   const options={headers:{...bearer(env.REDDIT_ACCESS_TOKEN),'User-Agent':'web:stratus-social:v0.2 (by /u/luvzFurrz01998)'}};
   const p=await get('https://oauth.reddit.com/user/luvzfurrz01998/submitted?sort=new&limit=20&raw_json=1',options);if(!Array.isArray(p.data?.children))throw Error('Invalid sample');
   return p.data.children.filter(v=>v.kind==='t3'&&!v.data?.removed_by_category&&!v.data?.is_self_deleted).map(({data:v})=>{requireIdentity(v.author,'luvzfurrz01998');return post(v.name,'https://www.reddit.com'+v.permalink,v.title,new Date(v.created_utc*1000).toISOString(),{score:typeof v.score==='number'&&Number.isSafeInteger(v.score)?v.score:null,comments:n(v.num_comments)});});
  }:tokens.reddit?async()=>(tokens.reddit.posts||[]).map(v=>post(v.id,'https://www.reddit.com'+v.permalink,v.title,v.createdAt,{score:typeof v.score==='number'&&Number.isSafeInteger(v.score)?v.score:null,comments:n(v.comments)})):null,
  kick:tokens.kick||env.KICK_ACCESS_TOKEN||env.KICK_CLIENT_ID&&env.KICK_CLIENT_SECRET?async()=>{
   const channel=await kickChannel(env,fetcher,tokens.kick);
   if(channel.stream?.is_live===false)return [];if(channel.stream?.is_live!==true)throw Error('Unknown live status');
   return [post(String(channel.broadcaster_user_id)+'-'+clean(channel.stream.start_time,50).replace(/[^\w.:-]/g,''),'https://kick.com/akasammythepuppy',channel.stream_title,channel.stream.start_time,{viewers:n(channel.stream.viewer_count)})];
  }:null,
 };
}
