import { access, readFile, readdir, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { marked } from 'marked';

const ROOT = process.cwd();
const SITE = 'https://akasammythepuppy.me';
const AUTHOR = 'Sammy The Femboy Puppy';
const INITIAL_DATE = '2026-08-31';

const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

const safeJson = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const slugify = (value) => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

const isoDate = (value, field, file) => {
  const normalized = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized) || Number.isNaN(Date.parse(`${normalized}T00:00:00Z`))) {
    throw new Error(`${file}: ${field} must be YYYY-MM-DD`);
  }
  return normalized;
};

const normalizeEntryImage = async (data, file) => {
  const source = String(data.image || '').trim();
  if (!source) return null;
  const imageAlt = String(data.imageAlt || '').trim();
  const width = Number(data.imageWidth);
  const height = Number(data.imageHeight);
  if (!imageAlt) throw new Error(`${file}: imageAlt is required when image is set`);
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
    throw new Error(`${file}: imageWidth and imageHeight must be positive integers when image is set`);
  }
  const image = new URL(source, SITE).href;
  if (!image.startsWith(`${SITE}/assets/images/`)) {
    throw new Error(`${file}: image must be a crawlable first-party /assets/images/ URL`);
  }
  const localPath = path.join(ROOT, decodeURIComponent(new URL(image).pathname).replace(/^\/+/, ''));
  await access(localPath).catch(() => { throw new Error(`${file}: image asset does not exist: ${source}`); });
  return { image, imageAlt, imageWidth: width, imageHeight: height };
};

const loadEntries = async (section) => {
  const directory = path.join(ROOT, 'content', section);
  const files = (await readdir(directory)).filter((name) => name.endsWith('.md')).sort();
  const entries = [];
  for (const filename of files) {
    const file = path.join(directory, filename);
    const source = await readFile(file, 'utf8');
    const { data, content } = matter(source);
    if (data.draft === true) continue;
    const title = String(data.title || '').trim();
    const summary = String(data.summary || '').trim();
    if (!title || !summary) throw new Error(`${file}: title and summary are required`);
    const date = isoDate(data.date, 'date', file);
    const updated = data.updated ? isoDate(data.updated, 'updated', file) : date;
    const slug = slugify(data.slug || path.basename(filename, '.md'));
    if (!slug) throw new Error(`${file}: a valid slug is required`);
    const image = await normalizeEntryImage(data, file);
    entries.push({ section, title, summary, date, updated, slug, ...image, html: marked.parse(content, { gfm: true }) });
  }
  return entries.sort((a, b) => b.date.localeCompare(a.date));
};

const header = (current) => `
<a class="skip-link" href="#main-content">Skip to main content</a>
<header aria-label="Site header" class="site-header"><div class="header-inner">
<a class="brand" href="/"><span aria-hidden="true" class="brand-mark"><img alt="Sammy The Femboy Puppy fox logo" height="96" role="presentation" src="/assets/images/site-logo-96.webp" width="96"/></span><span class="brand-copy"><strong>Sammy The Femboy Puppy</strong><small>Creator Page</small></span></a>
<button aria-controls="site-nav" aria-expanded="false" aria-label="Open navigation" class="nav-toggle" type="button"><svg fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"></path></svg></button>
<nav aria-label="Primary navigation" class="site-nav" id="site-nav"><ul>
<li><a href="/about/">About</a></li><li><a href="/work/">Work</a></li><li><a href="/community/">Community</a></li><li><a href="/schedule/">Schedule</a></li><li><a href="/live/">Live</a></li><li><a href="/connect/">Connect</a></li><li><a${current === 'blog' ? ' aria-current="page"' : ''} href="/blog/">Blog</a></li><li><a${current === 'changelog' ? ' aria-current="page"' : ''} href="/changelog/">Changelog</a></li><li><a class="nav-cta" href="https://discord.mellozone.site/">Join Discord</a></li>
</ul></nav></div></header>`;

const footer = `
<footer class="site-footer"><div class="site-footer-inner"><div class="footer-brand"><strong>Sammy The Femboy Puppy</strong><span>Creator Page</span></div>
<nav aria-label="Footer navigation" class="footer-links"><a href="/">Home</a><a href="/about/">About</a><a href="/work/">Work</a><a href="/community/">Community</a><a href="/schedule/">Schedule</a><a href="/live/">Live</a><a href="/connect/">Connect</a><a href="/blog/">Blog</a><a href="/changelog/">Changelog</a><a href="https://mellozone.site/">Mello Zone</a></nav>
<p class="footer-legal"><span>© <span data-current-year="">2026</span> Nexium Development Group, LLC // Sammy Belcastro. All Rights Reserved.</span><span>Design foundation: <a href="https://html5up.net/big-picture">Big Picture by HTML5 UP</a>.</span></p></div></footer>`;

