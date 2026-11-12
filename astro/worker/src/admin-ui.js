// The admin area's look: one page shell, the control panel's navigation and the overview.
//
// Everything here is plain HTML and forms. Admin pages run no scripts (see ADMIN_CSP in
// admin-connections.js), so nothing on them may depend on one.

export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

const TIME_ZONE = 'America/New_York';
export const REPOSITORY = 'https://github.com/foulfoxhacks/akasammythepuppy.mellozone.site';
export const SITE = 'https://akasammythepuppy.me';

// The sidebar, grouped the way a WordPress admin is: running the site, its community, and the
// platform accounts the content pipeline reads.
export const SECTIONS = [
  {path: '/admin', label: 'Overview', group: 'Site'},
  {path: '/admin/content', label: 'Content', group: 'Site'},
  {path: '/admin/seo', label: 'SEO', group: 'Site'},
  {path: '/admin/settings', label: 'Settings', group: 'Site'},
  {path: '/admin/backup', label: 'Backup', group: 'Site'},
  {path: '/admin/guestbook', label: 'Guestbook', count: 'guestbook', counted: 'waiting', group: 'Community'},
  {path: '/admin/reports', label: 'Reports', count: 'reports', counted: 'stored', group: 'Community'},
  {path: '/admin/alerts', label: 'Alerts', group: 'Community'},
  {path: '/admin/connections', label: 'Connections', group: 'Platforms'},
  {path: '/admin/keys', label: 'Keys', group: 'Platforms'}
];

