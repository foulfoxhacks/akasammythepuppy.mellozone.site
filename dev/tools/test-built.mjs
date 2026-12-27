// Checks the built site in dist/ against the search and page rules the creator site follows
// (AGENTS.md, rule 7): one H1, complete robots directives, a self-canonical, matching Open Graph,
// a structured identity naming the shared Person, valid internal links and anchors, and a sitemap
// that lists exactly the indexable pages. Run after `npm run build`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://foulfoxhacks.dev';
const PERSON_ID = 'https://akasammythepuppy.me/#sammy';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));

const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const pages = walk(dist)
  .filter((file) => file.endsWith('.html'))
  .map((file) => {
    const rel = relative(dist, file).split(sep).join('/');
    const path = rel === '404.html' ? '/404' : `/${rel.replace(/index\.html$/, '')}`;
    return { file, path, html: readFileSync(file, 'utf8') };
  });

const attr = (html, pattern) => html.match(pattern)?.[1];
const meta = (html, key) => attr(html, new RegExp(`<meta[^>]+(?:name|property)="${key}"[^>]*content="([^"]*)"|<meta[^>]+content="([^"]*)"[^>]+(?:name|property)="${key}"`))
  ?? html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:name|property)="${key}"`))?.[1];
const canonicalOf = (html) => attr(html, /<link[^>]+href="([^"]+)"[^>]+rel="canonical"/) ?? attr(html, /<link[^>]+rel="canonical"[^>]+href="([^"]+)"/);
const isIndexable = (html) => /index, follow/.test(meta(html, 'robots') ?? '') && !/noindex/.test(meta(html, 'robots') ?? '');
/** The reading list's own pages: /blog/<slug>/ pages that describe an article on another site. */
/** The blog's later listing pages, /blog/2/ and on (src/lib/blog-pages.ts). */
const isBlogListPage = (page) => /^\/blog\/\d+\/$/.test(page.path);
const isReadingPage = (page) => page.path.startsWith('/blog/') && page.html.includes('#source-article"');
const decode = (text) => text.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');

test('the build produced the expected pages', () => {
  const paths = pages.map((page) => page.path).sort();
  for (const expected of ['/', '/about/', '/tools/', '/case-studies/', '/case-studies/furry-con-archives/', '/blog/', '/changelog/', '/privacy/', '/terms/', '/404']) assert.ok(paths.includes(expected), `${expected} is built`);
});

for (const page of pages) {
  test(`${page.path}: one H1, language, title and description`, () => {
    assert.equal((page.html.match(/<h1[\s>]/g) ?? []).length, 1, 'exactly one <h1>');
    assert.match(page.html, /<html lang="en-US"/);
    const title = decode(attr(page.html, /<title>([^<]+)<\/title>/) ?? '');
    assert.ok(title.length >= 10 && title.length <= 70, `title is 10–70 characters: "${title}" (${title.length})`);
    const description = decode(meta(page.html, 'description') ?? '');
    assert.ok(description.length >= 50 && description.length <= 170, `description is 50–170 characters (${description.length})`);
  });

  test(`${page.path}: robots, canonical and Open Graph agree`, () => {
    const robots = meta(page.html, 'robots');
    assert.ok(robots, 'has a robots meta tag');
    if (page.path === '/404') {
      assert.match(robots, /noindex/);
      return;
    }
    const canonical = canonicalOf(page.html);
    if (isIndexable(page.html)) assert.equal(canonical, `${SITE}${page.path}`, 'self-canonical');
    assert.equal(meta(page.html, 'og:url'), canonical, 'og:url is the canonical');
    for (const key of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'twitter:card']) assert.ok(meta(page.html, key), `${key} is set`);
  });

  test(`${page.path}: structured data names the shared Person and the site`, () => {
    const blocks = [...page.html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1, 'one JSON-LD block');
    const graph = JSON.parse(blocks[0][1])['@graph'];
    const types = graph.map((node) => node['@type']);
    assert.ok(graph.some((node) => node['@type'] === 'Person' && node['@id'] === PERSON_ID), 'Person with the creator site @id');
    assert.ok(types.includes('WebSite'), 'WebSite node');
    if (page.path !== '/' && page.path !== '/404') assert.ok(types.includes('BreadcrumbList'), 'BreadcrumbList on inner pages');
    if (page.path.startsWith('/changelog/') && page.path !== '/changelog/') assert.ok(types.includes('TechArticle'), 'changelog entries are TechArticles');
    if (page.path.startsWith('/blog/') && page.path !== '/blog/' && !isBlogListPage(page)) assert.ok(types.includes('BlogPosting'), 'blog entries are BlogPostings');
  });

  test(`${page.path}: images carry alt text and dimensions`, () => {
    for (const [tag] of page.html.matchAll(/<img\b[^>]*>/g)) {
      assert.match(tag, /\salt="/, `alt on ${tag.slice(0, 80)}`);
      assert.match(tag, /\swidth="\d+"/, `width on ${tag.slice(0, 80)}`);
      assert.match(tag, /\sheight="\d+"/, `height on ${tag.slice(0, 80)}`);
    }
  });

  test(`${page.path}: internal links and anchors resolve`, () => {
    for (const [, raw] of page.html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
      const href = decode(raw);
      if (/^(https?:|mailto:|\/\/)/.test(href)) continue;
      if (href.startsWith('#')) {
        assert.match(page.html, new RegExp(`\\sid="${decodeURIComponent(href.slice(1))}"`), `${href} on ${page.path} has a matching id`);
        continue;
      }
      const url = new URL(href, `${SITE}${page.path}`);
      const target = url.pathname.endsWith('/') ? join(dist, url.pathname, 'index.html') : join(dist, url.pathname);
      assert.ok(existsSync(target), `${href} from ${page.path} resolves to a built file`);
      if (url.hash && target.endsWith('.html')) {
        const id = decodeURIComponent(url.hash.slice(1));
        assert.match(readFileSync(target, 'utf8'), new RegExp(`\\sid="${id}"`), `${href} from ${page.path} has a matching id`);
      }
    }
  });
}

test('the sitemap lists exactly the indexable pages, each with a last-modified date', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  const urls = [...sitemap.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod><\/url>/g)].map((match) => match[1]);
  const listed = new Set(urls);
  assert.equal(listed.size, urls.length, 'no duplicates');
  const indexable = pages.filter((page) => page.path !== '/404' && isIndexable(page.html)).map((page) => `${SITE}${page.path}`);
  assert.deepEqual([...listed].sort(), indexable.sort());
});

test('every reviewed tool has its own page, a software entity, install answer and Markdown version', () => {
  const tools = pages.filter((page) => /^\/tools\/[^/]+\/$/.test(page.path));
  assert.ok(tools.length >= 5, `found ${tools.length} tool pages`);
  for (const tool of tools) {
    assert.match(tool.html, /"@type":(\["SoftwareApplication","SoftwareSourceCode"\]|"SoftwareApplication")/, `${tool.path} has a software entity`);
    assert.match(tool.html, /<h2[^>]*>(?:<span[^>]*>[^<]*<\/span>)?How do I install /, `${tool.path} answers how to install`);
    assert.match(tool.html, /rel="alternate" type="text\/markdown"/, `${tool.path} links its Markdown version`);
    assert.ok(existsSync(join(dist, `${tool.path.replace(/\/$/, '')}.md`)), `${tool.path} has a Markdown version`);
  }
});

test("robots.txt carries the creator site's crawler policy with this site's host and sitemap", () => {
  const robots = readFileSync(join(dist, 'robots.txt'), 'utf8');
  const source = readFileSync(new URL('../../astro/public/robots.txt', import.meta.url), 'utf8');
  assert.match(robots, /^User-agent: \*\nContent-Signal: search=yes,ai-train=no\nAllow: \/$/m);
  assert.doesNotMatch(robots, /^Content-Signal:.*\buse=/m);
  assert.equal((robots.match(/^Content-Signal: /gm) ?? []).length, (source.match(/^Content-Signal: /gm) ?? []).length, 'every Content-Signal group carried over');
  assert.equal((robots.match(/^User-agent: /gm) ?? []).length, (source.match(/^User-agent: /gm) ?? []).length, 'every named crawler carried over');
  assert.deepEqual(robots.match(/^Sitemap: .+$/gm), [`Sitemap: ${SITE}/sitemap.xml`], "only this site's sitemap");
  assert.doesNotMatch(robots, /Canonical host: https:\/\/akasammythepuppy\.me/);
});

test('the RSS feed and llms.txt link only to built pages', () => {
  const rss = readFileSync(join(dist, 'rss.xml'), 'utf8');
  const llms = readFileSync(join(dist, 'llms.txt'), 'utf8');
  const links = [...rss.matchAll(/<link>([^<]+)<\/link>/g), ...llms.matchAll(/\]\((https:\/\/foulfoxhacks\.dev[^)]*)\)/g)].map((match) => match[1]);
  assert.ok(links.length > 3);
  for (const link of links.filter((href) => href.startsWith(SITE))) {
    const { pathname } = new URL(link);
    assert.ok(existsSync(join(dist, pathname, pathname.endsWith('/') ? 'index.html' : '')), `${link} is built`);
  }
});

// The project directory, releases and feeds (src/lib/directory.ts). Release data is GitHub's as
// published in src/data/github-projects.json; nothing may be offered for download unless that data
// has the file's address.
const githubProjects = JSON.parse(readFileSync(new URL('../src/data/github-projects.json', import.meta.url), 'utf8'));
const assetUrls = new Set(githubProjects.projects.flatMap((project) => (project.releases ?? []).flatMap((release) => release.assets.map((asset) => asset.url))));
const releaseCount = githubProjects.projects.reduce((sum, project) => sum + (project.releases?.length ?? 0), 0);

test('the directory, releases and contribute pages are built and in the sitemap', () => {
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  for (const path of ['/tools/', '/releases/', '/contribute/']) {
    assert.ok(pages.some((page) => page.path === path), `${path} is built`);
    assert.match(sitemap, new RegExp(`<loc>${SITE}${path}</loc>`), `${path} is in the sitemap`);
  }
  const directory = pages.find((page) => page.path === '/tools/').html;
  for (const key of ['q', 'category', 'platform', 'language', 'lifecycle', 'sort']) assert.match(directory, new RegExp(`name="${key}"`), `the directory has a ${key} control`);
  for (const stage of ['Idea', 'Planning', 'Active', 'Maintenance', 'Paused', 'Archived', 'Discontinued']) assert.match(directory, new RegExp(`<dt[^>]*>${stage}</dt>`), `${stage} is defined`);
  // Every project's name and summary are in the HTML, not added by the script.
  for (const project of JSON.parse(readFileSync(new URL('../../astro/src/data/projects.json', import.meta.url), 'utf8'))) {
    assert.ok(directory.includes(`href="/tools/${project.slug}/"`), `${project.slug} is listed`);
  }
});

test('download links exist only for files in the release data', () => {
  let downloads = 0;
  for (const page of pages) {
    for (const [tag] of page.html.matchAll(/<a\b[^>]*\sdownload\b[^>]*>/g)) {
      const href = decode(tag.match(/\shref="([^"]+)"/)[1]);
      assert.ok(assetUrls.has(href), `${href} on ${page.path} is an asset in the release data`);
      downloads += 1;
    }
    for (const [, href] of page.html.matchAll(/\shref="(https:\/\/github\.com\/[^"]+\/releases\/download\/[^"]+)"/g)) {
      assert.ok(assetUrls.has(decode(href)), `${href} on ${page.path} is an asset in the release data`);
    }
  }
  if (assetUrls.size) assert.ok(downloads > 0, 'the release assets are listed');
});

test('every release is on /releases/, marked stable or pre-release', () => {
  const html = pages.find((page) => page.path === '/releases/').html;
  assert.equal((html.match(/class="release (?:release-pre|release-stable)"/g) ?? []).length, releaseCount);
  const pre = githubProjects.projects.reduce((sum, project) => sum + (project.releases ?? []).filter((release) => release.prerelease).length, 0);
  assert.equal((html.match(/class="channel channel-pre"/g) ?? []).length, pre, 'each pre-release is marked');
  assert.equal((html.match(/class="channel channel-stable"/g) ?? []).length, releaseCount - pre, 'each stable release is marked');
});

test('release feeds are Atom, one per public project plus the site-wide feed, linking to built pages', () => {
  const feeds = ['releases.xml', ...githubProjects.projects.filter((project) => project.available).map((project) => `tools/${project.slug}/releases.xml`)];
  for (const name of feeds) {
    const xml = readFileSync(join(dist, name), 'utf8');
    assert.match(xml, /^<\?xml version="1.0" encoding="utf-8"\?>\n<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/, `${name} is an Atom feed`);
    assert.ok(xml.includes(`<link rel="self" type="application/atom+xml" href="${SITE}/${name}"/>`), `${name} names itself`);
    assert.doesNotMatch(xml, /<(?:script|img)\b/i, `${name} carries no raw markup`);
    for (const [, link] of xml.matchAll(/<link rel="alternate" type="text\/html" href="([^"]+)"\/>/g)) {
      const url = new URL(decode(link));
      const target = join(dist, url.pathname, 'index.html');
      assert.ok(existsSync(target), `${link} is built`);
      if (url.hash) assert.match(readFileSync(target, 'utf8'), new RegExp(`\\sid="${url.hash.slice(1)}"`), `${link} has its anchor`);
    }
    for (const [, href] of xml.matchAll(/<link rel="enclosure" href="([^"]+)"/g)) assert.ok(assetUrls.has(decode(href)), `${href} is an asset in the release data`);
  }
  for (const project of githubProjects.projects.filter((entry) => !entry.available)) {
    assert.ok(!existsSync(join(dist, 'tools', project.slug, 'releases.xml')), `no feed for ${project.slug}, whose repository GitHub did not answer for`);
  }
});

test('the blog lists the reading list in HTML, gives each entry a page that links its source, and says when the feeds were read', () => {
  const feed = JSON.parse(readFileSync(new URL('../src/data/feed-items.json', import.meta.url), 'utf8'));
  const blog = pages.find((page) => page.path === '/blog/');
  assert.ok(blog, '/blog/ is built');
  const readingPages = pages.filter(isReadingPage);
  for (const item of feed.items) {
    const href = item.url.replace(/&/g, '&amp;');
    const page = readingPages.find((candidate) => candidate.html.includes(`"url":"${item.url.replace(/[\\"]/g, '\\$&')}"`) || candidate.html.includes(`href="${href}"`));
    assert.ok(page, `${item.url} has its own page on the blog`);
    assert.ok(page.html.includes(`href="${href}"`), `${page.path} links the source`);
    assert.ok([blog, ...pages.filter(isBlogListPage)].some((list) => list.html.includes(`href="${page.path}"`)), `a page of the blog links ${page.path}`);
  }
  assert.ok(blog.html.includes(`datetime="${feed.polledAt}"`), 'the page states the day the feeds were read');
  if (feed.items.length) {
    assert.match(blog.html, /<meta content="index, follow[^"]*" name="robots">/, 'a blog with a reading list is indexable');
    const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
    assert.ok(sitemap.includes('<loc>https://foulfoxhacks.dev/blog/</loc>'), 'and in the sitemap');
  }
  assert.doesNotMatch(blog.html, /<script[^>]+src="https?:\/\/(?!foulfoxhacks\.dev)/, 'no feed brings a script');
});