const documentShell = ({ title, description, canonical, current, schema, body, type = 'website', article = null }) => {
  const shareImage = article?.image || `${SITE}/assets/images/social-card-v8.jpg`;
  const shareWidth = article?.imageWidth || 1200;
  const shareHeight = article?.imageHeight || 630;
  const shareAlt = article?.imageAlt || 'Sammy The Femboy Puppy creator page preview';
  const articleMeta = article ? `<meta content="${article.date}" property="article:published_time"/><meta content="${article.updated}" property="article:modified_time"/><meta content="${SITE}/about/" property="article:author"/><meta content="${escapeHtml(article.sectionLabel)}" property="article:section"/>` : '';
  return `<!DOCTYPE html>
<html lang="en-US"><head>
<meta charset="utf-8"/><meta content="width=device-width, initial-scale=1, viewport-fit=cover" name="viewport"/><meta content="dark" name="color-scheme"/><meta content="#080715" name="theme-color"/><meta content="telephone=no" name="format-detection"/>
<title>${escapeHtml(title)}</title><meta content="${escapeHtml(description)}" name="description"/><meta content="${AUTHOR}" name="author"/><meta content="${AUTHOR}" name="publisher"/><meta content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" name="robots"/>
<link href="${canonical}" rel="canonical"/><link href="${SITE}/llms.txt" rel="describedby"/><link href="${canonical}" hreflang="en-US" rel="alternate"/><link href="/about/" rel="author"/>
<meta content="${type}" property="og:type"/><meta content="Sammy The Femboy Puppy" property="og:site_name"/><meta content="en_US" property="og:locale"/><meta content="${escapeHtml(title)}" property="og:title"/><meta content="${escapeHtml(description)}" property="og:description"/><meta content="${canonical}" property="og:url"/><meta content="${shareImage}" property="og:image"/><meta content="${shareImage}" property="og:image:secure_url"/><meta content="${shareWidth}" property="og:image:width"/><meta content="${shareHeight}" property="og:image:height"/><meta content="${escapeHtml(shareAlt)}" property="og:image:alt"/>${articleMeta}
<meta content="summary_large_image" name="twitter:card"/><meta content="@akasammythepuppy" name="twitter:site"/><meta content="@akasammythepuppy" name="twitter:creator"/><meta content="${escapeHtml(title)}" name="twitter:title"/><meta content="${escapeHtml(description)}" name="twitter:description"/><meta content="${shareImage}" name="twitter:image"/><meta content="${escapeHtml(shareAlt)}" name="twitter:image:alt"/>
<link href="/assets/images/favicon-v8.png" rel="icon" type="image/png"/><link href="/assets/images/apple-touch-icon-v8.png" rel="apple-touch-icon"/><link href="/site.webmanifest" rel="manifest"/><link href="${SITE}/assets/images/social-card-v8.jpg" rel="image_src"/><link href="/assets/css/site-v18.min.css?v=20260831-6" rel="stylesheet"/><link href="/assets/css/content-v1.css?v=20260831-1" rel="stylesheet"/><script>document.documentElement.classList.add('js');</script><script defer src="/assets/js/site-v18.min.js?v=20260831-8"></script><script defer src="/assets/js/site-motion.min.js?v=20260831-5"></script>
<script type="application/ld+json">${safeJson(schema)}</script></head><body class="inner-page">
${header(current)}<main id="main-content">${body}</main>${footer}</body></html>`;
};

const breadcrumbSchema = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: item.item }))
});

const baseGraph = (node, breadcrumbs = []) => ({
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE}/#website`, url: `${SITE}/`, name: AUTHOR, publisher: { '@id': `${SITE}/#sammy` } },
    {
      '@type': 'Person',
      '@id': `${SITE}/#sammy`,
      name: AUTHOR,
      alternateName: ['AKASammyThePuppy', 'Sammy Belcastro'],
      url: `${SITE}/`,
      email: 'mailto:contact@akasammythepuppy.me',
      image: { '@type': 'ImageObject', url: `${SITE}/assets/images/site-logo-512.webp`, width: 512, height: 512 }
    },
    {
      primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE}/assets/images/social-card-v8.jpg`, width: 1200, height: 630 },
      ...node
    },
    ...(breadcrumbs.length > 1 ? [breadcrumbSchema(breadcrumbs)] : [])
  ]
});

const indexPage = (section, entries) => {
  const isBlog = section === 'blog';
  const label = isBlog ? 'Blog' : 'Changelog';
  const heading = isBlog ? 'Creator Updates' : 'Changelog';
  const description = isBlog ? 'Announcements, big creator updates, and anything needed to release.' : 'Changelog';
  const canonical = `${SITE}/${section}/`;
  const list = entries.map((entry) => `<article class="content-card"><time datetime="${entry.date}">${entry.date}</time><div><h2><a href="/${section}/${entry.slug}/">${escapeHtml(entry.title)}</a></h2><p>${escapeHtml(entry.summary)}</p></div></article>`).join('');
  const body = `<section class="page-hero"><div class="page-hero-inner"><nav aria-label="Breadcrumb" class="breadcrumbs"><a href="/">Home</a><span aria-hidden="true">/</span><span>${label}</span></nav><h1>${heading}</h1></div></section><section aria-label="${label}" class="content-index"><div class="content-list">${list}</div></section>`;
  const schema = baseGraph(
    { '@type': isBlog ? 'Blog' : 'CollectionPage', '@id': `${canonical}#page`, url: canonical, name: heading, description, inLanguage: 'en-US', isPartOf: { '@id': `${SITE}/#website` }, author: { '@id': `${SITE}/#sammy` }, publisher: { '@id': `${SITE}/#sammy` } },
    [{ name: 'Home', item: `${SITE}/` }, { name: label, item: canonical }]
  );
  return documentShell({ title: `${heading} | ${AUTHOR}`, description, canonical, current: section, schema, body });
};

