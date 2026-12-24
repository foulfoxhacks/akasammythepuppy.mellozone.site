#!/usr/bin/env node
// Writes dist/admin/report.json: the admin panel's SEO audit and content library.
//
// The panel runs in the Worker, which can't read the repository and shouldn't fetch every page to
// check it. So the build measures each finished page once, here, from the same HTML search engines
// get, and lists the blog and changelog entries with the fields behind their search snippets.
// The file is never public: every /admin/ address goes to the Worker's admin routes, which serve
// it only to a signed-in admin.
//
// Usage: node tools/admin-report.mjs   (runs last in postbuild)

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { indexingSurface } from './indexing-surface.mjs';
import { buildNumber } from './stamp-build.mjs';
import { frontmatter } from '../worker/src/entries.js';
import { scorePage, scoreSummary } from './page-scores.mjs';
import { mediaReferences } from '../worker/src/media.js';
import { checkStructuredData, headingOutline, imageAlts, jsonLdBlocks, markdownSignals, validShareImagePath } from '../worker/src/seo-checks.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const SITE = 'https://akasammythepuppy.me';

// Where search results usually cut off, and the shortest description worth having.
export const TITLE_MAX = 60;
export const DESCRIPTION_MIN = 50;
export const DESCRIPTION_MAX = 160;

const decode = (text) => text == null ? null : text
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** What a search engine would flag on one built page. */
export function pageIssues(route, page) {
  const issues = [];
  const title = decode(page.title);
  const description = decode(page.description);
  if (!title) issues.push('No title');
  else if (title.length > TITLE_MAX) issues.push(`Title is ${title.length} characters`);
  if (!description) issues.push('No meta description');
  else if (description.length > DESCRIPTION_MAX) issues.push(`Description is ${description.length} characters`);
  else if (description.length < DESCRIPTION_MIN) issues.push(`Description is only ${description.length} characters`);
  if (route !== '/404.html') {
    const canonical = (page.canonical[0] ?? '').replace(/ \[[^\]]*\]$/, '');
    if (canonical !== `${SITE}${route}`) issues.push('Canonical isn’t this page');
    if (!/\bindex\b/.test(page.robots ?? '') || /noindex/.test(page.robots ?? '')) issues.push('Not set to be indexed');
  }
  if (page.h1Count !== 1) issues.push(`${page.h1Count} main headings`);
  if (!page.ogImage) issues.push('No share image');
  if (page.schemaTypes.includes('INVALID_JSON_LD')) issues.push('Structured data doesn’t parse');
  else if (!page.schemaTypes.length) issues.push('No structured data');
  return issues;
}

async function entries(collection, listed) {
  const dir = path.join(root, 'src', 'content', collection);
  const files = (await fs.readdir(dir)).filter((name) => name.endsWith('.md') && !name.startsWith('_')).sort().reverse();
  return Promise.all(files.map(async (file) => {
    const {data, body} = frontmatter(await fs.readFile(path.join(dir, file), 'utf8'));
    const slug = data.slug || file.replace(/\.md$/, '');
    const route = `/${collection}/${slug}/`;
    const searchTitle = data.searchTitle || data.title || '';
    const description = data.description || data.summary || '';
    const notes = [];
    // The quality signals the console's SEO panel and report show (worker/src/seo-checks.js).
    const signals = markdownSignals(body);
    if (searchTitle.length > TITLE_MAX) notes.push(`Search title is ${searchTitle.length} characters`);
    if (description.length > DESCRIPTION_MAX) notes.push(`Search description is ${description.length} characters`);
    return {
      file: `astro/src/content/${collection}/${file}`,
      route,
      live: listed.has(route),
      title: data.title ?? '',
      searchTitle: data.searchTitle ?? null,
      summary: data.summary ?? '',
      description: data.description ?? null,
      date: data.date ?? null,
      updated: data.updated ?? null,
      draft: data.draft === true,
      // A scheduled draft's time, as stored (worker/src/entries.js); the library shows it.
      publishAt: data.draft === true && typeof data.publishAt === 'string' ? data.publishAt : null,
      category: data.category ?? null,
      keywords: Array.isArray(data.keywords) ? data.keywords : [],
      words: body.split(/\s+/).filter((word) => /\w/.test(word)).length,
      headingProblems: signals.headingProblems,
      missingAlt: signals.missingAlt,
      image: typeof data.image === 'string' ? data.image : null,
      imageAlt: typeof data.imageAlt === 'string' ? data.imageAlt : null,
      imageWidth: Number(data.imageWidth) || null,
      imageHeight: Number(data.imageHeight) || null,
      notes
    };
  }));
}

// The scheduled publisher's evidence (tools/publish-scheduled.mjs): the UTC day it last ran, so the
// library can say when it last checked instead of assuming it is running.
async function scheduler() {
  try {
    const {polledAt} = JSON.parse(await fs.readFile(path.join(root, 'src', 'data', 'scheduled-publishing.json'), 'utf8'));
    return {polledAt: /^\d{4}-\d{2}-\d{2}$/.test(polledAt ?? '') ? polledAt : null};
  } catch {
    return {polledAt: null};
  }
}

