#!/usr/bin/env node

const ORIGIN = "https://akasammythepuppy.mellozone.site";
const CANONICAL_PATHS = ["/", "/about/", "/work/", "/community/", "/schedule/", "/live/", "/connect/"];
const CANONICAL_SITEMAP = `${ORIGIN}/sitemap.xml`;
const INDEXNOW_KEY = "94ef0777735348ce92c756eed9e46e92";

function fail(message) {
  throw new Error(`[search-discovery] ${message}`);
}

async function get(url) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: {
      Accept: "text/html,application/xml,text/plain;q=0.9,*/*;q=0.8",
      "User-Agent": "MelloZone-Creator-Search-Audit/1.0",
    },
    signal: AbortSignal.timeout(20_000),
  });
  return { response, body: await response.text() };
}

function canonicalFromHtml(html) {
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
  for (const tag of links) {
    if (!/\brel=["'][^"']*\bcanonical\b[^"']*["']/i.test(tag)) continue;
    const href = tag.match(/\bhref=["']([^"']+)["']/i)?.[1];
    if (href) return href;
  }
  return null;
}

function robotsMetaFromHtml(html) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]);
  for (const tag of metas) {
    if (!/\bname=["']robots["']/i.test(tag)) continue;
    return tag.match(/\bcontent=["']([^"']+)["']/i)?.[1] ?? "";
  }
  return "";
}

function parseRobotsGroups(text) {
  const groups = [];
  let agents = [];
  let directives = [];
  let hasDirective = false;
  const flush = () => {
    if (agents.length) groups.push({ agents, directives });
    agents = [];
    directives = [];
    hasDirective = false;
  };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const match = line.match(/^([^:]+):\s*(.*)$/);
    if (!match) continue;
    const key = match[1].trim().toLowerCase();
    const value = match[2].trim();
    if (key === "user-agent") {
      if (hasDirective) flush();
      agents.push(value.toLowerCase());
    } else if (agents.length) {
      directives.push({ key, value });
      hasDirective = true;
    }
  }
  flush();
  return groups;
}

function groupBlocksRoot(group) {
  return group.directives.some(
    ({ key, value }) => key === "disallow" && value.replace(/\s+/g, "") === "/",
  );
}

const robots = await get(`${ORIGIN}/robots.txt`);
if (robots.response.status !== 200) fail(`robots.txt returned HTTP ${robots.response.status}`);
const sitemapLines = [...robots.body.matchAll(/^Sitemap:\s*(\S+)$/gmi)].map((match) => match[1]);
if (!sitemapLines.includes(CANONICAL_SITEMAP)) {
  fail(`live robots.txt does not advertise ${CANONICAL_SITEMAP}`);
}
if (/^Content-Signal:\s*[^\r\n]*\bsearch\s*=\s*no\b/gmi.test(robots.body)) {
  fail("Cloudflare Content-Signal disables search use");
}
const groups = parseRobotsGroups(robots.body);
function assertCrawlerRootAllowed(agent) {
  const exactGroups = groups.filter((group) => group.agents.includes(agent));
  const applicableGroups = exactGroups.length
    ? exactGroups
    : groups.filter((group) => group.agents.includes("*"));
  if (applicableGroups.some(groupBlocksRoot)) {
    fail(`live robots.txt blocks ${agent} from the site root`);
  }
}
assertCrawlerRootAllowed("googlebot");
assertCrawlerRootAllowed("bingbot");

const sitemap = await get(CANONICAL_SITEMAP);
if (sitemap.response.status !== 200) fail(`sitemap.xml returned HTTP ${sitemap.response.status}`);
if (!/<urlset\b/i.test(sitemap.body)) fail("sitemap.xml is not a URL set");
const sitemapUrls = [...sitemap.body.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((match) => match[1]);
const expectedUrls = CANONICAL_PATHS.map((path) => new URL(path, ORIGIN).href);
if (new Set(sitemapUrls).size !== sitemapUrls.length) fail("sitemap.xml contains duplicate <loc> values");
if (sitemapUrls.some((url) => /(?:\.html|\.md)(?:$|[?#])/i.test(url))) fail("sitemap.xml contains a legacy or Markdown URL");
if (sitemapUrls.length !== expectedUrls.length || expectedUrls.some((url) => !sitemapUrls.includes(url))) {
  fail(`sitemap.xml canonical inventory mismatch: expected ${JSON.stringify(expectedUrls)}, got ${JSON.stringify(sitemapUrls)}`);
}

for (const url of expectedUrls) {
  const { response, body } = await get(url);
  if (response.status !== 200) fail(`${url} returned HTTP ${response.status}`);
  if ((response.headers.get("cf-mitigated") || "").toLowerCase().includes("challenge")) {
    fail(`${url} returned a Cloudflare challenge`);
  }
  const xRobots = response.headers.get("x-robots-tag") || "";
  if (/\bnoindex\b/i.test(xRobots)) fail(`${url} sends X-Robots-Tag: ${xRobots}`);
  const canonical = canonicalFromHtml(body);
  if (canonical !== url) fail(`${url} canonical mismatch: ${canonical || "missing"}`);
  const robotsMeta = robotsMetaFromHtml(body);
  if (/\bnoindex\b/i.test(robotsMeta)) fail(`${url} contains noindex in meta robots`);
  if ((body.match(/<h1\b/gi) ?? []).length !== 1) fail(`${url} does not expose exactly one H1 in source HTML`);
}

const ownership = await get(`${ORIGIN}/${INDEXNOW_KEY}.txt`);
if (ownership.response.status !== 200) fail(`IndexNow ownership file returned HTTP ${ownership.response.status}`);
if (ownership.body.trim() !== INDEXNOW_KEY) fail("IndexNow ownership file contents do not match the configured key");

console.log(
  `[search-discovery] PASS: Cloudflare-managed robots permits Googlebot and Bingbot search crawling, ${expectedUrls.length} canonical URLs are present in the live sitemap and source HTML, and IndexNow ownership is valid.`,
);
