// The built console Worker (dist/server), run in Miniflare with real D1 and KV and the site's schema,
// requested the way the creator site's Worker forwards to it: with the verified identity in
// x-admin-identity. Checks the middleware chain end to end: refusals, CSRF, permissions, audit,
// headers and the script policy, and each page and endpoint. The site Worker behind the SITE binding
// is a stand-in (site, below) that answers the backend's paths from fixed data and records each call,
// so the tests can check what the console asked for. Run `npm run build` first.

import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { encodeIdentity } from '../src/lib/identity.js';
import { enqueueEvent, jobFailure } from '../../astro/worker/src/automation-events.js';
import { jpeg, png, svg, webp } from '../../astro/tools/lib/media-fixtures.mjs';
import { checkTheme as checkSiteTheme, cleanOverrides as cleanThemeOverrides } from '../../astro/worker/src/theme-studio.js';
const themeManifest = JSON.parse(await fs.readFile(new URL('../../astro/src/data/theme-manifest.json', import.meta.url), 'utf8'));

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions } = createRequire(require.resolve('wrangler'))('miniflare');
const SITE = 'https://akasammythepuppy.me';
const config = JSON.parse(await fs.readFile(path.join(root, 'dist/server/wrangler.json'), 'utf8'));
const schema = await fs.readFile(path.join(root, '../astro/tools/site-db.sql'), 'utf8');
const entry = path.join(root, 'dist/server/entry.mjs');
const serverModules = (await fs.readdir(path.join(root, 'dist/server'), { recursive: true }))
  .filter((file) => file.endsWith('.mjs'))
  .map((file) => path.join(root, 'dist/server', file));

const { Response: WorkerResponse } = createRequire(require.resolve('wrangler'))('miniflare');
async function assets(request) {
  const { pathname } = new URL(request.url);
  const file = path.join(root, 'dist/client', ...pathname.split('/').filter(Boolean));
  if (!file.startsWith(path.join(root, 'dist/client'))) return new WorkerResponse('not found', { status: 404 });
  try {
    const body = await fs.readFile(file);
    const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
    return new WorkerResponse(body, { headers: { 'content-type': type } });
  } catch {
    return new WorkerResponse('not found', { status: 404 });
  }
}

