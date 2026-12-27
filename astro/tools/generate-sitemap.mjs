#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from '@foulfoxhacks/ametherian-frontmatter';
import { authoredRouteLastmod } from './route-lastmod.mjs';
import { archiveNoindex, curatedArchive } from '../src/lib/search-inventory.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://akasammythepuppy.me';
const SITEMAP = path.join(ROOT, 'public', 'sitemap.xml');
const MARKER_START = '<!-- GENERATED CONTENT ROUTES -->';
const MARKER_END = '<!-- END GENERATED CONTENT ROUTES -->';

const isoDate = (value, field, file) => {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) throw new Error(`${file}: ${field} must be a valid date`);
  return date.toISOString().slice(0, 10);
};

const slugify = (value) => String(value || '').trim().toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

async function loadEntries(section) {
  const directory = path.join(ROOT, 'src', 'content', section);
  const files = (await fs.readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'));
  const entries = [];
  for (const file of files) {
    const full = path.join(directory, file.name);
    const parsed = matter(await fs.readFile(full, 'utf8'), { dates: 'date' });
    if (parsed.data.draft === true) continue;
    for (const required of ['title', 'summary', 'date']) {
      if (!String(parsed.data[required] || '').trim()) throw new Error(`${file.name}: missing ${required}`);
    }
    const imageFields = ['image', 'imageAlt', 'imageWidth', 'imageHeight'];
    const supplied = imageFields.filter((field) => parsed.data[field] !== undefined).length;
    if (supplied !== 0 && supplied !== imageFields.length) throw new Error(`${file.name}: all image fields must be supplied together`);
    if (parsed.data.image) {
      const image = String(parsed.data.image);
      if (!image.startsWith('/assets/images/') || image.includes('..')) throw new Error(`${file.name}: image must be first-party under /assets/images/`);
      await fs.access(path.join(ROOT, 'public', image.slice(1)));
    }
    const slug = slugify(parsed.data.slug || path.basename(file.name, '.md'));
    if (!slug) throw new Error(`${file.name}: no usable slug`);
    const date = isoDate(parsed.data.date, 'date', file.name);
    const updated = isoDate(parsed.data.updated || parsed.data.date, 'updated', file.name);
    entries.push({ section, slug, date, updated });
  }
  return entries.sort((a, b) => b.updated.localeCompare(a.updated));
}

const entries = [...await loadEntries('blog'), ...await loadEntries('changelog')];
const projects = JSON.parse(await fs.readFile(path.join(ROOT,'src/data/projects.json'),'utf8'));
const caseStudies = [{slug:'furry-con-archives',reviewed:'2026-09-12'}];
const fallbackDate = '2026-09-05';
const projectLastmod = [...projects.map((project)=>project.reviewed),...caseStudies.map((study)=>study.reviewed)].sort().at(-1);
// The record pages (src/pages/accounts.astro, src/pages/timeline.astro) change when their records
// do: the accounts when one is verified, the timeline with its newest dated entry. They were first
// published on 2 December 2026.
const RECORDS_PUBLISHED = '2026-12-02';
const readData = async (name) => JSON.parse(await fs.readFile(path.join(ROOT, 'src/data', name), 'utf8'));
const accountsLastmod = [RECORDS_PUBLISHED, ...(await readData('accounts.json')).map((account) => account.verified).filter(Boolean)].sort().at(-1);
const timelineDays = [...(await readData('milestones.json')).filter((item) => item.visibility === 'public' && item.precision === 'day').map((item) => item.date), ...projects.flatMap((project) => (project.releases ?? []).map((release) => release.date))];
const timelineLastmod = [RECORDS_PUBLISHED, ...timelineDays].sort().at(-1);
const fullVideoArchive = await readData('video-archive.json').catch(() => ({ videos: [] }));
const videoArchive = curatedArchive(fullVideoArchive);
console.log(`[video coverage] ${videoArchive.videos.length}/${fullVideoArchive.videos.length} archive videos eligible for the curated sitemap; ${fullVideoArchive.videos.filter(video=>!video.thumbnail).length} without thumbnails; non-curated pages remain public and noindex.`);
const routes = [
  { loc: `${SITE}/blog/`, lastmod: entries.find((entry) => entry.section === 'blog')?.updated || fallbackDate, changefreq: 'weekly', priority: '0.75' },
  { loc: `${SITE}/changelog/`, lastmod: entries.find((entry) => entry.section === 'changelog')?.updated || fallbackDate, changefreq: 'monthly', priority: '0.70' },
  { loc: `${SITE}/media-kit/`, lastmod: JSON.parse(await fs.readFile(path.join(ROOT,'public/assets/data/media-kit.json'),'utf8')).generatedAt.slice(0,10), changefreq:'daily', priority:'0.75' },
  { loc: `${SITE}/projects/`, lastmod: projectLastmod, changefreq: 'monthly', priority: '0.80' },
  { loc: `${SITE}/accounts/`, lastmod: accountsLastmod, changefreq: 'monthly', priority: '0.70' },
  { loc: `${SITE}/timeline/`, lastmod: timelineLastmod, changefreq: 'monthly', priority: '0.65' },
  // The social archive changes with the social snapshot, which the poller commits on every change.
  { loc: `${SITE}/social/`, lastmod: JSON.parse(await fs.readFile(path.join(ROOT,'public/assets/data/social-feed.json'),'utf8')).generatedAt.slice(0,10), changefreq: 'daily', priority: '0.60' },
  ...entries.filter((entry) => !archiveNoindex(`/${entry.section}/${entry.slug}/`)).map((entry) => ({ loc: `${SITE}/${entry.section}/${entry.slug}/`, lastmod: entry.updated, changefreq: 'monthly', priority: '0.65' })),
  // The dynamic short-post archive stays available, but is not in the search inventory.
  // One watch page per archived video (src/pages/social/videos/[slug].astro).
  ...videoArchive.videos.map((video) => ({ loc: `${SITE}/social/videos/${video.slug}/`, lastmod: video.published.slice(0, 10), changefreq: 'yearly', priority: '0.50' }))
];
let sitemap = await fs.readFile(SITEMAP, 'utf8');

// The authored routes keep their hand-written <url> blocks (they carry image:image entries), but
// their <lastmod> is derived from the content that renders them rather than maintained by hand.
const { lastmod: authoredLastmod, changed: authoredChanged } = await authoredRouteLastmod();
for (const [route, date] of Object.entries(authoredLastmod)) {
  const block = new RegExp(`(<url>\\s*<loc>${SITE}${route.replace(/\//g, '\\/')}</loc>\\s*<lastmod>)[^<]*(</lastmod>)`);
  if (!block.test(sitemap)) throw new Error(`sitemap has no <url> block for ${route}`);
  sitemap = sitemap.replace(block, `$1${date}$2`);
}
const block = `${MARKER_START}\n${routes.map((route) => `  <url><loc>${route.loc}</loc><lastmod>${route.lastmod}</lastmod><changefreq>${route.changefreq}</changefreq><priority>${route.priority}</priority></url>`).join('\n')}\n${MARKER_END}`;
if (!sitemap.includes(MARKER_START) || !sitemap.includes(MARKER_END)) throw new Error('sitemap content markers are missing');
sitemap = sitemap.replace(new RegExp(`${MARKER_START}[\\s\\S]*?${MARKER_END}`), block);
await fs.writeFile(SITEMAP, sitemap, 'utf8');
console.log(`[sitemap] ${routes.length} content route(s); ${Object.keys(authoredLastmod).length} authored route(s), ${authoredChanged} with a new lastmod`);

// The video sitemap: every archived video, on its watch page, with the platform's own player
// (https://developers.google.com/search/docs/appearance/video#sitemaps). A /live/ entry that
// tools/update-live-status.mjs wrote while a stream is live is kept.
const VIDEO_SITEMAP = path.join(ROOT, 'public', 'video-sitemap.xml');
const xml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const { videoSitemapEntries } = await import('./video-sitemap.mjs');
const previousVideo = await fs.readFile(VIDEO_SITEMAP, 'utf8').catch(() => '');
const liveEntry = previousVideo.match(/<url><loc>https:\/\/akasammythepuppy\.me\/live\/<\/loc>[\s\S]*?<\/url>/)?.[0] ?? '';
const videoEntries = videoSitemapEntries(videoArchive, xml);
await fs.writeFile(VIDEO_SITEMAP, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${liveEntry}${videoEntries.length ? `\n${videoEntries.join('\n')}\n` : ''}</urlset>\n`, 'utf8');
console.log(`[sitemap] ${videoEntries.length} video(s) in video-sitemap.xml${liveEntry ? ' and the live stream' : ''}`);