const STYLES = `
:root{color-scheme:dark;--ink:#f7f3ea;--muted:#b9b2a6;--line:#39332c;--panel:#1b1814;--bg:#120f0c;--gold:#efba65;--rust:#e08a45;--bad:#f08a7a;--ok:#8fd19e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
main{max-width:46rem;margin:0 auto;padding:2rem 1rem}
.frame{max-width:82rem;margin:0 auto;padding:0 1rem 2.5rem}
.layout{display:grid;grid-template-columns:12.5rem minmax(0,1fr);gap:2rem;align-items:start;margin-top:1.5rem}
.signed-in main{max-width:none;margin:0;padding:0;min-width:0}
h1{font-size:1.5rem;margin:0 0 .25rem}p{margin:.4rem 0}
.sub{color:var(--muted);margin-bottom:1.5rem}
article{border:1px solid var(--line);background:var(--panel);border-radius:12px;padding:1rem 1.1rem;margin:.75rem 0}
h2{font-size:1.1rem;margin:0 0 .35rem;display:flex;align-items:baseline;gap:.6rem;flex-wrap:wrap}
.tag{font-size:.72rem;letter-spacing:.06em;text-transform:uppercase;border:1px solid var(--line);border-radius:999px;padding:.15rem .55rem;color:var(--muted)}
.tag.connected,.tag.approved{color:var(--ok);border-color:var(--ok)}.tag.expiring,.tag.pending{color:var(--gold);border-color:var(--gold)}
.tag.missing,.tag.expired,.tag.unreadable{color:var(--bad);border-color:var(--bad)}
small{color:var(--muted);display:block;margin-top:.4rem}
button{font:inherit;cursor:pointer;background:var(--gold);color:#241c10;border:0;border-radius:8px;padding:.5rem 1rem;font-weight:600;min-height:2.5rem}
button.ghost{background:transparent;color:var(--ink);border:1px solid var(--line);font-weight:400}
a.button-link{display:inline-block;margin:.6rem .4rem 0 0;background:var(--gold);color:#241c10;border-radius:8px;padding:.5rem 1rem;font-weight:600;text-decoration:none;min-height:2.5rem;line-height:1.5}
.sign-in-choices{display:grid;gap:.6rem}.sign-in-choices button{width:100%}
.note code,.field small code{overflow-wrap:anywhere}
form{display:inline-block;margin:.6rem .4rem 0 0}
.note{border-left:3px solid var(--gold);padding-left:.75rem;color:var(--muted);font-size:.92rem}
.error{border-left:3px solid var(--bad);padding-left:.75rem;color:var(--ink)}
a{color:var(--gold)}code{font-size:.9em}
:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.gate{max-width:34rem;margin:8vh auto 0}
.gate-site{display:flex;align-items:center;gap:.7rem;margin-bottom:1.5rem;font-size:1.15rem;font-weight:700}
.gate-site img{border-radius:.7rem}
.gate h1{font-size:2rem}
.gate form{display:block;margin:1rem 0}
.gate .cf-turnstile{min-height:65px;margin-bottom:.9rem}
.gate details{margin-top:1.5rem;color:var(--muted)}
.gate summary{cursor:pointer;color:var(--ink)}
.gate-foot{margin-top:2rem;padding-top:1rem;border-top:1px solid var(--line);color:var(--muted);font-size:.85rem}
.bar{display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1rem 0;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:.75rem;min-width:0}
.brand img{border-radius:.7rem}
.brand-name{display:block;color:var(--ink);text-decoration:none;font-weight:700;font-size:1.05rem;line-height:1.3;padding:.15rem 0}
.brand-site{display:inline-block;padding:.15rem 0;color:var(--muted);font-size:.85rem}
.bar form{margin:0}
.tabs{position:sticky;top:1rem;display:flex;flex-direction:column;gap:.2rem;min-width:0}
.tabs .group{margin:1rem 0 .3rem .9rem;color:var(--muted);font-size:.74rem;font-weight:600;letter-spacing:.07em;text-transform:uppercase}
.tabs .group:first-child{margin-top:0}
.tabs a{position:relative;display:flex;align-items:center;justify-content:space-between;gap:.45rem;min-height:2.5rem;padding:.35rem .9rem;border:1px solid transparent;border-radius:10px;color:var(--ink);text-decoration:none}
.tabs a:hover{border-color:var(--line);background:var(--panel)}
.tabs a[aria-current=page]{background:var(--gold);border-color:var(--gold);color:#241c10;font-weight:600}
.count{min-width:1.5rem;padding:0 .45rem;border-radius:999px;background:var(--rust);color:#1d1006;font-size:.8rem;font-weight:700;text-align:center}
.hero{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:1.5rem;padding:1.75rem;border:1px solid var(--line);border-radius:20px;background:linear-gradient(135deg,#2c1e12,#16110d 65%);overflow:hidden}
.hero::after{content:"";position:absolute;right:-4rem;bottom:-5rem;width:26rem;height:12rem;background:repeating-linear-gradient(-45deg,rgba(239,186,101,.09) 0 12px,transparent 12px 26px);transform:rotate(-8deg);pointer-events:none}
.hero h1{font-size:clamp(1.7rem,4vw,2.5rem);line-height:1.15;margin:.2rem 0 .5rem}
.hero .sub{margin:0;font-size:1.05rem;color:var(--ink)}
.eyebrow{margin:0;color:var(--gold);font-size:.88rem;font-weight:600}
.hero img{position:relative;z-index:1;display:block;width:clamp(96px,14vw,150px);height:auto;aspect-ratio:1;object-fit:cover;object-position:50% 20%;border-radius:50%;border:3px solid var(--gold);background:#2c1e12}
.section-title{margin:2rem 0 .75rem;font-size:.95rem;color:var(--muted);font-weight:600}
.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.75rem}
.tile{display:flex;flex-direction:column;gap:.15rem;min-height:8.75rem;padding:1rem 1.1rem;border:1px solid var(--line);border-radius:16px;background:var(--panel);color:var(--ink);text-decoration:none}
a.tile:hover{border-color:var(--gold)}
.tile-label{color:var(--muted);font-size:.88rem}
.tile strong{font-size:2.1rem;line-height:1.15;font-variant-numeric:tabular-nums}
.tile .tile-note{margin-top:auto;color:var(--muted);font-size:.9rem}
.tile.attention{border-color:var(--rust)}.tile.attention strong{color:var(--rust)}
.tile.live strong{color:var(--ok)}
.panels{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.75rem;margin-top:.75rem}
.panel{display:flex;flex-direction:column;padding:1rem 1.1rem;border:1px solid var(--line);border-radius:16px;background:var(--panel)}
.panel h2{margin-bottom:.5rem}
.panel .more{margin-top:auto;padding-top:.75rem}
.panel .more a{display:inline-block;padding:.2rem 0}
.rows{list-style:none;margin:0;padding:0}
.rows li{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem 1rem;padding:.5rem 0;border-bottom:1px solid var(--line)}
.rows li>span{min-width:0;overflow-wrap:anywhere}
.panel p a{display:inline-block;padding:.15rem 0;overflow-wrap:anywhere}
.rows li:last-child{border-bottom:0}
.rows .value{color:var(--muted);text-align:right}
.panel form{margin:.75rem 0 0}
.page-head{margin-bottom:1.25rem}.page-head .sub{margin-bottom:0}
.page-head .sub a{display:inline-block;padding:.15rem 0}
.settings{display:grid;gap:.75rem;max-width:44rem}
.settings form{display:grid;gap:.85rem;margin:0}
.field{display:grid;gap:.3rem}
.field span{font-weight:600}.field small{margin:0}
input[type=text],input[type=url],input[type=date],input[type=password],select,textarea{width:100%;min-height:2.6rem;padding:.5rem .7rem;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit}
input:focus-visible,select:focus-visible,textarea:focus-visible{border-color:var(--gold)}
textarea{resize:vertical;line-height:1.5}
.field>label{font-weight:600}
.field-error{color:var(--bad)}
.has-error input,.has-error textarea{border-color:var(--bad)}
.error ul{margin:.35rem 0 0;padding-left:1.2rem}
button[disabled]{opacity:.5;cursor:not-allowed}
a.button{display:inline-flex;align-items:center;min-height:2.5rem;padding:.5rem 1rem;border:1px solid var(--gold);border-radius:8px;background:var(--gold);color:#241c10;font-weight:600;text-decoration:none}
a.button.ghost{border-color:var(--line);background:transparent;color:var(--ink);font-weight:400}
.page-head .actions{margin-top:1rem}
form.editor{display:block;margin:0}
.editor-grid{display:grid;grid-template-columns:minmax(0,1fr) 21rem;gap:.75rem;align-items:start}
.editor-main{gap:1rem}
.editor-side{display:grid;gap:.75rem}
.editor-side .panel{gap:.85rem}
textarea.body{min-height:26rem;font:.92rem/1.6 ui-monospace,SFMono-Regular,Consolas,monospace}
.choice{display:flex;align-items:center;gap:.6rem;min-height:2.5rem}
.choice input{flex:none;width:1.5rem;height:1.5rem;margin:0;accent-color:var(--gold)}
.actions{display:flex;flex-wrap:wrap;align-items:center;gap:.6rem}.actions form{margin:0}
.preview{padding:.75rem 1rem;border-radius:12px;background:#efba65;color:#1d1309;font-weight:600;text-align:center}
.filters{display:flex;flex-wrap:wrap;gap:.4rem;margin:1.25rem 0 .75rem}
.filters a{display:inline-flex;align-items:center;min-height:2.4rem;padding:.3rem .9rem;border:1px solid var(--line);border-radius:999px;color:var(--ink);text-decoration:none}
.filters a[aria-current=page]{border-color:var(--gold);color:var(--gold);font-weight:600}
.table-wrap{border:1px solid var(--line);border-radius:14px;background:var(--panel);overflow-x:auto}
table.list{width:100%;border-collapse:collapse;font-size:.94rem}
table.list th,table.list td{min-width:7rem;padding:.7rem .9rem;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
table.list thead th{color:var(--muted);font-size:.8rem;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
table.list tr:last-child td{border-bottom:0}
table.list td a{display:inline-block;min-width:1.5rem;padding:.15rem 0;overflow-wrap:anywhere}
.measure{display:block;color:var(--muted);font-size:.88rem;font-variant-numeric:tabular-nums}
.flag{display:inline-block;margin:0 .3rem .3rem 0;padding:.1rem .5rem;border:1px solid var(--rust);border-radius:999px;color:var(--rust);font-size:.8rem}
.fine{color:var(--ok);font-size:.88rem}
.clip{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.links{display:flex;flex-wrap:wrap;gap:.3rem 1rem}.links a{display:inline-block;padding:.2rem 0}
@media(max-width:1100px){.editor-grid{grid-template-columns:minmax(0,1fr)}.panels{grid-template-columns:repeat(2,minmax(0,1fr))}.panels .panel:last-child{grid-column:1/-1}}
@media(max-width:960px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:900px){.layout{grid-template-columns:minmax(0,1fr);gap:1.25rem;margin-top:1rem}.tabs{position:static;flex-direction:row;overflow-x:auto;gap:.4rem;padding-bottom:.35rem;scrollbar-width:thin}.tabs .group{display:none}.tabs a{flex:none;border-color:var(--line);border-radius:999px;padding:.35rem .95rem}}
@media(max-width:700px){table.list thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}table.list,table.list tbody,table.list tr,table.list td{display:block;width:100%}table.list tr{padding:.6rem 0;border-bottom:1px solid var(--line)}table.list tr:last-child{border-bottom:0}table.list td{padding:.25rem .9rem;border:0}table.list td[data-label]::before{content:attr(data-label);display:block;color:var(--muted);font-size:.78rem;text-transform:uppercase;letter-spacing:.04em}.clip{-webkit-line-clamp:3}table.list td{min-width:0}}
@media(max-width:640px){.panels{grid-template-columns:1fr}.hero{grid-template-columns:1fr;padding:1.25rem}.hero img{grid-row:1}}
@media(max-width:340px){.tiles{grid-template-columns:1fr}.tile{min-height:0}}
`;