// The site Worker's backend (astro/worker/src/admin-connections.js, backendRequest), as the console
// sees it through the SITE binding.
const GB = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
const fixtures = () => ({
  entries: [
    { id: GB[0], date: '2026-11-11T15:00:00Z', name: 'Fennec', message: 'Hi Sammy, love the streams!', status: 'pending' },
    { id: GB[1], date: '2026-11-10T15:00:00Z', name: 'Pup <b>bold</b>', message: `<script>alert(1)</script><img src=x onerror=alert(2)>"'`, status: 'pending' },
    { id: GB[2], date: '2026-11-01T15:00:00Z', name: 'Wolf', message: 'Already up', status: 'approved' }
  ],
  report: {
    generatedAt: '2026-11-12T09:00:00Z', build: 'abc1234', limits: { title: 60, descriptionMin: 70, descriptionMax: 160 }, sitemap: [],
    pages: [
      { path: '/', listed: true, title: 'Sammy The Femboy Puppy', description: 'd'.repeat(120), robots: 'index, follow', issues: [] },
      { path: '/about/', listed: true, title: 'About', description: 'Too short', robots: 'index, follow', issues: ['Description is 9 characters'],
        structured: { errors: 1, warnings: 0, nodes: [{ type: 'Person', id: 'https://akasammythepuppy.me/#sammy', status: 'fail', problems: ['No name <b>here</b>'], warnings: [] }] } },
      { path: '/es/', listed: false, title: 'Inicio', description: 'e'.repeat(100), robots: 'index, follow', issues: [] },
      { path: '/blog/back-to-streaming/', listed: true, title: 'A post', description: 'd'.repeat(100), robots: 'index, follow', issues: [],
        structured: { errors: 0, warnings: 1, nodes: [{ type: 'BlogPosting', id: null, status: 'warn', problems: [], warnings: ['No dateModified'] }, { type: 'BreadcrumbList', id: null, status: 'pass', problems: [], warnings: [] }] } },
      { path: '/forgotten/', listed: false, title: 'Forgotten page', description: 'f'.repeat(100), robots: 'index, follow', issues: [] }
    ],
    sitemapEntries: [
      { path: '/', lastmod: '2026-11-10', images: 2, built: true, robots: 'index, follow' },
      { path: '/about/', lastmod: '2026-11-11', images: 0, built: true, robots: 'index, follow' },
      { path: '/blog/back-to-streaming/', lastmod: '2026-11-10', images: 0, built: true, robots: 'index, follow' },
      { path: '/old-page/', lastmod: null, images: 0, built: false, robots: null }
    ],
    shareImages: [
      { src: '/assets/images/social/card-v9-blog.jpg', width: 1200, height: 630, bytes: 90000 },
      { src: '/assets/images/sammy-hero-1280.webp', width: 1280, height: 720, bytes: 120000 },
      { src: '/assets/images/square.png', width: 512, height: 512, bytes: 40000 }
    ],
    content: {
      blog: [{ file: 'astro/src/content/blog/2026-11-04-back-to-streaming.md', route: '/blog/back-to-streaming/', live: true, title: 'A post <b>bold</b>', searchTitle: '', summary: 'A summary.', description: '', date: '2026-11-04', updated: '2026-11-10', draft: false, keywords: ['streaming', 'furry', 'VRChat'], words: 400, notes: [] }],
      changelog: [
        { file: 'astro/src/content/changelog/2026-11-09-an-entry.md', route: '/changelog/an-entry/', live: true, title: 'An entry', category: 'fix', searchTitle: 'x'.repeat(61), summary: 'S.', description: 'D.', date: '2026-11-09', updated: null, draft: false, keywords: ['admin'], words: 120, notes: ['Search title is 61 characters'] },
        { file: 'astro/src/content/changelog/2026-11-12-unfinished.md', route: '/changelog/unfinished/', live: false, title: 'Unfinished', searchTitle: '', summary: 'S.', description: '', date: '2026-11-12', updated: null, draft: true, keywords: ['a', 'b', 'c'], words: 10, notes: [] }
      ]
    }
  }
});
const REPORT = ['9999998233000:aaaaaaaa-1111-4111-8111-111111111111', '9999998234000:bbbbbbbb-2222-4222-8222-222222222222', '9999998235000:cccccccc-3333-4333-8333-333333333333'];
const reportFixtures = () => [
  { handle: REPORT[0], receivedAt: '2026-11-12T15:00:00Z', topic: 'harassment', place: 'twitch', when: 'last night', link: 'https://example.com/<clip>', details: 'They kept <script>alert(1)</script> posting in chat.', email: 'visitor@example.com' },
  { handle: REPORT[1], receivedAt: '2026-11-11T15:00:00Z', topic: 'other', place: 'website', when: '', link: '', details: 'Plain one.', email: '' },
  { handle: REPORT[2], unreadable: true }
];
const platformFixtures = () => [
  { id: 'tiktok', label: 'TikTok', scopes: ['user.info.basic', 'video.list'], why: 'Needs <stats>.', proven: true, confirm: null, authorizeOrigin: 'https://www.tiktok.com', state: 'expired', detail: 'The refresh credential has lapsed. Reconnect.', failure: { at: '2026-11-12T10:00:00Z', step: 'verify', message: 'TikTok said <no>.' } },
  { id: 'twitch', label: 'Twitch', scopes: ['moderator:read:followers'], why: 'Short-lived.', proven: true, confirm: null, authorizeOrigin: 'https://id.twitch.tv', state: 'connected', detail: 'Account akasammythepuppy.', failure: null },
  { id: 'kick', label: 'Kick', scopes: ['user:read'], why: 'Viewers only.', proven: false, confirm: 'Check the authorize URL.', authorizeOrigin: 'javascript:alert(1)', state: 'missing', detail: 'Never connected here.', failure: null }
];
const OPENED = { category: 'added-since-console-build', title: 'I’m Back!', searchTitle: '', summary: 'A short summary.', description: '', date: '2026-11-04', updated: '', slug: 'back-to-streaming', draft: false, keywords: 'streaming\nfurry\nVRChat', body: '## Hi\n\n<script>alert(1)</script>\n' };
const PROJECT = { slug: 'example', name: 'Example project', category: 'Tools', status: 'Released', reviewed: '2026-12-02', summary: 'This fixture is a sample project for the project editor tests.', statusDetail: 'Released and available.' };
// A post's history and two versions of it, as the backend's /content/history and /content/version answer.
const HISTORY = [
  { sha: 'b'.repeat(40), date: '2026-11-10T15:00:00Z', message: 'Edit blog post “I’m Back!” from the admin panel', author: 'Sammy', login: 'foulfoxhacks' },
  { sha: 'a'.repeat(40), date: '2026-11-04T17:00:00Z', message: 'Add <b>the</b> post', author: '<script>alert(1)</script>', login: null },
  { sha: 'not-a-sha', date: '2026-11-01T17:00:00Z', message: 'Odd', author: 'Someone', login: null }
];
const THEN = '---\ntitle: "I’m Back!"\ndate: 2026-11-04\n---\n\n## Hi\n\nThe post itself.\n';
const NOW_TEXT = '---\ntitle: "I’m Back!"\ndate: 2026-11-04\n---\n\n## Hi\n\n<script>alert(1)</script>\nA second line.\n';
let access = { canPublish: true, signedInWith: null, installUrl: 'https://github.com/apps/mello-zone-cms/installations/new' };
let savedFeeds = [];
let reports = reportFixtures();
let platforms = platformFixtures();
let data = fixtures();
let siteDown = false;
let googleConfigured = false;
const V = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const deployFixtures = () => ({ configured: { account: true, token: true, zone: true }, workers: [{ name: 'akasammythepuppy-admin', label: 'Admin console', live: { createdOn: '2026-11-30T10:01:00Z', message: '<script>x</script>', versions: [{ id: V(3), percentage: 100 }] }, deployments: { ok: true }, versions: { ok: true, value: [{ id: V(3), number: 3, createdOn: '2026-11-30T10:00:00Z', source: 'wrangler' }, { id: V(2), number: 2, createdOn: '2026-11-29T10:00:00Z', source: 'wrangler' }] }, builds: { ok: true, value: [{ id: V(7), status: 'stopped', outcome: 'fail', createdOn: '2026-11-30T10:00:00Z', branch: 'main', commit: 'c'.repeat(40), message: 'Break <i>it</i>', source: 'push' }] } }] });
let deploys = deployFixtures();
// The security watch's report (astro/worker/src/security-watch.js), and what Run now answers.
let securityReport = null;
let securityRun = { message: 'The watch is running. Reload in a minute for the new report.' };
// The sign-in step (astro/worker/src/admin-mfa.js), as the backend's /mfa routes report it.
let mfa = { required: false, switchedOff: false, broken: false, totp: null, passkeys: [], backupLeft: 0 };
let mfaStale = false;
// Theme Studio (astro/worker/src/theme-studio.js): the saved colours, and what was committed.
let themeSaved = { dark: {}, light: {}, contrast: {} };
const themeCommits = [];
// Page Studio (astro/worker/src/page-blocks.js): one page on "main", and what was committed.
const { checkPage: checkSitePage } = await import('../../astro/worker/src/page-blocks.js');
const STUDIO_PAGE = `<!DOCTYPE html><html><head><title>T</title></head><body><!--site-header-->
<main id="main-content">
<header><h1>Trust</h1></header>
<section aria-labelledby="one"><h2 id="one">First section</h2><p>Alpha words.</p></section>
<section aria-labelledby="two"><h2 id="two">Second section</h2><p>Beta words.</p></section>
<section aria-labelledby="live" data-live-state="off"><h2 id="live">Live box</h2><p>Hooked.</p></section>
<!--page-next-->
</main><!--site-footer--></body></html>`;
let studioMain = { text: STUDIO_PAGE, sha: 'sha-1' };
const pageCommits = [];
// How /notify/clear answers: false makes it fail, as when the site Worker can't be asked.
let notifyClears = true;
const noticeFixtures = () => [
  { id: 'job-indexnow', tone: 'bad', title: 'Sending <b>pages</b> failed', detail: 'IndexNow answered HTTP 403', href: '/admin/system', at: '2026-12-01T11:00:00Z' },
  { id: 'evil', tone: 'warn', title: 'Odd link', detail: '', href: 'javascript:alert(1)' },
  { id: 'guestbook', tone: 'info', title: '2 guestbook messages waiting', detail: 'Approve or delete them.', href: '/admin/guestbook' }
];
let notices = noticeFixtures();
const calls = [];
// What the built site answers at a path, for the Redirects page's checks (GET /structure/probe).
const BUILT = new Map([['/new-page/', { status: 200 }], ['/other-page/', { status: 200 }], ['/built-page/', { status: 200 }], ['/about/', { status: 200 }], ['/moved-on/', { status: 308, location: '/elsewhere/' }]]);
const probed = [];
const flushed = [];
let hookMade = false;
const platformsOff = new Set();
const integrationRuns = { kick: { at: '2026-12-10T09:00:00.000Z', ok: false, checks: [{ id: 'credentials', status: 'pass', ms: 1, detail: 'The client ID and secret are set on the Worker.' }, { id: 'grant', status: 'fail', ms: 2, detail: 'There is no grant: connect the account.' }] } };
// What a monitored address answers when the console checks it (the Worker's outbound fetches).
let probeStatus = 200;
const probe = async (request) => new WorkerResponse(probeStatus === 200 ? '<h1>Sammy</h1>' : 'down', { status: probeStatus, headers: { 'content-type': 'text/html' } });
const answer = (body, status = 200) => new WorkerResponse(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
async function site(request) {
  const url = new URL(request.url);
  const body = request.method === 'POST' ? await request.json() : null;
  calls.push({ method: request.method, host: url.hostname, path: url.pathname, search: url.search, cookie: request.headers.get('cookie'), body });
  if (siteDown) return new WorkerResponse('down', { status: 500 });
  if (!/admin_session=/.test(request.headers.get('cookie') ?? '')) return answer({ error: 'signed_out' }, 401);
  const pending = data.entries.filter((entry) => entry.status === 'pending').length;
  const route = `${request.method} ${url.pathname}`;
  if (route === 'GET /autopost') return answer({
    current: '2026-12-28', nextWeek: '2027-01-04', statsAt: null,
    settings: { paused: false, pausedByWorker: false, platformsOff: ['x'], slots: ['09:00', '12:00', '15:00', '18:00', '21:00'], options: { postsPerDay: 5, daysOff: [], lateLimitHours: 3, maxPerRun: 2, defaultPlatforms: ['bluesky'] } },
    ready: { bluesky: true, x: false, tiktok: true, discord: true, telegram: true },
    weeks: [{ week: '2027-01-04', status: 'draft', sha: 'week-sha', problems: [], posts: [{ id: 'mon-0104-night', at: '2027-01-04T21:00', text: 'goodnight pack', tags: ['furry'], platforms: ['bluesky', 'discord'], log: {}, past: false }] }]
  });
  if (route === 'GET /restricted') return answer({
    config: { open: true, clientId: '1586350974426153092', guildId: '1483048984745345099', roles: [{ id: '1483057034969485437', label: 'Age verified' }], sessionHours: 12, log: true, links: [{ label: 'Murrtube', url: 'https://murrtube.net/pupsammyafterdark' }] },
    redirectUri: 'https://akasammythepuppy.me/restricted/callback', scopes: 'identify guilds.members.read',
    reasons: { passed: 'Let in', 'no-role': 'Missing an allowed role' },
    ready: { clientSecret: true, logWebhook: true, passKey: true, passKeySource: 'derived from ADMIN_SESSION_KEY' },
    stats: [{ day: '2027-01-05', attempts: 3, results: { passed: 2, 'no-role': 1 }, members: 2 }], feed: 4
  });
  if (route === 'POST /restricted/change') {
    if (body.action === 'save' && !body.config.roles.length) return answer({ error: 'invalid', text: 'Allow at least one role.', errors: ['Allow at least one role.'] }, 400);
    return answer({ ok: true, text: body.action === 'test-log' ? 'The test message went to the verification log.' : 'Saved.' });
  }
  if (route === 'GET /feeder') return answer({
    config: { version: 1, run: { paused: true, maxPerRun: 3, maxAgeHours: 72, dedupeDays: 30 },
      sources: [{ id: 'vrc', label: 'VRChat blog', type: 'rss', url: 'https://hello.vrchat.com/blog/rss.xml', nsfw: 'never', enabled: true, filters: {} }],
      destinations: [{ id: 'fu', label: 'Furry Underground', type: 'discord', target: '••••_abc', audience: 'adult', enabled: true, template: '{title}', filters: {}, schedule: { times: ['21:00'], everyMinutes: 0, maxPerDay: 5, perSlot: 1, days: [], quietStart: '', quietEnd: '', ownShare: 30 } }],
      routes: [{ id: 'r1', label: 'News', enabled: true, sources: ['vrc'], destinations: ['fu'] }] },
    posts: [], log: [], presets: [{ label: 'Discord blog', type: 'rss', url: 'https://discord.com/blog/rss.xml' }],
    types: { sources: { own: 'Sammy’s own posts', e621: 'e621', rss: 'RSS or Atom feed' }, destinations: { discord: 'Discord webhook', telegram: 'Telegram chat', reddit: 'Subreddit (Reddit app)', webhook: 'Webhook (JSON)', bluesky: 'Bluesky (main account)', x: 'X (main account)' } },
    templates: {}, blocked: ['young', 'cub', 'loli', 'shota', 'lolicon', 'shotacon'], ready: { telegram: false, reddit: true, bluesky: false, x: false, e621Login: false }
  });
  if (route === 'POST /feeder/change') {
    if (body.action === 'save' && !body.config?.destinations) return answer({ error: 'invalid', text: 'Destination 1: choose a type.', errors: ['Destination 1: choose a type.'] }, 400);
    if (body.action === 'dry') return answer({ ok: true, detail: 'Would post 1.', plan: [{ destination: 'Furry Underground', title: 'VRChat 2027.1', url: 'https://hello.vrchat.com/blog/one', source: 'VRChat blog', nsfw: false }], skipped: [], problems: [] });
    return answer({ ok: true, text: body.action === 'post' ? 'Queued: it goes out on the next run, within five minutes.' : 'Saved.' });
  }
  if (route === 'POST /autopost/test') return answer(body.platform === 'telegram' ? { ok: false, text: 'The bot is in the channel but can’t post there: make it an administrator with “Post messages”.' } : body.kind === 'post' ? { ok: true, text: 'The test post went out.', url: 'https://discord.com/channels/7/6/5' } : { ok: true, text: 'Webhook “Sammy autopost” is live.' });
  if (route === 'POST /autopost/change' && body.action === 'import') return body.json.includes('"posts"') ? answer({ ok: true, message: 'Replaced the week.', title: 'Replace' }) : answer({ error: 'invalid', text: 'That isn’t valid JSON. Check it in a JSON validator and try again.' }, 400);
  if (route === 'GET /counts') return answer({ guestbook: pending, reports: 3, notifications: notices.filter((item) => item.tone !== 'info').length });
  if (route === 'GET /notifications') return answer({ items: notices });
  if (route === 'GET /overview') {
    return answer({
      guestbook: { ok: true, value: { pending, approved: data.entries.length - pending } }, reports: { ok: true, value: 3 }, boops: { ok: false },
      live: { ok: true, value: { twitch: { live: true, polledAt: '2026-11-12T16:00:00Z' } } },
      connections: { github: { label: 'GitHub', state: 'connected' }, twitch: { label: 'Twitch', state: 'expired' }, odd: { label: '<img src=x onerror=alert(1)>', state: 'connected' } },
      version: { id: '0123456789abcdef', timestamp: '2026-11-12T08:00:00Z' }
    });
  }
  if (route === 'GET /report') return answer({ report: data.report });
  if (route === 'GET /google-reporting') return googleConfigured ? answer({
    configured: true,
    searchProperty: 'sc-domain:akasammythepuppy.me',
    analyticsProperty: '',
    snapshot: {
      fetchedAt: '2026-12-07T12:00:00.000Z',
      startDate: '2026-09-06', endDate: '2026-12-04', rangeDays: 90, errors: {},
      search: {
        totals: {clicks: 4, impressions: 20, ctr: 0.2, position: 5},
        daily: [], queries: [], pages: [],
        countries: [{key: 'USA', clicks: 2, impressions: 10, ctr: 0.2, position: 5}],
        devices: [{key: 'MOBILE', clicks: 2, impressions: 10, ctr: 0.2, position: 5}],
        webMultimodal: {available: true, totals: {clicks: 1, impressions: 4, ctr: 0.25, position: 3}, daily: [], pages: [], countries: [], devices: []},
        brandedClassification: {available: true, rows: [{key: 'BRANDED', classification: 'BRANDED', clicks: 1, impressions: 4, ctr: 0.25, position: 3}], daily: []}
      },
      analytics: null
    }
  }) : answer({configured: false, searchProperty: '', analyticsProperty: '', snapshot: null});
  if (route === 'GET /google-reporting/generative-ai') {
    if (googleConfigured) return answer({
      configured: true, property: 'sc-domain:akasammythepuppy.me',
      dimensions: {pages: null, dates: null, countries: null, devices: null}, history: []
    });
    return answer({configured: false, property: null, dimensions: {pages: null, dates: null, countries: null, devices: null}, history: []});
  }
  if (route === 'GET /records/open' && url.searchParams.get('kind') === 'projects') return answer({ data: [PROJECT], sha: 'sha-current', path: 'astro/src/data/projects.json', projects: [], history: [] });
  if (route === 'POST /records/save' && body.kind === 'projects') {
    if (body.sha !== 'sha-current') return answer({ error: 'conflict', text: 'The project changed. Reload the page.' }, 409);
    return answer({ ok: true, id: PROJECT.slug, title: PROJECT.name, message: 'Saved the project.' });
  }
  if (route === 'GET /guestbook') return answer({ entries: data.entries });
  if (route === 'POST /guestbook/approve' || route === 'POST /guestbook/delete') {
    const index = data.entries.findIndex((entry) => entry.id === body.id);
    if (index === -1) return answer({ ok: false });
    if (url.pathname.endsWith('approve')) data.entries[index].status = 'approved';
    else data.entries.splice(index, 1);
    return answer({ ok: true });
  }
  if (route === 'POST /indexnow') return answer({ ok: true, text: `Sent 2 pages changed in the last ${body.days} days to IndexNow, which answered HTTP 200.` });
  if (route === 'GET /backup/counts') return answer({ guestbook: data.entries.length, reports: 3 });
  if (route === 'GET /reports') return answer({ reports, topics: { harassment: 'Harassment or hate', other: 'Something else' }, places: { twitch: 'Twitch', website: 'This website' } });
  if (route === 'POST /reports/delete') {
    const index = reports.findIndex((report) => report.handle === body.handle);
    if (index !== -1) reports.splice(index, 1);
    return answer({ ok: index !== -1 });
  }
  if (route === 'POST /reports/test') return answer({ ok: true, emailed: false });
  if (route === 'GET /connections') return answer({ platforms });
  if (route === 'GET /keys') return answer({groups: [
    {id:'platform-stats', title:'Platform stats', ready:true, fields:[{value:'synthetic-private-value', ending:'test-secret-ending'}]},
    {id:'discord', title:'Discord sign-in', ready:false, fields:[]}
  ]});
  if (route === 'GET /deploys') return answer(deploys);
  if (route === 'GET /deploys/log') return answer({ build: url.searchParams.get('build'), lines: [{ at: '2026-11-30T10:00:00.000Z', text: 'Installing <b>deps</b>' }], truncated: false });
  if (route === 'POST /deploys/build') return answer({ worker: body.worker, label: 'foulfoxhacks.dev', reason: body.reason, build: { id: '00000008-0000-4000-8000-000000000000' } });
  if (route === 'POST /deploys/rollback') return answer({ worker: body.worker, label: 'Admin console', version: body.version, number: 2, reason: body.reason });
  if (route === 'POST /deploys/purge') return body.everything ? answer({ everything: true, count: 0 }) : answer({ error: 'Only https://akasammythepuppy.me/ addresses can be purged from here.' }, 400);
  if (route === 'GET /content/access') return answer(access);
  if (route === 'GET /content/history') {
    const file = url.searchParams.get('file');
    if (file === 'blog/2026-11-04-back-to-streaming.md') return answer({ collection: 'blog', file, title: 'I’m Back! <b>', exists: true, commits: HISTORY, more: true });
    if (file === 'blog/2026-11-06-removed.md') return answer({ collection: 'blog', file, title: null, exists: false, commits: [], more: false });
    if (file === 'blog/2026-11-05-github-down.md') return answer({ error: 'github', title: 'Can’t read the history', text: 'GitHub answered HTTP 500. <b>Try</b> again in a minute.' }, 502);
    return answer({ error: 'bad_file', title: 'Not found', text: 'That isn’t a post or changelog file.' }, 404);
  }
  if (route === 'GET /content/version') {
    const file = url.searchParams.get('file');
    const sha = url.searchParams.get('sha');
    const version = { sha, date: '2026-11-04T17:00:00Z', message: 'Add <b>the</b> post', author: 'Sammy', login: 'foulfoxhacks' };
    if (file === 'blog/2026-11-04-back-to-streaming.md' && sha === 'a'.repeat(40)) return answer({ collection: 'blog', file, title: 'I’m Back!', version, then: THEN, now: NOW_TEXT });
    if (file === 'blog/2026-11-04-back-to-streaming.md' && sha === 'c'.repeat(40)) return answer({ collection: 'blog', file, title: 'I’m Back!', version, then: NOW_TEXT, now: NOW_TEXT });
    return answer({ error: 'bad_version', title: 'Not found', text: 'That isn’t a version of this file.' }, 404);
  }
  if (route === 'GET /content/entry') {
    if (url.searchParams.get('file') === 'blog/2030-11-20-fall-schedule.md') return answer({ collection: 'blog', file: url.searchParams.get('file'), sha: 'sha-9', entry: { ...OPENED, title: 'Fall schedule', draft: true, publishAt: '2030-11-20T09:00' }, live: null });
    const file = url.searchParams.get('file');
    if (file === 'blog/2026-11-04-back-to-streaming.md') return answer({ collection: 'blog', file, sha: 'sha-1', entry: OPENED, live: '/blog/back-to-streaming/' });
    if (file === 'blog/2026-11-07-with-image.md') return answer({ collection: 'blog', file, sha: 'sha-7', entry: { ...OPENED, slug: 'back-to-streaming', title: 'A post <b>bold</b>', searchTitle: 'A post <b>bold</b>', description: 'x'.repeat(170), image: '/assets/images/square.png', imageAlt: 'A <square>', imageWidth: '512', imageHeight: '512', body: '### Skipped\n\n![](/assets/images/a.png)\n' }, live: '/blog/back-to-streaming/' });
    if (file === 'blog/2026-11-05-github-down.md') return answer({ error: 'github', title: 'Can’t open that file', text: 'GitHub answered HTTP 500. <b>Try</b> again in a minute.' }, 502);
    return answer({ error: 'bad_file', title: 'Not found', text: 'That isn’t a post or changelog file.' }, 404);
  }
  if (route === 'POST /content/save') {
    const fields = body.fields;
    const entry = { ...fields, draft: fields.draft === '1', permission: fields.permission === '1' };
    if (fields.title === 'Broken') return answer({ errors: { keywords: 'Give 3 to 12 keywords, one per line. There are 2.', body: 'Line 3 starts with “# ”, a second main heading.' }, entry }, 400);
    if (fields.title === 'Conflict') return answer({ error: 'conflict', text: 'The file changed on GitHub since you opened it, so nothing was published.', entry }, 409);
    if (fields.title === 'Too soon') return answer({ errors: { publishAt: 'Pick a time in the future, or leave it empty to publish now.' }, entry }, 400);
    const scheduled = fields.publishAt ? '2030-11-20T09:00:00-05:00' : null;
    const draft = fields.draft === '1' || Boolean(scheduled);
    const message = scheduled ? `Scheduled “${fields.title}” for Nov 20, 2030, 9:00 AM New York time. It stays a draft until then.` : draft ? `Saved “${fields.title}” as a draft. It isn’t on the site.` : `Published “${fields.title}”. The site rebuilds in about two minutes.`;
    return answer({ ok: true, file: body.file || `${body.collection}/2026-11-12-new-post.md`, draft, scheduled, title: fields.title, isNew: !body.file, message });
  }
  if (route === 'GET /import/feeds') return answer({ feeds: savedFeeds });
  if (route === 'POST /import/read') {
    if (!String(body.url).startsWith('https://')) return answer({ error: 'Only https feeds can be imported.', feeds: savedFeeds }, 400);
    if (body.remember) savedFeeds = [{ url: body.url, title: 'Elsewhere', addedAt: '2026-11-12T00:00:00Z' }];
    return answer({ feed: { url: body.url, title: 'Elsewhere <i>', format: 'RSS', items: [
      { title: 'Old post', link: 'https://blog.example/old', summary: 'From the old blog.', date: '2026-11-03T18:30:00Z', categories: ['streaming'] },
      { title: 'Bad link', link: 'javascript:alert(1)', summary: '', date: null, categories: [] }
    ] }, feeds: savedFeeds, message: body.remember ? 'Feed saved.' : null, saved: Boolean(body.remember) });
  }
  if (route === 'POST /import/item') return answer({ entry: { title: 'Old post', searchTitle: '', summary: 'From the old blog.', description: '', date: '2026-11-03', updated: '', slug: '', draft: false, keywords: 'streaming', body: 'Body.\n\n---\n\n*Originally published at [blog.example](https://blog.example/old).*\n', source: 'https://blog.example/old' } });
  if (route === 'POST /import/forget') {
    savedFeeds = savedFeeds.filter((item) => item.url !== body.url);
    return answer({ feeds: savedFeeds });
  }
  if (route === 'POST /connections/forget') {
    const platform = platforms.find((item) => item.id === body.platform);
    if (!platform) return answer({ error: 'unknown_platform' }, 404);
    platform.state = 'missing';
    return answer({ ok: true, label: platform.label });
  }
  if (route === 'GET /backup/reports.csv') {
    return new WorkerResponse('handle,receivedAt\r\nr1,2026-11-12\r\n', { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="reports.csv"', 'x-internal': 'leak' } });
  }
  // The social feed (astro/worker/src/social-feed.js): its deployed state, and a platform switched off.
  if (route === 'GET /social') return answer({ polledAt: '2026-12-04', generatedAt: '2026-12-04T10:00:00Z', appConfigured: true, job: null, hidden: [], platformsHidden: [...platformsOff],
    sources: { tiktok: { ok: true, configured: true, shown: true, count: 3 }, instagram: { ok: true, configured: false, shown: false, count: 0 }, bluesky: { ok: true, configured: true, shown: !platformsOff.has('bluesky'), count: 2 }, youtube: { ok: true, configured: true, shown: true, count: 1 } },
    items: [] });
  // Platform integration tests (astro/worker/src/provider-tests.js).
  if (route === 'GET /integrations/checks') return answer({ checks: integrationRuns });
  if (route === 'POST /integrations/test') {
    if (body.provider === 'twitch' && integrationRuns.twitch) return answer({ error: 'It was tested a moment ago. Try again in half a minute.', status: 429 }, 429);
    if (!['bluesky', 'twitch', 'tiktok', 'github'].includes(body.provider)) return answer({ error: 'That integration has no test.', status: 400 }, 400);
    integrationRuns[body.provider] = { at: '2026-12-10T12:00:00.000Z', ok: true, checks: [{ id: 'identity', status: 'pass', ms: 90, detail: 'Signed in as akasammythepuppy.' }, { id: 'scopes', status: 'skip', ms: 0, detail: 'Needs a usable grant.' }] };
    return answer({ provider: body.provider, ok: true, checks: integrationRuns[body.provider].checks, stored: 'Stored.' });
  }
  if (route === 'POST /social/platform') { if (body.shown) platformsOff.delete(body.platform); else platformsOff.add(body.platform); return answer({ ok: true, platform: body.platform, shown: body.shown }); }
  // Notifications and the GitHub hook (astro/worker/src/notify-delivery.js, github-webhook.js).
  // Saving an address needs a recent sign-in there too; this stand-in trusts the console's check.
  if (route === 'POST /notify/flush') { flushed.push(body.ids ?? null); return answer({ counts: body.ids?.length ? { sent: body.ids.length } : {} }); }
  if (route === 'POST /notify/test') return answer({ ok: true, status: 'sent', code: 204 });
  if (route === 'POST /notify/secret') return answer({ ok: true, hint: 'discord.com · webhook …wxyz', signingSecret: body.rotate ? 'whsec-new-0123456789abcdef' : null });
  if (route === 'POST /notify/clear') return notifyClears ? answer({ ok: true }) : new WorkerResponse('down', { status: 500 });
  if (route === 'GET /security') return answer({ report: securityReport });
  if (route === 'GET /mfa') return answer(mfa);
  if (route === 'GET /pages/open') return url.searchParams.get('page') === 'trust' ? answer({ page: { id: 'trust' }, text: studioMain.text, sha: studioMain.sha }) : answer({ error: 'not_found', text: 'That page isn’t one the studio edits.' }, 404);
  if (route === 'POST /pages/save') {
    if (body.sha !== studioMain.sha) return answer({ error: 'conflict', text: 'The page changed on main after this draft was started, so nothing was published.' }, 409);
    const problems = checkSitePage(studioMain.text, body.html);
    if (problems.length) return answer({ error: 'invalid', errors: problems, text: problems[0] }, 400);
    pageCommits.push(body.html);
    studioMain = { text: body.html, sha: `sha-${pageCommits.length + 1}` };
    return answer({ ok: true, commit: 'c0ffee', changes: ['Reordered sections'] });
  }
  if (route === 'GET /theme') return answer({ overrides: themeSaved, manifest: themeManifest, ...checkSiteTheme(themeManifest, themeSaved) });
  if (route === 'POST /theme/save') {
    const overrides = cleanThemeOverrides(body.overrides);
    const checked = checkSiteTheme(themeManifest, overrides);
    if (checked.errors.length) return answer({ error: 'contrast', errors: checked.errors, text: checked.errors[0] }, 400);
    themeSaved = overrides;
    themeCommits.push(overrides);
    return answer({ ok: true, commit: 'abc123', count: Object.values(overrides).reduce((n, tokens) => n + Object.keys(tokens).length, 0) });
  }
  if (route.startsWith('POST /mfa/') && mfaStale) return answer({ error: 'stale_sign_in' }, 403);
  if (route === 'POST /mfa/totp/start') return answer({ secret: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Sammy%20admin%3Afoulfoxhacks?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Sammy%20admin' });
  if (route === 'POST /mfa/totp/confirm') {
    if (body.code !== '123456') return answer({ error: 'That code didn’t match. Check the time on your phone and try the next code.' }, 400);
    mfa = { ...mfa, required: true, totp: { addedAt: '2026-12-26T06:00:00Z' }, backupLeft: 10 };
    return answer({ ok: true, codes: ['abcde-fghij', 'klmno-pqrst', 'uvwxy-z2345', 'aaaaa-bbbbb', 'ccccc-ddddd', 'eeeee-fffff', 'ggggg-hhhhh', 'iiiii-jjjjj', 'kkkkk-lllll', 'mmmmm-nnnnn'] });
  }
  if (route === 'POST /mfa/passkey/options') return answer({ challenge: 'Y2hhbGxlbmdl', rp: { id: 'akasammythepuppy.me', name: 'Sammy admin' }, user: { id: 'dXNlcg', name: 'foulfoxhacks', displayName: 'Sammy' }, pubKeyCredParams: [], excludeCredentials: [] });
  if (route === 'POST /mfa/passkey/add') return body.answer ? answer({ ok: true, name: body.name || 'Passkey', codes: null }) : answer({ error: 'The browser’s answer couldn’t be read.' }, 400);
  if (route === 'POST /mfa/totp/remove') { mfa = { ...mfa, totp: null, required: false }; return answer({ ok: true }); }
  if (route === 'POST /security/run') return securityRun.error ? answer(securityRun, 409) : answer(securityRun);
  if (route === 'GET /github-hook') return answer({ configured: hookMade, createdAt: hookMade ? '2026-12-04T15:00:00Z' : null, suffix: hookMade ? 'beef' : null, url: `${SITE}/api/hooks/github` });
  if (route === 'POST /github-hook/secret') { hookMade = true; return answer({ configured: true, suffix: 'beef', url: `${SITE}/api/hooks/github`, secret: 'gh-secret-0123456789abcdef0123456789abbeef' }); }
  // The inbox's retention (astro/worker/src/forms.js, inboxBackend).
  if (route === 'GET /inbox/retention') return answer({ due: { forms: 2, spam: 1, guestbook: 0, reports: 0 }, reportsBinding: true });
  if (route === 'POST /inbox/purge') return answer({ ok: true, removed: { forms: 2, spam: 1, guestbook: 0, reports: 0 } });
  if (route === 'GET /structure/probe') {
    const target = url.searchParams.get('path');
    probed.push(target);
    const known = BUILT.get(target);
    return answer({ path: target, status: known?.status ?? 404, location: known?.location ?? null });
  }
  // The content workflow and the menu builder (astro/worker/src/admin-connections.js).
  if (route === 'POST /content/preview') {
    if (body.file !== 'changelog/2026-11-12-unfinished.md') return answer({ error: 'published', text: 'This post is on the site already, so it needs no preview link.' }, 400);
    return answer({ ok: true, id: 'f'.repeat(32), url: `${SITE}/preview/draft/${'f'.repeat(32)}.2000000000.${'s'.repeat(43)}`, expiresAt: '2033-05-18T03:33:20.000Z', title: 'Unfinished <b>' });
  }
  if (route === 'POST /content/bulk') return answer({ ok: true, commit: 'd'.repeat(40), changed: body.files.map((file) => ({ file, title: 'Unfinished' })), skipped: [] });
  if (route === 'POST /taxonomy/merge') return answer({ ok: true, commit: 'e'.repeat(40), moved: ['changelog/2026-11-09-an-entry.md'], from: 'Fix', into: 'Improvement' });
  if (route === 'POST /menu/publish') return answer({ ok: true, commit: '9'.repeat(40) });
  if (route === 'GET /analytics') return answer({ configured: false, missing: ['CF_ANALYTICS_TOKEN', 'CF_WEB_ANALYTICS_SITE_TAG'], report: null, error: null });
  return answer({ error: 'not_found' }, 404);
}

let mf;
let db;
let grants;
let media;
const now = () => Math.floor(Date.now() / 1000);
const ME = () => ({ login: 'foulfoxhacks', via: 'github', sid: 'sid-current-0123456789ab', csrf: 'csrf-token-0123456789ab', authAt: now() - 60, exp: now() + 3600 });
// The browser's own session cookie travels with every forwarded request, as it does in production.
const as = (identity, init = {}) => ({ ...init, headers: { cookie: 'admin_session=browser-cookie', ...(init.headers ?? {}), ...(identity ? { 'x-admin-identity': encodeIdentity(identity) } : {}) } });
const get = (pathname, identity = ME(), init = {}) => mf.dispatchFetch(`${SITE}${pathname}`, { redirect: 'manual', ...as(identity, init) });
const post = (pathname, fields, identity = ME(), headers = {}) => mf.dispatchFetch(`${SITE}${pathname}`, {
  method: 'POST',
  redirect: 'manual',
  ...as(identity, { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE, ...headers } }),
  body: new URLSearchParams(fields).toString()
});

before(async () => {
  const options = convertV4MiniflareOptions({
    // Every module the build wrote, entry first: workerd loads none it isn't given.
    modules: [entry, ...serverModules.filter((file) => file !== entry)].map((file) => ({ type: 'ESModule', path: file })),
    modulesRoot: path.join(root, 'dist/server'),
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    d1Databases: ['SITE_DB'],
    kvNamespaces: ['ADMIN_GRANTS'],
    // The media library's bucket (astro/worker/src/media.js), shared with the creator site's Worker.
    r2Buckets: ['MEDIA'],
    // The console's static files, as the ASSETS binding would serve them in production.
    serviceBindings: { ASSETS: assets, SITE: site },
    outboundService: probe,
    bindings: { SITE_ORIGIN: SITE, ADMIN_ENVIRONMENT: 'test' }
  });
  mf = new Miniflare({ ...options, logRequests: false });
  db = await mf.getD1Database('SITE_DB');
  grants = await mf.getKVNamespace('ADMIN_GRANTS');
  media = await mf.getR2Bucket('MEDIA');
  for (const statement of schema.replace(/--[^\n]*/g, '').split(';').map((part) => part.trim()).filter(Boolean)) await db.prepare(statement).run();
  const add = (sid, minutesAgo, extra = '') => db.prepare(`INSERT INTO admin_sessions (sid, login, via, created_at, last_seen_at, expires_at, user_agent)
    VALUES (?, 'foulfoxhacks', 'github', ?, ?, ?, ?)`).bind(sid, new Date(Date.now() - minutesAgo * 60000).toISOString(), new Date().toISOString(), new Date(Date.now() + 3600000).toISOString(), `Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 ${extra}`).run();
  await add('sid-current-0123456789ab', 5);
  await add('sid-laptop-0123456789abc', 60);
  await add('sid-phone-0123456789abcd', 120);
});
after(() => mf?.dispose());

test('without the forwarded identity, nothing is served', async () => {
  const page = await get('/admin/activity', null);
  assert.equal(page.status, 401);
  const api = await mf.dispatchFetch(`${SITE}/admin/api/console/preferences`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' }, body: '{}' });
  assert.equal(api.status, 401);
  assert.deepEqual((await api.json()).error, 'signed_out');
  const forged = await get('/admin/activity', null, { headers: { 'x-admin-identity': 'eyJsb2dpbiI6Im1lIn0' } });
  assert.equal(forged.status, 401, 'an identity missing its session fields is refused');
});

test('unlisted paths and methods are refused, and every response carries the console headers', async () => {
  const missing = await get('/admin/keys-but-not-really');
  assert.equal(missing.status, 404);
  const wrongMethod = await post('/admin/activity', { _csrf: ME().csrf });
  assert.equal(wrongMethod.status, 405);
  const refusalPage = await missing.clone().text();
  assert.doesNotMatch(refusalPage, / style=|<style|<script/, 'a refusal page carries no inline style or script (AGENTS.md rule 28)');
  assert.equal(refusalPage.match(/<h1>/g).length, 1);
  for (const response of [missing, wrongMethod, await get('/admin/activity')]) {
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.match(response.headers.get('x-robots-tag'), /noindex/);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'.*base-uri 'none'.*object-src 'none'/);
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.ok(response.headers.get('x-request-id'));
  }
});

test('the shell renders the spec\'s groups, the theme on the server, and a hashed script policy', async () => {
  await db.prepare(`INSERT INTO user_preferences (login, value, updated_at) VALUES ('foulfoxhacks', '{"theme":"light"}', '2026-11-12')`).run();
  const response = await get('/admin/activity');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<html lang="en" data-theme="light">/);
  for (const group of ['Overview', 'Content', 'Engagement', 'Status and alerts', 'Site', 'People', 'System']) assert.ok(html.includes(`<span>${group}</span>`), group);
  assert.match(html, /<a href="\/admin\/activity" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Activity<\/a>/);
  const policies = response.headers.get('content-security-policy');
  const policy = policies.split(', ').find((part) => part.includes('script-src'));
  assert.ok(policy, 'Astro sends the script and style policy');
  assert.match(policies, /frame-ancestors 'none'/, 'and the console policy is added beside it');
  assert.match(policy, /default-src 'none'/);
  assert.match(policy, /script-src 'self' 'sha256-/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
  assert.match(html, /<span class="env" data-env="test">test<\/span>/);
  assert.match(html, /\/_admin\/[^"]+\.css/, 'the console\'s styles come from /_admin/, apart from the site\'s /_astro/');
  await db.prepare(`DELETE FROM user_preferences`).run();
});

test('Activity shows the log, newest first, with a filter and an empty state', async () => {
  const empty = await (await get('/admin/activity')).text();
  assert.match(empty, /Nothing recorded yet/);
  await db.prepare(`INSERT INTO audit_log (at, actor, via, action, target, ip_prefix, user_agent) VALUES
    ('2026-11-12T10:00:00Z', 'foulfoxhacks', 'github', 'settings.update', '/admin/settings/ads', '203.0.113.0/24', 'Mozilla/5.0 (Windows NT 10.0) Chrome/130.0'),
    ('2026-11-12T11:00:00Z', 'foulfoxhacks', 'discord', 'sign-in', 'discord', '203.0.113.0/24', 'Mozilla/5.0 (Macintosh; Mac OS X 14) Safari/605')`).run();
  const html = await (await get('/admin/activity')).text();
  const table = html.slice(html.indexOf('<tbody>'));
  assert.ok(table.indexOf('sign-in') < table.indexOf('settings.update'), 'newest first');
  assert.match(html, /via Discord/);
  assert.match(html, /Safari on macOS/);
  const filtered = await (await get('/admin/activity?action=settings')).text();
  assert.doesNotMatch(filtered, /<code>sign-in<\/code>/);
  const none = await (await get('/admin/activity?action=nothing-here')).text();
  assert.match(none, /No “nothing-here” entries/);
});

test('a write without the session\'s CSRF token is refused and changes nothing', async () => {
  const response = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc' });
  assert.equal(response.status, 403);
  const wrong = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc', _csrf: 'stolen' });
  assert.equal(wrong.status, 403);
  const row = await db.prepare(`SELECT revoked_at FROM admin_sessions WHERE sid = 'sid-laptop-0123456789abc'`).first();
  assert.equal(row.revoked_at, null);
  const crossSite = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc', _csrf: ME().csrf }, ME(), { origin: 'https://evil.example' });
  assert.equal(crossSite.status, 403, 'Astro\'s origin check refuses a cross-site form post');
});

test('Sessions signs one device out, then all the others, and each is audited', async () => {
  const listed = await (await get('/admin/sessions')).text();
  assert.match(listed, /This device/);
  assert.match(listed, /Sign out 2 other sessions/);
  const one = await post('/admin/sessions', { sid: 'sid-laptop-0123456789abc', _csrf: ME().csrf });
  assert.equal(one.status, 200);
  assert.match(await one.text(), /That session is signed out/);
  assert.ok((await db.prepare(`SELECT revoked_at FROM admin_sessions WHERE sid = 'sid-laptop-0123456789abc'`).first()).revoked_at);
  const rest = await post('/admin/sessions', { scope: 'others', _csrf: ME().csrf });
  assert.match(await rest.text(), /Signed out 1 other session/);
  assert.equal((await db.prepare(`SELECT revoked_at FROM admin_sessions WHERE sid = 'sid-current-0123456789ab'`).first()).revoked_at, null, 'this device stays signed in');
  const audit = (await db.prepare(`SELECT action, actor, request_id FROM audit_log WHERE action LIKE 'session.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['session.revoke', 'session.revoke-others']);
  assert.ok(audit.every((row) => row.actor === 'foulfoxhacks' && row.request_id));
});

test('the theme is saved through the JSON endpoint with the CSRF header', async () => {
  const refused = await mf.dispatchFetch(`${SITE}/admin/api/console/preferences`, { method: 'POST', ...as(ME(), { headers: { 'content-type': 'application/json' } }), body: '{"theme":"dark"}' });
  assert.equal(refused.status, 403);
  const saved = await mf.dispatchFetch(`${SITE}/admin/api/console/preferences`, { method: 'POST', ...as(ME(), { headers: { 'content-type': 'application/json', 'x-csrf-token': ME().csrf } }), body: '{"theme":"dark"}' });
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).preferences, { theme: 'dark' });
  assert.match(await (await get('/admin/system')).text(), /data-theme="dark"/);
});

test('System inspects the environment and needs a fresh sign-in to create a scheduler token', async () => {
  const html = await (await get('/admin/system')).text();
  assert.match(html, /<code>SITE_DB<\/code>[\s\S]*?Present/);
  assert.match(html, /Not set up/, 'no tick yet');
  assert.match(html, /Registered jobs/);
  assert.match(html, /social-poller-fast/);
  assert.match(html, /social-poller-history/);
  assert.match(html, /security-watch/);
  assert.match(html, /Scheduled workload/);
  const waiting = await (await get('/admin/system?state=waiting')).text();
  assert.match(waiting, /Not yet run/);
  const failed = await (await get('/admin/system?state=failed')).text();
  assert.match(failed, /No jobs match this filter/);
  const stale = { ...ME(), authAt: now() - 3600 };
  const refused = await post('/admin/system', { do: 'scheduler-token', _csrf: stale.csrf }, stale);
  assert.match(await refused.text(), /needs a fresh sign-in/);
  assert.equal(await grants.get('cron:token-sha256'), null);
  const created = await post('/admin/system', { do: 'scheduler-token', _csrf: ME().csrf });
  const token = (await created.text()).match(/<code class="secret"[^>]*>(mzt_[A-Za-z0-9_-]+)<\/code>/)?.[1];
  assert.ok(token, 'the token is shown once');
  assert.doesNotMatch(await (await get('/admin/system')).text(), new RegExp(token), 'and never again');
  const audit = await db.prepare(`SELECT detail FROM audit_log WHERE action = 'cron.token-create'`).first();
  assert.ok(audit && !audit.detail.includes(token), 'the log records the token was made, not the token');

  const noToken = await mf.dispatchFetch(`${SITE}/admin/api/cron/tick`, { method: 'POST' });
  assert.equal(noToken.status, 401);
  const tick = await mf.dispatchFetch(`${SITE}/admin/api/cron/tick`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  assert.equal(tick.status, 200);
  const result = await tick.json();
  assert.ok(result.polledAt);
  assert.equal(result.ran.length, 2);
  assert.match(await (await get('/admin/system')).text(), /Running/);

  const wrongMark = await mf.dispatchFetch(`${SITE}/admin/api/cron/tick`, { method: 'POST', headers: { 'x-admin-scheduler': 'anything-else' } });
  assert.equal(wrongMark.status, 401, 'only the site clock’s own mark stands in for the token');
  const clock = await mf.dispatchFetch(`${SITE}/admin/api/cron/tick`, { method: 'POST', headers: { 'x-admin-scheduler': 'site-clock' } });
  assert.equal(clock.status, 200, 'the site clock needs no token: its Worker is the only caller');
  assert.equal((await db.prepare('SELECT source FROM cron_ticks WHERE id = 1').first()).source, 'site-clock');
});

test('the dashboard reads the site Worker\'s overview and report, with the cookie, and shows what needs Sammy', async () => {
  data = fixtures();
  calls.length = 0;
  await db.prepare(`INSERT INTO jobs (name, every_minutes, next_run_at, last_run_at, last_status, last_detail) VALUES ('google-reporting', 1440, '2099-01-01T00:00:00.000Z', '2026-12-26T05:00:00.000Z', 'failed', 'Google could not be reached')
    ON CONFLICT(name) DO UPDATE SET last_status = 'failed', last_detail = excluded.last_detail`).run();
  const response = await get('/admin');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h1 id="dash-title">(Good (morning|afternoon|evening)|Still up), Sammy<\/h1>/);
  assert.match(html, /2 guestbook messages are waiting for you, 3 reports are stored and Twitch needs a look under Connections\./);
  assert.match(html, /<span class="tile-label">Boops<\/span><strong class="stat">–<\/strong>/, 'a part that failed shows a dash');
  assert.match(html, /<strong class="stat tone-ok">Live<\/strong>/);
  assert.match(html, /<span>Drafts<\/span><span>1 draft<\/span>/);
  assert.match(html, /<code>01234567<\/code>/);
  assert.match(html, /<h2 id="attention-title">Needs attention/, 'what needs Sammy is listed first');
  assert.match(html, /Failing job: Refresh Google search and analytics reports — Google could not be reached<\/span><a class="button ghost small" href="\/admin\/system">Look<\/a>/, 'a failed job is listed with its reason');
  assert.match(html, /No alert channel is set up, so outages and failed jobs notify no one<\/span><a class="button ghost small" href="\/admin\/webhooks">Set up<\/a>/);
  await db.prepare(`DELETE FROM jobs WHERE name = 'google-reporting'`).run();
  assert.match(html, /Twitch is expired<\/span><a class="button ghost small" href="\/admin\/connections">Reconnect<\/a>/, 'each item links to where it is dealt with');
  assert.match(html, /Guestbook<span class="count">2<span class="sr-only"> waiting<\/span><\/span>/, 'the sidebar counts what is waiting');
  assert.doesNotMatch(html, /<img src=x/, 'what the site Worker sends is escaped');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  const backend = calls.filter((call) => call.host === 'admin-backend.internal');
  assert.deepEqual(backend.map((call) => call.path).sort(), ['/counts', '/overview', '/report']);
  assert.ok(backend.every((call) => call.cookie === 'admin_session=browser-cookie'), 'the browser\'s session goes with every backend call');
});

test('when the site Worker can\'t answer, the dashboard still loads and says so', async () => {
  siteDown = true;
  try {
    const response = await get('/admin/');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /Some of the site couldn’t be read just now/);
    assert.doesNotMatch(html, /All clear/, 'nothing is called clear when its sources couldn’t be read');
    // With no alert channel the list is never empty, so the sources it couldn't read are named beneath it.
    assert.match(html, /(the site Worker, the content report couldn’t be read just now, so this list may be incomplete|Also not read just now: the site Worker, the content report\.)/);
    assert.doesNotMatch(html, /class="count"/);
    assert.match(await (await get('/admin/guestbook')).text(), /The guestbook couldn’t be read/);
    const unreachable = await post('/admin/guestbook', { do: 'approve', id: GB[0], _csrf: ME().csrf });
    assert.equal(unreachable.status, 502);
    const text = await unreachable.text();
    assert.match(text, /The site Worker couldn’t be reached, so nothing changed/);
    assert.doesNotMatch(text, /already been dealt with/, 'an unreachable site Worker isn’t reported as a message already handled');
    const forget = await post('/admin/connections', { do: 'forget', platform: 'twitch', _csrf: ME().csrf });
    assert.equal(forget.status, 502);
    assert.match(await forget.text(), /The site Worker couldn’t be reached, so the grant was kept/);
    const refresh = await post('/admin/social', { do: 'refresh', _csrf: ME().csrf });
    assert.equal(refresh.status, 502);
    assert.doesNotMatch(await refresh.text(), /answered 500/, 'no upstream status or body is shown');
  } finally {
    siteDown = false;
  }
});

test('Guestbook lists waiting messages first, escapes them, and approves and deletes with an audit entry', async () => {
  data = fixtures();
  const html = await (await get('/admin/guestbook')).text();
  assert.ok(html.indexOf('Waiting for approval') < html.indexOf('>Public <'), 'waiting first');
  assert.match(html, /Pup &lt;b&gt;bold&lt;\/b&gt;/);
  assert.doesNotMatch(html, /<b>bold<\/b>|<script>alert|<img src=x/, 'a message can\'t run as HTML');
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  const approved = await post('/admin/guestbook', { do: 'approve', id: GB[0], _csrf: ME().csrf });
  assert.equal(approved.status, 200);
  assert.match(await approved.text(), /Approved\. It’s on the public guestbook now\./);
  assert.equal(data.entries[0].status, 'approved');
  const deleted = await post('/admin/guestbook', { do: 'delete', id: GB[1], _csrf: ME().csrf });
  assert.match(await deleted.text(), /Deleted\./);
  assert.equal(data.entries.length, 2);
  const again = await post('/admin/guestbook', { do: 'delete', id: GB[1], _csrf: ME().csrf });
  assert.match(await again.text(), /already been dealt with/);
  const odd = await post('/admin/guestbook', { do: 'delete', id: '../../settings', _csrf: ME().csrf });
  assert.match(await odd.text(), /wasn’t recognised/);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'guestbook.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit, [{ action: 'guestbook.approve', target: 'message 11111111' }, { action: 'guestbook.delete', target: 'message 22222222' }], 'only the writes that happened');
});

test('Settings saves through the site\'s own checks, keeps what was typed on an error, and audits only saves', async () => {
  const page = await (await get('/admin/settings')).text();
  assert.match(page, /The guestbook is <strong>open<\/strong>/);
  const bad = await post('/admin/settings', { section: 'announcement', on: '1', message: 'Live now', link: 'javascript:alert(1)', linkText: 'Watch', _csrf: ME().csrf });
  assert.equal(bad.status, 400);
  const badHtml = await bad.text();
  assert.match(badHtml, /The link must be a path on this site/);
  assert.match(badHtml, /name="message" maxlength="200" value="Live now"/, 'what was typed stays in the form');
  assert.equal(await db.prepare(`SELECT value FROM settings WHERE key = 'announcement'`).first(), null);
  const good = await post('/admin/settings', { section: 'announcement', on: '1', message: 'Live now', link: '/live/', linkText: 'Watch', _csrf: ME().csrf });
  assert.equal(good.status, 200);
  const goodHtml = await good.text();
  assert.match(goodHtml, /Saved\. The announcement is showing\./);
  assert.match(goodHtml, /<p class="preview" aria-label="How it looks">Live now <u>Watch<\/u><\/p>/);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'announcement'`).first()).value), { on: true, message: 'Live now', link: '/live/', linkText: 'Watch' });
  const closed = await post('/admin/settings', { section: 'guestbook', open: '0', _csrf: ME().csrf });
  assert.match(await closed.text(), /The guestbook is <strong>closed<\/strong>/);
  const ads = await post('/admin/settings', { section: 'ads', on: '1', client: 'ca-pub-4474538763713855', _csrf: ME().csrf });
  assert.match(await ads.text(), /Add at least one ad unit/);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action IN ('settings.announcement', 'settings.verification', 'settings.ads', 'settings.guestbook') ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['settings.announcement', 'settings.guestbook']);
});

test('Settings chooses where X is read from, adds and removes a source of its own, and refuses an unsafe address', async () => {
  const page = await (await get('/admin/settings')).text();
  assert.match(page, /Now reading from <strong>fxtwitter\.com<\/strong>/);
  for (const id of ['self', 'fxtwitter', 'vxtwitter']) assert.match(page, new RegExp(`type="radio" name="selected" value="${id}"`));
  assert.match(page, /value="fxtwitter" checked/);
  const chosen = await post('/admin/settings', { section: 'xsource', intent: 'select', selected: 'self', _csrf: ME().csrf });
  assert.match(await chosen.text(), /reads X from embed\.foulfoxhacks\.dev/);
  const unsafe = await post('/admin/settings', { section: 'xsource', intent: 'add', base: 'https://127.0.0.1', style: 'fx', _csrf: ME().csrf });
  assert.equal(unsafe.status, 400);
  const added = await post('/admin/settings', { section: 'xsource', intent: 'add', label: 'Mirror', base: 'https://mirror.example.com', style: 'vx', _csrf: ME().csrf });
  assert.match(await added.text(), /Added Mirror/);
  const saved = JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'xSource'`).first()).value);
  assert.equal(saved.selected, 'self');
  assert.equal(saved.custom[0].base, 'https://mirror.example.com');
  const removed = await post('/admin/settings', { section: 'xsource', intent: 'remove', id: saved.custom[0].id, _csrf: ME().csrf });
  assert.match(await removed.text(), /Removed it\./);
  const odd = await post('/admin/settings', { section: 'xsource', intent: 'wipe', _csrf: ME().csrf });
  assert.equal(odd.status, 400);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'settings.xsource.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['settings.xsource.select', 'settings.xsource.add', 'settings.xsource.remove']);
});

test('Autopost checks or test-posts each platform, and edits a week as JSON', async () => {
  const page = await (await get('/admin/autopost')).text();
  assert.match(page, /Test the connections/);
  assert.match(page, /name="platform" value="x"[\s\S]*?value="test-check" class="ghost" disabled/, 'no keys, no test');
  assert.match(page, /Needs REDDIT_PUSH_SECRET and the Reddit app/, 'Reddit is an autopost platform, waiting for its app');
  assert.match(page, /name="platform" value="reddit"/);
  calls.length = 0;
  const checked = await (await post('/admin/autopost', { do: 'test-check', platform: 'discord', _csrf: ME().csrf })).text();
  assert.match(checked, /<strong>Discord, check:<\/strong> worked\. Webhook “Sammy autopost” is live\./);
  assert.deepEqual(calls.find((call) => call.path === '/autopost/test').body, { platform: 'discord', kind: 'check' });
  const failed = await (await post('/admin/autopost', { do: 'test-check', platform: 'telegram', _csrf: ME().csrf })).text();
  assert.match(failed, /role="alert"><strong>Telegram, check:<\/strong> failed\. The bot is in the channel/);
  const sent = await (await post('/admin/autopost', { do: 'test-post', platform: 'discord', _csrf: ME().csrf })).text();
  assert.match(sent, /The test post went out\. <a href="https:\/\/discord\.com\/channels\/7\/6\/5"/);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'autopost.test.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['autopost.test.post'], 'only the real post is audited');
  const week = await (await get('/admin/autopost/2027-01-04')).text();
  assert.match(week, /Edit this week as JSON/);
  assert.match(week, /<textarea name="json"[^>]*>[\s\S]*mon-0104-night/);
  const saved = await post('/admin/autopost/2027-01-04', { do: 'json', sha: 'week-sha', json: '{"posts": []}', _csrf: ME().csrf });
  assert.equal(saved.status, 303);
  assert.deepEqual(calls.filter((call) => call.path === '/autopost/change').at(-1).body, { week: '2027-01-04', sha: 'week-sha', action: 'import', replace: true, approve: false, json: '{"posts": []}' });
  const bad = await post('/admin/autopost/2027-01-04', { do: 'json', sha: 'week-sha', json: 'not json', _csrf: ME().csrf });
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /<textarea name="json"[^>]*>not json<\/textarea>/, 'what was typed is kept');
});

test('The restricted section page shows setup by name, edits the server and roles, and tests the log', async () => {
  const page = await (await get('/admin/restricted')).text();
  assert.match(page, /RESTRICTED_DISCORD_CLIENT_SECRET/);
  assert.match(page, /https:\/\/akasammythepuppy\.me\/restricted\/callback/);
  assert.match(page, /value="1483048984745345099"/);
  assert.match(page, /value="1483057034969485437"/);
  assert.match(page, /3 attempts, 2 let in\. 4 items/);
  calls.length = 0;
  const saved = await post('/admin/restricted', [['do', 'save'], ['clientId', '1586350974426153092'], ['guildId', '1483048984745345099'], ['sessionHours', '6'], ['roleId', '1483057034969485437'], ['roleLabel', 'Age verified'], ['roleId', '1483089623570845787'], ['roleLabel', 'Second'], ['linkLabel', 'Murrtube'], ['linkUrl', 'https://murrtube.net/pupsammyafterdark'], ['linkLabel', ''], ['linkUrl', ''], ['open', '1'], ['log', '1'], ['_csrf', ME().csrf]]);
  assert.equal(saved.status, 303);
  const body = calls.find((call) => call.path === '/restricted/change').body;
  assert.deepEqual(body.config.roles, [{ id: '1483057034969485437', label: 'Age verified' }, { id: '1483089623570845787', label: 'Second' }]);
  assert.equal(body.config.sessionHours, 6);
  assert.deepEqual(body.config.links, [{ label: 'Murrtube', url: 'https://murrtube.net/pupsammyafterdark' }], 'links are sent back, so a save never resets them');
  const removed = await post('/admin/restricted', { do: 'save', clientId: '1586350974426153092', guildId: '1483048984745345099', roleId: '1483057034969485437', roleLabel: 'Age verified', remove: '1483057034969485437', _csrf: ME().csrf });
  assert.equal(removed.status, 400);
  assert.match(await removed.text(), /Allow at least one role\./);
  const tested = await (await post('/admin/restricted', { do: 'test-log', _csrf: ME().csrf })).text();
  assert.match(tested, /The test message went to the verification log\./);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'restricted.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['restricted.save', 'restricted.test-log']);
});

test('The Feeder page shows its setup with secrets masked, saves items, dry-runs, composes and edits as JSON', async () => {
  const page = await (await get('/admin/autopost/feeder')).text();
  for (const heading of ['Run settings', 'Write a post', 'Destinations', 'Sources', 'Routes', 'Edit everything as JSON']) assert.match(page, new RegExp(heading));
  assert.match(page, /value="••••_abc"/, 'the webhook only ever shows masked');
  assert.match(page, /Paused/);
  assert.match(page, /never taken; NSFW only goes to destinations marked 18\+/);
  assert.doesNotMatch(page, /<button[^>]*>\s*<input/, 'no inputs inside buttons');
  assert.match(page, /data-feeder-composer/);
  assert.match(page, /name="site" value="1" checked\s*\/?> Show on my site/);
  assert.match(page, /type="file" accept="image\/jpeg[^"]*" data-feeder-file/);
  assert.match(page, /name="embeds" value="1" checked/);
  calls.length = 0;
  const saved = await post('/admin/autopost/feeder', { do: 'destination', intent: 'save', id: '', label: 'Second chat', type: 'telegram', target: '@sammysfw', audience: 'sfw', enabled: '1', times: '09:00, 21:00', maxPerDay: '4', perSlot: '1', ownShare: '50', days: 'sat', _csrf: ME().csrf });
  assert.equal(saved.status, 303);
  const sent = calls.find((call) => call.path === '/feeder/change').body;
  assert.equal(sent.item.type, 'telegram');
  assert.deepEqual(sent.item.schedule.days, ['sat']);
  assert.equal(sent.item.schedule.times, '09:00, 21:00');
  const dry = await (await post('/admin/autopost/feeder', { do: 'dry', _csrf: ME().csrf })).text();
  assert.match(dry, /Dry run: nothing was sent/);
  assert.match(dry, /VRChat 2027\.1/);
  const composed = await post('/admin/autopost/feeder', { do: 'post', intent: 'send', text: 'hi pack', destinations: 'fu', nsfw: '1', hashtags: '#furry', imageAlt: 'A puppy', image: 'https://akasammythepuppy.me/media/abc', _csrf: ME().csrf });
  assert.equal(composed.status, 200);
  const composedBody = calls.filter((call) => call.path === '/feeder/change').at(-1).body.post;
  assert.deepEqual([composedBody.destinations, composedBody.site, composedBody.hashtags, composedBody.imageAlt, composedBody.nsfw], [['fu'], false, '#furry', 'A puppy', true]);
  const bad = await post('/admin/autopost/feeder', { do: 'json', json: '{oops', _csrf: ME().csrf });
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /<textarea name="json"[^>]*>\{oops<\/textarea>/, 'what was typed is kept');
  const refused = await post('/admin/autopost/feeder', { do: 'json', json: '{"run": {}}', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /Destination 1: choose a type\./);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'feeder.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['feeder.destination.save', 'feeder.post.send'], 'dry runs and refused saves are not audited');
});

test('SEO shows the build\'s report with filters and sends IndexNow through the site Worker', async () => {
  googleConfigured = true;
  try {
  const html = await (await get('/admin/seo')).text();
  assert.match(html, /Page checks from build <code>abc1234<\/code> on /);
  assert.match(html, /Need a look \(1\)/);
  assert.match(html, /Google Generative AI performance · official CSV imports/);
  assert.match(html, /Search type filter used for this export/);
  assert.match(html, /Search Analytics API · Web multimodal/);
  assert.match(html, /Search Analytics API · Branded classification/);
  // Count the provider-link row, not the separate Search tools list.
  const providerRows = html.match(/<p(?:\s[^>]*)?>\s*<a\b[^>]*>Google Search Console<\/a>\s*·\s*<a\b[^>]*>Bing Webmaster Tools<\/a>\s*·\s*<a\b[^>]*>Google Analytics<\/a>\s*<\/p>/g) ?? [];
  assert.equal(providerRows.length, 1, 'one external search links row');
  assert.match(html, /<li>\s*<a\b[^>]*>Bing Webmaster Tools<\/a>\s*<\/li>/, 'the separate Search tools list remains available');
  assert.match(html, /stored separately from Search Analytics API results/);
  assert.match(html, /<a href="https:\/\/akasammythepuppy\.me\/about\/">\/about\/<\/a>/);
  const issues = await (await get('/admin/seo?show=issues')).text();
  assert.match(issues, /class="filter" href="\/admin\/seo\?show=issues" aria-current="page"/);
  assert.doesNotMatch(issues, />\/es\/</);
  calls.length = 0;
  assert.match(html, /name="do" value="indexnow"/, 'the IndexNow form names its action');
  const sent = await post('/admin/seo', { do: 'indexnow', days: '30', _csrf: ME().csrf });
  assert.match(await sent.text(), /Sent 2 pages changed in the last 30 days/);
  assert.deepEqual(calls.find((call) => call.path === '/indexnow').body, { days: 30 });
  await post('/admin/seo', { days: '9999', _csrf: ME().csrf });
  assert.deepEqual(calls.filter((call) => call.path === '/indexnow').at(-1).body, { days: 7 }, 'an odd span falls back to a week');
  const sentBefore = calls.filter((call) => call.path === '/indexnow').length;
  const odd = await post('/admin/seo', { do: 'google-nonsense', days: '30', _csrf: ME().csrf });
  assert.equal(odd.status, 400);
  assert.match(await odd.text(), /That change wasn’t recognised\./);
  assert.equal(calls.filter((call) => call.path === '/indexnow').length, sentBefore, 'an unknown action never sends IndexNow');
  const audit = await db.prepare(`SELECT target FROM audit_log WHERE action = 'seo.indexnow' ORDER BY id LIMIT 1`).first();
  assert.equal(audit.target, 'pages changed in 30 days');
  } finally {
    googleConfigured = false;
  }
});

test('Backup counts what is stored, and each download passes through as an attachment and is audited', async () => {
  const html = await (await get('/admin/backup')).text();
  assert.match(html, /2 messages, including the ones waiting/);
  assert.match(html, /3 reports\. Reports can contain/);
  const file = await get('/admin/backup/reports.csv');
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-disposition'), 'attachment; filename="reports.csv"');
  assert.equal(file.headers.get('cache-control'), 'private, no-store');
  assert.equal(file.headers.get('x-internal'), null, 'only the file\'s own headers come through');
  assert.match(await file.text(), /^handle,receivedAt/);
  assert.equal((await db.prepare(`SELECT target FROM audit_log WHERE action = 'backup.export'`).first()).target, 'reports.csv');
  assert.equal((await get('/admin/backup/secrets.txt')).status, 404);
  const missing = await get('/admin/backup/guestbook.csv');
  assert.equal(missing.status, 502, 'a file the site Worker couldn\'t make is an error, not an empty download');
});

test('verification codes save from a pasted meta tag, and a bad one keeps what was typed', async () => {
  const page = await (await get('/admin/settings')).text();
  assert.match(page, /<h2 id="verification-title">Search engine verification<\/h2>/);
  const saved = await post('/admin/settings', { section: 'verification', google: '<meta name="google-site-verification" content="abc123">', bing: '', _csrf: ME().csrf });
  assert.match(await saved.text(), /Saved 1 verification code\./);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'verification'`).first()).value), { google: 'abc123' });
  const refused = await post('/admin/settings', { section: 'verification', google: 'abc123', yandex: 'bad"code', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  const again = await refused.text();
  assert.match(again, /Yandex Webmaster: a verification code is letters/);
  assert.match(again, /name="yandex" maxlength="400" value="bad&quot;code"/);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'verification'`).first()).value), { google: 'abc123' }, 'nothing was saved');
});

test('ads save from a pasted ad code, and a bad unit keeps what was typed', async () => {
  const page = await (await get('/admin/settings')).text();
  assert.match(page, /Ads are <strong>off<\/strong>/);
  assert.match(page, /name="client" maxlength="40" value="ca-pub-4474538763713855"/, 'the publisher ID from ads.txt is filled in');
  const code = '<ins class="adsbygoogle" data-ad-client="ca-pub-4474538763713855" data-ad-slot="1234567890"></ins>';
  const saved = await post('/admin/settings', { section: 'ads', on: '1', client: 'ca-pub-4474538763713855', article: code, list: '', _csrf: ME().csrf });
  assert.match(await saved.text(), /Ads show to visitors who allow marketing/);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'ads'`).first()).value), { on: true, client: 'ca-pub-4474538763713855', article: '1234567890', list: '' });
  const refused = await post('/admin/settings', { section: 'ads', on: '1', client: 'ca-pub-4474538763713855', article: '12"x', list: '', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  const again = await refused.text();
  assert.match(again, /After a blog post or changelog entry: an ad unit is its number/);
  assert.match(again, /name="article" maxlength="2000" value="12&quot;x"/);
  assert.equal(JSON.parse((await db.prepare(`SELECT value FROM settings WHERE key = 'ads'`).first()).value).article, '1234567890', 'nothing was saved');
});

