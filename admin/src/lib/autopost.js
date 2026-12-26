// Labels and small formatters for the Autopost pages (pages/admin/autopost/).

export const LABELS = { bluesky: 'Bluesky', x: 'X', tiktok: 'TikTok', discord: 'Discord', telegram: 'Telegram', reddit: 'Reddit' };
export const WEEKDAY_LABELS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const LONG_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** "2026-12-28T09:30" as "Mon, Dec 28, 9:30 AM". The times are New York times already. */
export function dayLabel(at) {
  const [date, time = '00:00'] = String(at).split('T');
  const [hour, minute] = time.split(':').map(Number);
  const clock = `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
  return `${DAY.format(new Date(`${date}T12:00:00Z`))}, ${clock}`;
}

export const longDay = (date) => LONG_DAY.format(new Date(`${date}T12:00:00Z`));
export const weekLabel = (week) => DAY.format(new Date(`${week}T12:00:00Z`)).replace(/^\w+, /, '');

/** Likes, reposts, replies and quotes added up over posts' Bluesky figures. */
export function totals(posts) {
  const sum = { likes: 0, reposts: 0, replies: 0, quotes: 0 };
  for (const post of posts) {
    const stats = post.log?.bluesky?.stats;
    if (!stats || stats.gone) continue;
    for (const key of Object.keys(sum)) sum[key] += stats[key] ?? 0;
  }
  return sum;
}

const STATUS = { sent: 'Sent', failed: 'Failed', skipped: 'Skipped', sending: 'Sending' };
export const statusLabel = (status) => STATUS[status] ?? status;
