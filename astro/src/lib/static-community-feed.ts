import {readFile} from 'node:fs/promises';
import path from 'node:path';

const escape = (value: unknown) => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
type Item = {url:string;title:string;summary?:string;category?:string;tags?:string[];image?:string;imageAlt?:string;imageWidth?:number;imageHeight?:number;published?:string;readingTime?:string};
export async function injectStaticCommunityFeed(source: string) {
  if (!source.includes('data-mellozone-blog=')) return source;
  const feed = JSON.parse(await readFile(path.join(process.cwd(),'public/assets/data/mellozone-blog.json'),'utf8'));
  const items: Item[] = feed.items.slice(0,3);
  if (!items.length) throw Error('Community feed has no packaged articles');
  const cards = items.map((item,index) => {
    if (new URL(item.url).origin !== 'https://mellozone.site') throw Error('Unexpected community article origin');
    const alt = item.imageAlt || `Mello Zone article preview: ${item.title}`;
    const media = item.image ? `<img src="${escape(item.image)}" alt="${escape(alt)}" title="${escape(alt)}" width="${Number(item.imageWidth)||1280}" height="${Number(item.imageHeight)||720}" loading="lazy" decoding="async"/>` : '<span aria-hidden="true">MZ BLOG</span>';
    const date = new Date(item.published || '');
    const label = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'America/New_York'});
    return `<a class="community-blog-card${index===0?' is-featured':''}" href="${escape(item.url)}" title="${escape(item.title)}"><div class="community-blog-media">${media}</div><div class="community-blog-copy"><p class="community-blog-taxonomy">${escape(item.category || item.tags?.slice(0,2).join(' / ') || 'Mello Zone Blog')}</p><h3>${escape(item.title)}</h3><p>${escape(item.summary)}</p><div class="community-blog-meta"><time datetime="${escape(item.published)}">${escape(label)}</time><span>${escape(item.readingTime || 'Read article')}</span></div></div></a>`;
  }).join('');
  return source.replace(/(<div\b[^>]*data-mellozone-blog=""[^>]*>)[\s\S]*?(<\/div>\s*<div class="community-blog-footer">)/,
    `$1${cards}$2`).replace('data-mellozone-blog=""','data-mellozone-blog="" data-static-community-feed="true"');
}
