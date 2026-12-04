// The public status pages at /status/, rendered by this Worker from D1 on every request, with no
// script: the state is in the HTML a crawler or a screen reader gets, and an open page refreshes
// itself every minute with a meta refresh. status.akasammythepuppy.me redirects here.
//
//   /status/                          headline, open incidents, maintenance, every service, 90 days
//   /status/services/<id>/            what is checked, uptime windows, response times, history table
//   /status/incidents/                every public incident, newest first, paged
//   /status/incidents/<slug>/         one incident's timeline (a permanent address)
//   /status/maintenance/              planned and past maintenance
//   /status/methodology/              how checks, states and uptime are worked out
//   /status/feed.atom, /status/services/<id>/feed.atom, /status/maintenance.ics
//   /status/api/v1/summary.json, /status/api/v1/services/<id>.json, /status/api/v1/incidents.json
//   /status/badge/<id>                an SVG badge (no extension: *.svg skips the Worker)
//   /api/status/heartbeat/<id>        heartbeat intake for heartbeat monitors (token required)
//
// Every figure carries the time it was observed. A state older than its evidence allows is shown
// as unknown (status-monitor.js, isStale), and JSON and badges are cached for at most 30 seconds.

import {
  IMPACTS, KINDS, SITE, acceptHeartbeat, activeMaintenance, coversMonitor, dailyHistories, getIncident, incidentUpdates,
  isStale, latencyPercentiles, listIncidents, listMaintenance, listMonitors, overall, parseList, recentChecks, shownState, upcomingMaintenance,
  validUntil, windowStats
} from './status-monitor.js';

export const STATUS_HOST = 'status.akasammythepuppy.me';
const BASE = '/status';
const HISTORY_DAYS = 90;
const PAGE_SIZE = 20;
const iso = (value) => new Date(value).toISOString();

export const escapeHtml = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const h = escapeHtml;

const STATE = {
  up: {label: 'Operational', phrase: 'is operational', icon: '✓', tone: 'ok'},
  degraded: {label: 'Degraded performance', phrase: 'is degraded', icon: '!', tone: 'warn'},
  down: {label: 'Outage', phrase: 'has an outage', icon: '✕', tone: 'bad'},
  unknown: {label: 'Unknown', phrase: 'has no recent result', icon: '?', tone: 'unknown'},
  maintenance: {label: 'Under maintenance', phrase: 'is under maintenance', icon: '⚙', tone: 'info'}
};
const INCIDENT_STATE = {investigating: 'Investigating', identified: 'Identified', monitoring: 'Monitoring', resolved: 'Resolved'};
const impactLabel = (id) => IMPACTS.find((impact) => impact.id === id)?.label ?? id;
const kindLabel = (id) => KINDS.find((kind) => kind.id === id)?.label ?? id;