test('Reports shows each report with the form\'s labels, escaped, and deletes one with an audit entry that holds no text', async () => {
  reports = reportFixtures();
  const html = await (await get('/admin/reports')).text();
  assert.match(html, /<h2>Harassment or hate <span class="tag">Twitch<\/span><\/h2>/);
  assert.match(html, /Unreadable report/);
  assert.match(html, /They kept &lt;script&gt;alert\(1\)&lt;\/script&gt; posting/);
  assert.doesNotMatch(html, /<script>alert|<clip>/, 'a visitor\'s text can\'t run as HTML');
  assert.match(html, /Reply to: visitor@example\.com/);
  assert.match(html, /Reply to: none given/);
  calls.length = 0;
  const deleted = await post('/admin/reports', { do: 'delete', handle: REPORT[0], _csrf: ME().csrf });
  assert.match(await deleted.text(), /Deleted\./);
  assert.deepEqual(calls.find((call) => call.path === '/reports/delete').body, { handle: REPORT[0] });
  const odd = await post('/admin/reports', { do: 'delete', handle: '../keys', _csrf: ME().csrf });
  assert.match(await odd.text(), /wasn’t recognised/);
  assert.equal(calls.filter((call) => call.path === '/reports/delete').length, 1, 'a handle that isn\'t one is never sent');
  const audit = (await db.prepare(`SELECT action, target, detail FROM audit_log WHERE action LIKE 'reports.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => [row.action, row.target]), [['reports.delete', 'report aaaaaaaa']]);
  assert.ok(audit.every((row) => !String(row.detail ?? '').includes('visitor@example.com')));
  const sent = await post('/admin/reports', { do: 'test', _csrf: ME().csrf });
  assert.match(await sent.text(), /Test report saved, but the email failed\./);
});

test('Reports says so when there are none, and when they can\'t be read', async () => {
  reports = [];
  assert.match(await (await get('/admin/reports')).text(), /No reports/);
  siteDown = true;
  try {
    assert.match(await (await get('/admin/reports')).text(), /The reports couldn’t be read/);
  } finally {
    siteDown = false;
    reports = reportFixtures();
  }
});

test('Connections shows each grant\'s state and last failure, escaped, and Connect posts to the site Worker', async () => {
  platforms = platformFixtures();
  const response = await get('/admin/connections');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /TikTok <span class="tag bad">expired<\/span>/);
  assert.match(html, /Twitch <span class="tag ok">connected<\/span>/);
  assert.match(html, /Last attempt failed [^<]+, at the checking step: TikTok said &lt;no&gt;\./);
  assert.match(html, /Endpoints not yet confirmed: Check the authorize URL\./);
  assert.match(html, /<form method="post" action="\/admin\/connect\/tiktok">\s*<button type="submit">Reconnect TikTok<\/button>/);
  assert.match(html, /<button type="submit">Connect Kick<\/button>/);
  assert.equal((html.match(/value="forget"/g) ?? []).length, 2, 'nothing to forget for a platform never connected');
  const policy = response.headers.get('content-security-policy').split(', ').find((part) => part.includes('form-action'));
  assert.match(policy, /form-action 'self' https:\/\/id\.twitch\.tv https:\/\/www\.tiktok\.com(;|$)/, 'the Connect redirects may leave for those platforms');
  assert.doesNotMatch(policy, /javascript/, 'anything but an https origin is left out');
  const other = (await get('/admin/activity')).headers.get('content-security-policy');
  assert.match(other, /form-action 'self'(;|$)/, 'other pages keep form-action to the console itself');
});

test('Connections reports the connect flow\'s result and forgets a grant with an audit entry', async () => {
  platforms = platformFixtures();
  assert.match(await (await get('/admin/connections?connected=twitch')).text(), /Twitch connected\./);
  assert.doesNotMatch(await (await get('/admin/connections?connected=nope')).text(), /connected\.<\/p>/);
  const returned = await (await get(`/admin/connections?error=${encodeURIComponent('<img src=x> state expired')}`)).text();
  assert.match(returned, /&lt;img src=x&gt; state expired/);
  assert.doesNotMatch(returned, /<img src=x>/);
  const forgot = await post('/admin/connections', { do: 'forget', platform: 'twitch', _csrf: ME().csrf });
  assert.match(await forgot.text(), /Twitch grant forgotten\. The pipeline falls back to its Actions secret until you reconnect\./);
  assert.equal(platforms.find((item) => item.id === 'twitch').state, 'missing');
  const unknown = await post('/admin/connections', { do: 'forget', platform: 'myspace', _csrf: ME().csrf });
  assert.equal(unknown.status, 400);
  assert.match(await unknown.text(), /That platform wasn’t recognised\./);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'connections.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit, [{ action: 'connections.forget', target: 'twitch' }]);
});

test('Content lists the build\'s posts and entries, escaped, with editor and GitHub links, and shows only the editor\'s own messages', async () => {
  data = fixtures();
  const html = await (await get('/admin/content')).text();
  assert.match(html, /Blog posts \(1\)/);
  assert.match(html, /Changelog \(2\)/);
  assert.match(html, /A post &lt;b&gt;bold&lt;\/b&gt;/);
  assert.match(html, /<a href="\/admin\/content\/edit\?file=blog%2F2026-11-04-back-to-streaming\.md">Edit<\/a>/);
  assert.match(html, /href="https:\/\/github\.com\/foulfoxhacks\/akasammythepuppy\.mellozone\.site\/edit\/main\/astro\/src\/content\/blog\/2026-11-04-back-to-streaming\.md">on GitHub<\/a>/);
  assert.match(html, /<span class="tag warn">Draft<\/span>/);
  assert.match(html, /<span class="tag warn">Search title is 61 characters<\/span>/);
  assert.match(html, /<a class="button" href="\/admin\/content\/new\?collection=blog">New blog post<\/a>/);
  const done = await (await get(`/admin/content?message=${encodeURIComponent('Published “Hi”. The site rebuilds in about two minutes.')}`)).text();
  assert.match(done, /<p class="notice" role="status">Published “Hi”\. The site rebuilds in about two minutes\.<\/p>/);
  const other = await (await get(`/admin/content?message=${encodeURIComponent('Your session expired. Re-enter your token at evil.example')}`)).text();
  assert.doesNotMatch(other, /evil\.example/, 'a link can\'t put its own words on the page');
});

test('a new post starts from today in New York, and a session that can\'t publish says why', async () => {
  access = { canPublish: true, signedInWith: null, installUrl: 'https://github.com/apps/mello-zone-cms/installations/new' };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const html = await (await get('/admin/content/new?collection=changelog')).text();
  assert.match(html, /<h1>New changelog entry<\/h1>/);
  assert.match(html, new RegExp(`name="date" type="date" value="${today}"`));
  assert.match(html, /<form class="editor" method="post" action="\/admin\/content\/save">/);
  assert.match(html, /name="_csrf" value="csrf-token-0123456789ab"/);
  assert.match(html, /<a href="\/admin\/content" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Posts and changelog<\/a>/, 'the sidebar marks Content');
  assert.match(await (await get('/admin/content/new?collection=pages')).text(), /<h1>New blog post<\/h1>/, 'an unknown kind is a blog post');
  access = { canPublish: false, signedInWith: 'Discord' };
  const discord = await (await get('/admin/content/new')).text();
  assert.match(discord, /You signed in with Discord\. Posts are read and published through GitHub/);
  assert.match(discord, /<button type="submit" disabled>Publish<\/button>/);
  access = { canPublish: true, signedInWith: null };
});

test('editing opens a post from GitHub with its text escaped, and says plainly when it can\'t', async () => {
  const response = await get('/admin/content/edit?file=blog/2026-11-04-back-to-streaming.md');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h1>Edit “I’m Back!”<\/h1>/);
  assert.match(html, /name="sha" value="sha-1"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;\s*<\/textarea>/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /<a href="https:\/\/akasammythepuppy\.me\/blog\/back-to-streaming\/">View the live page<\/a>/);
  assert.match(html, /Address: \/blog\/back-to-streaming\//);
  assert.match(html, /Existing editorial category preserved/);
  assert.doesNotMatch(html, /name="category"/);
  const down = await get('/admin/content/edit?file=blog/2026-11-05-github-down.md');
  assert.equal(down.status, 502);
  const downHtml = await down.text();
  assert.match(downHtml, /<h1>Can’t open that file<\/h1>/);
  assert.match(downHtml, /GitHub answered HTTP 500\. &lt;b&gt;Try&lt;\/b&gt; again/);
  assert.equal((await get('/admin/content/edit?file=../../wrangler.jsonc')).status, 404);
});

test('publishing goes back to Content with what happened, and a refusal keeps everything typed', async () => {
  calls.length = 0;
  const form = { collection: 'blog', file: 'blog/2026-11-04-back-to-streaming.md', sha: 'sha-1', title: 'I’m Back!', summary: 'S.', body: 'Body.', date: '2026-11-04', keywords: 'a\nb\nc', _csrf: ME().csrf };
  const published = await post('/admin/content/save', form);
  assert.equal(published.status, 303);
  assert.equal(published.headers.get('location'), `/admin/content?message=${encodeURIComponent('Published “I’m Back!”. The site rebuilds in about two minutes.')}`);
  const sent = calls.find((call) => call.path === '/content/save').body;
  assert.equal(sent.file, 'blog/2026-11-04-back-to-streaming.md');
  assert.equal(sent.fields.keywords, 'a\nb\nc');
  assert.ok(!('_csrf' in sent.fields), 'the CSRF token stays in the console');
  await post('/admin/content/save', { ...form, file: '', sha: '', title: 'Later', draft: '1' });
  const audit = (await db.prepare(`SELECT action, target, detail FROM audit_log WHERE action LIKE 'content.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => [row.action, row.target]), [['content.publish', 'blog/2026-11-04-back-to-streaming.md'], ['content.draft', 'blog/2026-11-12-new-post.md']]);
  assert.deepEqual(JSON.parse(audit[1].detail), { title: 'Later', new: true });
  assert.ok(audit.every((row) => !String(row.detail).includes('Body.')), 'the post itself isn\'t logged');

  const refused = await post('/admin/content/save', { ...form, title: 'Broken', summary: 'Keep <this>' });
  assert.equal(refused.status, 400);
  const html = await refused.text();
  assert.match(html, /Nothing was published\.<\/strong> 2 things need fixing/);
  assert.match(html, /Give 3 to 12 keywords/);
  assert.match(html, />Keep &lt;this&gt;<\/textarea>/);
  const conflict = await post('/admin/content/save', { ...form, title: 'Conflict' });
  assert.equal(conflict.status, 409);
  assert.match(await conflict.text(), /The file changed on GitHub since you opened it/);
  assert.equal((await db.prepare(`SELECT COUNT(*) AS total FROM audit_log WHERE action LIKE 'content.%'`).first()).total, 2, 'a refusal isn\'t logged as a change');

  calls.length = 0;
  const odd = await post('/admin/content/save', { ...form, collection: 'pages' });
  assert.equal(odd.status, 303);
  assert.equal(odd.headers.get('location'), '/admin/content');
  assert.equal(calls.filter((call) => call.path === '/content/save').length, 0, 'an unknown kind is never sent');
  assert.equal((await post('/admin/content/save', { ...form, _csrf: 'stolen' })).status, 403);
});

test('importing reads a feed, escaped, saves and forgets it with an audit entry, and opens a post in the editor', async () => {
  savedFeeds = [];
  assert.match(await (await get('/admin/content/import')).text(), /No saved feeds yet/);
  const read = await post('/admin/content/import', { do: 'read', url: 'https://blog.example/feed.xml', remember: '1', _csrf: ME().csrf });
  const html = await read.text();
  assert.match(html, /Elsewhere &lt;i&gt;: 2 posts \(RSS\)/);
  assert.match(html, /Feed saved\./);
  assert.match(html, /<a href="https:\/\/blog\.example\/old">Old post<\/a>/);
  assert.doesNotMatch(html, /href="javascript:/, 'a feed\'s link that isn\'t http(s) isn\'t a link');
  const opened = await (await post('/admin/content/import', { do: 'item', url: 'https://blog.example/feed.xml', index: '0', link: 'https://blog.example/old', _csrf: ME().csrf })).text();
  assert.match(opened, /<h1>New blog post<\/h1>/);
  assert.match(opened, /name="title" type="text" maxlength="200" value="Old post"/);
  assert.match(opened, /<input type="hidden" name="source" value="https:\/\/blog\.example\/old">/);
  assert.match(opened, /I wrote this, or have permission to republish it in full/);
  const forgot = await (await post('/admin/content/import', { do: 'forget', url: 'https://blog.example/feed.xml', _csrf: ME().csrf })).text();
  assert.match(forgot, /No saved feeds yet/);
  const insecure = await post('/admin/content/import', { do: 'read', url: 'http://blog.example/feed.xml', _csrf: ME().csrf });
  assert.equal(insecure.status, 400);
  assert.match(await insecure.text(), /Only https feeds can be imported\./);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'content.feed-%' ORDER BY id`).all()).results;
  assert.deepEqual(audit, [{ action: 'content.feed-save', target: 'blog.example' }, { action: 'content.feed-forget', target: 'blog.example' }]);
});

// ---------------------------------------------------------------------------- site structure (phase 5)

const redirectRows = async () => (await db.prepare('SELECT id, from_path, to_target, status, enabled, note FROM redirects ORDER BY id').all()).results;
const auditOf = async (prefix) => (await db.prepare('SELECT action, target, detail FROM audit_log WHERE action LIKE ? ORDER BY id').bind(`${prefix}%`).all()).results;
const settingOf = async (key) => JSON.parse((await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first())?.value ?? 'null');

test('Redirects adds one after the site Worker\'s checks and the built site\'s answers, lists it escaped, and audits it', async () => {
  probed.length = 0;
  const empty = await get('/admin/redirects');
  assert.equal(empty.status, 200);
  const html = await empty.text();
  assert.match(html, /<h1>Redirects<\/h1>/);
  assert.match(html, /No redirects yet/);
  assert.match(html, /<a href="\/admin\/redirects" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Redirects<\/a>/, 'in the sidebar, under Site');
  assert.match(html, /<input type="hidden" name="_csrf" value="csrf-token-0123456789ab">/);
  assert.match(html, /<code>\/projects\/tikcord\/<\/code>/, 'the redirects in the site\'s code are listed');
  const added = await post('/admin/redirects', { do: 'save', from: '/old-page', to: 'https://akasammythepuppy.me/new-page', status: '301', note: 'Moved <b>here</b>', enabled: '1', _csrf: ME().csrf });
  assert.equal(added.status, 200);
  const page = await added.text();
  assert.match(page, /Added: \/old-page\/ goes to \/new-page\/\. The site uses it within about 15 seconds\./);
  assert.match(page, /Moved &lt;b&gt;here&lt;\/b&gt;/);
  assert.match(page, /<span class="tag ok">In use<\/span>/);
  assert.deepEqual([...probed].sort(), ['/new-page/', '/old-page/'], 'both addresses were checked against the built site, in their stored form');
  assert.deepEqual((await redirectRows()).map(({ id, ...row }) => row), [{ from_path: '/old-page/', to_target: '/new-page/', status: 301, enabled: 1, note: 'Moved <b>here</b>' }]);
  const [entry, ...rest] = await auditOf('redirects.');
  assert.equal(rest.length, 0);
  assert.equal(entry.action, 'redirects.create');
  assert.equal(entry.target, '/old-page/');
  assert.deepEqual(JSON.parse(entry.detail), { to: '/new-page/', status: 301, enabled: true });
});

test('Redirects refuses what would hide a page, chain or lead nowhere, keeps what was typed, and audits none of it', async () => {
  const cases = [
    [{ from: '/about/', to: '/new-page/' }, /\/about\/ is one of the site’s own pages/],
    [{ from: '/admin/keys', to: '/new-page/' }, /admin console’s address/],
    [{ from: '/robots.txt', to: '/new-page/' }, /crawler policy/],
    [{ from: '/built-page/', to: '/new-page/' }, /A page is built at \/built-page\//],
    [{ from: '/fresh/', to: '/old-page/' }, /\/old-page\/ already redirects to \/new-page\/\. Point this one straight there/],
    [{ from: '/new-page/', to: '/other-page/' }, /\/old-page\/ redirects to \/new-page\/, so this would make a chain/],
    [{ from: '/fresh/', to: '/missing/' }, /Nothing is served at \/missing\//],
    [{ from: '/fresh/', to: '/moved-on/' }, /\/moved-on\/ redirects \(308 to \/elsewhere\/\)/],
    [{ from: '/fresh/', to: 'javascript:alert(1)' }, /An address elsewhere must start with https:\/\//],
    [{ from: '/fresh/', to: '/fresh' }, /its own address/]
  ];
  for (const [fields, reason] of cases) {
    const response = await post('/admin/redirects', { do: 'save', status: '301', enabled: '1', ...fields, _csrf: ME().csrf });
    assert.equal(response.status, 400, JSON.stringify(fields));
    const html = await response.text();
    assert.match(html, reason, JSON.stringify(fields));
    assert.ok(html.includes(`value="${fields.from}"`), `${fields.from}: what was typed stays in the form`);
    assert.match(html, /aria-invalid="true"/);
  }
  assert.equal((await redirectRows()).length, 1, 'nothing was saved');
  assert.equal((await auditOf('redirects.')).length, 1, 'and nothing was audited');
  assert.equal((await post('/admin/redirects', { do: 'save', from: '/fresh/', to: '/new-page/' })).status, 403, 'no CSRF token, no save');
});

test('Redirects edits, switches off and on, and deletes behind a second click, each audited', async () => {
  const [{ id }] = await redirectRows();
  const editing = await (await get(`/admin/redirects?edit=${id}`)).text();
  assert.match(editing, /Edit the redirect from \/old-page\//);
  assert.match(editing, new RegExp(`<input type="hidden" name="id" value="${id}">`));
  assert.match(editing, /name="to" required maxlength="500" value="\/new-page\/"/);
  const saved = await post('/admin/redirects', { do: 'save', id: String(id), from: '/old-page/', to: '/other-page/', status: '302', note: '', enabled: '1', _csrf: ME().csrf });
  assert.match(await saved.text(), /Saved: \/old-page\/ goes to \/other-page\//);
  const off = await post('/admin/redirects', { do: 'disable', id: String(id), _csrf: ME().csrf });
  const offHtml = await off.text();
  assert.match(offHtml, /\/old-page\/ is off\. It answers “not found” again\./);
  assert.match(offHtml, /<span class="tag">Off<\/span>/);
  assert.match(offHtml, /<details class="confirm">\s*<summary>Delete/, 'delete sits behind a second click');
  await post('/admin/redirects', { do: 'enable', id: String(id), _csrf: ME().csrf });
  assert.deepEqual((await redirectRows()).map(({ to_target, status, enabled }) => ({ to_target, status, enabled })), [{ to_target: '/other-page/', status: 302, enabled: 1 }]);
  const gone = await post('/admin/redirects', { do: 'delete', id: String(id), _csrf: ME().csrf });
  assert.match(await gone.text(), /Deleted the redirect from \/old-page\/\./);
  assert.equal((await redirectRows()).length, 0);
  const missing = await post('/admin/redirects', { do: 'delete', id: String(id), _csrf: ME().csrf });
  assert.equal(missing.status, 400);
  assert.match(await missing.text(), /That redirect no longer exists/);
  assert.deepEqual((await auditOf('redirects.')).map((row) => row.action), ['redirects.create', 'redirects.update', 'redirects.disable', 'redirects.enable', 'redirects.delete']);
});

test('when the built site can\'t be asked, a redirect is still saved, and the page says it wasn\'t checked', async () => {
  siteDown = true;
  try {
    const response = await post('/admin/redirects', { do: 'save', from: '/unchecked/', to: '/new-page/', status: '301', enabled: '1', _csrf: ME().csrf });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /The built site couldn’t be checked just now/);
  } finally { siteDown = false; }
  await db.prepare('DELETE FROM redirects').run();
});

test('Maintenance switches on with a message and an end time, shows on every console page, and switches off', async () => {
  const { isoToEastern } = await import('../../astro/worker/src/maintenance.js');
  const first = await (await get('/admin/maintenance')).text();
  assert.match(first, /<h1>Maintenance mode<\/h1>/);
  assert.match(first, /<p class="stat">Off<\/p>/);
  assert.match(first, /<a href="\/admin\/maintenance" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Maintenance<\/a>/, 'in the sidebar, under System');
  const until = isoToEastern(new Date(Date.now() + 2 * 3600 * 1000).toISOString());
  const on = await post('/admin/maintenance', { on: '1', message: 'Back <soon>', until, _csrf: ME().csrf });
  assert.equal(on.status, 200);
  const html = await on.text();
  assert.match(html, /Maintenance mode is on until [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M E[SD]T\./);
  assert.match(html, /<p class="stat">On<\/p>/);
  assert.match(html, /<p class="preview">Back &lt;soon&gt;<\/p>/);
  assert.ok(html.includes(`value="${until}"`), 'the end time is shown back in New York time');
  assert.doesNotMatch(html, /Maintenance mode is on: visitors get/, 'the maintenance page doesn\'t repeat the console-wide notice');
  const stored = await settingOf('maintenance');
  assert.equal(stored.on, true);
  assert.equal(stored.message, 'Back <soon>');
  assert.equal(isoToEastern(stored.until), until);
  assert.ok(stored.since);
  assert.match(await (await get('/admin/activity')).text(), /<p class="notice bad" role="status">Maintenance mode is on: visitors get the maintenance page until [^<]+\. <a href="\/admin\/maintenance">Manage it<\/a><\/p>/);

  const late = await post('/admin/maintenance', { on: '1', message: 'Kept', until: '2020-01-01T10:00', _csrf: ME().csrf });
  assert.equal(late.status, 400);
  const lateHtml = await late.text();
  assert.match(lateHtml, /already passed/);
  assert.match(lateHtml, />Kept<\/textarea>/, 'what was typed stays');
  assert.equal((await settingOf('maintenance')).message, 'Back <soon>', 'and nothing changed');

  const off = await post('/admin/maintenance', { message: 'Back <soon>', _csrf: ME().csrf });
  assert.match(await off.text(), /Maintenance mode is off\. Visitors get the site again/);
  assert.doesNotMatch(await (await get('/admin/activity')).text(), /Maintenance mode is on/);
  const audit = await auditOf('maintenance.');
  assert.deepEqual(audit.map((row) => row.action), ['maintenance.on', 'maintenance.off']);
  assert.deepEqual(JSON.parse(audit[0].detail), { until: stored.until });
  assert.ok(audit.every((row) => !String(row.detail).includes('soon')), 'the message itself isn\'t logged');
});

test('Feature flags switches the example flag with an audit entry, and refuses an unknown one', async () => {
  const first = await (await get('/admin/flags')).text();
  assert.match(first, /<h1>Feature flags<\/h1>/);
  assert.match(first, /Example flag <code>example<\/code> <span class="tag">Off<\/span>/);
  assert.match(first, /<a href="\/admin\/flags" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Feature flags<\/a>/);
  const on = await post('/admin/flags', { flag: 'example', on: '1', _csrf: ME().csrf });
  const html = await on.text();
  assert.match(html, /Example flag is on\. The site follows within about 15 seconds\./);
  assert.match(html, /<span class="tag ok">On<\/span>/);
  assert.match(html, /Its default is off\./);
  assert.deepEqual(await settingOf('flags'), { example: true });
  const unknown = await post('/admin/flags', { flag: 'made-up', on: '1', _csrf: ME().csrf });
  assert.equal(unknown.status, 400);
  assert.match(await unknown.text(), /That flag wasn’t recognised\./);
  await post('/admin/flags', { flag: 'example', on: '0', _csrf: ME().csrf });
  assert.deepEqual(await settingOf('flags'), { example: false });
  assert.deepEqual((await auditOf('flags.')).map((row) => [row.action, row.target]), [['flags.on', 'example'], ['flags.off', 'example']]);
});

// ---------------------------------------------------------------------------- Phase 3a: filters, history, scheduling

// The library with a scheduled post and the publisher's last run, on top of the usual fixtures.
const withScheduled = () => {
  const report = fixtures().report;
  report.content.blog.push({ file: 'astro/src/content/blog/2030-11-20-fall-schedule.md', route: '/blog/fall-schedule/', live: false, title: 'Fall schedule', searchTitle: '', summary: 'S.', description: '', date: '2030-11-20', updated: null, draft: true, publishAt: '2030-11-20T09:00:00-05:00', keywords: ['a', 'b', 'c'], words: 50, notes: [] });
  report.scheduler = { polledAt: '2026-11-12' };
  return { ...fixtures(), report };
};

test('the library shows a scheduled post with its time, and when the publisher last ran', async () => {
  data = withScheduled();
  const html = await (await get('/admin/content')).text();
  assert.match(html, /<span class="tag soon">Scheduled<\/span><span class="measure">Goes live <time datetime="2030-11-20T09:00:00-05:00">Nov 20, 2030, 9:00\sAM<\/time><\/span>/);
  assert.match(html, /href="\/admin\/content\?status=scheduled"><span class="tile-label">Scheduled<\/span><strong class="stat">1<\/strong>/, 'the Scheduled tile counts the pending entry');
  assert.match(html, /The site publishes scheduled posts itself every five minutes, once the GitHub App is set up on the Keys page \(an hourly GitHub Actions job is the fallback\)\. It last recorded a run on Nov 12, 2026\./);
  assert.match(html, /<a href="\/admin\/content\/history\?file=blog%2F2026-11-04-back-to-streaming\.md">History<\/a>/);
  const scheduledMessage = 'Scheduled “Fall schedule” for Nov 20, 2030, 9:00 AM New York time. It stays a draft until then.';
  assert.match(await (await get(`/admin/content?message=${encodeURIComponent(scheduledMessage)}`)).text(), /<p class="notice" role="status">Scheduled “Fall schedule” for Nov 20, 2030, 9:00 AM New York time\. It stays a draft until then\.<\/p>/);
  data = fixtures();
  assert.doesNotMatch(await (await get('/admin/content')).text(), /GitHub Actions job/, 'nothing scheduled, nothing said about the job');
});

test('library filters live in the query string, narrow the tables, and say when nothing matches', async () => {
  data = withScheduled();
  const scheduled = await (await get('/admin/content?status=scheduled')).text();
  assert.match(scheduled, /Blog posts \(1 of 2\)/);
  assert.doesNotMatch(scheduled, /changelog-title/, 'a collection with no match is left out');
  assert.doesNotMatch(scheduled, /back-to-streaming/);
  assert.match(scheduled, /<option value="scheduled" selected>Scheduled<\/option>/);
  assert.match(scheduled, /<a class="button ghost" href="\/admin\/content">Clear filters<\/a>/);
  const look = await (await get('/admin/content?look=1')).text();
  assert.match(look, /Changelog \(1 of 2\)/);
  assert.match(look, /name="look" value="1" checked/);
  assert.doesNotMatch(look, /blog-title/);
  const search = await (await get('/admin/content?q=UNFINISHED&collection=changelog')).text();
  assert.match(search, /Changelog \(1 of 2\)/);
  assert.match(search, /\/changelog\/unfinished\//);
  assert.match(search, /href="\/admin\/content\?collection=changelog" aria-current="page">Changelog<\/a>/);
  const none = await get(`/admin/content?q=${encodeURIComponent('"><script>x')}`);
  assert.equal(none.status, 200);
  const empty = await none.text();
  assert.match(empty, /<div class="state" role="status">\s*<h2>Nothing matches these filters<\/h2>/);
  // Inside a quoted attribute only the quote could end it, and Astro escapes it: the search can't leave the value.
  assert.match(empty, /name="q" value="&quot;><script>x"/, 'the search is shown back inside its value');
  assert.doesNotMatch(empty, /value=""><script>/, 'the quote never closes the attribute');
  const odd = await (await get('/admin/content?status=nope&collection=pages')).text();
  assert.match(odd, /Blog posts \(2\)/, 'a filter that isn\'t a choice shows everything');
  assert.doesNotMatch(odd, /Clear filters/);
  data = fixtures();
});

test('History lists a post\'s commits from GitHub, escaped, with a comparison link for each earlier one', async () => {
  calls.length = 0;
  const response = await get('/admin/content/history?file=blog/2026-11-04-back-to-streaming.md');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(calls.find((call) => call.path === '/content/history').search, '?file=blog%2F2026-11-04-back-to-streaming.md');
  assert.match(html, /<h1>History of “I’m Back! &lt;b&gt;”<\/h1>/);
  assert.match(html, /<a href="\/admin\/content" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Posts and changelog<\/a>/, 'the sidebar marks Content');
  assert.match(html, /<time datetime="2026-11-10T15:00:00Z">Nov 10, 2026, 10:00\sAM<\/time>/, 'times are New York time');
  assert.match(html, /<span class="tag ok">Current<\/span>/);
  assert.match(html, /<a href="\/admin\/content\/diff\?file=blog%2F2026-11-04-back-to-streaming\.md&amp;sha=a{40}">Compare with now<\/a>/);
  assert.match(html, /Add &lt;b&gt;the&lt;\/b&gt; post/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert|<b>the/);
  assert.match(html, /<a href="https:\/\/github\.com\/foulfoxhacks\/akasammythepuppy\.mellozone\.site\/commit\/b{40}"><code>bbbbbbb<\/code> on GitHub<\/a>/);
  assert.doesNotMatch(html, /sha=not-a-sha|commit\/not-a-sha/, 'a commit id that isn\'t one is never linked');
  assert.match(html, /Showing the 3 most recent changes\./);
  assert.match(html, /<a class="button ghost" href="\/admin\/content\/edit\?file=blog%2F2026-11-04-back-to-streaming\.md">Edit<\/a>/);

  const gone = await (await get('/admin/content/history?file=blog/2026-11-06-removed.md')).text();
  assert.match(gone, /This file isn’t on GitHub any more\./);
  assert.match(gone, /No history yet/);
  assert.doesNotMatch(gone, />Edit<\/a>/, 'nothing to edit once the file is gone');
  const down = await get('/admin/content/history?file=blog/2026-11-05-github-down.md');
  assert.equal(down.status, 502);
  assert.match(await down.text(), /GitHub answered HTTP 500\. &lt;b&gt;Try&lt;\/b&gt; again/);
  assert.equal((await get('/admin/content/history?file=../../wrangler.jsonc')).status, 404);
  assert.equal((await post('/admin/content/history', { _csrf: ME().csrf })).status, 405, 'history only reads');
});

test('Compare shows a version against the file now as escaped text, marking each added and removed line', async () => {
  calls.length = 0;
  const response = await get(`/admin/content/diff?file=blog/2026-11-04-back-to-streaming.md&sha=${'a'.repeat(40)}`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.equal(calls.find((call) => call.path === '/content/version').search, `?file=blog%2F2026-11-04-back-to-streaming.md&sha=${'a'.repeat(40)}`);
  assert.match(html, /<h1>Changes to “I’m Back!”<\/h1>/);
  assert.match(html, /The version from <time datetime="2026-11-04T17:00:00Z">Nov 4, 2026, 12:00\sPM<\/time>, “Add &lt;b&gt;the&lt;\/b&gt; post” by Sammy, compared with the file on GitHub now\./);
  assert.match(html, /2 lines added and 1 line removed since then\./);
  assert.match(html, /<li class="diff-remove">.*?<span class="diff-mark" aria-hidden="true">−<\/span><del><span class="sr-only">Removed: <\/span>The post itself\.<\/del><\/li>/s);
  assert.match(html, /<li class="diff-add">.*?<ins><span class="sr-only">Added: <\/span>&lt;script&gt;alert\(1\)&lt;\/script&gt;<\/ins><\/li>/s);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /<li class="diff-gap">4 unchanged lines<\/li>/, 'the unchanged top of the file is folded');
  assert.match(html, /<a class="button ghost" href="\/admin\/content\/history\?file=blog%2F2026-11-04-back-to-streaming\.md">Back to history<\/a>/);
  const same = await (await get(`/admin/content/diff?file=blog/2026-11-04-back-to-streaming.md&sha=${'c'.repeat(40)}`)).text();
  assert.match(same, /No differences: this version is the same as the file now\./);
  assert.doesNotMatch(same, /<ol class="diff"/);
  const odd = await get('/admin/content/diff?file=blog/2026-11-04-back-to-streaming.md&sha=main');
  assert.equal(odd.status, 404);
  assert.match(await odd.text(), /That isn’t a version of this file\./);
});

test('the editor schedules a post: a New York time field, kept as typed on a refusal, and audited with its time', async () => {
  const fresh = await (await get('/admin/content/new')).text();
  // An empty value renders as a bare `value` attribute, which HTML reads as value="".
  assert.match(fresh, /Optional\. New York time\. It stays a draft until then and goes live within about five minutes of it\./);
  assert.doesNotMatch(fresh, />History<\/a>/, 'a new post has no history');
  const opened = await (await get('/admin/content/edit?file=blog/2030-11-20-fall-schedule.md')).text();
  assert.match(opened, /name="publishAt" type="datetime-local" step="60" value="2030-11-20T09:00"/);
  assert.match(opened, /<button type="submit">Save schedule<\/button>/);
  assert.match(opened, /<a href="\/admin\/content\/history\?file=blog%2F2030-11-20-fall-schedule\.md">History<\/a>/);

  calls.length = 0;
  const form = { collection: 'blog', file: '', sha: '', title: 'Fall schedule', summary: 'S.', body: 'Body.', date: '2026-11-12', keywords: 'a\nb\nc', publishAt: '2030-11-20T09:00', _csrf: ME().csrf };
  const saved = await post('/admin/content/save', form);
  assert.equal(saved.status, 303);
  assert.equal(saved.headers.get('location'), `/admin/content?message=${encodeURIComponent('Scheduled “Fall schedule” for Nov 20, 2030, 9:00 AM New York time. It stays a draft until then.')}`);
  assert.equal(calls.find((call) => call.path === '/content/save').body.fields.publishAt, '2030-11-20T09:00');
  const audit = await db.prepare(`SELECT action, target, detail FROM audit_log WHERE action = 'content.schedule'`).first();
  assert.equal(audit.target, 'blog/2026-11-12-new-post.md');
  assert.deepEqual(JSON.parse(audit.detail), { title: 'Fall schedule', new: true, publishAt: '2030-11-20T09:00:00-05:00' });

  const refused = await post('/admin/content/save', { ...form, title: 'Too soon', publishAt: '2020-01-01T09:00' });
  assert.equal(refused.status, 400);
  const again = await refused.text();
  assert.match(again, /<small class="field-error" id="publishAt-error">Pick a time in the future, or leave it empty to publish now\.<\/small>/);
  assert.match(again, /name="publishAt" type="datetime-local" step="60" value="2020-01-01T09:00" aria-describedby="publishAt-hint publishAt-error" aria-invalid="true"/);
});

test('Deploys shows each Worker’s live version, builds and versions, escaped, and a build’s log', async () => {
  deploys = deployFixtures();
  const html = await (await get('/admin/deploys')).text();
  assert.match(html, /Admin console <small><code>akasammythepuppy-admin<\/code><\/small>/);
  assert.match(html, /<span class="tag ok">version 3<\/span>/);
  assert.match(html, /<span class="tag bad">fail<\/span>/);
  assert.match(html, /Break &lt;i&gt;it&lt;\/i&gt;/);
  assert.doesNotMatch(html, /<script>x<\/script>|<i>it<\/i>/);
  assert.match(html, /name="version" value="00000002-0000-4000-8000-000000000000"/, 'the earlier version can be rolled back to');
  assert.doesNotMatch(html, /name="version" value="00000003-/, 'the live one cannot');
  const log = await (await get('/admin/deploys?log=00000007-0000-4000-8000-000000000000')).text();
  assert.match(log, /<pre class="log">10:00:00  Installing &lt;b&gt;deps&lt;\/b&gt;<\/pre>/);
  assert.match(await (await get('/admin/deploys?log=../secret')).text(), /That isn’t a build id\./);
  deploys = { configured: { account: false, token: false, zone: false }, workers: [] };
  assert.match(await (await get('/admin/deploys')).text(), /Not set up yet[\s\S]*href="\/admin\/keys"/);
  deploys = deployFixtures();
});

test('a build is started with its reason and audited; a rollback and clearing everything need a fresh sign-in', async () => {
  calls.length = 0;
  const built = await post('/admin/deploys', { _csrf: ME().csrf, do: 'build', worker: 'foulfoxhacks-dev', reason: 'After the outage' });
  assert.equal(built.status, 200);
  assert.match(await built.text(), /Started a build of foulfoxhacks\.dev/);
  assert.deepEqual(calls.find((call) => call.path === '/deploys/build').body, { worker: 'foulfoxhacks-dev', reason: 'After the outage' });
  const audit = await db.prepare(`SELECT action, target, detail FROM audit_log WHERE action = 'deploys.build'`).first();
  assert.equal(audit.target, 'foulfoxhacks-dev');
  assert.match(audit.detail, /After the outage/);

  const stale = { ...ME(), authAt: now() - 3600 };
  calls.length = 0;
  const refused = await post('/admin/deploys', { _csrf: stale.csrf, do: 'rollback', worker: 'akasammythepuppy-admin', version: V(2), reason: 'x' }, stale);
  assert.equal(refused.status, 303);
  assert.match(refused.headers.get('location'), /\/admin\/reauth/);
  const wiped = await post('/admin/deploys', { _csrf: stale.csrf, do: 'purge', everything: 'yes' }, stale);
  assert.equal(wiped.status, 303);
  assert.equal(calls.filter((call) => call.path.startsWith('/deploys/')).length, 0, 'nothing reached the site Worker');

  const rolled = await post('/admin/deploys', { _csrf: ME().csrf, do: 'rollback', worker: 'akasammythepuppy-admin', version: V(2), reason: 'Version 3 broke sign-in' });
  assert.match(await rolled.text(), /Admin console now serves version 2 to all traffic\./);
  const rollAudit = await db.prepare(`SELECT detail FROM audit_log WHERE action = 'deploys.rollback'`).first();
  assert.match(rollAudit.detail, /Version 3 broke sign-in/);

  const outside = await post('/admin/deploys', { _csrf: ME().csrf, do: 'purge', urls: 'https://example.com/' });
  assert.equal(outside.status, 400);
  assert.match(await outside.text(), /Only https:\/\/akasammythepuppy\.me\/ addresses/);
});

test('Notifications lists what needs Sammy, escaped, with only console links, and the sidebar counts what needs action', async () => {
  notices = noticeFixtures();
  const html = await (await get('/admin/notifications')).text();
  assert.match(html, /<span class="tag bad">Needs action<\/span> <strong>Sending &lt;b&gt;pages&lt;\/b&gt; failed<\/strong>/);
  assert.match(html, /<a href="\/admin\/system">Go there<\/a>/);
  assert.doesNotMatch(html, /javascript:alert/, 'a link that isn’t a console page is never drawn');
  assert.match(html, /href="\/admin\/notifications"[^>]*><svg class="nav-icon"[^>]*>[^]*?<\/svg>Notifications<span class="count">2<span class="sr-only"> need attention<\/span><\/span>/, 'the badge leaves out information-only items');
  notices = [];
  assert.match(await (await get('/admin/notifications')).text(), /Nothing needs you/);
  notices = noticeFixtures();
});

test('project edits require CSRF, preserve the stale revision on conflict, and audit successful saves', async () => {
  const path = '/admin/records/projects';
  const edit = `${path}?item=example`;
  assert.equal((await get(path, null)).status, 401);
  const list = await (await get(path)).text();
  assert.match(list, /Edit<span class="sr-only"> Example project<\/span>/);
  assert.doesNotMatch(list, /Delete and commit|Add a project/);
  const editor = await (await get(edit)).text();
  assert.match(editor, /for="record-summary"/);
  assert.match(editor, /Use GitHub activity/);
  const form = { do: 'save', id: PROJECT.slug, summary: PROJECT.summary, status: 'Paused', statusDetail: 'Paused this week.', lifecycle: 'paused', sha: 'sha-current' };
  assert.equal((await post(path, form)).status, 403);
  const stale = await post(path, {...form, sha: 'sha-stale', _csrf: ME().csrf});
  assert.equal(stale.status, 409);
  const conflict = await stale.text();
  assert.match(conflict, /name="sha" value="sha-stale"/);
  assert.match(conflict, /Discard edits and load the current record/);
  const saved = await post(path, {...form, _csrf: ME().csrf});
  assert.equal(saved.status, 303);
  const audit = (await db.prepare("SELECT target FROM audit_log WHERE action = 'records.update'").all()).results;
  assert.deepEqual(audit, [{ target: 'projects/example' }]);
});

test('the integration catalogue distinguishes metadata from grants and accepts separate labels', async () => {
  const route = '/admin/connections/instances';
  assert.equal((await get(route, null)).status, 401);
  assert.equal((await post(route, {provider:'twitch', label:'One'})).status, 403);
  const add = (provider, label) => post(route, {_csrf:ME().csrf, provider, label});
  assert.equal((await add('not-a-provider','One')).status, 400);
  assert.equal((await add('twitch','One')).status, 303);
  assert.equal((await add('twitch','Two')).status, 303);
  assert.equal((await add('twitch','one')).status, 409);
  const html = await (await get(route)).text();
  assert.match(html, /Not connected/);
  const filtered = await (await get(route + '?category=streaming&status=planned')).text();
  assert.match(filtered, /No providers match these filters/);
  assert.doesNotMatch(filtered, /Manage Twitch connection/);
  const {id} = await db.prepare("SELECT id FROM connection_instances WHERE provider='twitch' AND label='One'").first();
  assert.ok(html.includes(route + '/' + id));
  assert.equal((await get(route + '/' + id, null)).status,401);
  const detail = await get(route + '/' + id);
  assert.equal(detail.status,200);
  assert.match(await detail.text(), /Existing platform connection[\s\S]*Manage Twitch authorization/);
  assert.equal((await get(route + '/00000000-0000-4000-8000-000000000000')).status,404);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM audit_log WHERE action='connections.instance.create'").first()).n, 2);
});

test('the provider catalogue shows existing grant status without implying reserved labels are authorized', async () => {
  platforms = platformFixtures();
  platforms[1].detail = 'Account <script>alert(1)</script>.';
  platforms[1].credentialsConfigured = true;
  platforms[1].recordedScopes = ['moderator:read:followers'];
  platforms[2].credentialsConfigured = false;
  const response = await get('/admin/connections/instances');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Twitch · implemented · grant connected/);
  assert.match(html, /<th scope="col">Capability<\/th>/);
  const write = await (await get('/admin/connections/instances?direction=write&capability=planned')).text();
  assert.match(write, /Facebook Pages · implemented/, 'its Page publishing is still a planned write');
  assert.doesNotMatch(write, /Twitch · implemented/);
  const search = await (await get('/admin/connections/instances?q=twit')).text();
  assert.match(search, /Twitch · implemented/);
  assert.doesNotMatch(search, /TikTok · implemented/);
  assert.match(html, /Kick · implemented · grant missing/);
  assert.match(html, /Provider endpoints remain unverified/);
  assert.match(html, /TikTok · implemented · grant expired/);
  assert.match(html, /Last connection attempt failed/);
  assert.match(html, /OAuth application credentials: Configured on the site Worker/);
  assert.match(html, /OAuth application credentials: Incomplete on the site Worker/);
  assert.match(html, /Scopes recorded with the grant: moderator:read:followers/);
  assert.match(html, /Provider.*omit scope details/);
  assert.match(html, /Platform stats<\/a><span>Configured/);
  assert.match(html, /Discord sign-in<\/a><span>Incomplete/);
  assert.doesNotMatch(html, /synthetic-private-value|test-secret-ending/);
  assert.match(html, /Account &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>|tiktok:.*access.token|Bearer /i);
  assert.equal((await get('/admin/connections/instances', null)).status, 401);
  platforms = [];
  const unavailable = await (await get('/admin/connections/instances')).text();
  assert.match(unavailable, /Twitch · implemented · grant unknown/);
  platforms = null;
  const failed = await (await get('/admin/connections/instances')).text();
  assert.match(failed, /Provider grant status is unavailable/);
  assert.match(failed, /Twitch · implemented · grant unknown/);
  platforms = platformFixtures();
});

test('taxonomy separates the collections and links to the uncategorized review queue', async () => {
  const path = '/admin/content/taxonomy';
  assert.equal((await get(path, null)).status,401);
  const page = await get(path);
  assert.equal(page.status,200);
  const html = await page.text();
  assert.match(html,/Blog categories/);
  assert.match(html,/Changelog categories/);
  assert.match(html,/collection=changelog&amp;category=security/);
  assert.match(html,/Review uncategorized entries/);
  assert.match(html,/collection=blog&amp;category=%3Anone[^>]*>Review uncategorized blog posts/);
  assert.match(html,/taxonomy\?item=security#record-form/);
  assert.match(await (await get('/admin/content?category=%3Anone')).text(),/back-to-streaming/);
  assert.match(await (await get('/admin/content?category=security')).text(),/Nothing matches these filters/);
});

test('the publishing views keep review links, categories and results in the selected collection', async () => {
  data = fixtures();
  const blog = await (await get('/admin/content?collection=blog')).text();
  assert.match(blog, /<h1>Blog posts<\/h1>/);
  assert.match(blog, /name="collection" value="blog"/);
  assert.match(blog, /collection=blog&amp;status=draft[^>]*><span class="tile-label">Drafts/);
  assert.doesNotMatch(blog, /<option value="fix"|>New changelog entry<|changelog\/an-entry/);
  const changes = await (await get('/admin/content?collection=changelog&category=fix')).text();
  assert.match(changes, /<h1>Changelog<\/h1>/);
  assert.match(changes, /collection=changelog[^>]*>Clear filters/);
  assert.match(changes, /data-label="Category"><a[^>]*>Fix<\/a>/);
  assert.doesNotMatch(changes, />New blog post<|>Import from a feed<|back-to-streaming|>Unfinished</);
  const empty = await (await get('/admin/content?collection=blog&status=scheduled')).text();
  assert.match(empty, /Nothing matches these filters/);
  assert.match(empty, /collection=blog[^>]*>Clear filters/);
});

test('global search is private, read only, and filters FTS results by record type', async () => {
  const route = '/admin/search';
  assert.equal((await get(route, null)).status, 401);
  assert.equal((await post(route, {_csrf: ME().csrf})).status, 405);
  assert.match(await (await get(route)).text(), /waiting for its first scheduled refresh/);
  await db.prepare("INSERT INTO admin_search_state VALUES (1,'fixture','2026-12-03T00:00:00Z')").run();
  await db.prepare('INSERT INTO admin_search(kind,href,title,summary) VALUES (?,?,?,?),(?,?,?,?)')
    .bind('blog','/admin/content/edit?file=blog%2F2026-12-03-sample.md','<b>Preview</b> story','Sample',
      'changelog','/admin/content/edit?file=changelog%2F2026-12-03-sample.md','Preview release','Sample').run();
  const response = await get(route + '?q=previ&kind=blog');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const html = await response.text();
  assert.match(html, /&lt;b&gt;Preview&lt;\/b&gt; story/);
  assert.doesNotMatch(html, /Preview release/);
  assert.match(await (await get(route + '?q=%22*%22')).text(), /at least one letter or number/);
});

test('the internal event ledger requires an owner session and renders only minimal job metadata', async () => {
  const route = '/admin/events';
  assert.equal((await get(route, null)).status, 401);
  assert.equal((await post(route, {_csrf:ME().csrf})).status, 405);
  assert.match(await (await get(route)).text(), /No events recorded/);
  await db.prepare(`INSERT INTO automation_event_outbox(id,event_type,event_version,occurred_at,event_json,visibility,status,available_at,correlation_id,created_at)
    VALUES (?,?,?,?,?,'internal','pending',?,?,?)`).bind('fixture-event','system.job.failed',1,'2026-12-03T10:00:00.000Z',JSON.stringify({job:'sync-test',secret:'synthetic-private-token'}),'2026-12-03T10:00:00.000Z','fixture-event','2026-12-03T10:00:00.000Z').run();
  const page = await get(route);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('cache-control'), 'private, no-store');
  const html = await page.text();
  assert.match(html, /Job failed/);
  assert.match(html, /sync-test/);
  assert.doesNotMatch(html, /synthetic-private-token/);
});

test('event history pages by stable row ID and malformed cursors stay on the newest page', async () => {
  const stamp = '2026-12-03T11:00:00.000Z';
  const inserts = Array.from({length: 52}, (_, n) => db.prepare(`INSERT INTO automation_event_outbox(id,event_type,event_version,occurred_at,event_json,visibility,status,available_at,correlation_id,created_at)
    VALUES (?,?,1,?,?,'internal','pending',?,?,?)`).bind(`page-event-${n}`, 'system.job.failed', stamp, JSON.stringify({job:`test-${n}`}),stamp,`page-event-${n}`,stamp));
  await db.batch(inserts);
  const first = await (await get('/admin/events')).text();
  const next = first.match(/href="(\/admin\/events\?before=\d+)">Older/);
  assert.ok(next);
  assert.match(first, /test-51/);
  assert.doesNotMatch(first, /test-0</);
  const older = await (await get(next[1])).text();
  assert.match(older, /test-0/);
  assert.doesNotMatch(older, /test-51/);
  assert.match(await (await get('/admin/events?before=invalid')).text(), /test-51/);
});

test('D1 batches preserve the job outcome and event atomically and deduplicate the event', async () => {
  const event = jobFailure('atomic-fixture','2026-12-03T11:00:00.000Z');
  await db.prepare("INSERT INTO jobs(name,every_minutes,next_run_at) VALUES ('atomic-fixture',5,'2026-12-03T11:05:00.000Z')").run();
  const update = (status) => db.prepare("UPDATE jobs SET last_status=? WHERE name='atomic-fixture'").bind(status);
  await assert.rejects(db.batch([update('failed'), enqueueEvent(db,event), db.prepare('INSERT INTO nonexistent_test_table(x) VALUES (1)')]));
  assert.equal((await db.prepare("SELECT last_status FROM jobs WHERE name='atomic-fixture'").first()).last_status, null);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM automation_event_outbox WHERE id=?').bind(event.id).first()).n,0);
  await db.batch([update('failed'), enqueueEvent(db,event)]);
  await db.batch([update('failed'), enqueueEvent(db,event)]);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM automation_event_outbox WHERE id=?').bind(event.id).first()).n,1);
  assert.equal((await db.prepare("SELECT last_status FROM jobs WHERE name='atomic-fixture'").first()).last_status,'failed');
});


test('Status monitors: add the suggested ones, check one now, pause it and filter by state', async () => {
  assert.match(await (await get('/admin/status')).text(), /No monitors yet/);
  assert.equal((await post('/admin/status', { do: 'seed' })).status, 403, 'a write without the CSRF token is refused');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM status_monitors').first()).n, 0);
  assert.match(await (await post('/admin/status', { do: 'seed', _csrf: ME().csrf })).text(), /Added 59 registry monitors \(33 enabled, 26 paused\)/);
  assert.equal((await post('/admin/status', { do: 'sync-registry' })).status, 403, 'a registry sync without CSRF is refused');
  const heartbeatAt = new Date().toISOString();
  const addOpenIncident = async (monitorId, automatic) => {
    const incident = await db.prepare(`INSERT INTO status_incidents
    (slug, title, impact, state, automatic, monitor_ids, public, started_at, created_at, updated_at)
    VALUES (?, 'Monitor is not responding as expected', 'major', 'investigating', ?, ?, 0, ?, ?, ?) RETURNING id`)
      .bind(`registry-sync-${monitorId}`, automatic, JSON.stringify([monitorId]), heartbeatAt, heartbeatAt, heartbeatAt).first();
    await db.prepare('UPDATE status_monitors SET enabled = 1, public = 1 WHERE id = ?').bind(monitorId).run();
    await db.prepare("UPDATE status_state SET state = 'down', open_incident_id = ? WHERE monitor_id = ?").bind(incident.id, monitorId).run();
    return incident.id;
  };
  const heartbeatIncidentId = await addOpenIncident('status-notifications', 1);
  await db.prepare(`UPDATE status_monitors SET interval_minutes = 1440 WHERE id = 'creator-robots'`).run();
  await db.prepare(`CREATE TRIGGER reject_registry_incident_resolution BEFORE UPDATE OF resolved_at ON status_incidents
    WHEN NEW.resolved_at IS NOT NULL BEGIN SELECT RAISE(ABORT, 'simulated incident write failure'); END`).run();
  try {
    assert.equal((await post('/admin/status', { do: 'sync-registry', _csrf: ME().csrf })).status, 500);
  } finally {
    await db.prepare('DROP TRIGGER reject_registry_incident_resolution').run();
  }
  assert.equal((await db.prepare("SELECT enabled FROM status_monitors WHERE id = 'status-notifications'").first()).enabled, 1);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM status_incident_updates WHERE incident_id = ?').bind(heartbeatIncidentId).first()).n, 0);
  assert.equal((await db.prepare("SELECT interval_minutes FROM status_monitors WHERE id = 'creator-robots'").first()).interval_minutes, 1440, 'a failed sync also rolls back earlier monitor updates');

  await db.prepare(`UPDATE status_monitors SET name = ?, kind = 'json', target = ?, json_path = 'tag_name', interval_minutes = 360 WHERE id = 'release-mellogram'`)
    .bind('Custom MelloGram release label', 'https://api.github.com/repos/foulfoxhacks/MelloGram/releases/latest').run();
  await db.prepare(`INSERT INTO status_checks (monitor_id, slot, checked_at, outcome, reason, status_code, latency_ms, source)
    VALUES ('release-mellogram', 'registry-sync-fixture', '2026-12-06T18:00:00.000Z', 'up', 'HTTP 200', 200, 10, 'manual')`).run();
  const httpIncidentId = await addOpenIncident('betteryts-api', 1);
  await db.prepare(`UPDATE status_monitors SET kind = 'http', target = 'https://akasammythepuppy.me/' WHERE id = 'betteryts-api'`).run();
  const manualIncidentId = await addOpenIncident('melloid-api', 0);
  const instrumentedIncidentId = await addOpenIncident('creator-webhooks', 1);
  const pearconnectIncidentId = await addOpenIncident('pearconnect', 1);
  const publicCreatorIncidentId = await addOpenIncident('creator-website', 1);
  await db.prepare('UPDATE status_incidents SET public = 1 WHERE id IN (?, ?, ?, ?, ?, ?)')
    .bind(heartbeatIncidentId, httpIncidentId, manualIncidentId, instrumentedIncidentId, pearconnectIncidentId, publicCreatorIncidentId).run();
  // A previously used sender can still be in a real outage after the operator rotates its token.
  await db.prepare(`INSERT INTO status_checks (monitor_id, slot, checked_at, outcome, source)
    VALUES ('creator-webhooks', 'historical-call', ?, 'up', 'heartbeat')`).bind(heartbeatAt).run();
  await db.prepare(`UPDATE status_monitors SET json_expect = 'none' WHERE id = 'external-cloudflare'`).run();
  const unreleased = ["release-ametherian","release-expandvrc","release-openradio","release-seo-index"];
  for (const id of unreleased) {
    await db.prepare('UPDATE status_monitors SET enabled = 1, public = 1 WHERE id = ?').bind(id).run();
    await db.prepare("UPDATE status_state SET state = 'down', last_reason = 'HTTP 404' WHERE monitor_id = ?").bind(id).run();
    await db.prepare(`INSERT INTO status_checks (monitor_id, slot, checked_at, outcome, reason, status_code, latency_ms, source)
      VALUES (?, 'unreleased-fixture', ?, 'down', 'HTTP 404', 404, 10, 'manual')`).bind(id, heartbeatAt).run();
  }
  const synced = await (await post('/admin/status', { do: 'sync-registry', _csrf: ME().csrf })).text();
  for (const id of unreleased) {
    assert.deepEqual(await db.prepare('SELECT enabled, public FROM status_monitors WHERE id = ?').bind(id).first(), {enabled: 0, public: 0});
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM status_checks WHERE monitor_id = ?').bind(id).first()).n, 1, 'sync preserves release check history');
  }
  assert.match(synced, /Updated 12 JSON-managed monitor\(s\)/);
  assert.match(synced, /reconciled public incident visibility for 59 monitor\(s\)/);
  assert.match(synced, /resolved 1 uninstrumented heartbeat incident/);
  const releaseAfterSync = await db.prepare(`SELECT name, kind, target, json_path, interval_minutes FROM status_monitors WHERE id = 'release-mellogram'`).first();
  assert.deepEqual(
    [releaseAfterSync.name, releaseAfterSync.kind, releaseAfterSync.target, releaseAfterSync.json_path, releaseAfterSync.interval_minutes],
    ['Custom MelloGram release label', 'http', 'https://github.com/foulfoxhacks/MelloGram/releases/latest', '', 360],
    'only fields declared in sync_fields change'
  );
  assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM status_checks WHERE monitor_id = 'release-mellogram'`).first()).n, 1, 'sync preserves check history');
  const heartbeatAfterSync = await db.prepare(`SELECT enabled, public FROM status_monitors WHERE id = 'status-notifications'`).first();
  assert.deepEqual([heartbeatAfterSync.enabled, heartbeatAfterSync.public], [0, 0], 'unconfigured heartbeat is paused and private');
  const resolvedHeartbeatIncident = await db.prepare(`SELECT resolved_at FROM status_incidents WHERE id = ?`).bind(heartbeatIncidentId).first();
  assert.ok(resolvedHeartbeatIncident.resolved_at, 'false-positive heartbeat incident is resolved');
  const heartbeatUpdate = await db.prepare(`SELECT state, body, author FROM status_incident_updates WHERE incident_id = ? ORDER BY id DESC LIMIT 1`).bind(heartbeatIncidentId).first();
  assert.equal(heartbeatUpdate.state, 'resolved');
  assert.match(heartbeatUpdate.body, /sender\/instrumentation is not configured yet/);
  assert.equal(heartbeatUpdate.author, 'status-registry');
  assert.equal((await db.prepare('SELECT public FROM status_incidents WHERE id = ?').bind(heartbeatIncidentId).first()).public, 0);
  assert.equal((await db.prepare('SELECT public FROM status_incidents WHERE id = ?').bind(httpIncidentId).first()).public, 0);
  assert.equal((await db.prepare('SELECT public FROM status_incidents WHERE id = ?').bind(manualIncidentId).first()).public, 0);
  assert.equal((await db.prepare('SELECT public FROM status_incidents WHERE id = ?').bind(instrumentedIncidentId).first()).public, 0);
  assert.equal((await db.prepare('SELECT public FROM status_incidents WHERE id = ?').bind(pearconnectIncidentId).first()).public, 0);
  assert.equal((await db.prepare('SELECT public FROM status_incidents WHERE id = ?').bind(publicCreatorIncidentId).first()).public, 1);
  assert.equal((await db.prepare("SELECT open_incident_id FROM status_state WHERE monitor_id = 'status-notifications'").first()).open_incident_id, null);
  for (const incidentId of [httpIncidentId, manualIncidentId, instrumentedIncidentId]) {
    assert.equal((await db.prepare('SELECT resolved_at FROM status_incidents WHERE id = ?').bind(incidentId).first()).resolved_at, null);
  }
  assert.deepEqual(await db.prepare("SELECT kind, enabled, open_incident_id FROM status_monitors JOIN status_state ON id = monitor_id WHERE id = 'betteryts-api'").first(),
    { kind: 'http', enabled: 0, open_incident_id: httpIncidentId });
  const providerAfterSync = await db.prepare(`SELECT json_expect FROM status_monitors WHERE id = 'external-cloudflare'`).first();
  assert.equal(providerAfterSync.json_expect, 'none|minor', 'provider minor state is accepted as degraded');
  const robotsAfterSync = await db.prepare(`SELECT interval_minutes FROM status_monitors WHERE id = 'creator-robots'`).first();
  assert.equal(robotsAfterSync.interval_minutes, 15, 'robots policy availability is checked every 15 minutes');
  const publicServices = ['foulfoxhacks-web', 'creator-website', 'mello-zone', 'retro-site', 'webtools-site', 'ametherian-web', 'openradio', 'betteryts', 'mellogram-web', 'melloid-web', 'marshmellofoxy-web', 'stratus-social', 'vpm-web', 'external-cloudflare', 'external-github', 'external-npm', 'external-discord', 'external-vrchat', 'release-mellogram', 'release-betteryts', 'release-tikcord', 'release-unitycord', 'expandvrc-web', 'release-syncifyx', 'release-mellozone-android', 'release-betteryts-vrchat'];
  for (const monitorId of publicServices) {
    assert.equal((await db.prepare('SELECT public FROM status_monitors WHERE id = ?').bind(monitorId).first()).public, 1, `${monitorId} is a verified current live service`);
  }
  const privateServices = ['creator-robots', 'creator-sitemap', 'creator-admin', 'status-public-page', 'status-domain-alias', 'status-feed-api', 'release-openradio', 'release-expandvrc', 'release-ametherian', 'release-seo-index', 'pearconnect', 'status-notifications', 'creator-publishing', 'creator-autopost', 'mellogram-web-client', 'mellogram-api', 'expandvrc-api', 'openradio-api'];
  for (const monitorId of privateServices) {
    assert.equal((await db.prepare('SELECT public FROM status_monitors WHERE id = ?').bind(monitorId).first()).public, 0, `${monitorId} is internal, planned, unverified, or not current/live`);
  }
  assert.deepEqual(await db.prepare("SELECT enabled, public FROM status_monitors WHERE id = 'pearconnect'").first(), {enabled: 0, public: 0});

  probeStatus = 200;
  flushed.length = 0;
  const ran = await (await post('/admin/status', { do: 'run', id: 'creator-website', _csrf: ME().csrf })).text();
  assert.match(ran, /Checked creator-website: up/);
  assert.equal(flushed.length, 1, 'alerts are handed to the site Worker to send');
  const check = await db.prepare(`SELECT source, outcome FROM status_checks WHERE monitor_id = 'creator-website'`).first();
  assert.deepEqual([check.source, check.outcome], ['manual', 'up']);
  await post('/admin/status', { do: 'pause', id: 'mello-zone', _csrf: ME().csrf });
  const paused = await (await get('/admin/status?show=paused')).text();
  assert.match(paused, /aria-current="page">Paused \(27\)/);
  assert.match(paused, /Mello Zone/);
  assert.doesNotMatch(paused, /The Foxxo Den/);
  assert.match(paused, /Checking engine/);
  assert.match(paused, /Scheduled probes per day/);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'status.monitor.%' ORDER BY id`).all()).results.map((row) => row.action);
  assert.deepEqual(audit, ['status.monitor.registry_import', 'status.monitor.registry_sync', 'status.monitor.run', 'status.monitor.pause']);
});

test('A monitor is added, tested without saving, edited, retired and deleted through its page', async () => {
  const refused = await post('/admin/status/monitors/new', { do: 'save', id: 'Bad Id', name: 'X', kind: 'http', target: 'https://akasammythepuppy.me/', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /short address name/);
  const local = await post('/admin/status/monitors/new', { do: 'save', id: 'router', name: 'Router', kind: 'http', target: 'http://192.168.1.1/', _csrf: ME().csrf });
  assert.match(await local.text(), /192\.168\.1\.1 is a private or reserved address/);
  const fields = { id: 'radio-api', name: 'Radio API', service_group: 'APIs', kind: 'keyword', target: 'https://openradio.foulfoxhacks.dev/', keyword: 'Sammy', keyword_mode: 'contains', expect_status: '200-299', interval_minutes: '120', timeout_ms: '8000', fail_threshold: '2', recover_threshold: '2', impact: 'partial', enabled: '1', public: '1', _csrf: ME().csrf };
  probeStatus = 503;
  const preview = await (await post('/admin/status/monitors/new', { ...fields, do: 'preview' })).text();
  assert.match(preview, /Test request sent to the address, not saved or recorded: <strong>down<\/strong>/);
  assert.equal(await db.prepare(`SELECT id FROM status_monitors WHERE id = 'radio-api'`).first(), null, 'a preview saves nothing');
  const created = await post('/admin/status/monitors/new', { ...fields, do: 'save' });
  assert.equal(created.status, 303);
  assert.equal(created.headers.get('location'), '/admin/status/monitors/radio-api?saved=1');
  const page = await (await get('/admin/status/monitors/radio-api?saved=1')).text();
  assert.match(page, /Added\. Its first check runs within a minute\./);
  assert.match(page, /value="120" selected/);
  assert.match(page, /<label class="field" for="m-depends"><span>Depends on<\/span>/);
  await post('/admin/status/monitors/radio-api', { ...fields, interval_minutes: '360', do: 'save' });
  assert.equal((await db.prepare(`SELECT interval_minutes, revision FROM status_monitors WHERE id = 'radio-api'`).first()).interval_minutes, 360);
  const copy = await (await get('/admin/status/monitors/new?from=radio-api')).text();
  assert.match(copy, /value="Radio API \(copy\)"/);
  assert.match(await (await post('/admin/status/monitors/radio-api', { do: 'retire', _csrf: ME().csrf })).text(), /Retired\./);
  assert.match(await (await get('/admin/status?show=retired')).text(), /Radio API/);
  assert.doesNotMatch(await (await get('/admin/status')).text(), /href="\/admin\/status\/monitors\/radio-api"/);
  assert.equal((await post('/admin/status/monitors/radio-api', { do: 'delete', confirm: 'nope', _csrf: ME().csrf })).status, 400);
  const deleted = await post('/admin/status/monitors/radio-api', { do: 'delete', confirm: 'radio-api', _csrf: ME().csrf });
  assert.equal(deleted.status, 303);
  assert.equal((await get('/admin/status/monitors/radio-api')).status, 404);
  probeStatus = 200;
});

test('Incidents are opened, updated with a promised next update, resolved, and maintenance is planned', async () => {
  const opened = await post('/admin/status/incidents', { do: 'create', title: 'Guestbook posts aren’t saving', impact: 'partial', state: 'investigating', body: 'Looking into it.', public: '1', monitor_ids: 'creator-website', next_update_minutes: '60', _csrf: ME().csrf });
  assert.equal(opened.status, 303);
  const id = opened.headers.get('location').match(/incidents\/(\d+)\?created=1$/)[1];
  const row = await db.prepare('SELECT * FROM status_incidents WHERE id = ?').bind(Number(id)).first();
  assert.ok(row.next_update_at);
  assert.equal(row.monitor_ids, '["creator-website"]');
  assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM notify_outbox`).first()).n, 0, 'no channel subscribes yet');
  assert.match(await (await get(`/admin/status/incidents/${id}`)).text(), /Next update promised by/);
  const resolved = await (await post(`/admin/status/incidents/${id}`, { do: 'update', state: 'resolved', body: 'Fixed by a rollback.', next_update_minutes: '0', _csrf: ME().csrf })).text();
  assert.match(resolved, /Resolved and posted\./);
  const after = await db.prepare('SELECT resolved_at, next_update_at, acknowledged_at FROM status_incidents WHERE id = ?').bind(Number(id)).first();
  assert.ok(after.resolved_at && after.acknowledged_at);
  assert.equal(after.next_update_at, null);
  assert.match(await (await get('/admin/status/incidents')).text(), /Guestbook posts aren’t saving/);
  assert.equal((await get('/admin/status/incidents/999999')).status, 404);
  const planned = await (await post('/admin/status/maintenance', { do: 'save', title: 'Database move', starts_at: '2030-01-05T09:00', ends_at: '2030-01-05T10:00', body: 'Short pause.', _csrf: ME().csrf })).text();
  assert.match(planned, /Planned\./);
  const window = await db.prepare(`SELECT starts_at FROM status_maintenance WHERE title = 'Database move'`).first();
  assert.equal(window.starts_at, '2030-01-05T14:00:00.000Z', 'typed in Eastern time');
});

