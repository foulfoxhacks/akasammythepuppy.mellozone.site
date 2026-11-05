// The rules of Foxxo Fetch as the server sees them. Kept out of worker.js because the runtime
// treats every export of the entry module as an entrypoint.

export const MODES = ['classic', 'daily'];
export const RUN_TTL_MS = 30 * 60 * 1000;

// These mirror site/js/fetch.js. tools/test-worker.mjs reads that file and fails if they drift.
export const GAME = {
  tickMs: 16.67,
  bestPoints: 5,
  startGap: 44,
  minGap: 14,
  gapDivisor: 6,
  startSpeed: 0.9,
  maxSpeed: 2.6,
  speedDivisor: 120,
  speedJitter: 0.7,
  fallDistance: 146
};

// The game starts before the run token reaches the server, so the server's clock starts late.
const GRACE_MS = 2000;

// The most any player could have by now: every drop a gold chain, falling as fast as it can, and
// all of them caught. Daily runs pace themselves on drops rather than score, so they ramp slower.
export function maxScore(elapsedMs, mode) {
  const ticks = Math.ceil((Math.max(0, elapsedMs) + GRACE_MS) / GAME.tickMs);
  const landing = new Uint8Array(128); // ring buffer by tick; the slowest fall is 91 ticks
  let score = 0;
  let drops = 0;
  let spawn = 0;
  let speed = GAME.startSpeed;
  for (let tick = 1; tick <= ticks; tick += 1) {
    spawn -= 1;
    if (spawn <= 0) {
      landing[(tick + Math.floor(GAME.fallDistance / (speed + GAME.speedJitter))) % landing.length] += 1;
      drops += 1;
      spawn = Math.max(GAME.minGap, GAME.startGap - (mode === 'daily' ? drops : score) / GAME.gapDivisor);
    }
    speed = Math.min(GAME.maxSpeed, GAME.startSpeed + (mode === 'daily' ? drops : score) / GAME.speedDivisor);
    const slot = tick % landing.length;
    score += landing[slot] * GAME.bestPoints;
    landing[slot] = 0;
  }
  return score;
}

export const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

// The Monday that opens the UTC week holding this moment. getUTCDay() counts from Sunday.
export function weekOf(ms) {
  const date = new Date(ms);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return dayOf(date.getTime());
}

export const validInitials = (value) => typeof value === 'string' && /^[A-Z0-9]{3}$/.test(value);

// Digits people swap in for letters. Identity words stay allowed on purpose: this is a filter for
// insults and crude words, not for who someone is.
const LOOKALIKES = { 0: 'O', 1: 'I', 2: 'Z', 3: 'E', 4: 'A', 5: 'S', 6: 'G', 7: 'T', 8: 'B', 9: 'G' };
const BLOCKED = new Set([
  'ASS', 'CNT', 'COC', 'COK', 'CUM', 'DIC', 'DIK', 'FAG', 'FAP', 'FCK', 'FKU', 'FUC', 'FUK', 'FUX',
  'HOE', 'JIZ', 'KIK', 'KKK', 'KNT', 'KYS', 'NAZ', 'NGA', 'NGR', 'NIG', 'PIS', 'PNS', 'RAP', 'SEX',
  'SHT', 'TIT', 'TWT', 'VAG', 'WOP', 'WTF'
]);
export const offensive = (initials) => BLOCKED.has(initials.replace(/[0-9]/g, (digit) => LOOKALIKES[digit]));
