export const CONTENT_METRICS={tiktok:['views','likes','comments','shares'],instagram:['likes','comments'],youtube:['views','likes','comments'],twitch:['views'],bluesky:['likes','comments','reposts','quotes'],x:['likes','comments','reposts','quotes'],github:['stars','forks'],facebook:['reactions','comments','shares'],reddit:['score','comments'],kick:['viewers']};
export const CONTENT_LABELS={views:'Views',likes:'Likes',comments:'Comments',shares:'Shares',reposts:'Reposts',quotes:'Quotes',stars:'Stars',forks:'Forks',score:'Net Reddit score',viewers:'Concurrent viewers',reactions:'Reactions',interactions:'Public interactions',gainViews:'Observed view change',gainInteractions:'Observed interaction change',recent:'Recently published',all:'All collected records'};
const hosts={tiktok:'www.tiktok.com',instagram:'www.instagram.com',youtube:'www.youtube.com',twitch:'www.twitch.tv',bluesky:'bsky.app',x:'x.com',github:'github.com',facebook:'www.facebook.com',reddit:'www.reddit.com',kick:'kick.com'};
export function validateContent(data,platform,username,now=Date.now()){
 if(!Object.hasOwn(CONTENT_METRICS,platform)||data?.version!==1||data.platform!==platform||data.username!==username||!['current','stale','connection_required'].includes(data.status)||!Array.isArray(data.posts)||data.posts.length>20)throw Error('Invalid content sample');
 if(data.status==='connection_required'){if(data.posts.length)throw Error('Invalid content sample');return {version:1,platform,username,status:'connection_required',posts:[]};}
 const observed=Date.parse(data.observedAt);
 if(!Number.isFinite(observed)||observed>now+60000||now-observed>86400000||data.coverage!=='recent_sample'||data.sampleSize!==data.posts.length)throw Error('Expired content sample');
 const sourcePrefix={tiktok:'/@',youtube:'/@',bluesky:'/profile/',reddit:'/user/'}[platform]||'/';
 if(!['public_api','authorized_api','third_party_api'].includes(data.source?.kind)||data.source.url!==`https://${hosts[platform]}${sourcePrefix}${encodeURIComponent(username)}`)throw Error('Invalid content source');
 const valid=v=>v===null||typeof v==='number'&&Number.isSafeInteger(v);
 const ids=new Set();
 for(const post of data.posts){
  const url=new URL(post.url);
  if(typeof post.id!=='string'||ids.has(post.id)||typeof post.title!=='string'||!post.title.trim()||post.title.length>200||url.protocol!=='https:'||url.hostname!==hosts[platform]||url.port||url.username||url.password||url.hash||url.href.length>512)throw Error('Invalid content sample');
  if(url.search&&(platform!=='youtube'||url.pathname!=='/watch'||[...url.searchParams.keys()].some(k=>k!=='v')))throw Error('Invalid content sample');
  if(post.publishedAt!==null&&(!Number.isFinite(Date.parse(post.publishedAt))||Date.parse(post.publishedAt)>now+60000))throw Error('Invalid content sample');
  for(const k of CONTENT_METRICS[platform])if(!valid(post.metrics?.[k])||post.metrics[k]<0&&k!=='score')throw Error('Invalid content sample');
  if(!valid(post.interactions)||post.interactions<0)throw Error('Invalid content sample');
  if(post.change&&(!Number.isFinite(Date.parse(post.change.since))||Date.parse(post.change.since)>=observed||!valid(post.change.views)||!valid(post.change.interactions)))throw Error('Invalid content sample');
  if(platform==='youtube'&&(post.interactions!==null||post.change!==null))throw Error('Unsupported derived YouTube metric');
  ids.add(post.id);
 }
 return {version:1,platform,username,observedAt:data.observedAt,source:{kind:data.source.kind,url:data.source.url},coverage:'recent_sample',sampleSize:data.posts.length,status:now-observed>21600000?'stale':data.status,interactionFields:Array.isArray(data.interactionFields)?data.interactionFields.filter(k=>CONTENT_METRICS[platform].includes(k)):[],posts:data.posts.map(p=>({id:p.id,url:p.url,title:p.title,publishedAt:p.publishedAt,metrics:Object.fromEntries(CONTENT_METRICS[platform].map(k=>[k,p.metrics[k]])),interactions:p.interactions,change:p.change?{since:p.change.since,views:p.change.views,interactions:p.change.interactions}:null}))};
}
export const contentValue=(post,metric)=>metric==='recent'?Number.isFinite(Date.parse(post.publishedAt))?Date.parse(post.publishedAt):null:metric==='gainViews'?post.change?.views??null:metric==='gainInteractions'?post.change?.interactions??null:metric==='interactions'?post.interactions:post.metrics[metric]??null;
export function contentModes(data){
 const keys=['recent','all',...(CONTENT_METRICS[data.platform]||[]),...(data.platform==='youtube'?[]:['interactions',...(data.status==='current'?['gainViews','gainInteractions']:[])])];
 return keys.filter(k=>k==='recent'||k==='all'||data.posts.some(p=>contentValue(p,k)!==null));
}
export function rankContent(data,metric,limit=10){
 if(![10,20].includes(limit))return [];
 if(!contentModes(data).includes(metric))return [];
 if(metric==='all')return data.posts.slice(0,limit).map(p=>({...p,rankValue:null}));
 return data.posts.filter(p=>contentValue(p,metric)!==null).map(p=>({...p,rankValue:contentValue(p,metric)})).sort((a,b)=>b.rankValue-a.rankValue||a.id.localeCompare(b.id)).slice(0,limit);
}
// Coverage is a count of supplied fields, never an estimate of missing metrics.
export const contentCoverage=data=>(CONTENT_METRICS[data.platform]||[]).map(key=>({key,label:CONTENT_LABELS[key],available:data.posts.filter(p=>p.metrics[key]!==null).length,total:data.posts.length}));
