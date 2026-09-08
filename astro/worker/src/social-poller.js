const IDS = ['instagram','tiktok','youtube','twitch','bluesky','x','github'];
const LIMIT = 65536;

async function snapshot(response) {
  if (!response.ok || !(response.headers.get('content-type') || '').includes('application/json')) throw Error('snapshot_unavailable');
  if (Number(response.headers.get('content-length')) > LIMIT) { await response.body?.cancel(); throw Error('snapshot_oversize'); }
  const reader = response.body?.getReader();
  if (!reader) throw Error('snapshot_empty');
  let bytes=0, text=''; const decoder=new TextDecoder();
  try {
    while (true) {const {done,value}=await reader.read(); if(done)break;bytes+=value.byteLength;if(bytes>LIMIT)throw Error('snapshot_oversize');text+=decoder.decode(value,{stream:true});}
  } finally {await reader.cancel().catch(()=>{});}
  const data=JSON.parse(text+decoder.decode());
  const time=Date.parse(data.generatedAt);
  if(data.version!==1||!Number.isFinite(time)||time>Date.now()+60000||IDS.some(id=>!data.platforms?.[id]?.metrics))throw Error('snapshot_invalid');
  for(const id of IDS)for(const metric of Object.values(data.platforms[id].metrics)) {
    if(metric.value!==null&&(typeof metric.value!=='number'||!Number.isFinite(metric.value)||metric.value<0||metric.value>Number.MAX_SAFE_INTEGER))throw Error('snapshot_invalid');
    if(metric.sampledAt!==null&&(!Number.isFinite(Date.parse(metric.sampledAt))||Date.parse(metric.sampledAt)>Date.now()+60000))throw Error('snapshot_invalid');
  }
  return data;
}

export async function socialPoller(request,env) {
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{allow:'GET, HEAD','cache-control':'no-store','x-robots-tag':'noindex, follow'}});
  let data,source='social-poller';
  try {
    if(!env.SOCIAL_POLLER)throw Error('binding_not_configured');
    // The fixed service URL cannot be selected by a visitor. Never forward
    // visitor cookies, Authorization, or query strings to the other Worker.
    const timeout=AbortSignal.timeout(2500);
    const response=await env.SOCIAL_POLLER.fetch(new Request('https://social-poller.internal/v1/media-kit/akasammythepuppy',{signal:timeout}));
    data=await snapshot(response);
  } catch {
    source='saved-snapshot';
    try{data=await snapshot(await env.ASSETS.fetch(new Request(new URL('/assets/data/media-kit.json',request.url))));}
    catch{return new Response(null,{status:503,headers:{'cache-control':'no-store','x-robots-tag':'noindex, follow'}});}
  }
  return new Response(request.method==='HEAD'?null:JSON.stringify(data),{headers:{
    'content-type':'application/json; charset=utf-8','cache-control':'public, max-age=60, must-revalidate',
    'x-content-type-options':'nosniff','x-robots-tag':'noindex, follow','x-metrics-source':source
  }});
}
