// The live Discord presence card: protocol handling, what the card says, and the wiring around it.
//
// The card used to poll Lanyard's REST API every 60 seconds from site-v18.js. It is now a Svelte
// island holding one Lanyard WebSocket (src/components/LanyardPresence.svelte), with the pure
// logic in src/lib/lanyard-presence.js. These checks read source only, so they run before the
// build; tools/test-live-islands.mjs checks what the build actually ships.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DISCORD_USER_ID,
  FALLBACK_AVATAR,
  HEARTBEAT_FRAME,
  INITIAL_VIEW,
  OP,
  UNAVAILABLE_VIEW,
  describeActivity,
  initializeFrame,
  presenceView,
  readFrame,
  readRestPayload,
  reconnectDelay
} from '../src/lib/lanyard-presence.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (relative) => fs.readFile(path.join(root, relative), 'utf8');

const presence = (overrides = {}) => ({
  discord_status: 'online',
  discord_user: { id: '1200276108474601534', username: 'sammy', global_name: 'Sammy', avatar: 'abc123' },
  activities: [],
  spotify: null,
  active_on_discord_desktop: true,
  ...overrides
});

test('subscribing and heartbeating use the documented Lanyard frames', () => {
  assert.deepEqual(JSON.parse(initializeFrame()), { op: OP.INITIALIZE, d: { subscribe_to_id: DISCORD_USER_ID } });
  assert.deepEqual(JSON.parse(HEARTBEAT_FRAME), { op: OP.HEARTBEAT });
});

test('hello carries the heartbeat interval, with a safe default when it is missing or nonsense', () => {
  assert.deepEqual(readFrame('{"op":1,"d":{"heartbeat_interval":30000}}'), { type: 'hello', heartbeatInterval: 30000 });
  assert.deepEqual(readFrame('{"op":1,"d":{}}'), { type: 'hello', heartbeatInterval: 30000 });
  assert.deepEqual(readFrame('{"op":1,"d":{"heartbeat_interval":-5}}'), { type: 'hello', heartbeatInterval: 30000 });
});

test('initial state and presence updates both render; everything else is ignored', () => {
  const data = presence();
  assert.deepEqual(readFrame(JSON.stringify({ op: 0, t: 'INIT_STATE', d: data })), { type: 'presence', presence: data });
  assert.deepEqual(readFrame(JSON.stringify({ op: 0, t: 'PRESENCE_UPDATE', d: data })), { type: 'presence', presence: data });
  assert.equal(readFrame(JSON.stringify({ op: 0, t: 'SOMETHING_NEW', d: data })), null);
  assert.equal(readFrame(JSON.stringify({ op: 0, t: 'PRESENCE_UPDATE', d: { unrelated: true } })), null);
  assert.equal(readFrame('not json'), null);
  assert.equal(readFrame('null'), null);
});

test('the REST fallback reads the same presence object, and refuses failures', () => {
  const data = presence();
  assert.equal(readRestPayload({ success: true, data }), data);
  assert.equal(readRestPayload({ success: false, error: { code: 'user_not_monitored' } }), null);
  assert.equal(readRestPayload(null), null);
});

test('the card describes status, activity and devices the way the polling version did', () => {
  const view = presenceView(presence({ activities: [{ type: 4, state: 'custom status' }, { type: 0, name: 'VRChat', details: 'The Black Cat' }] }));
  assert.equal(view.name, 'Sammy');
  assert.equal(view.status, 'online');
  assert.equal(view.statusLabel, 'Online');
  assert.equal(view.avatar, 'https://cdn.discordapp.com/avatars/1200276108474601534/abc123.png?size=256');
  assert.equal(view.activity, 'Playing VRChat · The Black Cat', 'custom status is skipped in favour of a real activity');
  assert.equal(view.devices, 'Active on Discord desktop.');

  assert.equal(describeActivity(presence({ spotify: { song: 'Song', artist: 'Artist' } })), 'Listening to Song by Artist');
  assert.equal(describeActivity(presence()), 'No shared activity right now.');
});

test('unknown statuses and missing profile data fall back instead of breaking the card', () => {
  const view = presenceView({ discord_status: 'invisible-new-status' });
  assert.equal(view.status, 'offline');
  assert.equal(view.statusLabel, 'Offline');
  assert.equal(view.name, 'Sammy');
  assert.equal(view.avatar, FALLBACK_AVATAR);
  assert.equal(presenceView(presence({ discord_status: 'dnd' })).statusLabel, 'Do not disturb');
});

test('the unavailable card only changes status and activity', () => {
  assert.equal(UNAVAILABLE_VIEW.avatar, INITIAL_VIEW.avatar);
  assert.equal(UNAVAILABLE_VIEW.name, INITIAL_VIEW.name);
  assert.equal(UNAVAILABLE_VIEW.status, 'offline');
  assert.equal(UNAVAILABLE_VIEW.statusLabel, 'Unavailable');
});

test('reconnects back off exponentially to a ceiling, with bounded jitter', () => {
  const none = () => 0;
  const most = () => 1;
  assert.deepEqual([0, 1, 2, 3].map((attempt) => reconnectDelay(attempt, none)), [1000, 2000, 4000, 8000]);
  assert.equal(reconnectDelay(20, none), 60000);
  assert.equal(reconnectDelay(20, most), 75000);
  assert.equal(reconnectDelay(-3, none), 1000);
});

test('the CSP lets the island open its socket', async () => {
  const policy = await read('worker/src/content-security-policy.js');
  // The directive may be a double-quoted string or a template literal; it contains 'self', so
  // the closing delimiter has to match the opening one.
  const connect = policy.match(/(["`])connect-src ([^"`]+)\1/)?.[2] ?? '';
  assert.ok(connect.split(/\s+/).includes('wss://api.lanyard.rest'), `connect-src lacks wss://api.lanyard.rest: ${connect}`);
});

test('the page owns the presence box and the island fills it, with no second Lanyard client', async () => {
  const home = await read('src/page-source/home.html');
  assert.match(home, /<div class="presence-line" data-lanyard-card=""><!--island:lanyard-presence--><\/div>/,
    'the .presence-line box stays a direct child of .scene-copy so the reveal transition and stacking still apply');
  const page = await read('src/pages/index.astro');
  assert.match(page, /<LanyardPresence slot="lanyard-presence" client:visible/);
  const legacy = await read('public/assets/js/site-v18.js');
  assert.doesNotMatch(legacy, /lanyard\.rest|data-lanyard/, 'site-v18.js must not poll Lanyard alongside the island');
});