test('Webhook channels: a stale sign-in can’t save an address, a preview sends nothing, a message and a replay go through the site Worker', async () => {
  const stale = { ...ME(), authAt: now() - 3600 };
  const fields = { do: 'save', id: 'discord-alerts', name: 'Discord alerts', kind: 'discord', address: 'https://discord.com/api/webhooks/123456789012/abcdefghijklmnopqrstuvwxyz', events: 'monitor.*', enabled: '1', _csrf: ME().csrf };
  const refused = await post('/admin/webhooks/channels/new', fields, stale);
  assert.equal(refused.status, 403);
  assert.doesNotMatch(await refused.text(), /abcdefghijklmnopqrstuvwxyz/, 'the typed address is never echoed back');
  assert.equal(await db.prepare(`SELECT id FROM notify_channels WHERE id = 'discord-alerts'`).first(), null);
  calls.length = 0;
  const created = await post('/admin/webhooks/channels/new', fields);
  assert.equal(created.status, 303);
  assert.deepEqual(calls.find((call) => call.path === '/notify/secret').body, { id: 'discord-alerts', url: fields.address });
  const preview = await (await post('/admin/webhooks/channels/discord-alerts', { ...fields, address: '', do: 'preview', preview_type: 'monitor.down', mention: '<@&123456789012345678>' })).text();
  assert.match(preview, /OpenRadio Network is down/);
  assert.match(preview, /allowed_mentions/);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM notify_outbox').first()).n, 0, 'a preview queues nothing');
  await db.prepare(`UPDATE notify_channels SET has_secret = 1, target_hint = 'discord.com · webhook …wxyz' WHERE id = 'discord-alerts'`).run();
  assert.match(await (await post('/admin/webhooks/channels/discord-alerts', { do: 'test', _csrf: ME().csrf })).text(), /A test message was sent/);
  flushed.length = 0;
  const sent = await (await post('/admin/webhooks', { do: 'send', channels: 'discord-alerts', title: 'Live soon', text: 'Stream in 30 minutes', severity: 'info', _csrf: ME().csrf })).text();
  assert.match(sent, /Sent to 1 of 1 channel\./);
  const delivery = await db.prepare(`SELECT id, status, payload FROM notify_outbox WHERE event_type = 'message.manual'`).first();
  assert.deepEqual(flushed[0], [delivery.id]);
  assert.equal(JSON.parse(delivery.payload).fields.actor, 'foulfoxhacks');
  await db.prepare(`UPDATE notify_outbox SET status = 'dead', last_error = 'HTTP 404' WHERE id = ?`).bind(delivery.id).run();
  const log = await (await get('/admin/webhooks?status=dead')).text();
  assert.match(log, /HTTP 404/);
  assert.match(await (await post('/admin/webhooks', { do: 'replay', id: delivery.id, _csrf: ME().csrf })).text(), /Sent again\./);
  assert.equal((await db.prepare('SELECT status, attempts FROM notify_outbox WHERE id = ?').bind(delivery.id).first()).status, 'pending');
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'webhooks.%' ORDER BY id`).all()).results.map((row) => row.action);
  assert.deepEqual(audit, ['webhooks.channel.create', 'webhooks.channel.test', 'webhooks.send', 'webhooks.replay']);
});

test('Timed messages run now without moving their schedule, and the GitHub secret needs a recent sign-in', async () => {
  const added = await (await post('/admin/webhooks/schedules', { do: 'save', name: 'Morning digest', channel_ids: 'discord-alerts', content: 'status-digest', body: '', repeat: 'daily', at_time: '09:00', enabled: '1', _csrf: ME().csrf })).text();
  assert.match(added, /Added\. It next runs/);
  const schedule = await db.prepare(`SELECT id, next_run_at FROM notify_schedules WHERE name = 'Morning digest'`).first();
  assert.match(await (await post('/admin/webhooks/schedules', { do: 'run', id: String(schedule.id), _csrf: ME().csrf })).text(), /Sent “Morning digest” now to 1 of 1 channel/);
  assert.equal((await db.prepare('SELECT next_run_at FROM notify_schedules WHERE id = ?').bind(schedule.id).first()).next_run_at, schedule.next_run_at);
  assert.ok(await db.prepare(`SELECT id FROM notify_outbox WHERE event_type = 'status.digest'`).first());
  const page = await (await get('/admin/webhooks/github')).text();
  assert.match(page, /https:\/\/akasammythepuppy\.me\/api\/hooks\/github/);
  const stale = await post('/admin/webhooks/github', { do: 'secret', _csrf: ME().csrf }, { ...ME(), authAt: now() - 3600 });
  assert.equal(stale.status, 303);
  assert.match(stale.headers.get('location'), /^\/admin\/reauth\?next=/);
  assert.match(await (await post('/admin/webhooks/github', { do: 'secret', _csrf: ME().csrf })).text(), /gh-secret-0123456789abcdef0123456789abbeef/);
});

test('SEO charts readiness and pages from the daily snapshots, with a table view, and says when there are none', async () => {
  await db.prepare('DELETE FROM seo_snapshots').run();
  assert.match(await (await get('/admin/seo')).text(), /No snapshots yet\./);
  for (const [day, pages, flagged, seo] of [['2026-12-01', 210, 3, 88], ['2026-12-02', 212, 1, 90], ['2026-12-03', 215, 0, 92]]) {
    await db.prepare('INSERT INTO seo_snapshots (day, build, pages, listed, flagged, seo, geo, aeo, recorded_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?)').bind(day, 'b', pages, pages - 10, flagged, seo, `${day}T12:00:00Z`).run();
  }
  const html = await (await get('/admin/seo')).text();
  assert.match(html, /One snapshot a day from 2026-12-01 to 2026-12-03, kept 400 days\./);
  assert.equal((html.match(/<figure class="trend-chart"/g) ?? []).length, 2, 'readiness and pages each get a chart');
  assert.match(html, /<desc[^>]*>SEO 92 on Dec 3, 2026, over 3 days from Dec 1, 2026\.<\/desc>/, 'the chart describes itself to screen readers');
  assert.match(html, /<polyline class="tc-line s1"/);
  assert.equal((html.match(/<polyline class="tc-line s2"/g) ?? []).length, 1, 'GEO, with no numbers, draws no line (the one is the sitemap series)');
  assert.match(html, /<title>Dec 3, 2026: SEO 92, GEO no reading, AEO no reading<\/title>/, 'hovering a day reads out every series');
  assert.match(html, /<th scope="row">Dec 1, 2026<\/th><td>210<\/td><td>200<\/td><td>3<\/td>/, 'the table view has every number');
  assert.doesNotMatch(html, / style="/, 'nothing needs an inline style the policy would block');
});

test('Audience charts each platform’s followers from the daily readings, totals them, and says when there are none', async () => {
  await db.prepare('DELETE FROM social_daily').run();
  assert.match(await (await get('/admin/audience')).text(), /No readings yet/);
  const dayOf = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);
  for (const [back, tiktok, github] of [[2, 7800, 4], [1, 7850, 4], [0, 7895, 5]]) {
    for (const [platform, metric, value] of [['tiktok', 'followers', tiktok], ['github', 'followers', github], ['github', 'stars', 4]]) {
      await db.prepare('INSERT INTO social_daily (day, platform, metric, value, sampled_at) VALUES (?, ?, ?, ?, ?)').bind(dayOf(back), platform, metric, value, `${dayOf(back)}T10:00:00.000Z`).run();
    }
  }
  await db.prepare('INSERT INTO social_daily (day, platform, metric, value, sampled_at) VALUES (?, ?, ?, ?, ?)').bind(dayOf(200), 'tiktok', 'followers', 1, 'x').run();
  const html = await (await get('/admin/audience')).text();
  assert.match(html, /<h1>Audience<\/h1>/);
  assert.equal((html.match(/<figure class="trend-chart[ "]/g) ?? []).length, 2, 'one small chart per platform with followers');
  assert.match(html, /Followers across platforms<\/span>\s*<strong class="stat">7,900<\/strong>/);
  assert.match(html, /▲ \+96 since/, 'the total’s change over the range');
  assert.match(html, /Growing fastest<\/span>\s*<strong class="stat">TikTok<\/strong>/);
  assert.match(html, /<td data-label="Number">Public repository stars<\/td>/, 'every kept number is in the table');
  assert.doesNotMatch(html, />1 <span class="sub">/, 'a reading outside the 90-day range is left out');
  assert.match(html, /aria-current="page">90 days</);
  assert.match(await (await get('/admin/audience?days=365')).text(), /aria-current="page">A year</);
  assert.doesNotMatch(html, / style="/, 'nothing needs an inline style the policy would block');
});

test('Social feed shows which platforms are on the site and switches one off and on, each audited', async () => {
  const page = await (await get('/admin/social')).text();
  assert.match(page, /Hidden until linked/, 'an unlinked platform stays off the site');
  assert.equal((page.match(/>Shown</g) ?? []).length, 3);
  assert.match(page, /<th scope="row">Reddit<\/th>/, 'Reddit, pushed by the Devvit app, has a row and a switch');
  const redditOff = await (await post('/admin/social', { do: 'platform-off', platform: 'reddit', _csrf: ME().csrf })).text();
  assert.match(redditOff, /Reddit is switched off/);
  await post('/admin/social', { do: 'platform-on', platform: 'reddit', _csrf: ME().csrf });
  const off = await (await post('/admin/social', { do: 'platform-off', platform: 'bluesky', _csrf: ME().csrf })).text();
  assert.match(off, /Bluesky is switched off: it leaves the Social page, the home page and the Work page/);
  assert.match(off, /Switched off/);
  assert.deepEqual(calls.filter((call) => call.path === '/social/platform').at(-1).body, { platform: 'bluesky', shown: false });
  assert.match(await (await post('/admin/social', { do: 'platform-on', platform: 'bluesky', _csrf: ME().csrf })).text(), /Bluesky will show on the site again/);
  const refused = await post('/admin/social', { do: 'platform-off', platform: 'myspace', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'social.platform.%' ORDER BY id`).all()).results.map((row) => `${row.action} ${row.target}`);
  assert.deepEqual(audit, ['social.platform.off reddit', 'social.platform.on reddit', 'social.platform.off bluesky', 'social.platform.on bluesky']);
});

