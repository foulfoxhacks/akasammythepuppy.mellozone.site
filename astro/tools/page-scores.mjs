// On-page scores for the console's SEO page: SEO (can search engines index and understand the page),
// GEO (generative engines: can an AI answer quote and credit it) and AEO (answer engines: does it
// answer questions directly). Each is the share of weighted checks the built HTML passes, and every
// failed check carries a tip. These are measurements of this site's own HTML against published
// guidance, not a ranking anyone else computes; they say what to improve, not how a page will rank.
//
// Read from the finished page, the same HTML crawlers get (admin-report.mjs calls this per page).

const SITE = 'https://akasammythepuppy.me';

const strip = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
const count = (text, pattern) => (text.match(pattern) || []).length;
const words = (text) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))?.slice(2).find((value) => value !== undefined) ?? null;

/** The facts the checks read, from one page's HTML. */
export function pageFacts(html, route) {
  const main = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ?? html;
  const text = strip(main);
  const headings = [...main.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map(([, level, inner]) => ({level: Number(level), text: strip(inner)}));
  const images = [...main.matchAll(/<img\b[^>]*>/gi)].map(([tag]) => tag);
  const links = [...main.matchAll(/<a\b[^>]*\bhref\s*=\s*("([^"]*)"|'([^']*)')/gi)].map((match) => match[2] ?? match[3] ?? '');
  const internal = links.filter((href) => href.startsWith('/') && !href.startsWith('//') || href.startsWith(SITE));
  const external = links.filter((href) => /^https?:\/\//i.test(href) && !href.startsWith(SITE));
  const schema = [];
  for (const [, body] of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { schema.push(JSON.parse(body)); } catch { schema.push({'@type': 'INVALID_JSON_LD'}); }
  }
  const nodes = [];
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== 'object') return;
    nodes.push(node);
    Object.values(node).forEach(visit);
  };
  visit(schema);
  const types = new Set(nodes.flatMap((node) => [].concat(node['@type'] ?? [])));
  const firstParagraph = strip(main.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? '');
  const questions = headings.filter((heading) => heading.level >= 2 && /\?\s*$/.test(heading.text));
  // A short answer: the first paragraph after a question heading, 15 to 60 words.
  const answered = [...main.matchAll(/<h[2-4]\b[^>]*>([\s\S]*?\?)\s*<\/h[2-4]>\s*(?:<[^p][^>]*>\s*)*<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .filter(([, , answer]) => { const n = words(strip(answer)); return n >= 15 && n <= 60; }).length;
  const title = strip(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
  const description = html.match(/<meta\s+[^>]*name=["']description["'][^>]*>/i)?.[0];
  const canonical = html.match(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i)?.[0];
  const robots = html.match(/<meta\s+[^>]*name=["']robots["'][^>]*>/i)?.[0];
  let previous = 1;
  let skipped = false;
  for (const heading of headings) { if (heading.level > previous + 1) skipped = true; previous = heading.level; }
  return {
    route,
    title,
    description: description ? attr(description, 'content') ?? '' : '',
    canonical: canonical ? attr(canonical, 'href') : null,
    robots: robots ? attr(robots, 'content') ?? '' : '',
    lang: attr(html.match(/<html\b[^>]*>/i)?.[0] ?? '', 'lang'),
    ogImage: /<meta\s+[^>]*property=["']og:image["']/i.test(html),
    markdown: /<link\s+[^>]*rel=["']alternate["'][^>]*type=["']text\/markdown["']/i.test(html) || /<link\s+[^>]*type=["']text\/markdown["'][^>]*rel=["']alternate["']/i.test(html),
    words: words(text),
    h1: headings.filter((heading) => heading.level === 1).length,
    h2: headings.filter((heading) => heading.level === 2).length,
    skipped,
    questions: questions.length,
    answered,
    lists: count(main, /<(ul|ol|dl|table)\b/gi),
    orderedLists: count(main, /<ol\b/gi),
    images: images.length,
    imagesWithoutAlt: images.filter((tag) => attr(tag, 'alt') === null).length,
    internalLinks: internal.length,
    externalLinks: external.length,
    time: /<time\b[^>]*datetime=/i.test(main),
    schemaInvalid: types.has('INVALID_JSON_LD'),
    schemaTypes: [...types].filter((type) => type !== 'INVALID_JSON_LD'),
    identity: nodes.some((node) => ['Person', 'Organization'].includes(node['@type']) && node.name),
    authored: nodes.some((node) => node.author || node.publisher || node.creator),
    dated: nodes.some((node) => node.datePublished || node.dateModified),
    sameAs: nodes.some((node) => Array.isArray(node.sameAs) ? node.sameAs.length > 0 : Boolean(node.sameAs)),
    firstParagraphWords: words(firstParagraph)
  };
}

const has = (facts, ...types) => types.some((type) => facts.schemaTypes.includes(type));

// [id, weight, passes(facts), tip]. Tips say what to change, in the page's own terms.
export const CHECKS = {
  seo: [
    ['title', 10, (f) => f.title.length > 0 && f.title.length <= 60, 'Give the page a title of 60 characters or less, so search results show it whole.'],
    ['description', 10, (f) => f.description.length >= 50 && f.description.length <= 160, 'Write a meta description of 50 to 160 characters that says what the page offers.'],
    ['canonical', 10, (f) => f.canonical === `${SITE}${f.route}`, 'Point the canonical link at this page’s own address.'],
    ['indexable', 10, (f) => /\bindex\b/.test(f.robots) && !/noindex/.test(f.robots), 'Set robots to index, follow, or the page stays out of search.'],
    ['one-h1', 10, (f) => f.h1 === 1, 'Use exactly one H1 that names the page.'],
    ['headings', 5, (f) => !f.skipped, 'Don’t skip heading levels (an H2 before any H3, and so on); crawlers read the outline.'],
    ['structured-data', 10, (f) => f.schemaTypes.length > 0 && !f.schemaInvalid, 'Add structured data (JSON-LD) that parses, so search engines know what the page is.'],
    ['alt-text', 10, (f) => f.imagesWithoutAlt === 0, 'Give every image an alt attribute; describe it, or leave it empty for decoration.'],
    ['share-image', 5, (f) => f.ogImage, 'Add an og:image so links to the page show a picture.'],
    ['language', 5, (f) => Boolean(f.lang), 'Declare the page’s language on the html element.'],
    ['internal-links', 5, (f) => f.internalLinks >= 3, 'Link to at least three other pages on the site from the page’s content.'],
    ['depth', 10, (f) => f.words >= 300, 'Pages under about 300 words give search engines little to rank; expand it or merge it with a related page.']
  ],
  geo: [
    ['identity', 15, (f) => f.identity && f.authored, 'Say who made the page in structured data (author or publisher, a Person or Organization), so AI answers can credit it.'],
    ['dated', 10, (f) => f.dated || f.time, 'Show when the page was published or updated (datePublished, dateModified or a <time> element); generative engines prefer dated sources.'],
    ['profiles', 10, (f) => f.sameAs, 'List the creator’s profiles in sameAs, so engines connect the page to the same person elsewhere.'],
    ['sections', 10, (f) => f.h2 >= 3, 'Break the page into at least three H2 sections; engines quote self-contained sections.'],
    ['quotable', 10, (f) => f.lists > 0, 'Put key facts in a list or table; they are the easiest parts to quote accurately.'],
    ['sources', 10, (f) => f.externalLinks > 0, 'Link to sources for claims; cited pages are cited more.'],
    ['summary', 10, (f) => f.firstParagraphWords >= 25, 'Open with a summary paragraph of at least 25 words that answers what the page is about.'],
    ['markdown', 10, (f) => f.markdown, 'Offer a Markdown copy (rel="alternate" type="text/markdown") and list it in llms.txt, which AI crawlers read directly.'],
    ['substance', 15, (f) => f.words >= 500, 'Generative engines draw on pages with enough substance; under about 500 words there is little to cite.']
  ],
  aeo: [
    ['questions', 20, (f) => f.questions > 0, 'Phrase at least one heading as the question a visitor would ask.'],
    ['short-answers', 20, (f) => f.answered > 0, 'Follow a question heading with a direct answer of 15 to 60 words, the length answer boxes and voice assistants read out.'],
    ['qa-markup', 15, (f) => has(f, 'FAQPage', 'QAPage', 'HowTo'), 'Mark question-and-answer content with FAQPage, QAPage or HowTo structured data.'],
    ['steps', 10, (f) => f.orderedLists > 0 || f.lists > 1, 'Use a numbered list for steps and bulleted lists for options; answer engines lift lists whole.'],
    ['breadcrumbs', 10, (f) => has(f, 'BreadcrumbList'), 'Add BreadcrumbList structured data so answers can show where the page sits.'],
    ['snippet', 10, (f) => f.description.length >= 50 && f.description.length <= 160, 'A description of 50 to 160 characters doubles as the one-sentence answer.'],
    ['outline', 15, (f) => f.h2 >= 2, 'Use at least two descriptive H2 headings so each answer has its own section.']
  ]
};

/** {seo, geo, aeo} as {score 0 to 100, failed: [check ids]} for one page's HTML; tips are in TIPS. */
export function scorePage(html, route) {
  const facts = pageFacts(html, route);
  return Object.fromEntries(Object.entries(CHECKS).map(([kind, checks]) => {
    const total = checks.reduce((sum, [, weight]) => sum + weight, 0);
    const failed = checks.filter(([, , passes]) => !passes(facts));
    const lost = failed.reduce((sum, [, weight]) => sum + weight, 0);
    return [kind, {score: Math.round(((total - lost) / total) * 100), failed: failed.map(([id]) => id)}];
  }));
}

/** The averages and the spread the console charts. */
export function scoreSummary(pages) {
  const scored = pages.filter((page) => page.scores);
  const buckets = [['90–100', 90, 100], ['70–89', 70, 89], ['50–69', 50, 69], ['0–49', 0, 49]];
  return Object.fromEntries(Object.keys(CHECKS).map((kind) => {
    const values = scored.map((page) => page.scores[kind].score);
    const tally = new Map();
    for (const page of scored) for (const id of page.scores[kind].failed) tally.set(id, (tally.get(id) ?? 0) + 1);
    const tips = Object.fromEntries(CHECKS[kind].map(([id, , , tip]) => [id, tip]));
    return [kind, {
      average: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null,
      buckets: buckets.map(([label, low, high]) => ({label, count: values.filter((value) => value >= low && value <= high).length})),
      common: [...tally].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, pages]) => ({id, pages, tip: tips[id]})),
      tips,
      weights: Object.fromEntries(CHECKS[kind].map(([id, weight]) => [id, weight]))
    }];
  }));
}