test('the privacy banner ships hidden, loads nothing from another company, and every page links the policies', () => {
  for (const page of pages.filter((entry) => entry.path !== '/404')) {
    assert.match(page.html, /<section[^>]*data-privacy-banner[^>]*hidden/, `${page.path} ships the banner hidden`);
    assert.ok(page.html.includes('href="/privacy/"') && page.html.includes('href="/terms/"'), `${page.path} links the privacy policy and terms`);
    assert.doesNotMatch(page.html, /<(?:script|img|link)[^>]+(?:src|href)="https:\/\/(?:api\.lanyard\.rest|i\.scdn\.co|cdn\.discordapp\.com)/, `${page.path} loads no live extra before the visitor allows it`);
  }
  const privacy = pages.find((page) => page.path === '/privacy/');
  for (const fact of ['Global Privacy Control', 'foulfoxhacks:privacy', 'foulfoxhacks:blog-visit', 'sammy-display', 'api.lanyard.rest', 'i.scdn.co']) assert.ok(privacy.html.includes(fact), `the privacy policy names ${fact}`);
});

test('the reading list pages as /blog/, /blog/2/ and on, each entry on exactly one page, only the first indexed', () => {
  const feed = JSON.parse(readFileSync(new URL('../src/data/feed-items.json', import.meta.url), 'utf8'));
  const list = [pages.find((page) => page.path === '/blog/'), ...pages.filter(isBlogListPage).sort((a, b) => parseInt(a.path.slice(6)) - parseInt(b.path.slice(6)))];
  assert.equal(list.length, Math.ceil(feed.items.length / 12), 'a dozen entries a page');
  const sitemap = pages.find((page) => page.path === '/sitemap.xml')?.html ?? readFileSync(new URL('../dist/sitemap.xml', import.meta.url), 'utf8');
  list.forEach((page, index) => {
    assert.equal(page.path, index === 0 ? '/blog/' : `/blog/${index + 1}/`);
    const robots = page.html.match(/<meta content="([^"]+)" name="robots"/)?.[1] ?? '';
    if (index === 0) assert.match(robots, /^index, follow/);
    else {
      assert.equal(robots, 'noindex, follow', `${page.path} is noindex, follow`);
      assert.ok(!sitemap.includes(`https://foulfoxhacks.dev${page.path}<`), `${page.path} is not in the sitemap`);
    }
    const main = page.html.slice(page.html.indexOf('id="reading-page-title"'));
    const cards = [...main.matchAll(/<li class="reading-card"/g)].length;
    assert.ok(cards >= 1 && cards <= 12, `${page.path} lists up to a dozen entries (${cards})`);
    for (const other of list) assert.ok(page.html.includes(`href="${other.path}"`), `${page.path}'s sidebar links ${other.path}`);
    if (index > 0) assert.match(page.html, new RegExp(`<a class="pager-newer" href="${list[index - 1].path}" rel="prev"`), `${page.path} links the newer page`);
    if (index < list.length - 1) assert.match(page.html, new RegExp(`<a class="pager-older" href="${list[index + 1].path}" rel="next"`), `${page.path} links the older page`);
  });
});