const UTC = new Intl.DateTimeFormat('en-GB', {timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
const EASTERN = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'});
const DAY = new Intl.DateTimeFormat('en-GB', {timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'});

/** A time as UTC with Eastern beside it, in a <time> element. */
export function timeTag(value, {eastern = true} = {}) {
  if (!value) return '<span class="muted">never</span>';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `<time datetime="${h(date.toISOString())}">${h(UTC.format(date))} UTC</time>${eastern ? ` <span class="muted">(${h(EASTERN.format(date))})</span>` : ''}`;
}
const dayLabel = (day) => DAY.format(new Date(`${day}T00:00:00Z`));
const percent = (ratio, digits = 2) => (ratio === null || ratio === undefined ? '—' : `${(Math.floor(ratio * 10 ** (digits + 2)) / 10 ** digits).toFixed(digits)}%`);
const ago = (value, now) => {
  const minutes = Math.round((now - Date.parse(value)) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
};
const hostOf = (target) => { try { return new URL(target).host; } catch { return target; } };

const CSS = `
:root{color-scheme:dark;--on-tone:#14110d;--bg:#120f0c;--surface:#1b1814;--surface-2:#231f1a;--ink:#f7f3ea;--muted:#b9b2a6;--line:#39332c;--accent:#efba65;--ok:#3fb950;--warn:#e3a33b;--bad:#f0605a;--info:#58a6ff;--unknown:#6e6a63;--radius:12px}
@media (prefers-color-scheme:light){:root{color-scheme:light;--on-tone:#fff;--bg:#f8f5ef;--surface:#fffdf9;--surface-2:#f1ece3;--ink:#1d1813;--muted:#5f564b;--line:#ddd4c7;--accent:#9a5b0f;--ok:#1a7f37;--warn:#9a6700;--bad:#cf222e;--info:#0969da;--unknown:#8c8478}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;overflow-wrap:break-word}
a{color:var(--accent)}a:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:4px}
.skip{position:absolute;left:-999px}.skip:focus{left:1rem;top:1rem;background:var(--surface);padding:.5rem 1rem;z-index:2}
.wrap{max-width:62rem;margin:0 auto;padding:0 1.25rem}
header.top{border-bottom:1px solid var(--line);background:var(--surface)}
header.top .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem;padding-block:.9rem}
.brand{display:flex;align-items:center;gap:.65rem;color:var(--ink);text-decoration:none;font-weight:700}
.brand img{width:36px;height:36px;border-radius:50%}.brand small{display:block;font-weight:400;color:var(--muted);font-size:.8rem}
nav.status-nav ul{display:flex;flex-wrap:wrap;gap:.25rem 1rem;margin:0;padding:0;list-style:none}nav.status-nav a{color:var(--muted);text-decoration:none;font-size:.92rem}
nav.status-nav a[aria-current=page],nav.status-nav a:hover{color:var(--ink);text-decoration:underline}
main.wrap{padding-block:1.5rem 3rem}h1{font-size:clamp(1.5rem,3vw,2rem);line-height:1.2;margin:0 0 .4rem}h2{font-size:1.15rem;margin:2rem 0 .75rem}
.lead{color:var(--muted);margin:0 0 1.25rem;max-width:48rem}.muted{color:var(--muted)}
.crumbs{font-size:.85rem;color:var(--muted);margin:0 0 .75rem;padding:0;list-style:none;display:flex;gap:.4rem;flex-wrap:wrap}.crumbs li+li::before{content:"›";margin-right:.4rem}
.banner{display:flex;align-items:center;gap:1rem;padding:1.1rem 1.25rem;border-radius:var(--radius);border:1px solid var(--line);background:var(--surface);margin:0 0 1.25rem}
.banner .dot{flex:none;display:grid;place-items:center;width:2.4rem;height:2.4rem;border-radius:50%;font-weight:800;color:var(--on-tone)}
.banner strong{display:block;font-size:1.2rem}.banner p{margin:.1rem 0 0;color:var(--muted);font-size:.9rem}
.tone-ok .dot,.pill.ok,.bar.ok{background:var(--ok)}.tone-warn .dot,.tone-degraded .dot,.pill.warn,.bar.warn{background:var(--warn)}.tone-bad .dot,.tone-down .dot,.tone-partial .dot,.pill.bad,.bar.bad{background:var(--bad)}
.tone-unknown .dot,.pill.unknown,.bar.unknown{background:var(--unknown)}.tone-unknown .dot,.pill.unknown{color:#fff}.pill.info,.bar.info{background:var(--info)}.tone-partial .dot{background:var(--warn)}
.tone-ok{border-color:color-mix(in srgb,var(--ok) 55%,var(--line))}.tone-down,.tone-bad{border-color:color-mix(in srgb,var(--bad) 60%,var(--line))}.tone-partial,.tone-degraded{border-color:color-mix(in srgb,var(--warn) 60%,var(--line))}
.card{border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);padding:1rem 1.15rem;margin:0 0 1rem}
.card h3{margin:0 0 .25rem;font-size:1.02rem}.card.incident{border-left:4px solid var(--bad)}.card.incident.minor{border-left-color:var(--warn)}.card.maint{border-left:4px solid var(--info)}
.group{border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);margin:0 0 1rem;overflow:hidden}
.group>h3{margin:0;padding:.7rem 1.1rem;font-size:.85rem;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);border-bottom:1px solid var(--line);background:var(--surface-2)}
.service{padding:.85rem 1.1rem;border-bottom:1px solid var(--line)}.service:last-child{border-bottom:0}
.service-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.25rem 1rem;align-items:baseline}
.service-head a{color:var(--ink);font-weight:600;text-decoration:none}.service-head a:hover{text-decoration:underline}
.pill{display:inline-flex;align-items:center;gap:.35rem;padding:.1rem .55rem;border-radius:999px;color:var(--on-tone);font-size:.8rem;font-weight:600;white-space:nowrap}
.bars{display:block;width:100%;height:34px;margin:.55rem 0 .2rem}.bar.empty{fill:var(--line)}.bar{rx:1.5px}rect.bar.ok{fill:var(--ok)}rect.bar.warn{fill:var(--warn)}rect.bar.bad{fill:var(--bad)}rect.bar.info{fill:var(--info)}rect.bar.empty{fill:var(--line)}
.bars-legend{display:flex;justify-content:space-between;font-size:.75rem;color:var(--muted)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr));gap:.75rem;margin:0 0 1rem}
.stat{border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);padding:.75rem .9rem}.stat b{display:block;font-size:1.25rem;line-height:1.3}.stat span{font-size:.8rem;color:var(--muted)}
table{width:100%;border-collapse:collapse;font-size:.9rem}th,td{text-align:left;padding:.5rem .6rem;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-size:.78rem;text-transform:uppercase;letter-spacing:.04em}
.table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface)}
.timeline{list-style:none;margin:0;padding:0;border-left:2px solid var(--line)}.timeline li{position:relative;padding:0 0 1.1rem 1.1rem}
.timeline li::before{content:"";position:absolute;left:-7px;top:.35rem;width:12px;height:12px;border-radius:50%;background:var(--accent)}
.timeline li.s-investigating::before{background:var(--bad)}.timeline li.s-identified::before{background:var(--warn)}.timeline li.s-monitoring::before{background:var(--info)}.timeline li.s-resolved::before{background:var(--ok)}.timeline .when{font-size:.85rem;color:var(--muted)}.timeline .state{font-weight:700}
.subscribe{display:flex;flex-wrap:wrap;gap:.5rem 1.25rem;margin:0;padding:0;list-style:none}
footer.foot{border-top:1px solid var(--line);color:var(--muted);font-size:.85rem;padding-block:1.25rem 2rem}footer.foot p{margin:.3rem 0}
details summary{cursor:pointer;color:var(--accent)}.pager{display:flex;justify-content:space-between;margin-top:1rem}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
@media (max-width:40rem){.bars{height:28px}nav.status-nav ul{gap:.2rem .8rem}.banner{padding:.9rem 1rem}}
`.replace(/\n/g, '');

const NAV = [
  {href: `${BASE}/`, label: 'Overview'},
  {href: `${BASE}/incidents/`, label: 'Incidents'},
  {href: `${BASE}/maintenance/`, label: 'Maintenance'},
  {href: `${BASE}/methodology/`, label: 'How it works'},
  {href: `${BASE}/#subscribe`, label: 'Subscribe'}
];

/** The whole HTML document around a page's content. */
function layout({path, title, description, crumbs = [], body, jsonLd = [], refresh = true, alternate = `${BASE}/feed.atom`, indexable = true, modified = null}) {
  const canonical = `${SITE}${path}`;
  const breadcrumb = {
    '@type': 'BreadcrumbList',
    itemListElement: [{name: 'Home', path: '/'}, {name: 'Status', path: `${BASE}/`}, ...crumbs.filter((crumb) => crumb.path)].map((crumb, index) => ({
      '@type': 'ListItem', position: index + 1, name: crumb.name, item: `${SITE}${crumb.path}`
    }))
  };
  const page = {
    '@type': 'WebPage', '@id': `${canonical}#webpage`, url: canonical, name: title, description,
    isPartOf: {'@id': `${SITE}/#website`}, publisher: {'@id': `${SITE}/#sammy`}, inLanguage: 'en', breadcrumb: {'@id': `${canonical}#breadcrumb`},
    ...(modified ? {dateModified: modified} : {})
  };
  const graph = {'@context': 'https://schema.org', '@graph': [page, {...breadcrumb, '@id': `${canonical}#breadcrumb`}, ...jsonLd]};
  const navLinks = NAV.map((item) => `<li><a href="${item.href}"${item.href === path ? ' aria-current="page"' : ''}>${h(item.label)}</a></li>`).join('');
  const trail = [{name: 'Home', path: '/'}, {name: 'Status', path: `${BASE}/`}, ...crumbs];
  const crumbHtml = trail.length > 2 || path !== `${BASE}/`
    ? `<ol class="crumbs">${trail.map((crumb, index) => `<li>${crumb.path && index < trail.length - 1 ? `<a href="${h(crumb.path)}">${h(crumb.name)}</a>` : `<span aria-current="page">${h(crumb.name)}</span>`}</li>`).join('')}</ol>`
    : '';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${h(title)}</title><meta name="description" content="${h(description)}">
<link rel="canonical" href="${h(canonical)}">
<meta name="robots" content="${indexable ? 'index, follow, max-snippet:-1' : 'noindex, follow'}">
${refresh ? '<meta http-equiv="refresh" content="60">' : ''}
<meta property="og:type" content="website"><meta property="og:site_name" content="akasammythepuppy.me"><meta property="og:title" content="${h(title)}"><meta property="og:description" content="${h(description)}"><meta property="og:url" content="${h(canonical)}"><meta property="og:image" content="${SITE}/assets/images/site-logo-512.webp">
<meta name="twitter:card" content="summary">
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="alternate" type="application/atom+xml" title="Status updates" href="${h(alternate)}"><link rel="alternate" type="application/json" title="Status API" href="${BASE}/api/v1/summary.json">
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify(graph).replaceAll('<', '\\u003c')}</script>
</head><body><a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap"><a class="brand" href="${BASE}/"><img src="/assets/images/site-logo-96.webp" alt="" width="36" height="36"><span>Sammy’s status<small>akasammythepuppy.me and projects</small></span></a>
<nav class="status-nav" aria-label="Status pages"><ul>${navLinks}</ul></nav></div></header>
<main id="main" class="wrap">${crumbHtml}${body}</main>
<footer class="foot"><div class="wrap">
<p>Checks run from Cloudflare’s network on the site’s own clock. A service with no recent check is shown as unknown, never as up. <a href="${BASE}/methodology/">How this page works</a>.</p>
<p>This page runs on the same servers as the site. If it is down too, the latest word is on <a href="https://bsky.app/profile/akasammythepuppy.me" rel="me">Bluesky</a>, which is hosted independently, and on <a href="https://mellozone.site/">Mello Zone</a> and <a href="/connect/">Sammy’s other channels</a>. Back to <a href="/">akasammythepuppy.me</a>.</p>
</div></footer></body></html>`;
}

/** 90 days of bars as an SVG with a <title> per day, plus the same data as a hidden table. */
function historyBars(days, {label}) {
  const width = 600;
  const gap = 2;
  const barWidth = (width - gap * (days.length - 1)) / days.length;
  const rects = days.map((day, index) => {
    const tone = day.known === 0 ? 'empty' : day.down > 0 ? (day.ratio < 0.99 ? 'bad' : 'warn') : day.degraded > 0 ? 'warn' : 'ok';
    const words = day.known === 0 ? 'no data' : `${percent(day.ratio)} available${day.down ? `, ${day.down} min down` : ''}${day.degraded ? `, ${day.degraded} min degraded` : ''}`;
    return `<rect class="bar ${tone}" x="${(index * (barWidth + gap)).toFixed(2)}" y="0" width="${barWidth.toFixed(2)}" height="34"><title>${h(dayLabel(day.day))}: ${h(words)}</title></rect>`;
  }).join('');
  return `<svg class="bars" viewBox="0 0 ${width} 34" preserveAspectRatio="none" role="img" aria-label="${h(label)}">${rects}</svg>
<div class="bars-legend" aria-hidden="true"><span>${days.length} days ago</span><span>Today</span></div>`;
}

const pill = (state) => `<span class="pill ${STATE[state].tone}"><span aria-hidden="true">${STATE[state].icon}</span> ${h(STATE[state].label)}</span>`;

function monitorState(monitor, windows, now) {
  const state = shownState(monitor, now);
  if (windows.some((window) => coversMonitor(window, monitor.id)) && state !== 'up') return 'maintenance';
  return state;
}

function serviceRow(monitor, history, windows, now) {
  const state = monitorState(monitor, windows, now);
  const stats = windowStats(history, {days: HISTORY_DAYS, createdAt: monitor.created_at, now});
  return `<div class="service"><div class="service-head"><a href="${BASE}/services/${h(monitor.id)}/">${h(monitor.name)}</a>${pill(state)}</div>
${historyBars(history, {label: `${monitor.name}: ${HISTORY_DAYS}-day history, ${percent(stats.ratio)} available`})}
<div class="bars-legend"><span>${stats.ratio === null ? 'No history yet' : `${percent(stats.ratio)} uptime${stats.sufficient ? '' : ' · partial coverage'}`}</span><span>${monitor.last_checked_at ? `Checked ${h(ago(monitor.last_checked_at, now))}` : 'Not checked yet'}</span></div></div>`;
}

function incidentCard(incident, latest) {
  return `<article class="card incident ${h(incident.impact)}"><h3><a href="${BASE}/incidents/${h(incident.slug)}/">${h(incident.title)}</a></h3>
<p class="muted">${h(impactLabel(incident.impact))} · ${h(INCIDENT_STATE[incident.state] ?? incident.state)} · began ${timeTag(incident.started_at)}</p>
${latest ? `<p><strong>${h(INCIDENT_STATE[latest.state] ?? latest.state)}:</strong> ${h(latest.body)} <span class="muted">(${timeTag(latest.at, {eastern: false})})</span></p>` : ''}</article>`;
}

function maintenanceCard(window, monitors, now) {
  const names = parseList(window.monitor_ids).map((id) => monitors.find((monitor) => monitor.id === id)?.name ?? id);
  const active = Date.parse(window.starts_at) <= now && Date.parse(window.ends_at) > now;
  return `<article class="card maint" id="maintenance-${h(window.id)}"><h3>${active ? 'In progress: ' : ''}${h(window.title)}</h3>
<p class="muted">${timeTag(window.starts_at)} to ${timeTag(window.ends_at)}${window.cancelled_at ? ' · cancelled' : ''}</p>
${window.body ? `<p>${h(window.body)}</p>` : ''}<p class="muted">Affects: ${h(names.length ? names.join(', ') : 'all services')}</p></article>`;
}

/** Everything the overview, the JSON summary and the feeds need, in one read. */
async function snapshot(db, now) {
  const [monitors, open, active, upcoming, histories] = await Promise.all([
    listMonitors(db, {publicOnly: true}), listIncidents(db, {open: true, publicOnly: true, limit: 20}),
    activeMaintenance(db, now), upcomingMaintenance(db, now, 30), dailyHistories(db, HISTORY_DAYS, now)
  ]);
  const enabled = monitors.filter((monitor) => monitor.enabled);
  const latestChecked = enabled.map((monitor) => monitor.last_checked_at).filter(Boolean).sort().at(-1) ?? null;
  return {monitors: enabled, open, active, upcoming, histories, head: overall(enabled, now), observedAt: latestChecked};
}

async function overviewPage(db, now) {
  const data = await snapshot(db, now);
  const {monitors, open, active, upcoming, histories, head} = data;
  const latest = new Map(await Promise.all(open.map(async (incident) => [incident.id, (await incidentUpdates(db, incident.id))[0] ?? null])));
  const groups = new Map();
  for (const monitor of monitors) {
    if (!groups.has(monitor.service_group)) groups.set(monitor.service_group, []);
    groups.get(monitor.service_group).push(monitor);
  }
  // Groups follow their services' sort order (the lowest in each), then name.
  const firstSort = (list) => Math.min(...list.map((monitor) => monitor.sort_order ?? 100));
  const orderedGroups = new Map([...groups].sort(([a, x], [b, y]) => firstSort(x) - firstSort(y) || a.localeCompare(b)));
  const operational = monitors.filter((monitor) => shownState(monitor, now) === 'up').length;
  const answer = monitors.length
    ? `As of ${UTC.format(new Date(now))} UTC, ${operational} of ${monitors.length} monitored ${monitors.length === 1 ? 'service is' : 'services are'} operational${head.down.length ? `, ${head.down.length} ${head.down.length === 1 ? 'has' : 'have'} an outage` : ''}${head.degraded.length ? `, ${head.degraded.length} ${head.degraded.length === 1 ? 'is' : 'are'} degraded` : ''}${head.unknown.length ? ` and ${head.unknown.length} ${head.unknown.length === 1 ? 'has' : 'have'} no recent check` : ''}.`
    : 'No services are monitored on this page yet.';
  const body = `<h1>Status of akasammythepuppy.me and Sammy’s projects</h1>
<p class="lead">${h(answer)} ${open.length ? `${open.length} open ${open.length === 1 ? 'incident' : 'incidents'}.` : 'No open incidents.'}</p>
<section class="banner tone-${h(head.tone)}" aria-live="polite"><span class="dot" aria-hidden="true">${head.tone === 'ok' ? '✓' : head.tone === 'unknown' ? '?' : '!'}</span>
<div><strong>${h(head.label)}</strong><p>Latest check ${data.observedAt ? timeTag(data.observedAt) : 'not run yet'}. This page refreshes every minute.</p></div></section>
${open.length ? `<h2>Open incidents</h2>${open.map((incident) => incidentCard(incident, latest.get(incident.id))).join('')}` : ''}
${active.length ? `<h2>Maintenance in progress</h2>${active.map((window) => maintenanceCard(window, monitors, now)).join('')}` : ''}
${upcoming.length ? `<h2>Planned maintenance</h2>${upcoming.map((window) => maintenanceCard(window, monitors, now)).join('')}` : ''}
<h2>Services</h2>
${orderedGroups.size ? [...orderedGroups].map(([group, items]) => `<section class="group" aria-labelledby="group-${h(group.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}"><h3 id="group-${h(group.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">${h(group)}</h3>${items.map((monitor) => serviceRow(monitor, histories(monitor.id), active, now)).join('')}</section>`).join('') : '<p class="card">Nothing is monitored here yet.</p>'}
<p><a href="${BASE}/incidents/">Incident history</a> · <a href="${BASE}/maintenance/">Maintenance</a> · <a href="${BASE}/methodology/">How uptime is measured</a></p>
<h2 id="subscribe">Subscribe to updates</h2>
<ul class="subscribe"><li><a href="${BASE}/feed.atom">Atom feed of incidents and maintenance</a></li><li><a href="${BASE}/maintenance.ics">Maintenance calendar (iCal)</a></li><li><a href="${BASE}/api/v1/summary.json">JSON API</a></li></ul>
<p class="muted">Each service page has its own feed, and an embeddable badge at ${h(`${SITE}${BASE}/badge/<service>`)}.</p>`;
  const services = monitors.map((monitor) => ({'@type': 'Thing', name: monitor.name, url: `${SITE}${BASE}/services/${monitor.id}/`}));
  return layout({path: `${BASE}/`, title: `${head.tone === 'ok' ? 'All systems operational' : head.label} · Sammy’s status`, description: `Live status, uptime and incident history for akasammythepuppy.me, foulfoxhacks.dev and Sammy’s projects. ${answer}`.slice(0, 300),
    body, modified: data.observedAt ?? iso(now), jsonLd: services.length ? [{'@type': 'ItemList', '@id': `${SITE}${BASE}/#services`, name: 'Monitored services', itemListElement: services.map((item, index) => ({'@type': 'ListItem', position: index + 1, item}))}] : []});
}

function whatIsChecked(monitor) {
  switch (monitor.kind) {
    case 'http': return `An HTTPS ${monitor.method} request to ${hostOf(monitor.target)} must answer with status ${monitor.expect_status}.`;
    case 'keyword': return `The page at ${hostOf(monitor.target)} must answer with status ${monitor.expect_status} and ${monitor.keyword_mode === 'absent' ? 'must not contain' : 'must contain'} an expected piece of text.`;
    case 'json': return `The API at ${hostOf(monitor.target)} must answer JSON${monitor.json_path ? ` with ${monitor.json_path} ${monitor.json_expect ? `equal to ${monitor.json_expect}` : 'present and true'}` : ''}.`;
    case 'dns': return `The ${monitor.dns_type} record for ${monitor.target} must resolve over DNS-over-HTTPS.`;
    case 'heartbeat': return `The service reports in by itself at least every ${monitor.interval_minutes} minutes (with ${monitor.heartbeat_grace_minutes} minutes of grace). Silence counts as an outage.`;
    default: return '';
  }
}

async function servicePage(db, id, now) {
  const monitors = await listMonitors(db, {publicOnly: true});
  const monitor = monitors.find((item) => item.id === id);
  if (!monitor) return null;
  const [histories, windows, incidents, checks, latency] = await Promise.all([
    dailyHistories(db, HISTORY_DAYS, now), activeMaintenance(db, now), listIncidents(db, {publicOnly: true, limit: 200}), recentChecks(db, id, 10), latencyPercentiles(db, id, 24, now)
  ]);
  const history = histories(id);
  const state = monitorState(monitor, windows, now);
  const related = incidents.filter((incident) => parseList(incident.monitor_ids).includes(id)).slice(0, 10);
  const windowsStats = [1, 7, 30, 90].map((days) => windowStats(history, {days, createdAt: monitor.created_at, now}));
  const latest = checks[0];
  const answer = `${monitor.name} ${STATE[state].phrase} as of ${UTC.format(new Date(now))} UTC.${latest ? ` Its latest check, ${ago(latest.checked_at, now)}, ${latest.outcome === 'down' ? 'failed' : 'passed'}: ${latest.reason}.` : ' It has not been checked yet.'}`;
  const days30 = windowsStats[2];
  const body = `<h1>${h(monitor.name)} status</h1>
<p class="lead">${h(answer)}</p>
<section class="banner tone-${h(STATE[state].tone === 'info' ? 'unknown' : STATE[state].tone)}"><span class="dot" aria-hidden="true">${STATE[state].icon}</span><div><strong>${h(STATE[state].label)}</strong>
<p>${monitor.since && state !== 'unknown' ? `Since ${timeTag(monitor.since)}. ` : ''}${isStale(monitor, now) ? 'No check within its expected interval, so the state is unknown.' : `Valid until ${timeTag(validUntil(monitor), {eastern: false})}.`}</p></div></section>
${monitor.description ? `<p>${h(monitor.description)}</p>` : ''}
${(() => {
  // A dependency is named only when it is public too; its state explains an outage here.
  const parent = monitor.depends_on ? monitors.find((item) => item.id === monitor.depends_on) : null;
  if (!parent) return '';
  const parentState = monitorState(parent, windows, now);
  return `<p>Depends on <a href="${BASE}/services/${h(parent.id)}/">${h(parent.name)}</a>, which ${h(STATE[parentState].phrase)}.${parentState === 'down' && state === 'down' ? ' This outage is most likely caused by it.' : ''}</p>`;
})()}
${monitor.environment !== 'production' ? `<p class="muted">This is a ${h(monitor.environment)} service, not the one visitors use.</p>` : ''}
<h2>What is checked</h2>
<p>${h(whatIsChecked(monitor))} Checked every ${monitor.interval_minutes >= 60 ? `${monitor.interval_minutes / 60} ${monitor.interval_minutes === 60 ? 'hour' : 'hours'}` : `${monitor.interval_minutes} minutes`} from Cloudflare’s network; ${monitor.fail_threshold} failed ${monitor.fail_threshold === 1 ? 'check opens' : 'checks in a row open'} an incident. When it fails, the impact is: ${h(impactLabel(monitor.impact).toLowerCase())}.</p>
<h2>Uptime</h2>
<div class="stats">${windowsStats.map((stats) => `<div class="stat"><b>${stats.sufficient || stats.ratio === null ? percent(stats.ratio) : `${percent(stats.ratio)}*`}</b><span>Last ${stats.days === 1 ? '24 hours' : `${stats.days} days`} · ${Math.round(stats.coverage * 100)}% observed</span></div>`).join('')}
<div class="stat"><b>${latency.p50 === null ? '—' : `${latency.p50} ms`}</b><span>Median response, 24 h (p95 ${latency.p95 === null ? '—' : `${latency.p95} ms`}, ${latency.count} checks)</span></div></div>
${windowsStats.some((stats) => !stats.sufficient && stats.ratio !== null) ? '<p class="muted">* Fewer than 95% of the minutes in that window were observed, so the figure covers only the time that was.</p>' : ''}
<p class="muted">In the last 30 days: ${days30.downMinutes} minutes of recorded downtime out of ${days30.known} observed minutes.</p>
${historyBars(history, {label: `${monitor.name}: ${HISTORY_DAYS}-day history`})}
<details><summary>Daily history as a table</summary><div class="table-wrap"><table><caption class="muted">Last ${HISTORY_DAYS} days, newest first (UTC days)</caption>
<thead><tr><th scope="col">Day</th><th scope="col">Available</th><th scope="col">Down</th><th scope="col">Degraded</th><th scope="col">Checks</th><th scope="col">Avg response</th></tr></thead>
<tbody>${[...history].reverse().map((day) => `<tr><th scope="row">${h(dayLabel(day.day))}</th><td>${day.known ? percent(day.ratio) : 'No data'}</td><td>${day.down} min</td><td>${day.degraded} min</td><td>${day.checks}</td><td>${day.latency === null ? '—' : `${day.latency} ms`}</td></tr>`).join('')}</tbody></table></div></details>
<h2>Latest checks</h2>
${checks.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">When</th><th scope="col">Result</th><th scope="col">Detail</th></tr></thead><tbody>${checks.map((check) => `<tr><td>${timeTag(check.checked_at, {eastern: false})}</td><td>${pill(check.outcome)}</td><td>${h(check.reason)}${check.source !== 'schedule' ? ` <span class="muted">(${h(check.source)})</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No checks yet.</p>'}
<h2>Incidents</h2>
${related.length ? `<ul>${related.map((incident) => `<li><a href="${BASE}/incidents/${h(incident.slug)}/">${h(incident.title)}</a> · ${timeTag(incident.started_at, {eastern: false})} · ${h(incident.resolved_at ? `resolved ${UTC.format(new Date(incident.resolved_at))} UTC` : INCIDENT_STATE[incident.state])}</li>`).join('')}</ul>` : '<p class="muted">No incidents recorded for this service.</p>'}
<p><a href="${BASE}/services/${h(id)}/feed.atom">Atom feed for ${h(monitor.name)}</a> · <a href="${BASE}/api/v1/services/${h(id)}.json">JSON</a> · Badge: <code>${h(`${SITE}${BASE}/badge/${id}`)}</code></p>`;
  return layout({path: `${BASE}/services/${id}/`, title: `${monitor.name} status: ${STATE[state].label} · Sammy’s status`, description: answer.slice(0, 300), crumbs: [{name: monitor.name}],
    body, alternate: `${BASE}/services/${id}/feed.atom`, modified: monitor.last_checked_at ?? iso(now)});
}

async function incidentsPage(db, url, now) {
  const before = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(url.searchParams.get('before') ?? '') ? url.searchParams.get('before') : null;
  const incidents = await listIncidents(db, {publicOnly: true, limit: PAGE_SIZE + 1, before});
  const page = incidents.slice(0, PAGE_SIZE);
  const more = incidents.length > PAGE_SIZE;
  const byMonth = new Map();
  for (const incident of page) {
    const month = new Intl.DateTimeFormat('en-GB', {timeZone: 'UTC', month: 'long', year: 'numeric'}).format(new Date(incident.started_at));
    if (!byMonth.has(month)) byMonth.set(month, []);
    byMonth.get(month).push(incident);
  }
  const body = `<h1>Incident history</h1><p class="lead">Every public incident on Sammy’s services, newest first, with what was affected, when, and how it was resolved.</p>
${page.length ? [...byMonth].map(([month, items]) => `<h2>${h(month)}</h2>${items.map((incident) => `<article class="card incident ${h(incident.impact)}"><h3><a href="${BASE}/incidents/${h(incident.slug)}/">${h(incident.title)}</a></h3>
<p class="muted">${h(impactLabel(incident.impact))} · ${incident.resolved_at ? `Resolved ${timeTag(incident.resolved_at, {eastern: false})}` : h(INCIDENT_STATE[incident.state])} · began ${timeTag(incident.started_at, {eastern: false})}</p></article>`).join('')}`).join('') : '<p class="card">No incidents have been recorded. 🎉</p>'}
<nav class="pager" aria-label="Older incidents">${before ? `<a href="${BASE}/incidents/">Newest</a>` : '<span></span>'}${more ? `<a href="${BASE}/incidents/?before=${encodeURIComponent(page.at(-1).started_at)}" rel="next">Older incidents</a>` : ''}</nav>`;
  return layout({path: `${BASE}/incidents/`, title: 'Incident history · Sammy’s status', description: 'Every public incident on akasammythepuppy.me and Sammy’s projects, with timelines and resolutions.', crumbs: [{name: 'Incidents'}], body, refresh: false, indexable: !before});
}

async function incidentPage(db, slug, now) {
  const incident = await getIncident(db, slug);
  if (!incident || !incident.public) return null;
  const updates = await incidentUpdates(db, incident.id);
  const monitors = await listMonitors(db, {publicOnly: true});
  const affected = parseList(incident.monitor_ids).map((id) => monitors.find((monitor) => monitor.id === id)).filter(Boolean);
  const resolved = Boolean(incident.resolved_at);
  const lasted = resolved ? Math.round((Date.parse(incident.resolved_at) - Date.parse(incident.started_at)) / 60000) : null;
  const answer = resolved
    ? `on ${UTC.format(new Date(incident.resolved_at))} UTC after ${lasted >= 60 ? `${Math.floor(lasted / 60)} h ${lasted % 60} min` : `${lasted} min`}. ${affected.length ? `Affected: ${affected.map((monitor) => monitor.name).join(', ')}.` : ''}`
    : `since ${UTC.format(new Date(incident.started_at))} UTC (${INCIDENT_STATE[incident.state].toLowerCase()}). ${affected.length ? `Affected: ${affected.map((monitor) => monitor.name).join(', ')}.` : ''}`;
  const body = `<h1>${h(incident.title)}</h1>
<p class="lead"><strong>${resolved ? 'Resolved' : 'Ongoing'}</strong> ${h(answer)}</p>
<div class="stats"><div class="stat"><b>${h(impactLabel(incident.impact))}</b><span>Impact</span></div><div class="stat"><b>${h(INCIDENT_STATE[incident.state])}</b><span>Status</span></div>
<div class="stat"><b>${timeTag(incident.started_at, {eastern: false})}</b><span>Began</span></div><div class="stat"><b>${resolved ? timeTag(incident.resolved_at, {eastern: false}) : '—'}</b><span>Resolved</span></div></div>
${affected.length ? `<p>Affected services: ${affected.map((monitor) => `<a href="${BASE}/services/${h(monitor.id)}/">${h(monitor.name)}</a>`).join(', ')}.</p>` : ''}
${!resolved && incident.next_update_at ? `<p class="card">Next update expected by ${timeTag(incident.next_update_at)}.</p>` : ''}
<h2>Timeline</h2><ol class="timeline" reversed>${updates.map((update) => `<li class="s-${h(update.state)}"><div class="when">${timeTag(update.at)}</div><div><span class="state">${h(INCIDENT_STATE[update.state] ?? update.state)}</span> · ${h(update.body)}</div></li>`).join('')}</ol>
${incident.postmortem ? `<h2>What happened and what changes</h2><div class="card">${h(incident.postmortem).replace(/\n{2,}/g, '</p><p>').replace(/^/, '<p>').replace(/$/, '</p>').replace(/\n/g, '<br>')}</div>` : ''}
<p><a href="${BASE}/incidents/">All incidents</a> · <a href="${BASE}/">Current status</a></p>`;
  const article = {'@type': 'Article', '@id': `${SITE}${BASE}/incidents/${incident.slug}/#incident`, headline: incident.title, datePublished: incident.started_at, dateModified: incident.updated_at,
    author: {'@id': `${SITE}/#sammy`}, publisher: {'@id': `${SITE}/#sammy`}, mainEntityOfPage: `${SITE}${BASE}/incidents/${incident.slug}/`};
  return layout({path: `${BASE}/incidents/${incident.slug}/`, title: `${resolved ? 'Resolved: ' : ''}${incident.title} · Sammy’s status`, description: answer.slice(0, 300),
    crumbs: [{name: 'Incidents', path: `${BASE}/incidents/`}, {name: incident.title}], body, refresh: !resolved, jsonLd: [article], modified: incident.updated_at});
}

async function maintenancePage(db, now) {
  const [windows, monitors] = await Promise.all([listMaintenance(db, {limit: 60}), listMonitors(db, {publicOnly: true})]);
  const upcoming = windows.filter((window) => !window.cancelled_at && Date.parse(window.ends_at) > now).reverse();
  const past = windows.filter((window) => window.cancelled_at || Date.parse(window.ends_at) <= now);
  const body = `<h1>Planned maintenance</h1><p class="lead">Work planned on Sammy’s services. Checks keep running during a window, but no outage alert is raised for the services it covers. <a href="${BASE}/maintenance.ics">Add the calendar</a>.</p>
<h2>Now and upcoming</h2>${upcoming.length ? upcoming.map((window) => maintenanceCard(window, monitors, now)).join('') : '<p class="muted">Nothing planned.</p>'}
<h2>Past</h2>${past.length ? past.slice(0, 30).map((window) => maintenanceCard(window, monitors, now)).join('') : '<p class="muted">No past maintenance.</p>'}`;
  return layout({path: `${BASE}/maintenance/`, title: 'Planned maintenance · Sammy’s status', description: 'Planned and past maintenance windows for akasammythepuppy.me and Sammy’s projects.', crumbs: [{name: 'Maintenance'}], body, alternate: `${BASE}/feed.atom`});
}

function methodologyPage() {
  const body = `<h1>How this status page works</h1>
<p class="lead">What is checked, how often, how a check becomes a state, and how uptime is calculated, so every figure on these pages can be read for what it is.</p>
<h2>Checks</h2><p>Each service has its own check and interval (every two hours unless set otherwise). Checks run from Cloudflare’s network on the site’s own scheduler, a Durable Object alarm that runs every minute. They are HTTPS requests with an expected status, text or JSON value; DNS lookups over DNS-over-HTTPS; or heartbeats a service sends by itself. A check times out after at most ten seconds and reads at most 64 KB.</p>
<h2>States</h2><ul><li><strong>Operational</strong>: the latest checks passed.</li><li><strong>Degraded</strong>: two checks in a row passed but were slower than the service’s response-time objective.</li><li><strong>Outage</strong>: the configured number of checks in a row failed (usually two). That opens an incident automatically; it resolves once checks pass again.</li><li><strong>Unknown</strong>: no check within two intervals plus a minute, or the check is paused. A state is never shown longer than its evidence supports.</li><li><strong>Under maintenance</strong>: a planned window covers the service and it isn’t passing.</li></ul>
<h2>Uptime</h2><p>Each scheduled check stands for its interval. Availability is the time checks passed (operational or degraded, since the service worked) divided by all observed time. Coverage is observed time divided by the time since the service was added. Below 95% coverage, a figure is marked as partial. Time before a service was added counts in neither. For example, 940 minutes up, 20 down and 40 unobserved give 940/960 = 97.92% availability at 96% coverage.</p>
<h2>Limits</h2><p>Every check runs from one provider, Cloudflare. If Cloudflare itself is down, this page and its checks may be down too. Then the latest news is on <a href="/connect/">Sammy’s other channels</a>. A check proves a request worked from Cloudflare’s network at that moment, not that every visitor everywhere could use the service. Raw checks are kept for 14 days and daily totals for 400 days.</p>
<h2>Data</h2><p>Every page has a JSON twin under <a href="${BASE}/api/v1/summary.json">/status/api/v1/</a> with observed_at and valid_until, an Atom feed, and an iCal calendar of maintenance. Times are UTC, with US Eastern beside them.</p>`;
  return layout({path: `${BASE}/methodology/`, title: 'How the status page works · Sammy’s status', description: 'How Sammy’s status page checks services, decides their state and calculates uptime and coverage.', crumbs: [{name: 'How it works'}], body, refresh: false});
}

// ---------------------------------------------------------------------------- machine-readable

const NOINDEX = 'noindex, nofollow';

async function etagOf(text) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return `"${[...digest.slice(0, 12)].map((byte) => byte.toString(16).padStart(2, '0')).join('')}"`;
}

/** A cacheable machine response: at most 30 s, never past its evidence, with ETag and 304. */
async function machine(request, text, type, {maxAge = 30, status = 200} = {}) {
  const etag = await etagOf(text);
  const headers = {'content-type': type, 'cache-control': `public, max-age=${Math.max(0, Math.min(30, maxAge))}, must-revalidate`, etag, 'x-robots-tag': NOINDEX, 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff'};
  if (status === 200 && (request.headers.get('if-none-match') ?? '').split(',').map((value) => value.trim().replace(/^W\//, '')).includes(etag)) return new Response(null, {status: 304, headers});
  return new Response(request.method === 'HEAD' ? null : text, {status, headers});
}

function serviceJson(monitor, history, windows, now) {
  const day = windowStats(history, {days: 1, createdAt: monitor.created_at, now});
  const month = windowStats(history, {days: 30, createdAt: monitor.created_at, now});
  return {
    id: monitor.id, name: monitor.name, group: monitor.service_group, state: monitorState(monitor, windows, now), since: monitor.since ?? null,
    observed_at: monitor.last_checked_at ?? null, valid_until: validUntil(monitor), check: {kind: monitor.kind, interval_minutes: monitor.interval_minutes},
    uptime: {'24h': day.ratio, '30d': month.ratio, coverage_30d: month.coverage}, latency_ms: monitor.last_latency_ms ?? null,
    open_incident: monitor.open_incident_id ? true : false, url: `${SITE}${BASE}/services/${monitor.id}/`
  };
}

const minValid = (monitors, now) => {
  const times = monitors.map((monitor) => validUntil(monitor)).filter(Boolean).map(Date.parse).filter((time) => time > now);
  return times.length ? Math.min(...times) : null;
};

async function summaryJson(request, db, now) {
  const data = await snapshot(db, now);
  const until = minValid(data.monitors, now);
  const body = {
    schema_version: 1, generated_at: iso(now), observed_at: data.observedAt, valid_until: until ? iso(until) : null, page: `${SITE}${BASE}/`,
    status: {indicator: data.head.tone, description: data.head.label},
    services: data.monitors.map((monitor) => serviceJson(monitor, data.histories(monitor.id), data.active, now)),
    incidents: data.open.map((incident) => ({id: incident.slug, title: incident.title, impact: incident.impact, state: incident.state, started_at: incident.started_at, url: `${SITE}${BASE}/incidents/${incident.slug}/`})),
    maintenance: [...data.active, ...data.upcoming].map((window) => ({id: window.id, title: window.title, starts_at: window.starts_at, ends_at: window.ends_at, services: parseList(window.monitor_ids), active: Date.parse(window.starts_at) <= now}))
  };
  return machine(request, JSON.stringify(body), 'application/json; charset=utf-8', {maxAge: until ? Math.floor((until - now) / 1000) : 30});
}

async function serviceJsonResponse(request, db, id, now) {
  const monitors = await listMonitors(db, {publicOnly: true});
  const monitor = monitors.find((item) => item.id === id && item.enabled);
  if (!monitor) return null;
  const [histories, windows, checks] = await Promise.all([dailyHistories(db, HISTORY_DAYS, now), activeMaintenance(db, now), recentChecks(db, id, 20)]);
  const history = histories(id);
  const body = {schema_version: 1, generated_at: iso(now), ...serviceJson(monitor, history, windows, now),
    windows: Object.fromEntries([1, 7, 30, 90].map((days) => { const stats = windowStats(history, {days, createdAt: monitor.created_at, now}); return [`${days}d`, {availability: stats.ratio, coverage: stats.coverage, down_minutes: stats.down, observed_minutes: stats.known}]; })),
    history: history.map((day) => ({day: day.day, availability: day.ratio, down_minutes: day.down, degraded_minutes: day.degraded, checks: day.checks, latency_ms: day.latency})),
    checks: checks.map((check) => ({at: check.checked_at, outcome: check.outcome, reason: check.reason, latency_ms: check.latency_ms, source: check.source}))};
  const until = validUntil(monitor) ? Date.parse(validUntil(monitor)) : null;
  return machine(request, JSON.stringify(body), 'application/json; charset=utf-8', {maxAge: until && until > now ? Math.floor((until - now) / 1000) : 0});
}

async function incidentsJson(request, db) {
  const incidents = await listIncidents(db, {publicOnly: true, limit: 50});
  return machine(request, JSON.stringify({schema_version: 1, incidents: incidents.map((incident) => ({id: incident.slug, title: incident.title, impact: incident.impact, state: incident.state,
    started_at: incident.started_at, resolved_at: incident.resolved_at, services: parseList(incident.monitor_ids), url: `${SITE}${BASE}/incidents/${incident.slug}/`}))}), 'application/json; charset=utf-8');
}

const xml = (value) => h(value).replaceAll('&#39;', '&apos;');

async function atomFeed(request, db, {monitorId = null} = {}) {
  const incidents = (await listIncidents(db, {publicOnly: true, limit: 40})).filter((incident) => !monitorId || parseList(incident.monitor_ids).includes(monitorId));
  const entries = [];
  for (const incident of incidents.slice(0, 20)) {
    for (const update of (await incidentUpdates(db, incident.id)).slice(0, 5)) {
      entries.push({id: `tag:akasammythepuppy.me,2026:status:incident:${incident.id}:update:${update.id}`, title: `${INCIDENT_STATE[update.state] ?? update.state}: ${incident.title}`, updated: update.at, link: `${SITE}${BASE}/incidents/${incident.slug}/`, text: update.body});
    }
  }
  if (!monitorId) {
    for (const window of await listMaintenance(db, {limit: 10})) {
      entries.push({id: `tag:akasammythepuppy.me,2026:status:maintenance:${window.id}`, title: `${window.cancelled_at ? 'Cancelled maintenance' : 'Maintenance'}: ${window.title}`, updated: window.updated_at, link: `${SITE}${BASE}/maintenance/#maintenance-${window.id}`,
        text: `${window.starts_at} to ${window.ends_at} UTC. ${window.body}`});
    }
  }
  entries.sort((a, b) => b.updated.localeCompare(a.updated));
  const self = monitorId ? `${SITE}${BASE}/services/${monitorId}/feed.atom` : `${SITE}${BASE}/feed.atom`;
  const updated = entries[0]?.updated ?? '2026-12-04T00:00:00.000Z';
  const text = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"><title>${xml(monitorId ? `${monitorId} · Sammy’s status` : 'Sammy’s status')}</title><id>${xml(self)}</id><updated>${xml(updated)}</updated>
<link rel="self" href="${xml(self)}"/><link rel="alternate" type="text/html" href="${xml(monitorId ? `${SITE}${BASE}/services/${monitorId}/` : `${SITE}${BASE}/`)}"/><author><name>Sammy</name><uri>${SITE}/</uri></author>
${entries.slice(0, 50).map((entry) => `<entry><id>${xml(entry.id)}</id><title>${xml(entry.title)}</title><updated>${xml(entry.updated)}</updated><link rel="alternate" type="text/html" href="${xml(entry.link)}"/><content type="text">${xml(entry.text)}</content></entry>`).join('\n')}
</feed>`;
  return machine(request, text, 'application/atom+xml; charset=utf-8', {maxAge: 30});
}

const icsTime = (value) => iso(value).replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (value) => String(value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (lineText) => lineText.length <= 74 ? lineText : lineText.match(/.{1,73}/gu).join('\r\n ');

async function calendar(request, db, now) {
  const windows = await listMaintenance(db, {limit: 100});
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//akasammythepuppy.me//Status//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Sammy’s planned maintenance'];
  for (const window of windows) {
    lines.push('BEGIN:VEVENT', `UID:maintenance-${window.id}@akasammythepuppy.me`, `DTSTAMP:${icsTime(window.updated_at)}`, `DTSTART:${icsTime(window.starts_at)}`, `DTEND:${icsTime(window.ends_at)}`,
      `SEQUENCE:${Math.floor(Date.parse(window.updated_at) / 1000) % 2000000000}`, `SUMMARY:${icsText(`Maintenance: ${window.title}`)}`, `DESCRIPTION:${icsText(window.body)}`,
      `URL:${SITE}${BASE}/maintenance/`, `STATUS:${window.cancelled_at ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return machine(request, `${lines.map(fold).join('\r\n')}\r\n`, 'text/calendar; charset=utf-8', {maxAge: 30});
}

const BADGE = {up: ['operational', '#2ea043'], degraded: ['degraded', '#d29922'], down: ['outage', '#da3633'], unknown: ['unknown', '#6e7681'], maintenance: ['maintenance', '#1f6feb']};

/** A small badge, like the ones on READMEs. Unknown once its evidence has expired. */
export function badgeSvg(label, state) {
  const [text, color] = BADGE[state] ?? BADGE.unknown;
  const width = (value) => Math.round(String(value).length * 6.6 + 12);
  const left = width(label);
  const right = width(text);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${left + right}" height="20" role="img" aria-label="${h(label)}: ${h(text)}"><title>${h(label)}: ${h(text)}</title>
<linearGradient id="s" x2="0" y2="100%"><stop offset="0" stop-color="#bbb" stop-opacity=".1"/><stop offset="1" stop-opacity=".1"/></linearGradient>
<clipPath id="r"><rect width="${left + right}" height="20" rx="3" fill="#fff"/></clipPath><g clip-path="url(#r)"><rect width="${left}" height="20" fill="#555"/><rect x="${left}" width="${right}" height="20" fill="${color}"/><rect width="${left + right}" height="20" fill="url(#s)"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11"><text x="${left / 2}" y="14">${h(label)}</text><text x="${left + right / 2}" y="14">${h(text)}</text></g></svg>`;
}

async function badge(request, db, id, now) {
  const monitors = await listMonitors(db, {publicOnly: true});
  const monitor = id === 'all' ? null : monitors.find((item) => item.id === id && item.enabled);
  if (id !== 'all' && !monitor) return null;
  let state;
  let label;
  if (monitor) {
    state = monitorState(monitor, await activeMaintenance(db, now), now);
    label = new URL(request.url).searchParams.get('label')?.slice(0, 40) || monitor.name;
  } else {
    const head = overall(monitors.filter((item) => item.enabled), now);
    state = {ok: 'up', degraded: 'degraded', partial: 'down', down: 'down'}[head.tone] ?? 'unknown';
    label = 'status';
  }
  const until = monitor ? validUntil(monitor) : null;
  return machine(request, badgeSvg(label, state), 'image/svg+xml; charset=utf-8', {maxAge: until ? Math.floor((Date.parse(until) - now) / 1000) : 30});
}

async function heartbeat(request, env, id, now) {
  if (!['GET', 'POST', 'HEAD'].includes(request.method)) return Response.json({error: 'method_not_allowed'}, {status: 405});
  const url = new URL(request.url);
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? url.searchParams.get('token') ?? '';
  const seqText = url.searchParams.get('seq');
  const seq = seqText && /^\d{1,15}$/.test(seqText) ? Number(seqText) : null;
  const result = await acceptHeartbeat(env.SITE_DB, id, token, {now, seq, failed: url.searchParams.get('status') === 'fail'});
  return new Response(JSON.stringify(result.status === 200 ? {ok: true, state: result.state} : {error: result.error ?? 'not_found'}), {status: result.status, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': NOINDEX}});
}

// ---------------------------------------------------------------------------- routing

const SERVICE = /^\/status\/services\/([a-z0-9]+(?:-[a-z0-9]+)*)\/$/;
const SERVICE_FEED = /^\/status\/services\/([a-z0-9]+(?:-[a-z0-9]+)*)\/feed\.atom$/;
const SERVICE_JSON = /^\/status\/api\/v1\/services\/([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
const INCIDENT = /^\/status\/incidents\/([a-z0-9-]{8,90})\/$/;
const BADGE_PATH = /^\/status\/badge\/([a-z0-9]+(?:-[a-z0-9]+)*)$/;
export const HEARTBEAT_PATH = /^\/api\/status\/heartbeat\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/;


/** status.akasammythepuppy.me/<path> → akasammythepuppy.me/status/<path>, permanently. */
export function statusHostRedirect(url) {
  if (url.hostname !== STATUS_HOST) return null;
  const path = url.pathname === '/' ? '' : url.pathname.replace(/^\/status(?=\/|$)/, '');
  const target = new URL(`${SITE}${BASE}${path || '/'}`);
  target.search = url.search;
  return new Response(null, {status: 301, headers: {location: target.href, 'cache-control': 'public, max-age=86400'}});
}

const html = (text, status = 200) => new Response(text, {status, headers: {'content-type': 'text/html; charset=utf-8'}});

function notFound() {
  return html(layout({path: `${BASE}/`, title: 'Not found · Sammy’s status', description: 'There is no status page at this address.', body: `<h1>Not found</h1><p>There is no status page here. It may have been renamed, or the service is no longer monitored.</p><p><a href="${BASE}/">Current status</a> · <a href="${BASE}/incidents/">Incident history</a></p>`, refresh: false, indexable: false}), 404);
}

function unavailable() {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Status temporarily unavailable</title><style>${CSS}</style></head><body><main class="wrap"><h1>The status page can’t be read right now</h1><p>Its database didn’t answer, so nothing is shown rather than an old or guessed state. Try again in a minute, or check <a href="/connect/">Sammy’s other channels</a>.</p></main></body></html>`,
    {status: 503, headers: {'content-type': 'text/html; charset=utf-8', 'retry-after': '60', 'cache-control': 'no-store', 'x-robots-tag': NOINDEX}});
}

/** Answers a /status/ or heartbeat request, or null when the path isn't one. */
export async function statusRequest(request, env, url, {now = Date.now()} = {}) {
  const path = url.pathname;
  const heartbeatMatch = HEARTBEAT_PATH.exec(path);
  if (!heartbeatMatch && !(path === BASE || path.startsWith(`${BASE}/`))) return null;
  if (!env.SITE_DB) return unavailable();
  if (heartbeatMatch) return heartbeat(request, env, heartbeatMatch[1], now);
  if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405, headers: {allow: 'GET, HEAD'}});
  // Pages are directories: /status and /status/services/x send their visitors to the slash form.
  if (path === BASE || /^\/status\/(incidents|maintenance|methodology|services\/[a-z0-9-]+|incidents\/[a-z0-9-]+)$/.test(path)) {
    return new Response(null, {status: 301, headers: {location: `${path}/${url.search}`, 'cache-control': 'public, max-age=86400'}});
  }
  const db = env.SITE_DB;
  try {
    let match;
    if (path === `${BASE}/`) return html(await overviewPage(db, now));
    if (path === `${BASE}/incidents/`) {
      const response = html(await incidentsPage(db, url, now));
      if (url.searchParams.has('before')) response.headers.set('x-robots-tag', 'noindex, follow');
      return response;
    }
    if (path === `${BASE}/maintenance/`) return html(await maintenancePage(db, now));
    if (path === `${BASE}/methodology/`) return html(methodologyPage());
    if ((match = SERVICE.exec(path))) { const page = await servicePage(db, match[1], now); return page ? html(page) : notFound(); }
    if ((match = INCIDENT.exec(path))) { const page = await incidentPage(db, match[1], now); return page ? html(page) : notFound(); }
    if (path === `${BASE}/feed.atom`) return atomFeed(request, db);
    if ((match = SERVICE_FEED.exec(path))) return (await listMonitors(db, {publicOnly: true})).some((monitor) => monitor.id === match[1]) ? atomFeed(request, db, {monitorId: match[1]}) : notFound();
    if (path === `${BASE}/maintenance.ics`) return calendar(request, db, now);
    if (path === `${BASE}/api/v1/summary.json`) return summaryJson(request, db, now);
    if (path === `${BASE}/api/v1/incidents.json`) return incidentsJson(request, db);
    if ((match = SERVICE_JSON.exec(path))) return (await serviceJsonResponse(request, db, match[1], now)) ?? Response.json({error: 'not_found'}, {status: 404, headers: {'x-robots-tag': NOINDEX}});
    if ((match = BADGE_PATH.exec(path))) return (await badge(request, db, match[1], now)) ?? machine(request, badgeSvg('status', 'unknown'), 'image/svg+xml; charset=utf-8', {status: 404});
    return notFound();
  } catch (error) {
    console.log(JSON.stringify({type: 'status_page_failed', path, reason: String(error?.message ?? error).slice(0, 160)}));
    return unavailable();
  }
}
