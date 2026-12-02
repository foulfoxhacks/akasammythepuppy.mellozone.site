// Merging a collection into the previous media kit snapshot, shared by the GitHub Actions
// fallback (tools/poll-media-kit.mjs) and the site's own hourly job (worker/src/social-metrics.js).
// Pure: no file system, no network. The collectors themselves are in tools/media-kit-collectors.mjs.
import { PLATFORMS as CORE_PLATFORMS, KIT_PLATFORMS, DEMOGRAPHICS, numberValue } from './media-kit.mjs';
export const COLLECTED_PLATFORMS=[...CORE_PLATFORMS,...KIT_PLATFORMS.filter(p=>p.id==='kick')];
const PLATFORMS=COLLECTED_PLATFORMS;
// The same codes as safeFailure() in tools/media-kit-collectors.mjs: a CollectionError's fixed code,
// otherwise one word that says nothing about the upstream reply.
const safeFailure=error=>typeof error?.code==='string'&&/^[a-z_]{1,40}$/.test(error.code)?error.code:'upstream_unavailable';
// Non-authorized YouTube statistics are short-lived API data, not Git history.
export function durableSnapshot(snapshot) {
  const copy=structuredClone(snapshot);
  delete copy.platforms?.linkedin;
  if(copy.platforms?.youtube)copy.platforms.youtube={checkedAt:null,metrics:Object.fromEntries(PLATFORMS.find(p=>p.id==='youtube').metrics.map(m=>[m.key,{value:null,sampledAt:null,current:false}]))};
  // Keep community X data removable: no immutable public Git copies.
  if(Object.values(copy.platforms?.x?.metrics||{}).some(m=>m.source?.kind==='third_party_api'))copy.platforms.x={checkedAt:null,metrics:Object.fromEntries(PLATFORMS.find(p=>p.id==='x').metrics.map(m=>[m.key,{value:null,sampledAt:null,current:false}]))};
  return copy;
}
export function mergeMetrics(definition, previous, result, checkedAt, attempted) {
  const metrics = Object.fromEntries(definition.metrics.map(({key})=>{
    const value = numberValue(result?.[key]);
    const old = previous?.metrics?.[key];
    const known = numberValue(old?.value) !== null && Number.isFinite(Date.parse(old?.sampledAt));
    const sampled = key.startsWith('average') || key==='sampleLikes';
    return [key,value !== null ? {value,sampledAt:checkedAt,current:true,...(sampled?{sampleSize:numberValue(result.sampleSize)}:{})} : {value:known ? Number(old.value) : null,sampledAt:known ? old.sampledAt : null,current:false,...(sampled?{sampleSize:known ? numberValue(old.sampleSize) : null}:{})}];
  }));
  const demographics = definition.id==='instagram' ? Object.fromEntries(DEMOGRAPHICS.map(([dimension])=>{
    const rows = result?.demographics?.[dimension];
    const old = previous?.demographics?.[dimension];
    const valid = value => Array.isArray(value) && value.length>0 && value.length<=10 && value.every(r=>typeof r.key==='string'&&typeof r.label==='string'&&r.label.length<40&&numberValue(r.percent)!==null&&r.percent<=100);
    const known = valid(old?.rows) && Number.isFinite(Date.parse(old?.sampledAt));
    return [dimension,{rows:valid(rows)?rows.map(({key,label,percent})=>({key,label,percent})):known?old.rows:[],sampledAt:valid(rows)?checkedAt:known?old.sampledAt:null,current:valid(rows),window:'last_30_days'}];
  })) : undefined;
  return {checkedAt:attempted?checkedAt:null,metrics,...(demographics?{demographics}:{})};
}
export async function collect(previous, providers, checkedAt = new Date().toISOString(), report = () => {}) {
  const platforms = {};
  // Bound concurrency to one provider. Every provider has a short request timeout.
  for (const definition of PLATFORMS) {
    let result = null;
    if (providers[definition.id]) {
      try { result = await providers[definition.id](); } catch (error) { report(definition.id,'collection',safeFailure(error)); }
    } else {
      report(definition.id,'configuration','not_configured');
    }
    platforms[definition.id] = mergeMetrics(definition,previous?.platforms?.[definition.id],result,checkedAt,Boolean(providers[definition.id]));
  }
  return {version:1,generatedAt:checkedAt,platforms};
}
