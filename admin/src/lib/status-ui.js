// Small helpers the Status and Webhooks pages share: how a monitor's state, kind, interval and
// target read in the console, and the bars of its sparkline.

import { KINDS, isStale } from '../../../astro/worker/src/status-monitor.js';

export const STATE_LABELS = {up: 'Up', degraded: 'Degraded', down: 'Down', unknown: 'Unknown', paused: 'Paused'};

/** The state the console shows: paused when off, unknown when its evidence has expired. */
export function consoleState(monitor, now = Date.now()) {
  if (!monitor.enabled) return 'paused';
  if (isStale(monitor, now)) return 'unknown';
  return monitor.state ?? 'unknown';
}

export const kindLabel = (id) => KINDS.find((kind) => kind.id === id)?.label ?? id;

export function every(minutes) {
  if (minutes % 1440 === 0) return minutes === 1440 ? 'daily' : `every ${minutes / 1440} days`;
  if (minutes % 60 === 0) return minutes === 60 ? 'hourly' : `every ${minutes / 60} h`;
  return minutes === 1 ? 'every minute' : `every ${minutes} min`;
}

export function targetLabel(monitor) {
  if (monitor.kind === 'heartbeat') return 'Calls in by itself';
  if (monitor.kind === 'dns') return `${monitor.dns_type} ${monitor.target}`;
  try { const url = new URL(monitor.target); return `${url.host}${url.pathname === '/' ? '' : url.pathname}`; } catch { return monitor.target; }
}

/** The bars of a 30-day sparkline: x, width and a class per day. */
export function sparkBars(days, width = 140) {
  const gap = 1;
  const bar = (width - gap * (days.length - 1)) / days.length;
  return days.map((day, index) => ({
    x: (index * (bar + gap)).toFixed(2),
    width: bar.toFixed(2),
    tone: day.known === 0 ? '' : day.down > 0 ? 'down' : day.degraded > 0 ? 'degraded' : 'up',
    title: `${day.day}: ${day.known === 0 ? 'no data' : `${((day.ratio ?? 0) * 100).toFixed(2)}% up`}`
  }));
}

export const pct = (ratio, digits = 2) => (ratio === null || ratio === undefined ? '—' : `${(Math.floor(ratio * 10 ** (digits + 2)) / 10 ** digits).toFixed(digits)}%`);

/**
 * A line chart's x and y scales for `count` points up to `top`, in a box `width`×`height` with a
 * 10-unit inset on the left, right and bottom and 15 on top. The latency chart and the SEO
 * history sparklines share it.
 */
export function lineScale(count, top, width = 600, height = 150) {
  return {
    xs: (index) => (count < 2 ? width / 2 : (index / (count - 1)) * (width - 20) + 10).toFixed(1),
    ys: (value) => (height - 10 - (value / (top || 1)) * (height - 25)).toFixed(1)
  };
}

/** A latency line chart's points from recent checks (oldest first), in a 600×150 box. */
export function latencyPoints(checks) {
  const points = checks.filter((check) => Number.isFinite(check.latency_ms)).slice().reverse();
  if (points.length < 2) return null;
  const max = Math.max(...points.map((check) => check.latency_ms), 1);
  const top = Math.ceil(max / 100) * 100;
  const {xs, ys} = lineScale(points.length, top);
  return {
    top,
    line: points.map((check, index) => `${xs(index)},${ys(check.latency_ms)}`).join(' '),
    downs: points.map((check, index) => ({x: xs(index), y: ys(check.latency_ms), down: check.outcome === 'down'})).filter((point) => point.down)
  };
}

/** A sparkline of one metric over daily rows (oldest first), in a 200×40 box; null without numbers. */
export function seriesPoints(rows, key, {width = 200, height = 40, top = null} = {}) {
  const points = rows.map((row, index) => ({index, day: row.day, value: row[key]})).filter((point) => Number.isFinite(point.value));
  if (!points.length) return null;
  const max = top ?? Math.max(...points.map((point) => point.value), 1);
  const {xs, ys} = lineScale(rows.length, max, width, height);
  return {
    first: points[0], last: points.at(-1),
    line: points.map((point) => `${xs(point.index)},${ys(point.value)}`).join(' '),
    end: {x: xs(points.at(-1).index), y: ys(points.at(-1).value)}
  };
}

/** The monitors the status page should start with, from the FoulFoxHacks status blueprint. */
export const SUGGESTED_MONITORS = [
  {id: 'creator-site', name: 'akasammythepuppy.me', service_group: 'Websites', kind: 'keyword', target: 'https://akasammythepuppy.me/', keyword: 'Sammy', description: 'The creator site’s home page.'},
  {id: 'developer-site', name: 'foulfoxhacks.dev', service_group: 'Websites', kind: 'http', target: 'https://foulfoxhacks.dev/', description: 'The developer portfolio’s home page.'},
  {id: 'mello-zone', name: 'Mello Zone', service_group: 'Websites', kind: 'http', target: 'https://mellozone.site/', description: 'The Mello Zone community site.'},
  {id: 'retro-site', name: 'The Foxxo Den', service_group: 'Websites', kind: 'http', target: 'https://retro.akasammythepuppy.me/', description: 'The retro site.'},
  {id: 'openradio', name: 'OpenRadio Network', service_group: 'Projects', kind: 'http', target: 'https://openradio.foulfoxhacks.dev/', description: 'The OpenRadio directory.'},
  {id: 'betteryts', name: 'BetterYTS web', service_group: 'Projects', kind: 'http', target: 'https://yts.foulfoxhacks.dev/', description: 'The BetterYTS web app.'},
  {id: 'pearconnect', name: 'PearConnect', service_group: 'Projects', kind: 'http', target: 'https://pearconnect.mellozone.site/', description: 'PearConnect’s site and download.'},
  {id: 'stratus-social', name: 'Stratus Social', service_group: 'Projects', kind: 'http', target: 'https://stratussocial.mellozone.site/', description: 'The Stratus Social Worker.'},
  {id: 'critterverse-dns', name: 'CritterVerse SMP (Java address)', service_group: 'Game servers', kind: 'dns', target: '_minecraft._tcp.mc.foulfoxhacks.dev', dns_type: 'SRV', interval_minutes: 360, description: 'The Java server’s SRV record. A game handshake needs an outside observer.'},
  {id: 'status-feed-api', name: 'Status API', service_group: 'Monitoring', kind: 'json', target: 'https://akasammythepuppy.me/status/api/v1/summary.json', json_path: 'schema_version', json_expect: '1', interval_minutes: 60, description: 'This status page’s own JSON summary answers.'}
];