const articlePage = (entry) => {
  const label = entry.section === 'blog' ? 'Blog' : 'Changelog';
  const canonical = `${SITE}/${entry.section}/${entry.slug}/`;
  const figure = entry.image ? `<figure class="content-article-figure"><img alt="${escapeHtml(entry.imageAlt)}" decoding="async" height="${entry.imageHeight}" src="${entry.image}" width="${entry.imageWidth}"/><figcaption>${escapeHtml(entry.imageAlt)}</figcaption></figure>` : '';
  const body = `<article class="content-article"><nav aria-label="Breadcrumb" class="breadcrumbs"><a href="/">Home</a><span aria-hidden="true">/</span><a href="/${entry.section}/">${label}</a><span aria-hidden="true">/</span><span>${escapeHtml(entry.title)}</span></nav><header><time datetime="${entry.date}">${entry.date}</time><h1>${escapeHtml(entry.title)}</h1><p>${escapeHtml(entry.summary)}</p></header>${figure}<div class="content-body">${entry.html}</div></article>`;
  const imageSchema = entry.image ? {
    image: [{ '@type': 'ImageObject', url: entry.image, width: entry.imageWidth, height: entry.imageHeight, caption: entry.imageAlt }],
    primaryImageOfPage: { '@type': 'ImageObject', url: entry.image, width: entry.imageWidth, height: entry.imageHeight, caption: entry.imageAlt }
  } : {};
  const schema = baseGraph(
    { '@type': entry.section === 'blog' ? 'BlogPosting' : 'Article', '@id': `${canonical}#article`, url: canonical, headline: entry.title, description: entry.summary, datePublished: entry.date, dateModified: entry.updated, articleSection: label, inLanguage: 'en-US', mainEntityOfPage: canonical, isPartOf: { '@id': `${SITE}/${entry.section}/#page` }, author: { '@id': `${SITE}/#sammy` }, publisher: { '@id': `${SITE}/#sammy` }, ...imageSchema },
    [{ name: 'Home', item: `${SITE}/` }, { name: label, item: `${SITE}/${entry.section}/` }, { name: entry.title, item: canonical }]
  );
  return documentShell({ title: `${entry.title} | ${AUTHOR}`, description: entry.summary, canonical, current: entry.section, schema, body, type: 'article', article: { ...entry, sectionLabel: label } });
};

const writeSection = async (section, entries) => {
  const output = path.join(ROOT, section);
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  await writeFile(path.join(output, 'index.html'), indexPage(section, entries));
  for (const entry of entries) {
    const directory = path.join(output, entry.slug);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'index.html'), articlePage(entry));
  }
};

const updateSitemap = async (entries) => {
  const sitemapPath = path.join(ROOT, 'sitemap.xml');
  const markerStart = '<!-- GENERATED CONTENT ROUTES -->';
  const markerEnd = '<!-- END GENERATED CONTENT ROUTES -->';
  let sitemap = await readFile(sitemapPath, 'utf8');
  sitemap = sitemap.replace(new RegExp(`${markerStart}[\\s\\S]*?${markerEnd}\\s*`, 'g'), '');
  const indexRoutes = [
    { section: 'blog', changefreq: 'weekly', priority: '0.75' },
    { section: 'changelog', changefreq: 'monthly', priority: '0.70' }
  ].map(({ section, changefreq, priority }) => ({ loc: `${SITE}/${section}/`, lastmod: entries.filter((entry) => entry.section === section)[0]?.updated || INITIAL_DATE, changefreq, priority }));
  const routes = [...indexRoutes, ...entries.map((entry) => ({ loc: `${SITE}/${entry.section}/${entry.slug}/`, lastmod: entry.updated, changefreq: 'monthly', priority: '0.65' }))];
  const block = `${markerStart}\n${routes.map((route) => `  <url><loc>${route.loc}</loc><lastmod>${route.lastmod}</lastmod><changefreq>${route.changefreq}</changefreq><priority>${route.priority}</priority></url>`).join('\n')}\n${markerEnd}\n`;
  sitemap = sitemap.replace('</urlset>', `${block}</urlset>`);
  await writeFile(sitemapPath, sitemap);
};

const blog = await loadEntries('blog');
const changelog = await loadEntries('changelog');
await writeSection('blog', blog);
await writeSection('changelog', changelog);
await updateSitemap([...blog, ...changelog]);
console.log(`Built ${blog.length} blog post(s) and ${changelog.length} changelog entry/entries.`);