/** The control panel's header, shown on every signed-in page. */
const header = () => `<header class="bar">
<div class="brand"><img alt="" height="40" src="/assets/images/site-logo-96.webp" width="40"/><span><a class="brand-name" href="/admin/">Sammy’s control panel</a><a class="brand-site" href="/">akasammythepuppy.me</a></span></div>
<form method="post" action="/admin/logout"><button class="ghost">Sign out</button></form>
</header>`;

/** The sidebar: a column of grouped sections on a wide screen, one scrolling row on a narrow one. */
function navigation(current, counts = {}) {
  let group = null;
  const items = SECTIONS.map((section) => {
    const heading = section.group !== group ? `<p class="group" aria-hidden="true">${section.group}</p>` : '';
    group = section.group;
    const count = counts[section.count];
    const badge = count ? ` <span class="count">${escapeHtml(count)}<span class="sr"> ${section.counted}</span></span>` : '';
    const here = section.path === current ? ' aria-current="page"' : '';
    return `${heading}<a href="${section.path === '/admin' ? '/admin/' : section.path}"${here}>${section.label}${badge}</a>`;
  }).join('');
  return `<nav class="tabs" aria-label="Admin sections">${items}</nav>`;
}

/**
 * Every admin page. With `current`, the page is a signed-in one and gets the control panel's
 * header and tabs; without it (the security check, sign-in and error pages) it stands alone.
 */
