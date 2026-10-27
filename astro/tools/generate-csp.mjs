import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function scriptHashes(html) {
  const hashes = [];
  for (const [,attrs,body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    // Data blocks (structured data, a translated page's script sentences) never run, so need no hash.
    if (/(?:^|\s)src\s*=|(?:^|\s)type\s*=\s*["']?application\/(?:ld\+)?json\b/i.test(attrs) || !body.trim()) continue;
    hashes.push(`'sha256-${createHash('sha256').update(body).digest('base64')}'`);
  }
  return hashes;
}
async function walk(directory) {
  const hashes = [];
  for (const e of await fs.readdir(directory,{withFileTypes:true})) {
    const file = path.join(directory,e.name);
    if (e.isDirectory()) hashes.push(...await walk(file));
    else if (e.name.endsWith('.html')) hashes.push(...scriptHashes(await fs.readFile(file,'utf8')));
  }
  return hashes;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const hashes = [...new Set(await walk('dist'))].sort();
  await fs.mkdir('.astro',{recursive:true});
  await fs.writeFile('.astro/csp-scripts.json',JSON.stringify(hashes));
  console.log(`[csp] ${hashes.length} exact inline script hashes; generated after HTML optimization`);
}