test('Mello Zone entries carry the whole article, other sources only their title and link', () => {
  const articles = JSON.parse(readFileSync(new URL('../src/data/feed-articles.json', import.meta.url), 'utf8')).articles;
  assert.ok(articles.length > 0, 'the Mello Zone articles were copied');
  const readingPages = pages.filter(isReadingPage);
  for (const article of articles) {
    const page = readingPages.find((candidate) => candidate.html.includes(`"url":"${article.url}"`));
    assert.ok(page, `${article.url} has a page`);
    const body = page.html.match(/<div class="prose reading-article"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/)?.[1] ?? '';
    const words = body.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    assert.ok(words >= article.words * 0.9, `${page.path} shows the whole article (${words} of ${article.words} words)`);
    assert.doesNotMatch(body, /<(?:script|img|iframe|style|form)|\son\w+=|\sstyle=/, `${page.path}'s article has no script, image, frame or inline style`);
    assert.match(page.html, /<meta content="noindex, follow" name="robots"/, `${page.path} stays out of search`);
  }
  const copied = new Set(articles.map((article) => article.url));
  for (const page of readingPages) {
    const url = page.html.match(/"@id":"[^"]+#source-article","@type":"BlogPosting","headline":"[^"]*","url":"([^"]+)"/)?.[1] ?? page.html.match(/#source-article"[^}]*?"url":"([^"]+)"/)?.[1];
    if (url && !copied.has(url)) assert.ok(!page.html.includes('class="prose reading-article"'), `${page.path} does not copy an article from outside Mello Zone`);
  }
});