export function page(title, body, {current, counts} = {}) {
  const signedIn = typeof current === 'string';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)} · Sammy admin</title>
<style>${STYLES}</style></head>${signedIn
    ? `<body class="signed-in"><div class="frame">${header()}<div class="layout">${navigation(current, counts)}<main>${body}</main></div></div></body></html>`
    : `<body><main>${body}</main></body></html>`}`;
}

// ---------------------------------------------------------------------------- overview

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const known = (part) => part && part.ok;

function greeting(now) {
  const hour = Number(new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23'}).format(now));
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

const dayLine = (now) => new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, weekday: 'long', month: 'long', day: 'numeric'}).format(now);
const clock = (date) => new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit'}).format(date);
const stamp = (date) => new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}).format(date);

/** A stored timestamp as Sammy reads it, keeping the exact value in the markup. Anything else is shown as given. */
export function when(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return escapeHtml(value ?? '');
  return `<time datetime="${escapeHtml(date.toISOString())}">${escapeHtml(stamp(date))}</time>`;
}

/** One sentence on what needs Sammy, built only from what could actually be read. */
function todo(data) {
  const jobs = [];
  if (known(data.guestbook) && data.guestbook.value.pending) jobs.push(`${plural(data.guestbook.value.pending, 'guestbook message is', 'guestbook messages are')} waiting for you`);
  if (known(data.reports) && data.reports.value) jobs.push(`${plural(data.reports.value, 'report is', 'reports are')} stored`);
  const attention = Object.values(data.connections).filter((connection) => connection.state !== 'connected').map((connection) => connection.label);
  if (attention.length === 1) jobs.push(`${attention[0]} needs a look under Connections`);
  if (attention.length === 2) jobs.push(`${attention.join(' and ')} need a look under Connections`);
  if (attention.length > 2) jobs.push(`${attention.length} platforms need a look under Connections`);
  if (!jobs.length) return 'Nothing is waiting on you. Go boop something.';
  const sentence = jobs.length === 1 ? jobs[0] : `${jobs.slice(0, -1).join(', ')} and ${jobs.at(-1)}`;
  return `${sentence[0].toUpperCase()}${sentence.slice(1)}.`;
}

function tile({href, label, value, note, tone = ''}) {
  const inner = `<span class="tile-label">${label}</span><strong>${value}</strong><span class="tile-note">${note}</span>`;
  const className = `tile${tone ? ` ${tone}` : ''}`;
  return href ? `<a class="${className}" href="${href}">${inner}</a>` : `<div class="${className}">${inner}</div>`;
}

const unavailable = (label, note = 'Couldn’t be read just now') => ({label, value: '–', note});

/**
 * The overview at /admin/. `data` holds settled lookups, `{ok, value}` each, so one missing
 * binding or failed read shows as a dash on its own tile instead of taking the page down.
 */
export function overviewPage(data, {counts, now = new Date()} = {}) {
  const guestbook = known(data.guestbook)
    ? tile({
      href: '/admin/guestbook',
      label: 'Guestbook',
      value: escapeHtml(data.guestbook.value.pending),
      note: `${data.guestbook.value.pending === 1 ? 'message' : 'messages'} waiting · ${escapeHtml(data.guestbook.value.approved)} public`,
      tone: data.guestbook.value.pending ? 'attention' : ''
    })
    : tile({href: '/admin/guestbook', ...unavailable('Guestbook')});
  const reports = known(data.reports)
    ? tile({href: '/admin/reports', label: 'Reports', value: escapeHtml(data.reports.value), note: 'stored, each kept 12 months', tone: data.reports.value ? 'attention' : ''})
    : tile({href: '/admin/reports', ...unavailable('Reports')});
  const boops = known(data.boops)
    ? tile({label: 'Boops', value: escapeHtml(data.boops.value.toLocaleString('en-US')), note: 'on the now page, all time'})
    : tile(unavailable('Boops'));
  // This tile is about Twitch, so a TikTok answer alone cannot fill it in. The combined snapshot
  // keeps the Twitch check under `twitch`; when that check failed, the tile says so.
  const twitch = known(data.live) ? data.live.value.twitch : null;
  const live = twitch
    ? tile({
      href: 'https://www.twitch.tv/akasammythepuppy',
      label: 'Twitch',
      value: twitch.live ? 'Live' : 'Offline',
      note: `checked ${escapeHtml(clock(new Date(twitch.polledAt)))}`,
      tone: twitch.live ? 'live' : ''
    })
    : tile({href: 'https://www.twitch.tv/akasammythepuppy', ...unavailable('Twitch', 'No fresh reading from the poller')});

  const connections = Object.entries(data.connections).map(([id, connection]) =>
    `<li><span>${escapeHtml(connection.label)}</span><span class="tag ${escapeHtml(connection.state)}">${escapeHtml(connection.state)}</span></li>`).join('');

  const version = data.version;
  const deployed = version?.timestamp ? stamp(new Date(version.timestamp)) : 'Not reported';
  const versionId = version?.id ? `<code>${escapeHtml(String(version.id).slice(0, 8))}</code>` : 'Not reported';

  return page('Overview', `
