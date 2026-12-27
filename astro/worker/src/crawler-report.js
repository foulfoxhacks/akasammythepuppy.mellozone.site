// Shared crawler policy and D1 report, consumed independently by the admin and creator Workers.
// This module must stay free of imports into the creator Worker entry point, its runtime jobs,
// and its generated CSP manifest. Both Workers use the same labels, cadence and issue definitions.

export const AUDIT_JOB = {everyMinutes: 10, pagesPerRun: 2, passEveryHours: 24, retentionDays: 90, slowMs: 2000, heavyBytes: 1_500_000, thinWords: 120};

const CHROME = 'Chrome/131.0.0.0';
// purpose: search (search engines), ai-search (AI answers that cite and link), ai-training (model
// training, which robots.txt reserves against), social (link previews), seo (audit tools).
// render: the user agent the audit fetches pages with; null for crawlers only counted.
export const BOTS = [
  {id: 'googlebot', label: 'Googlebot', purpose: 'search', token: 'Googlebot', list: 'google', match: /Googlebot|Google-InspectionTool|GoogleOther|Storebot-Google|AdsBot-Google|Mediapartners-Google|APIs-Google|FeedFetcher-Google|Google-Read-Aloud/i,
    render: `Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) ${CHROME} Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)`},
  {id: 'google-extended', label: 'Google-Extended (Gemini training)', purpose: 'ai-training', token: 'Google-Extended', list: 'google', match: /Google-Extended/i, render: null},
  {id: 'bingbot', label: 'Bingbot', purpose: 'search', token: 'Bingbot', list: 'bing', match: /bingbot|BingPreview|msnbot|adidxbot/i,
    render: `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) ${CHROME} Safari/537.36`},
  {id: 'applebot', label: 'Applebot', purpose: 'search', token: 'Applebot', list: 'apple', match: /Applebot(?!-Extended)/i,
    render: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)'},
  {id: 'duckduckbot', label: 'DuckDuckBot', purpose: 'search', token: 'DuckDuckBot', list: 'duckduckgo', match: /DuckDuckBot|DuckAssistBot/i, render: null},
  {id: 'yandex', label: 'YandexBot', purpose: 'search', token: 'YandexBot', list: null, match: /YandexBot|YandexImages/i, render: null},
  {id: 'baidu', label: 'Baiduspider', purpose: 'search', token: 'Baiduspider', list: null, match: /Baiduspider/i, render: null},
  {id: 'petalbot', label: 'PetalBot', purpose: 'search', token: 'PetalBot', list: null, match: /PetalBot/i, render: null},
  {id: 'oai-searchbot', label: 'OAI-SearchBot (ChatGPT search)', purpose: 'ai-search', token: 'OAI-SearchBot', list: 'openai', match: /OAI-SearchBot/i,
    render: `Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot`},
  {id: 'chatgpt-user', label: 'ChatGPT-User', purpose: 'ai-search', token: 'ChatGPT-User', list: 'openai', match: /ChatGPT-User/i, render: null},
  {id: 'claude-searchbot', label: 'Claude-SearchBot', purpose: 'ai-search', token: 'Claude-SearchBot', list: null, match: /Claude-SearchBot|Claude-User/i,
    render: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)'},
  {id: 'perplexitybot', label: 'PerplexityBot', purpose: 'ai-search', token: 'PerplexityBot', list: 'perplexity', match: /PerplexityBot|Perplexity-User/i,
    render: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)'},
  {id: 'gptbot', label: 'GPTBot (OpenAI training)', purpose: 'ai-training', token: 'GPTBot', list: 'openai', match: /GPTBot/i,
    render: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)'},
  {id: 'claudebot', label: 'ClaudeBot (Anthropic training)', purpose: 'ai-training', token: 'ClaudeBot', list: null, match: /ClaudeBot|anthropic-ai|Claude-Web/i,
    render: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)'},
  {id: 'ccbot', label: 'CCBot (Common Crawl)', purpose: 'ai-training', token: 'CCBot', list: null, match: /CCBot/i, render: null},
  {id: 'bytespider', label: 'Bytespider', purpose: 'ai-training', token: 'Bytespider', list: null, match: /Bytespider/i, render: null},
  {id: 'amazonbot', label: 'Amazonbot', purpose: 'ai-training', token: 'Amazonbot', list: null, match: /Amazonbot/i, render: null},
  {id: 'meta-agent', label: 'Meta AI crawler', purpose: 'ai-training', token: 'meta-externalagent', list: null, match: /meta-externalagent/i, render: null},
  {id: 'facebook', label: 'Facebook / Meta previews', purpose: 'social', token: 'facebookexternalhit', list: null, match: /facebookexternalhit|facebookcatalog|meta-externalfetcher|Facebot/i,
    render: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'},
  {id: 'twitterbot', label: 'X (Twitter) previews', purpose: 'social', token: 'Twitterbot', list: null, match: /Twitterbot/i, render: 'Twitterbot/1.0'},
  {id: 'discordbot', label: 'Discord previews', purpose: 'social', token: 'Discordbot', list: null, match: /Discordbot/i, render: 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)'},
  {id: 'telegrambot', label: 'Telegram previews', purpose: 'social', token: 'TelegramBot', list: null, match: /TelegramBot/i, render: null},
  {id: 'slackbot', label: 'Slack previews', purpose: 'social', token: 'Slackbot', list: null, match: /Slackbot/i, render: null},
  {id: 'linkedinbot', label: 'LinkedIn previews', purpose: 'social', token: 'LinkedInBot', list: null, match: /LinkedInBot/i, render: null},
  {id: 'bluesky', label: 'Bluesky previews', purpose: 'social', token: 'Bluesky', list: null, match: /Bluesky Cardyb|cardyb/i, render: null},
  {id: 'ahrefs', label: 'AhrefsBot', purpose: 'seo', token: 'AhrefsBot', list: null, match: /AhrefsBot|AhrefsSiteAudit/i, render: null},
  {id: 'semrush', label: 'SemrushBot', purpose: 'seo', token: 'SemrushBot', list: null, match: /SemrushBot|SiteAuditBot/i, render: null},
  {id: 'mj12', label: 'MJ12bot', purpose: 'seo', token: 'MJ12bot', list: null, match: /MJ12bot/i, render: null},
  {id: 'dotbot', label: 'DotBot', purpose: 'seo', token: 'DotBot', list: null, match: /DotBot/i, render: null}
];
export const BROWSER = {id: 'browser', label: 'Browser (for comparison)', render: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ${CHROME} Safari/537.36`};
export const PURPOSES = {search: 'Search engines', 'ai-search': 'AI search and answers', 'ai-training': 'AI training (reserved by robots.txt)', social: 'Link previews', seo: 'SEO tools'};


export const ISSUES = {
  'robots-blocked': {level: 'error', text: 'robots.txt blocks this crawler from the page'},
  'robots-reserved': {level: 'info', text: 'robots.txt blocks this training crawler, as intended'},
  status: {level: 'error', text: 'the page doesn’t answer 200'},
  noindex: {level: 'error', text: 'a sitemap page is marked noindex'},
  'canonical-mismatch': {level: 'error', text: 'the canonical points somewhere else'},
  'no-canonical': {level: 'warn', text: 'no canonical link'},
  'no-title': {level: 'error', text: 'no title'},
  'no-description': {level: 'warn', text: 'no meta description'},
  h1: {level: 'warn', text: 'not exactly one h1'},
  thin: {level: 'warn', text: 'very little text without JavaScript'},
  'no-lang': {level: 'warn', text: 'no lang on <html>'},
  'images-without-alt': {level: 'warn', text: 'images without alt text'},
  'no-preview': {level: 'warn', text: 'no og:title or og:image for link previews'},
  differs: {level: 'error', text: 'served differently from a browser (status, title, canonical or robots)'},
  slow: {level: 'warn', text: 'slow to answer'},
  heavy: {level: 'warn', text: 'very large HTML'}
};


export const missingTable = (error) => /no such table/i.test(String(error?.message ?? error));

// ---------------------------------------------------------------------------- console backend

/** The console's "Check every page again": the next run starts a new pass. */
export async function restartCrawlerPass(db) {
  const result = await db.prepare('UPDATE crawler_state SET cursor = 0, pass_completed_at = NULL WHERE id = 1').run();
  return result.meta?.changes ?? 0;
}

/** The console report: visits (last `days`), the latest audit, and the reference lists. */
export async function openCrawlers(env, now = Date.now(), days = 30) {
  const db = env.SITE_DB;
  if (!db) return [{error: 'unbound', text: 'The site database isn’t bound.'}, 503];
  const since = new Date(now - days * 86400000).toISOString().slice(0, 10);
  try {
    const [visits, daily, topPaths, errors, state, pages, issues] = await Promise.all([
      db.prepare(`SELECT bot, verified, SUM(hits) AS hits, SUM(noindex_hits) AS noindex, MAX(last_at) AS last_at,
          SUM(CASE WHEN status >= 400 THEN hits ELSE 0 END) AS failed, COUNT(DISTINCT path) AS paths
        FROM crawler_visits WHERE day >= ? GROUP BY bot, verified`).bind(since).all(),
      db.prepare('SELECT day, bot, SUM(hits) AS hits FROM crawler_visits WHERE day >= ? AND verified != \'no\' GROUP BY day, bot ORDER BY day').bind(since).all(),
      db.prepare(`SELECT bot, path, SUM(hits) AS hits, MAX(status) AS status FROM crawler_visits WHERE day >= ? AND verified != 'no' GROUP BY bot, path ORDER BY hits DESC LIMIT 60`).bind(since).all(),
      db.prepare(`SELECT bot, path, status, SUM(hits) AS hits, MAX(last_at) AS last_at FROM crawler_visits WHERE day >= ? AND status >= 400 AND verified != 'no' GROUP BY bot, path, status ORDER BY hits DESC LIMIT 40`).bind(since).all(),
      db.prepare('SELECT cursor, pages, pass_started_at, pass_completed_at, polled_at FROM crawler_state WHERE id = 1').first(),
      db.prepare('SELECT bot, COUNT(*) AS pages, MAX(checked_at) AS checked_at, SUM(same_as_browser = 0) AS differs, SUM(robots_allowed = 0) AS blocked, SUM(noindex) AS noindex, SUM(status != 200) AS not_ok, AVG(ms) AS ms FROM crawler_pages GROUP BY bot').all(),
      db.prepare(`SELECT path, bot, status, title, canonical, words, ms, issues FROM crawler_pages WHERE issues != '[]' ORDER BY path, bot LIMIT 600`).all()
    ]);
    return [{
      days, since,
      bots: BOTS.map(({id, label, purpose, list, render}) => ({id, label, purpose, verifiable: Boolean(list), rendered: Boolean(render)})),
      purposes: PURPOSES,
      issueTypes: ISSUES,
      visits: visits.results ?? [], daily: daily.results ?? [], topPaths: topPaths.results ?? [], errors: errors.results ?? [],
      audit: {state: state ?? null, perBot: pages.results ?? [], issues: (issues.results ?? []).map((row) => ({...row, issues: JSON.parse(row.issues || '[]')}))}
    }, 200];
  } catch (error) {
    if (missingTable(error)) return [{error: 'migration', text: 'The crawler report’s tables aren’t there yet (migration 0015_crawler_report.sql).'}, 503];
    throw error;
  }
}