test('the home page and the blog show sideways reading feeds with every card in the HTML', () => {
  const home = pages.find((page) => page.path === '/');
  const blog = pages.find((page) => page.path === '/blog/');
  for (const [page, id] of [[home, 'home-feed'], [blog, 'latest'], [blog, 'reading-mellozone']]) {
    const start = page.html.indexOf(`id="${id}"`);
    assert.ok(start > 0, `${page.path} has the ${id} feed`);
    const rail = page.html.slice(start, page.html.indexOf('</section>', start));
    assert.match(rail, /class="feed" data-feed role="region" tabindex="0"/, `${id} scrolls by keyboard`);
    assert.ok([...rail.matchAll(/<li class="reading-card"/g)].length >= 4, `${id} lists its cards in the HTML`);
  }
});

test('readers always have somewhere to go next', () => {
  const feed = JSON.parse(readFileSync(new URL('../src/data/feed-items.json', import.meta.url), 'utf8'));
  for (const page of pages.filter((entry) => /^\/(?:blog|changelog)\/[^/]+\/$/.test(entry.path) && !isBlogListPage(entry))) {
    assert.ok(page.html.includes('id="read-next-title"'), `${page.path} ends with Read next`);
    if (!isReadingPage(page)) assert.match(page.html, /class="entry-progress"/, `${page.path} has the reading progress bar`);
  }
  if (feed.items.length) {
    const home = pages.find((page) => page.path === '/');
    assert.ok(home.html.includes('id="reading-title"'), 'the home page shows the reading list');
    const blog = pages.find((page) => page.path === '/blog/');
    assert.ok(blog.html.includes('id="latest-title"') && blog.html.includes('data-blog-tools'), 'the blog opens with Latest and its filters');
    const reading = readFileSync(join(dist, 'blog', 'reading.xml'), 'utf8');
    for (const item of feed.items) assert.ok(reading.includes(item.url.replace(/&/g, '&amp;')), `the reading feed lists ${item.url}`);
    assert.doesNotMatch(reading, /<content:encoded/, 'the reading feed carries no article text');
    for (const [item] of reading.matchAll(/<item>.*?<\/item>/g)) assert.match(item, /<description>From [^<]+\.<\/description>/, 'an item describes only its source');
  }
});