// Where the media library's images are used (worker/src/media.js): every /media/<hash> address in
// the blog and changelog files (drafts included), the record files and the built pages. The console's
// Media pages show it, and call an item unused only when nothing here names it or its variants.
export async function mediaUsage(dir = dist, content = {}) {
  const found = [];
  const add = (text, place) => { for (const key of mediaReferences(text)) found.push({key, ...place}); };
  const routes = new Set();
  for (const collection of ['blog', 'changelog']) {
    for (const entry of content[collection] ?? []) {
      routes.add(entry.route);
      const text = await fs.readFile(path.join(root, entry.file.replace(/^astro\//, '')), 'utf8').catch(() => '');
      add(text, {kind: collection, label: entry.title || entry.file, href: `/admin/content/edit?file=${encodeURIComponent(entry.file.replace(/^astro\/src\/content\//, ''))}`});
    }
  }
  const data = path.join(root, 'src', 'data');
  for (const file of (await fs.readdir(data)).filter((name) => name.endsWith('.json')).sort()) {
    add(await fs.readFile(path.join(data, file), 'utf8'), {kind: 'record', label: file, href: null});
  }
  const files = (await fs.readdir(dir, {recursive: true})).filter((file) => file.endsWith('.html')).sort();
  for (const file of files) {
    const route = `/${file.split(path.sep).join('/')}`.replace(/index\.html$/, '');
    if (route.startsWith('/admin/') || routes.has(route)) continue;
    add(await fs.readFile(path.join(dir, file), 'utf8'), {kind: 'page', label: route, href: route});
  }
  return found;
}

// The images an entry can use as its share image: every JPEG, PNG and WebP under
// public/assets/images (the content schema's rule), with its size and weight, so the editor can
// check a choice without fetching anything. A media library can add its own items beside these
// (admin/src/lib/seo-panel.js, shareImageCandidates).
async function shareImages() {
  const base = path.join(root, 'public');
  let sharp = null;
  try { ({default: sharp} = await import('sharp')); } catch {}
  const found = [];
  async function walk(dir) {
    let names = [];
    try { names = await fs.readdir(dir, {withFileTypes: true}); } catch { return; }
    for (const entry of names) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else {
        const src = `/${path.relative(base, full).replaceAll(path.sep, '/')}`;
        if (!validShareImagePath(src)) continue;
        const {size} = await fs.stat(full);
        let width = null;
        let height = null;
        if (sharp) {
          try { ({width = null, height = null} = await sharp(full).metadata()); } catch {}
        }
        found.push({src, width, height, bytes: size});
      }
    }
  }
  await walk(path.join(base, 'assets', 'images'));
  return found.sort((a, b) => a.src.localeCompare(b.src));
}

export async function adminReport(dir = dist) {
  const {surface, volatile} = await indexingSurface(dir);
  const listed = new Set(surface.sitemap.entries.map((entry) => new URL(entry.loc).pathname));
  const pages = Object.entries(surface.routes)
    // Pages only: the old moved-page stubs, verification files and the 404 page are .html files
    // that are meant to stay out of search.
    .filter(([route]) => route.endsWith('/') && !route.startsWith('/admin/'))
    .map(([route, page]) => {
      const title = decode(page.title);
      const description = decode(page.description);
      return {
        path: route,
        listed: listed.has(route),
        title,
        description,
        robots: page.robots,
        h1Count: page.h1Count,
        ogImage: page.ogImage,
        schemaTypes: page.schemaTypes,
        lastmod: volatile.sitemapLastmod[`${SITE}${route}`] ?? null,
        issues: pageIssues(route, page)
      };
    })
    .sort((a, b) => Number(b.listed) - Number(a.listed) || a.path.localeCompare(b.path));
  for (const page of pages) {
    const file = path.join(dir, page.path.slice(1), 'index.html');
    let html = null;
    try { html = await fs.readFile(file, 'utf8'); } catch {}
    try { page.scores = html === null ? null : scorePage(html, page.path); } catch { page.scores = null; }
    if (html !== null) {
      // Structured data checked type by type, heading order and images without alt text.
      const {nodes, errors, warnings} = checkStructuredData(jsonLdBlocks(html));
      page.structured = {errors, warnings, nodes};
      page.headings = headingOutline(html).problems;
      const {count, missingAlt, missing} = imageAlts(html);
      page.images = {count, missingAlt, missing};
    }
  }
  const content = {blog: await entries('blog', listed), changelog: await entries('changelog', listed)};
  // Every <url> in the root sitemap with its lastmod and image count, for the sitemap inspection.
  const built = new Set(Object.keys(surface.routes));
  const sitemapEntries = surface.sitemap.entries.map((entry) => {
    const route = new URL(entry.loc).pathname;
    return {path: route, lastmod: volatile.sitemapLastmod[entry.loc] ?? null, images: entry.images, built: built.has(route), robots: surface.routes[route]?.robots ?? null};
  });
  return {
    generatedAt: new Date().toISOString(),
    build: buildNumber(),
    limits: {title: TITLE_MAX, descriptionMin: DESCRIPTION_MIN, descriptionMax: DESCRIPTION_MAX},
    sitemap: [...listed].sort(),
    sitemapEntries,
    pages,
    scores: scoreSummary(pages),
    content,
    media: await mediaUsage(dir, content),
    shareImages: await shareImages(),
    scheduler: await scheduler()
  };
}

if (import.meta.url === `file://${process.argv[1].replaceAll('\\', '/').replace(/^\/?/, '/')}` || process.argv[1]?.endsWith('admin-report.mjs')) {
  const report = await adminReport();
  await fs.mkdir(path.join(dist, 'admin'), {recursive: true});
  await fs.writeFile(path.join(dist, 'admin', 'report.json'), JSON.stringify(report));
  const flagged = report.pages.filter((page) => page.issues.length).length;
  console.log(`[admin-report] ${report.pages.length} pages measured, ${flagged} with something to look at; ${report.content.blog.length} posts and ${report.content.changelog.length} changelog entries`);
}
