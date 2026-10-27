// Live Discord presence through Lanyard (https://github.com/Phineas/lanyard).
//
// Everything here is pure: no DOM, no timers, no sockets. src/components/LanyardPresence.svelte
// owns the connection; this module decides what a socket frame means and what the card should
// say, so tools/test-lanyard-presence.mjs can check it without a browser. Every sentence goes
// through a `say` function, English by default; on a translated page the component passes the
// page's own (src/lib/client-strings.js).

import { fill } from './client-strings.js';

export const DISCORD_USER_ID = '1200276108474601534';
export const LANYARD_SOCKET_URL = 'wss://api.lanyard.rest/socket';
export const LANYARD_REST_URL = `https://api.lanyard.rest/v1/users/${DISCORD_USER_ID}`;
export const FALLBACK_AVATAR = '/assets/images/site-logo-96.webp';

// Socket opcodes, as documented in the Lanyard README.
export const OP = Object.freeze({ EVENT: 0, HELLO: 1, INITIALIZE: 2, HEARTBEAT: 3 });

export const HEARTBEAT_FRAME = JSON.stringify({ op: OP.HEARTBEAT });
export const initializeFrame = (userId = DISCORD_USER_ID) =>
  JSON.stringify({ op: OP.INITIALIZE, d: { subscribe_to_id: userId } });

// What the card says before any presence arrives. It is the server-rendered HTML, so hydration
// changes nothing on screen until Lanyard answers.
export const INITIAL_VIEW = Object.freeze({
  avatar: FALLBACK_AVATAR,
  name: 'Sammy',
  status: '',
  statusLabel: 'Checking...',
  activity: 'Live status loads when this section comes into view.',
  devices: ''
});

// Shown only when no presence has ever arrived. Once one has, a dropped connection keeps the
// last known card while it reconnects.
export const UNAVAILABLE_VIEW = Object.freeze({
  ...INITIAL_VIEW,
  status: 'offline',
  statusLabel: 'Unavailable',
  activity: 'Live Discord presence is temporarily unavailable.'
});

const STATUS_LABELS = Object.freeze({ online: 'Online', idle: 'Idle', dnd: 'Do not disturb', offline: 'Offline' });
const ACTIVITY_VERBS = ['Playing', 'Streaming', 'Listening to', 'Watching', 'Custom', 'Competing in'];
const CUSTOM_STATUS = 4;

const isPresence = (value) => Boolean(value) && typeof value === 'object' && 'discord_status' in value;

export function describeActivity(presence, say = fill) {
  if (presence.spotify) return say('Listening to {song} by {artist}', { song: presence.spotify.song, artist: presence.spotify.artist });
  const activity = (presence.activities || []).find((item) => item.type !== CUSTOM_STATUS);
  if (!activity) return say('No shared activity right now.');
  const label = say(ACTIVITY_VERBS[activity.type] || 'Active in');
  const details = [activity.name, activity.details, activity.state].filter(Boolean).join(' · ');
  return `${label} ${details}`;
}

export function describeDevices(presence, say = fill) {
  const devices = [
    presence.active_on_discord_web ? 'web' : null,
    presence.active_on_discord_desktop ? 'desktop' : null,
    presence.active_on_discord_mobile ? 'mobile' : null,
    presence.active_on_discord_embedded ? 'embedded' : null,
    presence.active_on_discord_vr ? 'VR' : null
  ].filter(Boolean);
  if (!devices.length) return '';
  return say('Active on Discord {devices}.', { devices: devices.map((device) => say(device)).join(', ') });
}

export function avatarUrl(user = {}) {
  return user.id && user.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
    : FALLBACK_AVATAR;
}

export function presenceView(presence, say = fill) {
  const user = presence.discord_user || {};
  const status = Object.hasOwn(STATUS_LABELS, presence.discord_status) ? presence.discord_status : 'offline';
  return {
    avatar: avatarUrl(user),
    name: user.global_name || user.username || 'Sammy',
    status,
    statusLabel: say(STATUS_LABELS[status]),
    activity: describeActivity(presence, say),
    devices: describeDevices(presence, say)
  };
}

/** One of the fixed views above, in the page's language. */
export const localView = (view, say = fill) => ({ ...view, statusLabel: say(view.statusLabel), activity: say(view.activity) });

// One socket frame in, the island's next step out:
//   { type: 'hello', heartbeatInterval }  subscribe, then heartbeat on that interval
//   { type: 'presence', presence }        render it
//   null                                  ignore (not JSON, or an event the card has no use for)
export function readFrame(raw) {
  let message;
  try {
    message = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!message || typeof message !== 'object') return null;
  if (message.op === OP.HELLO) {
    const interval = Number(message.d?.heartbeat_interval);
    return { type: 'hello', heartbeatInterval: interval > 0 ? interval : 30000 };
  }
  if (message.op === OP.EVENT && (message.t === 'INIT_STATE' || message.t === 'PRESENCE_UPDATE') && isPresence(message.d)) {
    return { type: 'presence', presence: message.d };
  }
  return null;
}

// The REST answer wraps the same presence object the socket sends.
export function readRestPayload(payload) {
  return payload?.success && isPresence(payload.data) ? payload.data : null;
}

// Delay before reconnect attempt `attempt` (0-based): doubles from 1s to a 60s ceiling, plus up to
// 25% jitter so a Lanyard restart does not bring every open tab back in the same instant.
export function reconnectDelay(attempt, random = Math.random) {
  const base = Math.min(60000, 1000 * 2 ** Math.max(0, attempt));
  return Math.round(base * (1 + random() * 0.25));
}