test('a blog post picture is on the site and described', () => {
  for (const page of pages.filter((entry) => entry.path.startsWith('/blog/') && entry.path !== '/blog/' && !isReadingPage(entry))) {
    for (const [, alt, src] of page.html.matchAll(/<figure class="entry-hero[^"]*"[^>]*>\s*<img alt="([^"]*)"[^>]*src="([^"]+)"/g) ?? []) {
      assert.ok(src.startsWith('/') && existsSync(join(dist, src)), `${page.path}: ${src} exists`);
      assert.ok(alt.length >= 5, `${page.path}: the picture is described`);
    }
  }
});

test('the projects ring is drawn over write-ups that are all in the HTML', () => {
  const home = pages.find((page) => page.path === '/');
  const records = JSON.parse(readFileSync(new URL('../../astro/src/data/projects.json', import.meta.url), 'utf8'));
  const focus = (Array.isArray(records) ? records : records.projects).filter((record) => record.focus);
  const panels = [...home.html.matchAll(/<li[^>]*data-orbit-panel[^>]*>/g)].map((match) => match[0]);
  assert.equal(panels.length, focus.length, 'one write-up per focus project');
  for (const panel of panels) {
    assert.doesNotMatch(panel, /\shidden/, 'no write-up is hidden before the ring draws');
    const image = attr(panel, /data-image="([^"]+)"/);
    assert.ok(image?.startsWith('/'), 'each plate picture is on the site');
    assert.ok(existsSync(join(dist, decode(image).split('?')[0])), `${image} was built`);
  }
  for (const record of focus) assert.ok(home.html.includes(`id="work-${record.slug}"`), `${record.name} has its write-up`);
  assert.equal((home.html.match(/class="work-list"/g) ?? []).length, 0, 'the projects are not listed twice');
});

