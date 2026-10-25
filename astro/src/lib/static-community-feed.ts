import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {renderCommunityCards} from './feed-render.js';

// Renders the packaged Mello Zone snapshot into the page at build time; the Worker renders the
// latest snapshot into the same container at request time, with the same markup.
export async function injectStaticCommunityFeed(source: string) {
  if (!source.includes('data-mellozone-blog=')) return source;
  const feed = JSON.parse(await readFile(path.join(process.cwd(),'public/assets/data/mellozone-blog.json'),'utf8'));
  const cards = renderCommunityCards(feed);
  return source.replace(/(<div\b[^>]*data-mellozone-blog=""[^>]*>)[\s\S]*?(<\/div>\s*<div class="community-blog-footer">)/,
    `$1${cards}$2`).replace('data-mellozone-blog=""','data-mellozone-blog="" data-static-community-feed="true"');
}
