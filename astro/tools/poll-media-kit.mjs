import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLATFORMS, DEMOGRAPHICS, numberValue } from '../src/data/media-kit.mjs';
import { collectors } from './media-kit-collectors.mjs';
import { loadMediaKitTokens } from './poll-social-feed.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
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
export async function collect(previous, providers, checkedAt = new Date().toISOString()) {
  const platforms = {};
  // Bound concurrency to one provider. Every provider has a short request timeout.
  for (const definition of PLATFORMS) {
    let result = null;
    if (providers[definition.id]) {
      try { result = await providers[definition.id](); } catch { /* No raw upstream errors in public data or CI logs. */ }
    }
    platforms[definition.id] = mergeMetrics(definition,previous?.platforms?.[definition.id],result,checkedAt,Boolean(providers[definition.id]));
  }
  return {version:1,generatedAt:checkedAt,platforms};
}
export async function main() {
  const target = path.join(root,'public/assets/data/media-kit.json');
  let previous = {};
  try { previous = JSON.parse(await fs.readFile(target,'utf8')); } catch { /* First collection. */ }
  const tokens = await loadMediaKitTokens();
  const snapshot = await collect(previous,collectors(process.env,tokens));
  await fs.writeFile(target+'.tmp',JSON.stringify(snapshot,null,2)+'\n');
  await fs.rename(target+'.tmp',target);
  const entry = path.join(root,'src/content/changelog/2026-09-07-active-media-kit.md');
  const start = '<!-- METRICS_REFRESH:START -->', end = '<!-- METRICS_REFRESH:END -->';
  const source = await fs.readFile(entry,'utf8');
  const counts = PLATFORMS.map(p=>`${p.name}: ${Object.values(snapshot.platforms[p.id].metrics).filter(m=>m.current).length}/${p.metrics.length} metrics refreshed`).join('; ') + `; Instagram demographics: ${Object.values(snapshot.platforms.instagram.demographics).filter(d=>d.current).length}/3 breakdowns refreshed`;
  if (!source.includes(start) || !source.includes(end)) throw Error('Media kit changelog markers missing');
  const log = `${start}\nLatest collection: ${snapshot.generatedAt}. ${counts}. Missing metrics retain their original observation dates.\n${end}`;
  await fs.writeFile(entry,source.replace(new RegExp(`${start}[\\s\\S]*?${end}`),log).replace(/^updated:.*$/m,`updated: "${snapshot.generatedAt.slice(0,10)}"`));
  console.log('[media-kit] '+counts);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(()=>{console.error('[media-kit] Collection failed; inspect configuration without exposing credentials.');process.exitCode=1;});