test("a reading-list page shows the source's banner from this site, credits it, and stays out of search", () => {
  const feed = JSON.parse(readFileSync(new URL('../src/data/feed-items.json', import.meta.url), 'utf8'));
  const sitemap = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  const readingPages = pages.filter(isReadingPage);
  assert.equal(readingPages.length, feed.items.length, 'one page per reading-list entry');
  for (const page of readingPages) {
    assert.match(meta(page.html, 'robots') ?? '', /noindex, follow/, `${page.path} is noindex, follow`);
    assert.ok(!sitemap.includes(`${SITE}${page.path}<`), `${page.path} is not in the sitemap`);
    for (const [tag] of page.html.matchAll(/<img\b[^>]*>/g)) {
      const src = attr(tag, /\ssrc="([^"]+)"/);
      assert.ok(src?.startsWith('/'), `${page.path}: every picture is served from this site (${src})`);
    }
  }
  for (const item of feed.items.filter((entry) => entry.image)) {
    assert.ok(existsSync(join(dist, item.image)), `${item.image} was copied into the build`);
    const page = readingPages.find((candidate) => candidate.html.includes(`src="${item.image}"`) && candidate.html.includes('reading-credit'));
    assert.ok(page, `${item.image} is shown, with its credit, on its entry's page`);
  }
  for (const item of feed.items) assert.ok(!('banner' in item), 'the source address of a banner is not kept');
});
