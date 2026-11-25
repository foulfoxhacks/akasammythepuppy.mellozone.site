// The site's own clock: scheduled work that needs neither a cron trigger nor GitHub Actions.
//
// The account's five cron triggers are all in use, and GitHub Actions stops running whenever the
// account's billing does (it did from about 2026-11-17). So one Durable Object, SiteClock, keeps an
// alarm set a minute ahead. Each alarm runs this Worker's own jobs (site-jobs.js: scheduled
// publishing, IndexNow), then the admin console's tick over the ADMIN binding (the console's jobs,
// admin/src/lib/jobs.js), then sets the next alarm, whatever happened.
//
// - The alarm is started by the site itself: the first request an isolate serves asks the clock to
//   make sure an alarm is set. That is one small call per isolate, and a no-op once it's running.
// - The tick is marked with x-admin-scheduler. The console trusts that header for the tick only,
//   for the same reason it trusts x-admin-identity: this Worker is its only caller, and it drops
//   every x-admin-* header a browser sends (admin-console.js).
// - A Durable Object retries a failed alarm by itself; the finally block also sets the next one, so
//   a failing job can't stop the clock.
//
// It is a plain class rather than an extension of cloudflare:workers' DurableObject, so the Worker
// tests can import it under Node.

import { CRON_TICK_PATH } from './admin-console.js';
import { runSiteJobs } from './site-jobs.js';

export const CLOCK_EVERY_MS = 60_000;
export const CLOCK_NAME = 'site';
export const SCHEDULER_HEADER = 'x-admin-scheduler';
const ENSURE_URL = 'https://site-clock.internal/ensure';

export class SiteClock {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  /** Sets an alarm if none is set. The only request this object answers. */
  async fetch(request) {
    if (new URL(request.url).pathname !== '/ensure') return new Response('Not found', {status: 404});
    const alarm = await this.state.storage.getAlarm();
    if (alarm === null) await this.state.storage.setAlarm(Date.now() + 1000);
    return Response.json({running: true, next: alarm ?? Date.now() + 1000});
  }

  async alarm() {
    try {
      await runClock(this.env);
    } finally {
      await this.state.storage.setAlarm(Date.now() + CLOCK_EVERY_MS);
    }
  }
}

/** One turn of the clock: this Worker's jobs, then the console's tick. Throws when the tick fails. */
export async function runClock(env, {siteJobs = runSiteJobs} = {}) {
  await siteJobs(env).catch(() => {});
  if (!env.ADMIN) return {skipped: 'no console'};
  const response = await env.ADMIN.fetch(new Request(`${env.SITE_ORIGIN ?? 'https://akasammythepuppy.me'}${CRON_TICK_PATH}`, {
    method: 'POST',
    headers: {[SCHEDULER_HEADER]: 'site-clock'}
  }));
  if (!response.ok) throw new Error(`console tick answered ${response.status}`);
  return response.json();
}

let started = false;

/** Makes sure the clock is running, once per isolate. Never delays or fails the request. */
export function startClock(env, ctx) {
  if (started || !env.SITE_CLOCK || !ctx?.waitUntil) return;
  started = true;
  const stub = env.SITE_CLOCK.get(env.SITE_CLOCK.idFromName(CLOCK_NAME));
  ctx.waitUntil(stub.fetch(ENSURE_URL).then((response) => response.body?.cancel()).catch(() => { started = false; }));
}

/** For tests: forget that this isolate already started the clock. */
export const resetClockForTests = () => { started = false; };
