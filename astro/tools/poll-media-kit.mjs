import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLLECTED_PLATFORMS as PLATFORMS, collect, durableSnapshot } from '../src/data/media-kit-collect.mjs';
export { collect, mergeMetrics, durableSnapshot } from '../src/data/media-kit-collect.mjs';
import { collectors } from './media-kit-collectors.mjs';
import { loadMediaKitTokens } from './poll-social-feed.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
export async function main() {
  const target = path.join(root,'public/assets/data/media-kit.json');
  let previous = {};
  try { previous = JSON.parse(await fs.readFile(target,'utf8')); } catch { /* First collection. */ }
  const tokens = await loadMediaKitTokens();
  // Fixed stage/code diagnostics only: never log provider payloads or error text.
  const report=(platform,stage,code)=>console.log('[media-kit-status] '+JSON.stringify({platform,stage,code}));
  const snapshot = await collect(previous,collectors(process.env,tokens,fetch,report),new Date().toISOString(),report);
  await fs.mkdir(path.join(root,'.astro'),{recursive:true});
  await fs.writeFile(path.join(root,'.astro/media-kit-live.json'),JSON.stringify(snapshot,null,2)+'\n');
  await fs.writeFile(target+'.tmp',JSON.stringify(durableSnapshot(snapshot),null,2)+'\n');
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
