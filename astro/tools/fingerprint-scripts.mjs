import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

export function fingerprintedScript(filename,bytes) {
  if (!/^(site-(v18|motion|analytics)|report-form|guestbook|live-alerts)\.min\.js$/.test(filename)) throw new Error('Unexpected script');
  const hash=createHash('sha256').update(bytes).digest('hex').slice(0,20);
  return `/assets/js/versioned/${filename.replace(/\.js$/,'')}.${hash}.js`;
}

export function rewriteScripts(html,manifest) {
  return html.replace(/<script\b[^>]*>/gi,tag=>tag.replace(/\bsrc=(['"])([^'"]+)\1/i,(attr,quote,src)=>{
    const pathname=src.split(/[?#]/)[0];
    return manifest.has(pathname)?`src=${quote}${manifest.get(pathname)}${quote}`:attr;
  }));
}

async function main() {
  const manifest=new Map();
  await fs.mkdir('dist/assets/js/versioned',{recursive:true});
  for(const filename of ['site-v18.min.js','site-motion.min.js','site-analytics.min.js','report-form.min.js','guestbook.min.js','live-alerts.min.js']) {
    const source=`/assets/js/${filename}`;
    const bytes=await fs.readFile(path.join('dist',source));
    const destination=fingerprintedScript(filename,bytes);
    await fs.writeFile(path.join('dist',destination),bytes);
    manifest.set(source,destination);
  }
  async function walk(directory) {
    for(const entry of await fs.readdir(directory,{withFileTypes:true})) {
      const file=path.join(directory,entry.name);
      if(entry.isDirectory())await walk(file);
      else if(entry.name.endsWith('.html'))await fs.writeFile(file,rewriteScripts(await fs.readFile(file,'utf8'),manifest));
    }
  }
  await walk('dist');
  console.log('[scripts] Six first-party bundles fingerprinted; originals retained');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await main();