test('Platform integrations lists every provider with its state, recommendations, filters, columns and details, and never shows a credential', async () => {
  const html = await (await get('/admin/integrations')).text();
  assert.match(html, /<h1>Platform integrations<\/h1>/);
  assert.match(html, /Manage application credentials, authentication providers, callback endpoints, permissions and connected platform services\./);
  for (const name of ['TikTok', 'Twitch', 'Instagram', 'Kick', 'YouTube', 'Bluesky', 'GitHub', 'Google', 'Discord', 'Facebook Pages', 'Threads', 'Mastodon', 'Telegram', 'Reddit', 'Microsoft', 'LinkedIn', 'Spotify', 'Custom OpenID Connect']) {
    assert.match(html, new RegExp(`<span class="pi-name">${name}</span>`), name);
  }
  assert.match(html, /TikTok: the connection has expired\. Reconnect it\./, 'an expired grant is the first recommendation');
  assert.match(html, /Instagram isn’t linked, so it’s hidden on the Social page and the home feed\./);
  assert.match(html, /Discord: credentials are missing/);
  assert.match(html, /\/admin\/oauth\/tiktok\/callback/, 'the redirect URI to register');
  assert.doesNotMatch(html, /synthetic-private-value|test-secret-ending/, 'no credential value, not even part of one');
  assert.doesNotMatch(html, / style="/, 'nothing needs an inline style the policy would block');
  assert.match(html, /<form method="post" action="\/admin\/connect\/tiktok" class="inline">/);

  const searched = await (await get('/admin/integrations?q=tik')).text();
  // TikTok (reading) and TikTok posting (Autopost's photo posts) are separate connections.
  assert.equal((searched.match(/<tr class="pi-row/g) ?? []).length, 2);
  assert.match(searched, /<span class="pi-name">TikTok posting<\/span>/);
  const planned = await (await get('/admin/integrations?state=planned')).text();
  assert.doesNotMatch(planned, /<span class="pi-name">TikTok<\/span>/);
  assert.match(planned, /<span class="pi-name">Spotify<\/span>/);
  const narrow = await (await get('/admin/integrations?display=1&col=status')).text();
  assert.doesNotMatch(narrow, /<th scope="col">Client ID<\/th>/);
  assert.match(narrow, /<th scope="col">Status<\/th>/);

  const opened = await (await get('/admin/integrations?open=twitch')).text();
  assert.match(opened, /<tr class="pi-detail">/);
  assert.match(opened, /<input type="text" readonly value="https:\/\/akasammythepuppy\.me\/admin\/oauth\/twitch\/callback">/);
  assert.match(opened, /https:\/\/akasammythepuppy\.me\/api\/twitch\/eventsub/);
  assert.match(opened, /moderator:read:followers/);

  const exported = await get('/admin/integrations/export.json');
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition'), /platform-integrations\.json/);
  const text = await exported.text();
  assert.doesNotMatch(text, /synthetic-private-value|test-secret-ending|••••/);
  const template = JSON.parse(text);
  assert.ok(template.integrations.some((item) => item.id === 'github' && item.callbacks.some((callback) => callback.url.endsWith('/api/hooks/github'))));
  assert.equal(template.integrations.find((item) => item.id === 'instagram').site.shown, false);

  const off = await (await post('/admin/integrations', { do: 'site-off', platform: 'bluesky', _csrf: ME().csrf })).text();
  assert.match(off, /Bluesky is switched off: it leaves the Social page and the home feed/);
  assert.deepEqual(calls.filter((call) => call.path === '/social/platform').at(-1).body, { platform: 'bluesky', shown: false });
  await post('/admin/integrations', { do: 'site-on', platform: 'bluesky', _csrf: ME().csrf });
  assert.equal((await post('/admin/integrations', { do: 'site-off', platform: 'github', _csrf: ME().csrf })).status, 400, 'only social feed platforms have a site switch');
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'integrations.site.%' ORDER BY id`).all()).results.map((row) => row.action);
  assert.deepEqual(audit, ['integrations.site.off', 'integrations.site.on']);
});

test('Platform integrations links each integration to the public accounts listed for it', async () => {
  const page = await (await get('/admin/integrations')).text();
  assert.match(page, /Listed on the Accounts page but not integrated yet: [^<]*X[^<]*Reddit/);
  assert.match(page, /<a href="\/admin\/integrations\?state=listed"><strong>\d+<\/strong> on the Accounts page<\/a>/);
  const tiktok = await (await get('/admin/integrations?open=tiktok')).text();
  assert.match(tiktok, /<dt>Public accounts<\/dt><dd><ul class="pi-accounts"><li><a href="https:\/\/www\.tiktok\.com\/@akasammythepuppy"[^>]*>@akasammythepuppy<\/a> <span class="sub">official<\/span><\/li><li><a href="https:\/\/www\.tiktok\.com\/@alphapupsammy"/);
  const google = await (await get('/admin/integrations?open=google')).text();
  assert.match(google, /None on the Accounts page/);
  const listed = await (await get('/admin/integrations?state=listed')).text();
  assert.match(listed, /<span class="pi-name">Steam<\/span>/);
  assert.doesNotMatch(listed, /<span class="pi-name">Google<\/span>/);
});

test('Platform integrations runs a provider test, shows its checks, and flags a failed one', async () => {
  const page = await (await get('/admin/integrations')).text();
  assert.match(page, /Kick: the last test failed at grant \(There is no grant: connect the account\.\)/);
  assert.match(page, /<span class="pi-tested bad"[^>]*>Test failed<\/span>/);
  const kick = await (await get('/admin/integrations?open=kick')).text();
  assert.match(kick, /<span class="pi-check-id">grant<\/span><span class="pi-requirement">There is no grant: connect the account\.<\/span><\/span><span class="tag bad">Fail<\/span>/);
  assert.match(kick, /<button class="small" type="submit" name="do" value="test">Run test<\/button>/);
  const planned = await (await get('/admin/integrations?open=spotify')).text();
  assert.doesNotMatch(planned, /value="test"/, 'a planned provider has no test');

  const ran = await post('/admin/integrations?open=twitch', { do: 'test', platform: 'twitch', _csrf: ME().csrf });
  const ranHtml = await ran.text();
  assert.equal(ran.status, 200);
  assert.match(ranHtml, /Twitch: the test passed\./);
  assert.match(ranHtml, /<span class="pi-check-id">identity<\/span><span class="pi-requirement">Signed in as akasammythepuppy\.<\/span>/);
  assert.match(ranHtml, /<span class="tag">Skipped<\/span>/);
  assert.deepEqual(calls.filter((call) => call.path === '/integrations/test').at(-1).body, { provider: 'twitch' });
  const again = await post('/admin/integrations', { do: 'test', platform: 'twitch', _csrf: ME().csrf });
  assert.equal(again.status, 429);
  assert.match(await again.text(), /tested a moment ago/);
  assert.equal((await post('/admin/integrations', { do: 'test', platform: 'spotify', _csrf: ME().csrf })).status, 400, 'planned providers are refused before the site is asked');
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action = 'integrations.test' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.target), ['twitch']);
});

test('Alert rules are added, listed, turned off and deleted, each audited, and refuse a rule with no channel', async () => {
  const refused = await post('/admin/webhooks/rules', { do: 'save', name: 'Nowhere', events: 'monitor.down', _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /Choose at least one channel to send to\./);
  const added = await (await post('/admin/webhooks/rules', { do: 'save', name: 'Outages to Discord', events: 'monitor.down', repos: 'foulfoxhacks/betteryts', channel_ids: 'discord-alerts', enabled: '1', _csrf: ME().csrf })).text();
  assert.match(added, /Added “Outages to Discord”\./);
  const rule = await db.prepare(`SELECT * FROM notify_rules WHERE name = 'Outages to Discord'`).first();
  assert.deepEqual([rule.events, rule.repos, rule.channel_ids, rule.enabled], ['["monitor.down"]', '["foulfoxhacks/betteryts"]', '["discord-alerts"]', 1]);
  const list = await (await get('/admin/webhooks/rules')).text();
  assert.match(list, /<strong>Outages to Discord<\/strong>/);
  assert.match(list, /name="_csrf"/);
  assert.match(await (await get(`/admin/webhooks/rules?edit=${rule.id}`)).text(), /Change “Outages to Discord”/);
  assert.match(await (await post('/admin/webhooks/rules', { do: 'disable', id: String(rule.id), _csrf: ME().csrf })).text(), /is off\./);
  assert.match(await (await post('/admin/webhooks/rules', { do: 'delete', id: String(rule.id), _csrf: ME().csrf })).text(), /Deleted “Outages to Discord”\./);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'webhooks.rule.%' ORDER BY id`).all()).results.map((row) => row.action);
  assert.deepEqual(audit, ['webhooks.rule.create', 'webhooks.rule.disable', 'webhooks.rule.delete']);
});

// ---------------------------------------------------------------------------- forms and the inbox

test('Forms: a form is made, checked, shown with its markup, switched and deleted, each audited', async () => {
  const empty = await (await get('/admin/forms')).text();
  assert.match(empty, /No forms yet/);
  assert.doesNotMatch(empty, / style="/, 'nothing needs an inline style the policy would block');
  const blank = await (await get('/admin/forms/new')).text();
  assert.match(blank, /name="field_2_label"/, 'three blank rows for fields');
  assert.doesNotMatch(blank, / style="/);
  const fields = { _csrf: ME().csrf, rows: '3', name: 'Contact <b>', slug: 'contact', submitLabel: '', successPath: '', rateLimit: '30',
    field_0_key: 'message', field_0_label: 'Your <i>message</i>', field_0_type: 'textarea', field_0_required: '1',
    field_1_key: 'topic', field_1_label: 'Topic', field_1_type: 'select', field_1_options: 'Collab\nOther' };
  const refused = await post('/admin/forms/new', { ...fields, slug: 'blocklists' });
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /is a console page/);
  const made = await post('/admin/forms/new', fields);
  assert.equal(made.status, 303);
  assert.equal(made.headers.get('location'), '/admin/forms/contact?saved=created');
  const page = await (await get('/admin/forms/contact?saved=created')).text();
  assert.match(page, /Form made/);
  assert.match(page, /&lt;form method=&quot;post&quot; action=&quot;\/api\/forms\/contact&quot;&gt;/, 'the markup is shown as text');
  assert.match(page, /Your &amp;lt;i&amp;gt;message&amp;lt;\/i&amp;gt;/, 'a label is escaped in the markup and again on the page');
  assert.doesNotMatch(page, />Your <i>message/, 'never as markup outside an attribute');
  const row = await db.prepare(`SELECT enabled, fields FROM forms WHERE slug = 'contact'`).first();
  assert.equal(row.enabled, 0, 'a form starts off');
  assert.equal(JSON.parse(row.fields).length, 2);
  assert.equal((await get('/admin/forms/no-such-form')).status, 404);
  const list = await (await get('/admin/forms')).text();
  assert.match(list, /<strong>Contact &lt;b&gt;<\/strong>/);
  const id = String((await db.prepare(`SELECT id FROM forms WHERE slug = 'contact'`).first()).id);
  assert.match(await (await post('/admin/forms', { do: 'enable', id, _csrf: ME().csrf })).text(), /takes submissions again/);
  assert.equal((await db.prepare(`SELECT enabled FROM forms WHERE slug = 'contact'`).first()).enabled, 1);
  assert.equal((await post('/admin/forms', { do: 'enable', id: '999', _csrf: ME().csrf })).status, 400);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'forms.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((item) => `${item.action} ${item.target}`), ['forms.create contact', 'forms.enable contact']);
});

test('Inbox: form submissions, guestbook messages and reports in one list, opened, marked in bulk and deleted', async () => {
  const form = await db.prepare(`SELECT id FROM forms WHERE slug = 'contact'`).first();
  const SUB = ['aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002'];
  await db.prepare(`INSERT INTO form_submissions (id, form_id, form_slug, data, received_at, state, spam_score, spam_reasons, content_hash, updated_at) VALUES
    (?, ?, 'contact', '{"message":"Hello <script>alert(1)</script>","topic":"Collab"}', '2026-12-20T10:00:00.000Z', 'new', 0, '[]', 'h1', '2026-12-20T10:00:00.000Z'),
    (?, ?, 'contact', '{"message":"spam spam","topic":"Other"}', '2026-12-19T10:00:00.000Z', 'spam', 10, '[{"code":"honeypot","label":"The hidden field was filled in","points":10}]', 'h2', '2026-12-19T10:00:00.000Z')`)
    .bind(SUB[0], form.id, SUB[1], form.id).run();
  const html = await (await get('/admin/inbox')).text();
  assert.doesNotMatch(html, / style="/);
  assert.match(html, /Hello &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(html, /spam spam/, 'spam is left out unless asked for');
  assert.match(html, /Guestbook/);
  assert.match(html, /Reports/);
  assert.ok(calls.some((call) => call.path === '/guestbook') && calls.some((call) => call.path === '/reports'), 'the guestbook and reports come from the site Worker');
  const spam = await (await get('/admin/inbox?state=spam')).text();
  assert.match(spam, /spam spam/);
  const opened = await (await get(`/admin/inbox?state=spam&open=forms:${SUB[1]}`)).text();
  assert.match(opened, /The hidden field was filled in/);
  assert.match(opened, /<dt>Your &lt;i&gt;message&lt;\/i&gt;<\/dt>/, 'fields are shown with the form’s labels');
  const onlyForms = await (await get('/admin/inbox?source=forms')).text();
  assert.doesNotMatch(onlyForms, /Fennec/);

  const none = await post('/admin/inbox', { do: 'mark', state: 'read', _csrf: ME().csrf });
  assert.equal(none.status, 400);
  const marked = await post('/admin/inbox', { do: 'mark', state: 'archived', item: `forms:${SUB[0]}`, _csrf: ME().csrf });
  assert.equal(marked.status, 200);
  assert.match(await marked.text(), /Marked 1 message archived/);
  assert.equal((await db.prepare('SELECT state FROM form_submissions WHERE id = ?').bind(SUB[0]).first()).state, 'archived');
  const body = new URLSearchParams([['_csrf', ME().csrf], ['do', 'mark'], ['state', 'spam'], ['item', `guestbook:${GB[0]}`], ['item', `reports:${REPORT[1]}`], ['item', 'evil:1']]);
  const bulk = await mf.dispatchFetch(`${SITE}/admin/inbox`, { method: 'POST', redirect: 'manual', ...as(ME(), { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE } }), body: body.toString() });
  assert.match(await bulk.text(), /Marked 2 messages spam/);
  const states = (await db.prepare('SELECT source, state FROM inbox_states ORDER BY source').all()).results;
  assert.deepEqual(states.map((item) => `${item.source} ${item.state}`), ['guestbook spam', 'reports spam']);

  const deleted = await post('/admin/inbox', { do: 'delete', item: `forms:${SUB[1]}`, _csrf: ME().csrf });
  assert.match(await deleted.text(), /Deleted\./);
  assert.equal(await db.prepare('SELECT id FROM form_submissions WHERE id = ?').bind(SUB[1]).first(), null);
  assert.equal((await post('/admin/inbox', { do: 'approve', item: `forms:${SUB[0]}`, _csrf: ME().csrf })).status, 400, 'only a guestbook message can be approved');
  const audit = (await db.prepare(`SELECT action, target, detail FROM audit_log WHERE action LIKE 'inbox.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((item) => item.action), ['inbox.mark', 'inbox.mark', 'inbox.delete']);
  assert.doesNotMatch(JSON.stringify(audit), /Hello|spam spam/, 'no message text in the activity log');
});

test('Blocklists: entries are added, refused when malformed, and removed, each audited', async () => {
  assert.match(await (await get('/admin/forms/blocklists')).text(), /Nothing on this list/);
  const bad = await post('/admin/forms/blocklists', { do: 'add', kind: 'domain', value: 'not a domain', _csrf: ME().csrf });
  assert.equal(bad.status, 400);
  const added = await post('/admin/forms/blocklists', { do: 'add', kind: 'domain', value: 'https://www.Spam.Example/x', note: '<b>why</b>', _csrf: ME().csrf });
  const html = await added.text();
  assert.match(html, /Blocked spam\.example/);
  assert.match(html, /&lt;b&gt;why&lt;\/b&gt;/);
  const row = await db.prepare(`SELECT id FROM inbox_blocklist WHERE value = 'spam.example'`).first();
  assert.match(await (await post('/admin/forms/blocklists', { do: 'remove', id: String(row.id), _csrf: ME().csrf })).text(), /Removed spam\.example/);
  const audit = (await db.prepare(`SELECT action, target FROM audit_log WHERE action LIKE 'blocklists.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((item) => `${item.action} ${item.target}`), ['blocklists.add domain spam.example', 'blocklists.remove domain spam.example']);
});

test('Spam and retention: settings are saved, and removing now needs the typed confirmation and goes through the site Worker', async () => {
  const html = await (await get('/admin/inbox/settings')).text();
  assert.doesNotMatch(html, / style="/);
  assert.match(html, /Due now: 3 form submissions \(1 spam\)/);
  assert.equal((await post('/admin/inbox/settings', { do: 'save', threshold: '0', _csrf: ME().csrf })).status, 400);
  const saved = await post('/admin/inbox/settings', { do: 'save', threshold: '7', retention_forms: '180', retention_spam: '14', retention_guestbook: '30', retention_reports: '60', _csrf: ME().csrf });
  assert.match(await saved.text(), /Saved\./);
  assert.deepEqual(JSON.parse((await db.prepare(`SELECT value FROM inbox_settings WHERE key = 'retention'`).first()).value), { forms: 180, spam: 14, guestbook: 30, reports: 60 });
  const before = calls.filter((call) => call.path === '/inbox/purge').length;
  const unconfirmed = await post('/admin/inbox/settings', { do: 'purge', confirm: 'yes', _csrf: ME().csrf });
  assert.equal(unconfirmed.status, 400);
  assert.equal(calls.filter((call) => call.path === '/inbox/purge').length, before, 'nothing is asked without the confirmation');
  const purged = await post('/admin/inbox/settings', { do: 'purge', confirm: 'Remove', _csrf: ME().csrf });
  assert.match(await purged.text(), /Removed 3 form submissions \(1 spam\), 0 guestbook messages and 0 reports\./);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action IN ('inbox.settings', 'inbox.purge') ORDER BY id`).all()).results.map((item) => item.action);
  assert.deepEqual(audit, ['inbox.settings', 'inbox.purge']);
});

// ---- Media library (phase 4) -------------------------------------------------------------------

/** A multipart upload, as the page's script sends it: the CSRF token in a header. */
async function upload(files, fields = {}, headers = {}) {
  const form = new FormData();
  if (files.original) form.append('original', new Blob([files.original]), 'original');
  for (const variant of files.variants ?? []) form.append('variant', new Blob([variant]), 'variant.webp');
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const encoded = new Response(form);
  return mf.dispatchFetch(`${SITE}/admin/api/media/upload`, {
    method: 'POST',
    redirect: 'manual',
    ...as(ME(), { headers: { 'content-type': encoded.headers.get('content-type'), origin: SITE, 'x-csrf-token': ME().csrf, ...headers } }),
    body: Buffer.from(await encoded.arrayBuffer())
  });
}
const sha = async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');

test('Media library starts empty with its meter and upload form, under Content, with no inline styles', async () => {
  const response = await get('/admin/media');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h1>Media library<\/h1>/);
  assert.match(html, /No images yet/);
  assert.match(html, /<strong>0 bytes<\/strong> of 2\.0 GB used/);
  assert.match(html, /data-media-upload data-max="15728640" data-widths="640,1280,1920"/);
  assert.match(html, /<a href="\/admin\/media" aria-current="page"><svg class="nav-icon"[^>]*>[^]*?<\/svg>Media library<\/a>/);
  assert.match(html, /<script type="module" src="\/_admin\/[^"]+\.js"><\/script>|<script type="module">/, 'the upload script comes from Astro');
  assert.doesNotMatch(html, / style="/, 'nothing needs an inline style the policy would block');
  assert.doesNotMatch(html, / on[a-z]+="/, 'no inline handlers');
});

test('an upload is checked by its bytes, stored by its hash in R2 and D1 with its variants, and audited', async () => {
  const original = png(2000, 1000);
  const variant = webp(640, 320);
  const response = await upload({ original, variants: [variant] }, { name: 'Banner <b>.png', alt: '' });
  assert.equal(response.status, 200);
  const answer = await response.json();
  const hash = await sha(original);
  assert.deepEqual(answer, { ok: true, created: true, hash, href: `/admin/media/${hash}`, message: 'Uploaded. Add its alt text before using it.' });
  assert.ok(await media.get(hash), 'the original is in R2 under its hash');
  const stored = await media.get(await sha(variant));
  assert.equal(stored.httpMetadata.contentType, 'image/webp');
  const row = await db.prepare('SELECT name, content_type, width, height, alt, created_by FROM media_items WHERE hash = ?').bind(hash).first();
  assert.deepEqual({ ...row }, { name: 'Banner <b>.png', content_type: 'image/png', width: 2000, height: 1000, alt: '', created_by: 'foulfoxhacks' });
  const [entry, ...rest] = await auditOf('media.upload');
  assert.equal(rest.length, 0);
  assert.equal(entry.target, hash);
  assert.deepEqual(JSON.parse(entry.detail), { name: 'Banner <b>.png', type: 'image/png', bytes: original.length + variant.length, variants: [640], alt: false });
  const again = await (await upload({ original })).json();
  assert.equal(again.created, false, 'the same bytes are stored once');
  assert.equal((await auditOf('media.upload')).length, 1);
});

test('uploads are refused for SVG, leftover camera data, a wrong variant, a missing token or a full library, and audit nothing', async () => {
  const cases = [
    [{ original: svg() }, 400, /SVG files can carry script/],
    [{ original: jpeg(1200, 800, { gps: true }) }, 400, /location \(GPS\) data/],
    [{ original: jpeg(1200, 800), variants: [png(640, 427)] }, 400, /isn’t a WebP image/],
    [{ original: jpeg(1200, 800), variants: [webp(1920, 1280)] }, 400, /isn’t smaller than the original/],
    [{}, 400, /Choose an image/]
  ];
  for (const [files, status, reason] of cases) {
    const response = await upload(files);
    assert.equal(response.status, status, String(reason));
    assert.match((await response.json()).error, reason);
  }
  const noToken = await upload({ original: jpeg(100, 100) }, {}, { 'x-csrf-token': 'stolen' });
  assert.equal(noToken.status, 403);
  // Fill the library to its limit with a row standing for a large image.
  await db.prepare(`INSERT INTO media_items (hash, name, content_type, bytes, width, height, alt, created_at, created_by, updated_at)
    VALUES (?, 'huge.jpg', 'image/jpeg', ?, 10, 10, 'Huge', '2026-01-01T00:00:00Z', 'test', '2026-01-01T00:00:00Z')`).bind('f'.repeat(64), 2 * 1024 * 1024 * 1024).run();
  const full = await upload({ original: jpeg(100, 100, { seed: 7 }) });
  assert.equal(full.status, 413);
  assert.match((await full.json()).error, /past its limit of 2\.0 GB/);
  await db.prepare('DELETE FROM media_items WHERE hash = ?').bind('f'.repeat(64)).run();
  assert.equal((await auditOf('media.upload')).length, 1, 'only the earlier successful upload');
});

test('the library lists, searches and filters images, escaped, and the console serves their files privately', async () => {
  const hash = await sha(png(2000, 1000));
  const html = await (await get('/admin/media')).text();
  assert.match(html, /Banner &lt;b&gt;\.png/);
  assert.match(html, /Needs alt text/);
  assert.match(html, new RegExp(`<img src="/admin/api/media/file/${await sha(webp(640, 320))}"`), 'the thumbnail is the smallest copy');
  const list = await (await get('/admin/media?view=list&type=png')).text();
  assert.match(list, /<table>/);
  assert.match(list, new RegExp(`href="/admin/media/${hash}"`));
  assert.match(await (await get('/admin/media?q=nothing-like-it')).text(), /No images match/);
  assert.match(await (await get('/admin/media?type=gif')).text(), /No images match/);
  const file = await get(`/admin/api/media/file/${hash}`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'image/png');
  assert.equal(file.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(new Uint8Array(await file.arrayBuffer()), png(2000, 1000));
  assert.equal((await get(`/admin/api/media/file/${'0'.repeat(64)}`)).status, 404);
});

test('an image’s page saves alt text with an audit entry, then shows its addresses and where it is used', async () => {
  const hash = await sha(png(2000, 1000));
  const variantHash = await sha(webp(640, 320));
  data.report.media = [{ key: variantHash, kind: 'blog', label: 'A post <i>', href: '/admin/content/edit?file=blog%2F2026-11-04-back-to-streaming.md' }];
  const before = await (await get(`/admin/media/${hash}`)).text();
  assert.match(before, /can’t be used until it has alt text/);
  assert.doesNotMatch(before, /\/media\/[0-9a-f]{64}<\/code>/, 'no address before alt text');
  const tooLong = await post(`/admin/media/${hash}`, { do: 'alt', alt: 'x'.repeat(301), _csrf: ME().csrf });
  assert.equal(tooLong.status, 400);
  assert.equal((await auditOf('media.alt')).length, 0);
  const saved = await post(`/admin/media/${hash}`, { do: 'alt', alt: 'A banner <script>', _csrf: ME().csrf });
  assert.equal(saved.status, 200);
  const page = await saved.text();
  assert.match(page, /Saved the alt text/);
  assert.match(page, /A banner &lt;script&gt;/);
  assert.match(page, new RegExp(`https://akasammythepuppy.me/media/${hash}`));
  assert.match(page, new RegExp(`/media/${variantHash} 640w`));
  assert.match(page, /A post &lt;i&gt;/);
  const [entry] = await auditOf('media.alt');
  assert.equal(entry.target, hash);
  assert.deepEqual(JSON.parse(entry.detail), { had: false, has: true, length: 'A banner <script>'.length });
  assert.equal((await get(`/admin/media/${'0'.repeat(64)}`)).status, 404);
});

test('unused media lists only what nothing uses, refuses to delete a used image, and deletes behind a confirmation with an audit entry', async () => {
  const used = await sha(png(2000, 1000));
  const spareBytes = jpeg(800, 600, { seed: 3 });
  await upload({ original: spareBytes }, { name: 'spare.jpg', alt: 'Spare' });
  const spare = await sha(spareBytes);
  const html = await (await get('/admin/media/orphans')).text();
  assert.match(html, /spare\.jpg/);
  assert.doesNotMatch(html, /Banner &lt;b&gt;/);
  assert.match(html, /<details class="confirm">/);
  const refused = await post('/admin/media/orphans', { do: 'delete', hash: used, _csrf: ME().csrf });
  assert.equal(refused.status, 400);
  assert.match(await refused.text(), /is used in 1 place now, so it was kept/);
  assert.ok(await media.get(used));
  const deleted = await post('/admin/media/orphans', { do: 'delete', hash: spare, from: 'detail', _csrf: ME().csrf });
  assert.equal(deleted.status, 303);
  assert.equal(deleted.headers.get('location'), `/admin/media/${spare}?deleted=1`);
  assert.equal(await media.get(spare), null);
  assert.equal(await db.prepare('SELECT 1 FROM media_items WHERE hash = ?').bind(spare).first(), null);
  const audit = await auditOf('media.delete');
  assert.deepEqual(audit.map((row) => row.target), [spare]);
  assert.equal(JSON.parse(audit[0].detail).name, 'spare.jpg');
  // Without a readable report nothing is called unused, and nothing is deleted.
  siteDown = true;
  const blind = await post('/admin/media/orphans', { do: 'delete-all', _csrf: ME().csrf });
  siteDown = false;
  assert.equal(blind.status, 400);
  assert.match(await blind.text(), /Nothing was deleted/);
  assert.equal((await auditOf('media.delete')).length, 1);
});

test('Media storage shows the set-up, saves the limit with an audit entry, and refuses one out of bounds', async () => {
  const html = await (await get('/admin/media/settings')).text();
  assert.match(html, /<span class="tag ok">Present<\/span>[^]*<span class="tag ok">Present<\/span>/);
  const low = await post('/admin/media/settings', { quota_mb: '10', _csrf: ME().csrf });
  assert.equal(low.status, 400);
  assert.match(await low.text(), /lower than 50 MB/);
  const saved = await post('/admin/media/settings', { quota_mb: '500', _csrf: ME().csrf });
  assert.match(await saved.text(), /The library’s limit is 500 MB now\./);
  assert.deepEqual((await auditOf('media.quota')).map((row) => JSON.parse(row.detail)), [{ bytes: 500 * 1024 * 1024 }]);
  assert.match(await (await get('/admin/media')).text(), /of 500 MB used/);
});

// ---------------------------------------------------------------------------- content workflow

const DRAFT_FILE = 'changelog/2026-11-12-unfinished.md';
const auditRows = async (action) => (await db.prepare('SELECT action, target, detail FROM audit_log WHERE action LIKE ? ORDER BY id').bind(action).all()).results;

test('review states move a draft from the editor, are audited, and show and filter in the library', async () => {
  const skip = await post('/admin/content/review', { _csrf: ME().csrf, file: DRAFT_FILE, state: 'approved' });
  assert.equal(skip.status, 400, 'a draft cannot skip review');
  assert.match(await skip.text(), /straight to approved/);
  const moved = await post('/admin/content/review', { _csrf: ME().csrf, file: DRAFT_FILE, state: 'in_review', note: 'Ready <b>' });
  assert.equal(moved.status, 303);
  assert.match(moved.headers.get('location'), /review=in_review#workflow$/);
  const [row] = await auditRows('content.review');
  assert.equal(row.target, DRAFT_FILE);
  assert.deepEqual(JSON.parse(row.detail), { from: 'draft', to: 'in_review' });
  const library = await (await get('/admin/content?status=in_review')).text();
  assert.match(library, /Unfinished/);
  assert.match(library, /In review/);
  assert.match(library, /by foulfoxhacks/);
  assert.doesNotMatch(library, /A post &lt;b&gt;bold/, 'the published post is filtered out');
  const forged = await post('/admin/content/review', { file: DRAFT_FILE, state: 'draft' });
  assert.equal(forged.status, 403, 'no CSRF token, no change');
});

test('saved views are kept per person and listed in the library', async () => {
  const saved = await post('/admin/content/views', { _csrf: ME().csrf, do: 'save', name: 'Waiting', query: '?status=in_review&evil=<x>' });
  assert.equal(saved.status, 303);
  assert.equal(saved.headers.get('location'), '/admin/content?status=in_review&done=view-saved');
  const library = await (await get('/admin/content')).text();
  assert.match(library, /Saved views/);
  assert.match(library, /href="\/admin\/content\?status=in_review">Waiting</);
  const [row] = await auditRows('content.view.save');
  assert.deepEqual(JSON.parse(row.detail), { query: '?status=in_review' });
  const empty = await post('/admin/content/views', { _csrf: ME().csrf, do: 'save', name: 'Everything', query: '' });
  assert.equal(empty.status, 400);
});

test('tags are added, assigned in the editor, renamed, merged and deleted, each audited', async () => {
  for (const label of ['Worlds', 'Avatars']) assert.equal((await post('/admin/content/tags', { _csrf: ME().csrf, do: 'create', label, slug: '', description: `About ${label} <i>` })).status, 200);
  const page = await (await get('/admin/content/tags')).text();
  assert.match(page, /About Worlds &lt;i&gt;/);
  assert.equal((page.match(/<h1/g) ?? []).length, 1);
  const duplicate = await post('/admin/content/tags', { _csrf: ME().csrf, do: 'create', label: 'worlds' });
  assert.equal(duplicate.status, 400);
  const assigned = await post('/admin/content/tags', { _csrf: ME().csrf, do: 'assign', file: DRAFT_FILE, tags: 'worlds' });
  assert.equal(assigned.status, 303);
  assert.match((await (await get('/admin/content?tag=worlds')).text()), /Unfinished/);
  assert.equal((await post('/admin/content/tags', { _csrf: ME().csrf, do: 'update', original: 'worlds', label: 'VR Worlds', slug: 'vr-worlds', description: '' })).status, 200);
  assert.match((await (await get('/admin/content?tag=vr-worlds')).text()), /Unfinished/, 'a renamed slug keeps its entries');
  const merged = await post('/admin/content/tags', { _csrf: ME().csrf, do: 'merge', from: 'vr-worlds', into: 'avatars' });
  assert.match(await merged.text(), /1 entry moved/);
  const deleted = await post('/admin/content/tags', { _csrf: ME().csrf, do: 'delete', original: 'avatars' });
  assert.match(await deleted.text(), /took it off 1 entry/);
  assert.deepEqual((await auditRows('taxonomy.tags.%')).map((row) => row.action), ['taxonomy.tags.create', 'taxonomy.tags.create', 'taxonomy.tags.assign', 'taxonomy.tags.update', 'taxonomy.tags.merge', 'taxonomy.tags.delete']);
});

test('a bulk action shows what will change first, then applies with one audit record', async () => {
  await post('/admin/content/tags', { _csrf: ME().csrf, do: 'create', label: 'Batch' });
  const files = ['blog/2026-11-04-back-to-streaming.md', DRAFT_FILE];
  const fields = new URLSearchParams({ _csrf: ME().csrf, action: 'tag-add', tag: 'batch', back: '?collection=changelog' });
  for (const file of files) fields.append('files', file);
  const before = (await auditRows('content.bulk.%')).length;
  const confirm = await mf.dispatchFetch(`${SITE}/admin/content/bulk`, { method: 'POST', redirect: 'manual', ...as(ME(), { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE } }), body: fields.toString() });
  const html = await confirm.text();
  assert.equal(confirm.status, 200);
  assert.match(html, /Confirm the change/);
  assert.match(html, /Confirm for 2 entries/);
  assert.equal((await auditRows('content.bulk.%')).length, before, 'nothing is audited before confirming');
  fields.set('confirm', '1');
  const done = await mf.dispatchFetch(`${SITE}/admin/content/bulk`, { method: 'POST', redirect: 'manual', ...as(ME(), { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE } }), body: fields.toString() });
  assert.match(await done.text(), /2 entries were changed/);
  const rows = await auditRows('content.bulk.%');
  assert.equal(rows.length, before + 1, 'one record for the batch');
  assert.equal(rows.at(-1).action, 'content.bulk.tag-add');
  assert.deepEqual(JSON.parse(rows.at(-1).detail).files, files);

  const schedule = new URLSearchParams({ _csrf: ME().csrf, action: 'schedule', publishAt: '2031-01-02T09:30', files: DRAFT_FILE });
  const refused = await mf.dispatchFetch(`${SITE}/admin/content/bulk`, { method: 'POST', redirect: 'manual', ...as(ME(), { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE } }), body: schedule.toString() });
  assert.equal(refused.status, 400, 'an entry in review is not approved, so it cannot be scheduled');
  assert.match(await refused.text(), /Only approved drafts can be scheduled/);
  await post('/admin/content/review', { _csrf: ME().csrf, file: DRAFT_FILE, state: 'approved' });
  schedule.set('confirm', '1');
  calls.length = 0;
  const scheduled = await mf.dispatchFetch(`${SITE}/admin/content/bulk`, { method: 'POST', redirect: 'manual', ...as(ME(), { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: SITE } }), body: schedule.toString() });
  assert.match(await scheduled.text(), /Committed as <code>ddddddd<\/code>/);
  assert.deepEqual(calls.find((call) => call.path === '/content/bulk').body, { action: 'schedule', files: [DRAFT_FILE], publishAt: '2031-01-02T09:30' });
  assert.deepEqual(JSON.parse((await auditRows('content.bulk.schedule')).at(-1).detail).commit, 'd'.repeat(40));
});

test('a preview link is asked of the site Worker, shown once, never audited, and can be withdrawn', async () => {
  const made = await post('/admin/content/preview', { _csrf: ME().csrf, do: 'create', file: DRAFT_FILE, hours: '24' });
  const html = await made.text();
  assert.equal(made.status, 200);
  assert.match(html, /\/preview\/draft\/f{32}\.2000000000\.s{43}/);
  assert.match(html, /Unfinished &lt;b&gt;/);
  const [row] = await auditRows('content.preview.create');
  assert.doesNotMatch(row.detail, /preview\/draft|s{43}/, 'the link is never in the audit log');
  const published = await post('/admin/content/preview', { _csrf: ME().csrf, do: 'create', file: 'blog/2026-11-04-back-to-streaming.md' });
  assert.equal(published.status, 400);
  await db.prepare(`INSERT INTO draft_previews (id, file, collection, title, summary, body, created_by, created_at, expires_at) VALUES (?, ?, 'changelog', 'T', '', 'B', 'foulfoxhacks', ?, ?)`)
    .bind('a'.repeat(32), DRAFT_FILE, new Date().toISOString(), new Date(Date.now() + 3600000).toISOString()).run();
  const listed = await (await get(`/admin/content/preview?file=${encodeURIComponent(DRAFT_FILE)}`)).text();
  assert.match(listed, /Withdraw/);
  const withdrawn = await post('/admin/content/preview', { _csrf: ME().csrf, do: 'revoke', file: DRAFT_FILE, id: 'a'.repeat(32) });
  assert.match(await withdrawn.text(), /no longer works/);
  assert.equal((await auditRows('content.preview.revoke')).length, 1);
});

test('the menu builder refuses a menu without the canonical pages, saves a working copy and publishes it', async () => {
  const page = await (await get('/admin/menu')).text();
  assert.equal((page.match(/<h1/g) ?? []).length, 1);
  assert.match(page, /value="\/about\/"/);
  const fields = (overrides = {}) => {
    const form = { _csrf: ME().csrf, do: 'save', split: '2', 'primary.count': '2', 'primary.0.href': '/about/', 'primary.0.label': 'About', 'primary.0.order': '1', 'primary.1.href': '/work/', 'primary.1.label': 'Work', 'primary.1.order': '2',
      'footer.count': '7', 'legal.count': '2', 'legal.0.href': '/privacy/', 'legal.0.label': 'Privacy', 'legal.1.href': '/terms/', 'legal.1.label': 'Terms' };
    ['/', '/community/', '/schedule/', '/live/', '/connect/', '/blog/', '/changelog/'].forEach((href, index) => Object.assign(form, { [`footer.${index}.href`]: href, [`footer.${index}.label`]: `Page ${index}`, [`footer.${index}.order`]: String(index + 1), [`footer.${index}.column`]: '1' }));
    return { ...form, ...overrides };
  };
  const dropped = await post('/admin/menu', fields({ 'footer.6.remove': '1' }));
  assert.equal(dropped.status, 400);
  assert.match(await dropped.text(), /\/changelog\/ is a canonical page and must stay/);
  const unknown = await post('/admin/menu', fields({ 'primary.1.href': '/secret-page/' }));
  assert.match(await unknown.text(), /isn’t a page this site serves/);
  const saved = await post('/admin/menu', fields());
  assert.match(await saved.text(), /Saved as a working copy/);
  calls.length = 0;
  const published = await post('/admin/menu', { _csrf: ME().csrf, do: 'publish' });
  assert.match(await published.text(), /Committed as 9999999/);
  const sent = calls.find((call) => call.path === '/menu/publish').body.menu;
  assert.deepEqual(sent.primary.map((item) => item.href), ['/about/', '/work/']);
  assert.deepEqual((await auditRows('menu.%')).map((row) => row.action), ['menu.save', 'menu.publish']);
});

test('Analytics says which keys are missing and shows no figures', async () => {
  const response = await get('/admin/analytics?days=30');
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Not set up yet/);
  assert.match(html, /CF_ANALYTICS_TOKEN/);
  assert.doesNotMatch(html, /Page views<\/span>/);
  assert.equal(calls.filter((call) => call.path === '/analytics').at(-1).search, '?days=30');
});

test('merging categories goes through the site Worker and is audited with the commit', async () => {
  const unconfirmed = await post('/admin/content/taxonomy', { _csrf: ME().csrf, collection: 'changelog', from: 'fix', into: 'improvement' });
  assert.equal(unconfirmed.status, 400);
  const merged = await post('/admin/content/taxonomy', { _csrf: ME().csrf, collection: 'changelog', from: 'fix', into: 'improvement', confirm: '1' });
  assert.match(await merged.text(), /Merged “Fix” into “Improvement”: 1 entry moved/);
  const [row] = await auditRows('taxonomy.category.merge');
  assert.equal(JSON.parse(row.detail).commit, 'e'.repeat(40));
});

// Phase 7, SEO: the editor's search and sharing panel and the SEO report pages.
test('the editor shows the search and sharing panel: counters, self-canonical, previews, share image and signals, CSP-safe', async () => {
  const response = await get('/admin/content/edit?file=blog/2026-11-07-with-image.md');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h2 id="seo-title">Search and sharing<\/h2>/);
  assert.match(html, /data-count-for="searchTitle" data-max="60"[^>]*>18 \/ 60<\/output>/);
  assert.match(html, /data-count-for="description" data-max="160" data-min="50"[^>]*>170 \/ 160<\/output>/);
  assert.match(html, /class="counter over"/, 'a description over the limit is marked');
  assert.match(html, /<input id="seo-canonical" type="url" value="https:\/\/akasammythepuppy\.me\/blog\/back-to-streaming\/" readonly/);
  assert.match(html, /there is no noindex switch/);
  assert.match(html, /<p class="serp-title" data-preview="title">A post &lt;b&gt;bold&lt;\/b&gt; \| Sammy The Femboy Puppy<\/p>/);
  assert.match(html, /akasammythepuppy\.me › blog › back-to-streaming/);
  assert.match(html, /<img class="card-image" data-preview="image" src="\/assets\/images\/square\.png"/);
  assert.match(html, /<option value="\/assets\/images\/sammy-hero-1280\.webp"[^>]*>sammy-hero-1280\.webp · 1280 × 720<\/option>/);
  assert.match(html, /<option value="\/assets\/images\/square\.png"[^>]*selected[^>]*>/);
  assert.match(html, /id="imageAlt" name="imageAlt" type="text" maxlength="200" value="A <square>" /, 'the alt text stays inside its quoted attribute');
  assert.match(html, /Shape 1\.00:1 is far from 1\.91:1/);
  assert.match(html, /1 image has no alt text/);
  assert.match(html, /Heading level 3 follows level 1/);
  assert.match(html, /Same search title as another entry/, 'the build’s other entries are compared');
  assert.match(html, /<strong>BlogPosting<\/strong>: No dateModified/);
  assert.match(html, /<script type="module" src="\/_admin\/[^"]+\.js"><\/script>/, 'the panel’s script is a file Astro built, under the hashed policy');
  assert.doesNotMatch(html, /\sstyle="/, 'no inline style attributes');
  assert.doesNotMatch(html, /\son(input|change|click)=/, 'no inline handlers');
  assert.doesNotMatch(html, />[^<>"]*<b>bold<\/b>/, 'typed text is never markup outside a quoted attribute');

  const older = await (await get('/admin/content/edit?file=blog/2026-11-04-back-to-streaming.md')).text();
  assert.match(older, /share image is kept as it is/, 'an answer without the image never offers to clear it');
  assert.doesNotMatch(older, /name="image"/);
  const fresh = await (await get('/admin/content/new?collection=changelog')).text();
  assert.match(fresh, /name="image"/);
  assert.match(fresh, /Checked once the entry is published and built/);
});

test('publishing a share image sends the size from the build’s list, never the browser’s', async () => {
  calls.length = 0;
  const form = { collection: 'blog', file: 'blog/2026-11-07-with-image.md', sha: 'sha-7', title: 'With image', summary: 'S.', body: 'Body.', date: '2026-11-04', keywords: 'a\nb\nc', image: '/assets/images/sammy-hero-1280.webp', imageAlt: 'Sammy', imageWidth: '1', imageHeight: '1', _csrf: ME().csrf };
  assert.equal((await post('/admin/content/save', form)).status, 303);
  const sent = calls.find((call) => call.path === '/content/save').body.fields;
  assert.deepEqual([sent.image, sent.imageAlt, sent.imageWidth, sent.imageHeight], ['/assets/images/sammy-hero-1280.webp', 'Sammy', '1280', '720']);
  calls.length = 0;
  await post('/admin/content/save', { ...form, image: '/assets/images/unlisted.jpg', imageWidth: '640', imageHeight: '360' });
  const kept = calls.find((call) => call.path === '/content/save').body.fields;
  assert.deepEqual([kept.imageWidth, kept.imageHeight], ['640', '360'], 'an unlisted image keeps the size it had');
  calls.length = 0;
  const { image, imageAlt, imageWidth, imageHeight, ...without } = form;
  await post('/admin/content/save', without);
  assert.ok(!('image' in calls.find((call) => call.path === '/content/save').body.fields), 'no image field is invented');
});

test('structured data lists each page’s checks with reasons, escaped, and filters by the address', async () => {
  const html = await (await get('/admin/seo/structured-data')).text();
  assert.match(html, /<h1>Structured data<\/h1>/);
  assert.match(html, /Failing \(1\)/);
  assert.match(html, /<strong>Person<\/strong> <code>\/#sammy<\/code>: No name &lt;b&gt;here&lt;\/b&gt;/);
  const failing = await (await get('/admin/seo/structured-data?show=fail')).text();
  assert.doesNotMatch(failing, />\/blog\/back-to-streaming\/</);
  const entries = await (await get('/admin/seo/structured-data?show=entries')).text();
  assert.match(entries, />\/blog\/back-to-streaming\/</);
  assert.doesNotMatch(entries, />\/about\/<\/a>/);
  assert.equal((await post('/admin/seo/structured-data', { _csrf: ME().csrf })).status, 405);
});

test('the sitemap inspection flags a listed address with no page and lists indexable pages left out', async () => {
  await db.prepare(`INSERT INTO seo_links (target, kind, state, status, note, checked_at) VALUES ('/old-page/', 'internal', 'broken', 404, 'Not found', '2026-11-12T10:00:00Z')`).run();
  const html = await (await get('/admin/seo/sitemap')).text();
  assert.match(html, /<h1>Sitemap inspection<\/h1>/);
  assert.match(html, /No built page: it would answer 404/);
  assert.match(html, /Link checker: Not found \(HTTP 404\)/);
  assert.match(html, /<a href="https:\/\/akasammythepuppy\.me\/forgotten\/">\/forgotten\/<\/a>/);
  assert.doesNotMatch(html, /<a href="https:\/\/akasammythepuppy\.me\/es\/">\/es\/<\/a><\/span>/, 'a translation isn’t expected in the root sitemap');
  const flagged = await (await get('/admin/seo/sitemap?show=flagged')).text();
  assert.doesNotMatch(flagged, /<td data-label="Address"><a href="https:\/\/akasammythepuppy\.me\/about\/">/);
  await db.prepare('DELETE FROM seo_links').run();
});

test('content quality sorts and filters entries by their signals', async () => {
  const html = await (await get('/admin/seo/quality')).text();
  assert.match(html, /<h1>Content quality<\/h1>/);
  assert.match(html, /A post &lt;b&gt;bold&lt;\/b&gt;/);
  assert.match(html, /Search title is 61 characters/);
  assert.match(html, /href="\/admin\/content\/edit\?file=changelog%2F2026-11-09-an-entry\.md"/);
  const thin = await (await get('/admin/seo/quality?show=thin&sort=words')).text();
  assert.match(thin, /Unfinished/);
  assert.doesNotMatch(thin, />A post &lt;b&gt;bold&lt;\/b&gt;</, 'a 400-word post isn’t thin');
  assert.match(thin, /aria-current="page">Sort: Fewest words/);
  const odd = await (await get('/admin/seo/quality?sort=__proto__&show=constructor')).text();
  assert.match(odd, /aria-current="page">Sort: Most to fix/);
});

test('the crawler report shows visits, impostors and what each crawler is served, escaped', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  await db.prepare(`INSERT INTO crawler_visits (day, bot, path, status, verified, hits, noindex_hits, last_at) VALUES
    (?, 'googlebot', '/about/', 200, 'yes', 12, 0, ?), (?, 'googlebot', '/old/', 404, 'yes', 3, 0, ?), (?, 'googlebot', '/about/', 200, 'no', 5, 0, ?), (?, 'twitterbot', '/', 200, 'unknown', 2, 0, ?)`).bind(today, now, today, now, today, now, today, now).run();
  await db.prepare(`INSERT INTO crawler_state (id, cursor, pages, pass_started_at, polled_at) VALUES (1, 2, 4, ?, ?)`).bind(now, now).run();
  await db.prepare(`INSERT INTO crawler_pages (path, bot, checked_at, status, title, canonical, words, ms, same_as_browser, robots_allowed, issues) VALUES
    ('/about/', 'googlebot', ?, 200, 'Different <b>', 'https://akasammythepuppy.me/about/', 300, 40, 0, 1, '["differs"]'),
    ('/about/', 'gptbot', ?, 200, 'About', 'https://akasammythepuppy.me/about/', 300, 40, 1, 0, '["robots-reserved"]')`).bind(now, now).run();
  const html = await (await get('/admin/seo/crawlers')).text();
  assert.match(html, /<h1>Crawlers<\/h1>/);
  assert.match(html, /5 visits pretended to be a crawler/);
  assert.match(html, /<code>\/old\/<\/code>/);
  assert.match(html, /served differently from a browser/);
  assert.match(html, /robots\.txt blocks this training crawler, as intended/);
  assert.match(html, /This pass: 2 of 4 pages/);
  const one = await (await get('/admin/seo/crawlers?bot=gptbot&days=7')).text();
  assert.doesNotMatch(one, /served differently from a browser/, 'filtered to one crawler');
  assert.equal((await post('/admin/seo/crawlers', { do: 'restart', _csrf: 'stolen' })).status, 403);
  assert.match(await (await post('/admin/seo/crawlers', { do: 'restart', _csrf: ME().csrf })).text(), /next run starts checking every page again/);
  assert.equal((await db.prepare('SELECT cursor FROM crawler_state').first()).cursor, 0);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'seo.crawlers.%'`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['seo.crawlers.restart']);
  for (const table of ['crawler_visits', 'crawler_pages', 'crawler_state']) await db.prepare(`DELETE FROM ${table}`).run();
});

test('the link checker lists broken links where they appear, and its buttons are CSRF-checked and audited', async () => {
  await db.prepare(`INSERT INTO seo_link_state (id, build, cursor, pages, pass_started_at, polled_at) VALUES (1, 'abc1234', 2, 5, '2026-11-12T09:00:00Z', '2026-11-12T09:10:00Z')`).run();
  await db.prepare(`INSERT INTO seo_links (target, kind, state, status, note, checked_at, checked_build) VALUES
    ('/missing/', 'internal', 'broken', 404, 'Not found', '2026-11-12T09:10:00Z', 'abc1234'),
    ('https://example.org/<x>', 'external', 'error', 500, 'Answered HTTP 500', '2026-11-12T09:10:00Z', 'abc1234'),
    ('/moved/', 'internal', 'redirect', 308, 'Moves to /new/', '2026-11-12T09:10:00Z', 'abc1234'),
    ('/', 'internal', 'ok', 200, NULL, '2026-11-12T09:10:00Z', 'abc1234')`).run();
  await db.prepare(`INSERT INTO seo_link_sources (source, target, label) VALUES ('/about/', '/missing/', 'Old <b>link</b>'), ('/', 'https://example.org/<x>', NULL)`).run();
  const html = await (await get('/admin/seo/links')).text();
  assert.match(html, /<h1>Link checker<\/h1>/);
  assert.match(html, /2 of 5/);
  assert.match(html, /<a href="https:\/\/akasammythepuppy\.me\/missing\/">\/missing\/<\/a>/);
  assert.match(html, /“Old &lt;b&gt;link&lt;\/b&gt;”/);
  assert.match(html, /https:\/\/example\.org\/&lt;x&gt;/);
  assert.doesNotMatch(html, />\/moved\/</, 'redirects are a separate filter');
  assert.match(await (await get('/admin/seo/links?show=redirect')).text(), /Moves to \/new\//);

  assert.equal((await post('/admin/seo/links', { do: 'recheck', _csrf: 'stolen' })).status, 403);
  const recheck = await post('/admin/seo/links', { do: 'recheck', _csrf: ME().csrf });
  assert.match(await recheck.text(), /2 links will be checked again/);
  assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM seo_links WHERE checked_build IS NULL`).first()).n, 2);
  assert.match(await (await post('/admin/seo/links', { do: 'restart', _csrf: ME().csrf })).text(), /next run starts a new pass/);
  assert.equal((await db.prepare(`SELECT build FROM seo_link_state`).first()).build, '');
  assert.equal((await post('/admin/seo/links', { do: 'nonsense', _csrf: ME().csrf })).status, 400);
  const audit = (await db.prepare(`SELECT action, detail FROM audit_log WHERE action LIKE 'seo.links.%' ORDER BY id`).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['seo.links.recheck', 'seo.links.restart']);
  assert.deepEqual(JSON.parse(audit[0].detail), { links: 2 });
  for (const table of ['seo_link_sources', 'seo_links', 'seo_link_state']) await db.prepare(`DELETE FROM ${table}`).run();
});

test('a backend refusal code or a site Worker error is never shown as the reason', async () => {
  // Without the browser's session cookie, the stand-in answers 401 {error: 'signed_out'}.
  const signedOut = await post('/admin/social', { do: 'refresh', _csrf: ME().csrf }, ME(), { cookie: 'other=1' });
  assert.equal(signedOut.status, 502);
  const text = await signedOut.text();
  assert.doesNotMatch(text, /signed_out/);
  assert.match(text, /The site Worker couldn’t be reached, so nothing changed/);
  const integration = await post('/admin/integrations', { do: 'site-off', platform: 'bluesky', _csrf: ME().csrf }, ME(), { cookie: 'other=1' });
  assert.doesNotMatch(await integration.text(), /signed_out/);
});

test('Page Studio keeps edits in a draft, refuses unsafe ones, and publishes only a page that passes the checks', async () => {
  studioMain = { text: STUDIO_PAGE, sha: 'sha-1' };
  pageCommits.length = 0;
  await grants.delete('studio:page-draft:trust');
  const list = await (await get('/admin/content/pages')).text();
  assert.match(list, /href="\/admin\/content\/pages\/trust"/);
  assert.match(list, /Responsible AI/);
  assert.doesNotMatch(list, /href="\/admin\/content\/pages\/privacy"/, 'legal pages aren’t offered');
  assert.equal((await get('/admin/content/pages/privacy')).status, 404);

  let html = await (await get('/admin/content/pages/trust')).text();
  assert.match(html, /No draft: the sections below are the live page/);
  assert.match(html, /First section[\s\S]*Second section[\s\S]*Live box/);
  assert.match(html, /Move only/, 'the section with a script hook is locked');
  assert.doesNotMatch(html, / style="| on[a-z]+="/, 'no inline styles or handlers (AGENTS rule 28)');
  assert.match(html, /href="\/admin\/content\/pages"/, 'in the console’s navigation');

  const studio = (fields) => post('/admin/content/pages/trust', { ...fields, _csrf: ME().csrf });
  const moved = await studio({ do: 'move', dir: 'down', index: '0', block: 'one' });
  assert.equal(moved.status, 303);
  const draft = JSON.parse(await grants.get('studio:page-draft:trust'));
  assert.equal(draft.sha, 'sha-1');
  assert.match(draft.html, /Second section[\s\S]*First section/);
  html = await (await get('/admin/content/pages/trust')).text();
  assert.match(html, /Reordered sections/);
  assert.match(html, /<button type="submit"[^>]*>Publish<\/button>/);
  assert.equal((await studio({ do: 'move', dir: 'down', index: '0', block: 'one' })).status, 400, 'a stale form can’t move the wrong section');
  assert.equal((await studio({ do: 'remove', index: '2', block: 'live' })).status, 400, 'a locked section can’t be removed');

  // A new section is held back until its placeholders are written; its text is then edited in place.
  assert.equal((await studio({ do: 'add', after: '1', template: 'text' })).status, 303);
  html = await (await get('/admin/content/pages/trust')).text();
  assert.match(html, /there’s still a placeholder to write/);
  assert.match(html, /<button type="submit" disabled[^>]*>Publish<\/button>/);
  const edit = await (await get('/admin/content/pages/trust?edit=2')).text();
  const fields = Object.fromEntries([...edit.matchAll(/name="(t\d+)"[^>]*>([^<]*)</g)].map(([, name, value]) => [name, value]));
  assert.deepEqual(Object.values(fields), ['[Write a short label]', '[Write the heading]', '[Write the first paragraph]', '[Write the second paragraph]']);
  const bad = await studio({ do: 'text', index: '2', block: 'new-section', t0: 'Label', t1: 'Heading', t2: 'Has <script>x</script>', t3: 'Two.' });
  assert.equal(bad.status, 400);
  assert.match(await bad.text(), /&lt;script&gt; isn’t allowed/);
  assert.equal((await studio({ do: 'text', index: '2', block: 'new-section', t0: 'Label', t1: 'A new heading', t2: 'One <strong>bold</strong> line.', t3: 'Two.' })).status, 303);
  const unsafe = await studio({ do: 'html', index: '2', block: 'new-section', html: '<section><h2>x</h2><img src="/a.png" onerror="alert(1)"></section>' });
  assert.equal(unsafe.status, 400);
  html = await (await get('/admin/content/pages/trust')).text();
  assert.match(html, /Added “A new heading”/);
  assert.doesNotMatch(html, /Before this can be published/);

  // Publishing sends the draft; main moving on in the meantime keeps the draft and commits nothing.
  studioMain = { ...studioMain, sha: 'sha-moved' };
  const conflict = await studio({ do: 'publish' });
  assert.equal(conflict.status, 409);
  assert.match(await conflict.text(), /changed on main/);
  assert.ok(await grants.get('studio:page-draft:trust'), 'the draft is kept');
  studioMain = { ...studioMain, sha: 'sha-1' };
  const published = await studio({ do: 'publish' });
  assert.equal(published.status, 303);
  assert.match(decodeURIComponent(published.headers.get('location')), /Published\. The site rebuilds/);
  assert.equal(pageCommits.length, 1);
  assert.match(pageCommits[0], /Second section[\s\S]*First section[\s\S]*A new heading[\s\S]*Live box/);
  assert.equal(await grants.get('studio:page-draft:trust'), null, 'the draft is cleared');
  const audit = await db.prepare("SELECT action, target FROM audit_log WHERE action = 'page.publish' ORDER BY id DESC LIMIT 1").first();
  assert.deepEqual({ ...audit }, { action: 'page.publish', target: 'trust' });

  assert.equal((await studio({ do: 'duplicate', index: '0', block: 'two' })).status, 303);
  assert.equal((await studio({ do: 'discard' })).status, 303);
  assert.equal(await grants.get('studio:page-draft:trust'), null);
  assert.equal((await studio({ do: 'nonsense' })).status, 400);
  assert.equal((await post('/admin/content/pages/trust', { do: 'discard', _csrf: 'stolen' })).status, 403);
});

test('Theme Studio shows every theme’s colours, checks contrast before saving, and commits only what differs from the design', async () => {
  themeSaved = { dark: {}, light: {}, contrast: {} };
  themeCommits.length = 0;
  const page = await get('/admin/settings/theme');
  assert.equal(page.status, 200);
  let html = await page.text();
  assert.equal(html.match(/<h1[\s>]/g)?.length, 1);
  assert.match(html, /Dark \(the design\)/);
  assert.match(html, /High contrast/);
  assert.match(html, /Inner pages/);
  assert.match(html, /name="c:dark:--text"/);
  assert.match(html, /name="c:light:\.inner-page --text"/);
  assert.match(html, /All \d+ pairs pass/);
  assert.doesNotMatch(html, / style="| on[a-z]+="/, 'no inline styles or handlers (AGENTS rule 28)');
  assert.match(html, /href="\/admin\/settings\/theme"/, 'in the console’s navigation');

  // Every field as the page drew it, so a post changes only what a test sets.
  const fields = Object.fromEntries([...html.matchAll(/name="(c:[^"]+)" value="([^"]*)"/g)].map(([, name, value]) => [name, value.replaceAll('&amp;', '&')]));
  assert.ok(Object.keys(fields).length > 60);

  const failing = await post('/admin/settings/theme', { ...fields, 'c:dark:--text': '#202020', do: 'check', _csrf: ME().csrf });
  assert.equal(failing.status, 400);
  html = await failing.text();
  assert.match(html, /fail a contrast check/);
  assert.match(html, /Body text on the page would be 1\.\d+:1/);
  assert.match(html, /unsaved colours/);
  assert.equal(themeCommits.length, 0);

  const refused = await post('/admin/settings/theme', { ...fields, 'c:dark:--text': '#202020', do: 'save', _csrf: ME().csrf });
  assert.equal(refused.status, 400, 'the backend refuses it too');
  assert.equal(themeCommits.length, 0);

  const checked = await post('/admin/settings/theme', { ...fields, 'c:dark:--text': '#ffffff', do: 'check', _csrf: ME().csrf });
  assert.equal(checked.status, 200);
  assert.match(await checked.text(), /Every contrast pair passes\. Nothing is saved/);
  assert.equal(themeCommits.length, 0, 'checking saves nothing');

  const saved = await post('/admin/settings/theme', { ...fields, 'c:dark:--text': '#ffffff', 'c:light:--display-accent': '#7a4409', do: 'save', _csrf: ME().csrf });
  assert.equal(saved.status, 200);
  html = await saved.text();
  assert.match(html, /Saved\. 2 colours differ from the design\. The site rebuilds/);
  assert.deepEqual(themeCommits.at(-1), { dark: { '--text': '#ffffff' }, light: { '--display-accent': '#7a4409' }, contrast: {} });
  assert.match(html, /changed<\/span>/);
  const audit = await db.prepare("SELECT detail FROM audit_log WHERE action = 'theme.update' ORDER BY id DESC LIMIT 1").first();
  assert.match(audit.detail, /"changed":2/);

  const reset = await post('/admin/settings/theme', { do: 'reset', theme: 'dark', 'c:light:--display-accent': '#7a4409', _csrf: ME().csrf });
  assert.equal(reset.status, 200);
  assert.deepEqual(themeCommits.at(-1), { dark: {}, light: { '--display-accent': '#7a4409' }, contrast: {} }, 'reset keeps the other themes');

  const garbage = await post('/admin/settings/theme', { ...fields, 'c:dark:--muted': 'url(evil)', do: 'save', _csrf: ME().csrf });
  assert.equal(garbage.status, 400);
  assert.match(await garbage.text(), /isn’t a colour/);
  assert.equal((await post('/admin/settings/theme', { do: 'save', _csrf: 'stolen' })).status, 403);
  themeSaved = { dark: {}, light: {}, contrast: {} };
});

test('Security sets up the sign-in step through the backend: a key once, codes once, a fresh sign-in for every change', async () => {
  mfa = { required: false, switchedOff: false, broken: false, totp: null, passkeys: [], backupLeft: 0 };
  let html = await (await get('/admin/security')).text();
  assert.match(html, /Sign-in step/);
  assert.match(html, /Off until you add one/);
  assert.match(html, /Set up an authenticator app/);
  assert.match(html, /data-passkey-add/);
  assert.doesNotMatch(html, / style="/, 'no inline style attributes (AGENTS rule 28)');

  calls.length = 0;
  const started = await post('/admin/security', { do: 'totp-start', _csrf: ME().csrf });
  html = await started.text();
  assert.match(html, /JBSW Y3DP EHPK 3PXP/);
  assert.match(html, /otpauth:\/\/totp\//);
  assert.equal(calls.filter((call) => call.path === '/mfa/totp/start').length, 1);

  const wrong = await post('/admin/security', { do: 'totp-confirm', code: '000000', _csrf: ME().csrf });
  assert.equal(wrong.status, 400);
  assert.match(await wrong.text(), /That code didn’t match/);
  const confirmed = await post('/admin/security', { do: 'totp-confirm', code: '123456', _csrf: ME().csrf });
  html = await confirmed.text();
  assert.match(html, /Authenticator app added/);
  assert.match(html, /abcde-fghij/);
  assert.match(html, /aren’t shown again/);
  assert.match(html, /<span class="tag ok"[^>]*>On<\/span>/);
  assert.doesNotMatch(await (await get('/admin/security')).text(), /abcde-fghij/, 'codes are shown once');
  const audited = await db.prepare("SELECT action, detail FROM audit_log WHERE action LIKE 'mfa.%' ORDER BY id DESC LIMIT 1").first();
  assert.equal(audited?.action, 'mfa.totp.add');
  assert.doesNotMatch(String(audited?.detail), /JBSW|abcde|123456/);

  const options = await post('/admin/security', { do: 'passkey-options', _csrf: ME().csrf });
  assert.equal(options.status, 200);
  assert.match(options.headers.get('content-type'), /application\/json/);
  assert.equal((await options.json()).rp.id, 'akasammythepuppy.me');
  const added = await post('/admin/security', { do: 'passkey-add', name: 'Phone', answer: JSON.stringify({ rawId: 'x' }), _csrf: ME().csrf });
  assert.match(await added.text(), /Passkey “Phone” added/);
  const broken = await post('/admin/security', { do: 'passkey-add', name: 'Phone', answer: 'not json', _csrf: ME().csrf });
  assert.equal(broken.status, 400);

  mfaStale = true;
  try {
    const stale = await post('/admin/security', { do: 'totp-remove', _csrf: ME().csrf });
    assert.equal(stale.status, 303);
    assert.equal(stale.headers.get('location'), '/admin/reauth?next=%2Fadmin%2Fsecurity');
    const staleOptions = await post('/admin/security', { do: 'passkey-options', _csrf: ME().csrf });
    assert.equal(staleOptions.status, 403);
    assert.equal((await staleOptions.json()).reauth, '/admin/reauth?next=%2Fadmin%2Fsecurity');
  } finally {
    mfaStale = false;
  }
  assert.equal((await post('/admin/security', { do: 'totp-start', _csrf: 'stolen' })).status, 403);
  mfa = { required: false, switchedOff: false, broken: false, totp: null, passkeys: [], backupLeft: 0 };
});

test('Security shows the watch’s report by severity, runs it now with an audit entry, and says when it can’t', async () => {
  securityReport = null;
  const empty = await get('/admin/security');
  assert.equal(empty.status, 200);
  assert.match(await empty.text(), /No report yet/);
  securityReport = {
    checkedAt: '2026-12-24T12:00:00Z', packages: 412, pending: 0, unchecked: [{ name: 'rclone', version: '1.0', projects: ['astro'] }],
    findings: [
      { name: 'left<pad>', version: '1.0.0', id: 'GHSA-xxxx', url: 'https://osv.dev/vulnerability/GHSA-xxxx', cve: 'CVE-2026-1', summary: 'Bad <script>alert(1)</script>', severity: 'HIGH', fixed: ['1.0.1'], projects: ['astro'], kev: { due: '2027-01-01', ransomware: false } },
      { name: 'other', version: '2.0.0', id: 'GHSA-yyyy', url: 'https://osv.dev/vulnerability/GHSA-yyyy', severity: 'moderate', fixed: [], projects: ['admin', 'dev'], dev: true }
    ]
  };
  const html = await (await get('/admin/security')).text();
  assert.equal(html.match(/<h1>/g).length, 1);
  assert.match(html, /412 package versions, 2 advisories/);
  assert.match(html, /1 known exploited/);
  assert.match(html, /left&lt;pad&gt;@1\.0\.0/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /no fix yet/);
  assert.match(html, /rclone@1\.0/);
  calls.length = 0;
  const ran = await post('/admin/security', { do: 'run', _csrf: ME().csrf });
  assert.equal(ran.status, 200);
  assert.match(await ran.text(), /The watch is running/);
  assert.equal(calls.filter((call) => call.path === '/security/run').length, 1);
  securityRun = { error: 'The watch ran a minute ago. Try again shortly.' };
  const refused = await post('/admin/security', { do: 'run', _csrf: ME().csrf });
  assert.equal(refused.status, 409);
  assert.match(await refused.text(), /The watch ran a minute ago/);
  securityRun = { message: 'The watch is running. Reload in a minute for the new report.' };
  const odd = await post('/admin/security', { do: 'nonsense', _csrf: ME().csrf });
  assert.equal(odd.status, 400);
  assert.equal((await post('/admin/security', { do: 'run', _csrf: 'stolen' })).status, 403);
  siteDown = true;
  try {
    const down = await get('/admin/security');
    assert.match(await down.text(), /The report couldn’t be read/);
    const failed = await post('/admin/security', { do: 'run', _csrf: ME().csrf });
    assert.equal(failed.status, 502);
    assert.match(await failed.text(), /The watch couldn’t be run just now/);
  } finally {
    siteDown = false;
  }
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action = 'security.run'`).all()).results;
  assert.equal(audit.length, 1, 'only the run that happened is audited');
  securityReport = null;
});

test('a connection instance label is added with a confirmation, renamed and deleted on its page, each audited', async () => {
  await db.prepare('DELETE FROM connection_instances').run();
  const added = await post('/admin/connections/instances', { provider: 'bluesky', label: 'Main <account>', _csrf: ME().csrf });
  assert.equal(added.status, 303);
  const back = await (await get(added.headers.get('location'))).text();
  assert.match(back, /Added the label “Main &lt;account&gt;” for Bluesky/);
  const { id } = await db.prepare('SELECT id FROM connection_instances').first();
  const page = await (await get(`/admin/connections/instances/${id}`)).text();
  assert.match(page, /name="do" value="rename"/);
  assert.match(page, /name="do" value="delete"/);
  const renamed = await post(`/admin/connections/instances/${id}`, { do: 'rename', label: 'Second', _csrf: ME().csrf });
  assert.equal(renamed.status, 200);
  assert.match(await renamed.text(), /Renamed to “Second”/);
  const blank = await post(`/admin/connections/instances/${id}`, { do: 'rename', label: ' ', _csrf: ME().csrf });
  assert.equal(blank.status, 400);
  const unconfirmed = await post(`/admin/connections/instances/${id}`, { do: 'delete', _csrf: ME().csrf });
  assert.equal(unconfirmed.status, 400);
  assert.ok(await db.prepare('SELECT 1 FROM connection_instances WHERE id = ?').bind(id).first(), 'nothing is deleted without the confirmation');
  assert.equal((await post(`/admin/connections/instances/${id}`, { do: 'delete', confirm: '1', _csrf: 'stolen' })).status, 403);
  const deleted = await post(`/admin/connections/instances/${id}`, { do: 'delete', confirm: '1', _csrf: ME().csrf });
  assert.equal(deleted.status, 303);
  assert.equal(deleted.headers.get('location'), '/admin/connections/instances?removed=1');
  assert.match(await (await get('/admin/connections/instances?removed=1')).text(), /Deleted the label\./);
  assert.equal((await get(`/admin/connections/instances/${id}`)).status, 404);
  const gone = await post(`/admin/connections/instances/${id}`, { do: 'rename', label: 'Again', _csrf: ME().csrf });
  assert.equal(gone.status, 404);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action LIKE 'connections.instance.%' AND target = ? ORDER BY id`).bind(id).all()).results;
  assert.deepEqual(audit.map((row) => row.action), ['connections.instance.create', 'connections.instance.rename', 'connections.instance.delete']);
});

test('deleting a monitor, an incident or a channel says so where it lands, and a channel keeps its row when its address can’t be removed', async () => {
  const stamp = new Date().toISOString();
  await db.prepare(`INSERT INTO status_monitors (id, name, kind, target, next_due_at, created_at, updated_at) VALUES ('delete-me', 'Delete me', 'http', 'https://example.com/', ?, ?, ?)`).bind(stamp, stamp, stamp).run();
  const monitor = await post('/admin/status/monitors/delete-me', { do: 'delete', confirm: 'delete-me', _csrf: ME().csrf });
  assert.equal(monitor.status, 303);
  assert.equal(monitor.headers.get('location'), '/admin/status?deleted=delete-me');
  assert.match(await (await get(monitor.headers.get('location'))).text(), /Deleted the monitor delete-me and its check history\./);
  assert.doesNotMatch(await (await get('/admin/status?deleted=%3Cb%3E')).text(), /Deleted the monitor/, 'only a monitor id is ever echoed');

  const opened = await post('/admin/status/incidents', { do: 'create', title: 'Short-lived', impact: 'minor', state: 'investigating', body: 'Checking.', _csrf: ME().csrf });
  const incidentId = opened.headers.get('location').match(/incidents\/(\d+)\?/)[1];
  const incident = await post(`/admin/status/incidents/${incidentId}`, { do: 'delete', confirm: 'delete', _csrf: ME().csrf });
  assert.equal(incident.status, 303);
  assert.equal(incident.headers.get('location'), `/admin/status/incidents?deleted=${incidentId}`);
  assert.match(await (await get(incident.headers.get('location'))).text(), new RegExp(`Deleted incident ${incidentId} and its timeline\\.`));

  await db.prepare(`INSERT INTO notify_channels (id, name, kind, created_at, updated_at) VALUES ('delete-chan', 'Delete chan', 'webhook', ?, ?)`).bind(stamp, stamp).run();
  notifyClears = false;
  try {
    const kept = await post('/admin/webhooks/channels/delete-chan', { do: 'delete', confirm: 'delete-chan', _csrf: ME().csrf });
    assert.equal(kept.status, 502);
    assert.match(await kept.text(), /Nothing was deleted: the site Worker couldn’t remove the channel’s address/);
    assert.ok(await db.prepare(`SELECT 1 FROM notify_channels WHERE id = 'delete-chan'`).first(), 'the channel stays while its address is still sealed');
  } finally {
    notifyClears = true;
  }
  const removed = await post('/admin/webhooks/channels/delete-chan', { do: 'delete', confirm: 'delete-chan', _csrf: ME().csrf });
  assert.equal(removed.status, 303);
  assert.equal(removed.headers.get('location'), '/admin/webhooks?deleted=delete-chan');
  assert.match(await (await get(removed.headers.get('location'))).text(), /Deleted the channel delete-chan\. Its address is no longer stored\./);
  const audit = (await db.prepare(`SELECT action FROM audit_log WHERE action IN ('status.monitor.delete', 'status.incident.delete', 'webhooks.channel.delete') ORDER BY id`).all()).results;
  assert.deepEqual(audit.slice(-3).map((row) => row.action), ['status.monitor.delete', 'status.incident.delete', 'webhooks.channel.delete']);
});

test('sending what is due and the report actions say plainly when the site Worker can’t be reached, and audit nothing', async () => {
  const before = (await db.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('webhooks.flush', 'reports.test', 'reports.delete')`).first()).n;
  siteDown = true;
  try {
    const flushed = await post('/admin/webhooks', { do: 'flush', _csrf: ME().csrf });
    assert.equal(flushed.status, 502);
    assert.match(await flushed.text(), /nothing was sent\. What is due stays queued/);
    const tested = await post('/admin/reports', { do: 'test', _csrf: ME().csrf });
    assert.equal(tested.status, 502);
    assert.match(await tested.text(), /The test report couldn’t be saved/);
    const deleted = await post('/admin/reports', { do: 'delete', handle: REPORT[1], _csrf: ME().csrf });
    assert.equal(deleted.status, 502);
    assert.match(await deleted.text(), /so the report was kept/);
  } finally {
    siteDown = false;
  }
  const gone = await post('/admin/reports', { do: 'delete', handle: '9999998299000:dddddddd-4444-4444-8444-444444444444', _csrf: ME().csrf });
  assert.equal(gone.status, 200);
  assert.match(await gone.text(), /That report had already been deleted\./);
  const after = (await db.prepare(`SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('webhooks.flush', 'reports.test', 'reports.delete')`).first()).n;
  assert.equal(after, before);
});

test('a record page says the session ended when the site Worker answers 401, and an unknown kind is not found', async () => {
  const signedOut = await get('/admin/records/milestones', ME(), { headers: { cookie: 'other=1' } });
  assert.equal(signedOut.status, 401);
  const html = await signedOut.text();
  assert.match(html, /says this session has ended/);
  assert.doesNotMatch(html, /couldn’t be reached/);
  assert.equal((await get('/admin/records/nonsense')).status, 404, 'an unlisted kind is refused before any page renders');
});
