// The Foxxo Den's small backend. Only /api/* reaches this script, through assets.run_worker_first;
// every page and file is still served straight from site/ by the assets layer.
import { MODES, RUN_TTL_MS, dayOf, maxScore, offensive, validInitials, weekOf } from './rules.js';

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
  'Cache-Control': 'no-store'
};
const MAX_BODY = 512;
const BOARD_SIZE = 10;
const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const reply = (body, status = 200, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, ...extra } });

// There are no CORS headers, so other sites cannot read these answers, but a browser would still
// deliver a cross-site POST. Fetch metadata stops that, and Origin covers browsers without it.
// A request with neither did not come from a browser page, and the rate limit deals with those.
function sameOrigin(request) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('Origin');
  return !origin || origin === new URL(request.url).origin;
}

// Hashed like the main site's keys, so the address itself goes no further than this function.
// The prefix keeps these counters apart from any other binding in the same namespace.
async function limitKey(ip) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip));
  return `retro:${[...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

async function withinLimit(request, env) {
  const key = await limitKey(request.headers.get('CF-Connecting-IP') ?? 'unknown');
  const { success } = (await env.WRITE_LIMIT?.limit({ key })) ?? { success: true };
  return success;
}

async function readJson(request) {
  if (!(request.headers.get('Content-Type') ?? '').startsWith('application/json')) return null;
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function readHits(request, env) {
  const row = await env.DB.prepare("SELECT value FROM counters WHERE name = 'hits'").first();
  return reply({ hits: row?.value ?? 0 });
}

// One statement, so two visitors arriving together can never both read the same old total.
async function countHit(request, env) {
  const row = await env.DB.prepare(
    "INSERT INTO counters (name, value) VALUES ('hits', 1) ON CONFLICT (name) DO UPDATE SET value = value + 1 RETURNING value"
  ).first();
  return reply({ hits: row.value });
}

async function startRun(request, env, now) {
  const mode = (await readJson(request))?.mode;
  if (!MODES.includes(mode)) return reply({ error: 'bad_mode' }, 400);
  const token = crypto.randomUUID();
  const day = dayOf(now);
  const expiresAt = now + RUN_TTL_MS;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM runs WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO runs (token, mode, day, started_at, expires_at) VALUES (?, ?, ?, ?, ?)').bind(token, mode, day, now, expiresAt)
  ]);
  return reply({ token, mode, day, expiresAt }, 201);
}

async function postScore(request, env, now) {
  const body = await readJson(request);
  if (typeof body?.token !== 'string' || !TOKEN.test(body.token)) return reply({ error: 'run_closed' }, 409);
  if (!Number.isSafeInteger(body.score) || body.score < 1) return reply({ error: 'bad_score' }, 400);
  // Checked before the run is claimed, so a refused name can simply be changed and sent again.
  if (!validInitials(body.initials)) return reply({ error: 'bad_initials' }, 400);
  if (offensive(body.initials)) return reply({ error: 'bad_initials' }, 422);

  // Claiming and checking are one statement, so a run can only ever be spent once.
  const run = await env.DB.prepare(
    'UPDATE runs SET used_at = ?1 WHERE token = ?2 AND used_at IS NULL AND expires_at > ?1 RETURNING mode, day, started_at'
  ).bind(now, body.token).first();
  if (!run) return reply({ error: 'run_closed' }, 409);
  if (body.score > maxScore(now - run.started_at, run.mode)) return reply({ error: 'implausible' }, 422);

  await env.DB.prepare('INSERT INTO scores (mode, initials, score, day, week, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(run.mode, body.initials, body.score, run.day, weekOf(now), now).run();
  return reply({ initials: body.initials, score: body.score, mode: run.mode, day: run.day }, 201);
}

async function readBoards(request, env, now) {
  const day = dayOf(now);
  const week = weekOf(now);
  const top = (where) => env.DB.prepare(`SELECT initials, score FROM scores WHERE ${where} ORDER BY score DESC, id LIMIT ${BOARD_SIZE}`);
  const [weekly, allTime, daily] = await env.DB.batch([
    top("mode = 'classic' AND week = ?").bind(week),
    top("mode = 'classic'"),
    top("mode = 'daily' AND day = ?").bind(day)
  ]);
  return reply({ day, week, weekly: weekly.results, allTime: allTime.results, daily: daily.results });
}

const ROUTES = {
  '/api/hit': { GET: readHits, POST: countHit },
  '/api/runs': { POST: startRun },
  '/api/scores': { GET: readBoards, POST: postScore }
};

export default {
  async fetch(request, env) {
    const route = ROUTES[new URL(request.url).pathname];
    if (!route) return reply({ error: 'not_found' }, 404);
    if (!Object.hasOwn(route, request.method)) return reply({ error: 'method_not_allowed' }, 405, { Allow: Object.keys(route).join(', ') });
    try {
      if (request.method === 'POST') {
        if (!sameOrigin(request)) return reply({ error: 'cross_origin' }, 403);
        if (!(await withinLimit(request, env))) return reply({ error: 'slow_down' }, 429, { 'Retry-After': '60' });
      }
      return await route[request.method](request, env, Date.now());
    } catch (error) {
      console.error('The Den API failed:', error?.message);
      return reply({ error: 'unavailable' }, 503);
    }
  }
};
