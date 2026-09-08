#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';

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
    const parsed = matter(await fs.readFile(full, 'utf8'));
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
const fallbackDate = '2026-09-05';
const routes = [
  { loc: `${SITE}/blog/`, lastmod: entries.find((entry) => entry.section === 'blog')?.updated || fallbackDate, changefreq: 'weekly', priority: '0.75' },
  { loc: `${SITE}/changelog/`, lastmod: entries.find((entry) => entry.section === 'changelog')?.updated || fallbackDate, changefreq: 'monthly', priority: '0.70' },
  { loc: `${SITE}/media-kit/`, lastmod: JSON.parse(await fs.readFile(path.join(ROOT,'public/assets/data/media-kit.json'),'utf8')).generatedAt.slice(0,10), changefreq:'daily', priority:'0.75' },
  { loc: `${SITE}/projects/`, lastmod: projects.map(p=>p.reviewed).sort().at(-1), changefreq: 'monthly', priority: '0.80' },
  ...projects.map(project=>({loc:`${SITE}/projects/${project.slug}/`,lastmod:isoDate(project.reviewed,'reviewed',project.slug),changefreq:'monthly',priority:'0.75'})),
  ...entries.map((entry) => ({ loc: `${SITE}/${entry.section}/${entry.slug}/`, lastmod: entry.updated, changefreq: 'monthly', priority: '0.65' }))
];
let sitemap = await fs.readFile(SITEMAP, 'utf8');
const block = `${MARKER_START}\n${routes.map((route) => `  <url><loc>${route.loc}</loc><lastmod>${route.lastmod}</lastmod><changefreq>${route.changefreq}</changefreq><priority>${route.priority}</priority></url>`).join('\n')}\n${MARKER_END}`;
if (!sitemap.includes(MARKER_START) || !sitemap.includes(MARKER_END)) throw new Error('sitemap content markers are missing');
sitemap = sitemap.replace(new RegExp(`${MARKER_START}[\\s\\S]*?${MARKER_END}`), block);
await fs.writeFile(SITEMAP, sitemap, 'utf8');
console.log(`[sitemap] ${routes.length} content route(s)`);
