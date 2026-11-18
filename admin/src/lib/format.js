// Dates, times and counts as the console shows them: in Sammy's time zone, in plain words.

export const TIME_ZONE = 'America/New_York';

export const when = (value) => {
  const date = new Date(value);
  return !value || Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, dateStyle: 'medium', timeStyle: 'short'}).format(date);
};
/** A date and time without the year, for a tile's figure: "Nov 10, 6:02 PM". */
export const shortWhen = (value) => {
  const date = new Date(value);
  return !value || Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}).format(date);
};
/** A UTC day ("2026-11-12", as pollers record polledAt) in words, never shifted by a time zone. */
export const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')
  ? new Intl.DateTimeFormat('en-US', {timeZone: 'UTC', dateStyle: 'medium'}).format(new Date(`${value}T00:00:00Z`))
  : '—');
export const clock = (value) => new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit'}).format(new Date(value));
export const dayLine = (now = new Date()) => new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, weekday: 'long', month: 'long', day: 'numeric'}).format(now);

export function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', {timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23'}).format(now));
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export const plural = (count, one, many = `${one}s`) => `${Number(count).toLocaleString('en-US')} ${count === 1 ? one : many}`;
export const known = (part) => Boolean(part && part.ok);

/** One sentence on what needs Sammy, built only from what could actually be read. */
export function todo(data) {
  const jobs = [];
  if (known(data.guestbook) && data.guestbook.value.pending) jobs.push(`${plural(data.guestbook.value.pending, 'guestbook message is', 'guestbook messages are')} waiting for you`);
  if (known(data.reports) && data.reports.value) jobs.push(`${plural(data.reports.value, 'report is', 'reports are')} stored`);
  const attention = Object.values(data.connections ?? {}).filter((connection) => connection.state !== 'connected').map((connection) => connection.label);
  if (attention.length === 1) jobs.push(`${attention[0]} needs a look under Connections`);
  if (attention.length === 2) jobs.push(`${attention.join(' and ')} need a look under Connections`);
  if (attention.length > 2) jobs.push(`${attention.length} platforms need a look under Connections`);
  if (!jobs.length) return 'Nothing is waiting on you. Go boop something.';
  const sentence = jobs.length === 1 ? jobs[0] : `${jobs.slice(0, -1).join(', ')} and ${jobs.at(-1)}`;
  return `${sentence[0].toUpperCase()}${sentence.slice(1)}.`;
}