<section class="hero" aria-labelledby="overview-title">
<div><p class="eyebrow">${escapeHtml(dayLine(now))}</p>
<h1 id="overview-title">${greeting(now)}, Sammy</h1>
<p class="sub">${escapeHtml(todo(data))}</p></div>
<img alt="" height="160" src="/assets/images/sammy-art-480.webp" width="160"/>
</section>
<h2 class="section-title" id="glance">At a glance</h2>
<div class="tiles">${guestbook}${reports}${boops}${live}</div>
<div class="panels">
<section class="panel" aria-labelledby="connections-title">
<h2 id="connections-title">Platform connections</h2>
<ul class="rows">${connections}</ul>
<p class="more"><a href="/admin/connections">Manage connections</a></p>
</section>
<section class="panel" aria-labelledby="site-title">
<h2 id="site-title">The site</h2>
<ul class="rows">
<li><span>Deployed</span><span class="value">${escapeHtml(deployed)}</span></li>
<li><span>Version</span><span class="value">${versionId}</span></li>
</ul>
<p class="more"><a href="${REPOSITORY}/actions">Builds on GitHub</a> · <a href="https://dash.cloudflare.com/">Cloudflare</a></p>
</section>
<section class="panel" aria-labelledby="shortcuts-title">
<h2 id="shortcuts-title">Shortcuts</h2>
<ul class="rows">
<li><a href="/now/">Now page</a><a href="/guestbook/">Public guestbook</a></li>
<li><a href="/report/">Report form</a><a href="/changelog/">Changelog</a></li>
</ul>
<form method="post" action="/admin/reports/test"><button class="ghost">Send a test report</button></form>
</section>
</div>`, {current: '/admin', counts});
}
