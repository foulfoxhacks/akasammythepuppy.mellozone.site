// One-time Spotify authorization for the recently played ticker.
//
// 1. Create an app at https://developer.spotify.com/dashboard, select "Web API", and add this
//    redirect URI exactly:   http://127.0.0.1:8888/callback
// 2. Put the app's credentials in dev/.dev.vars (ignored by Git):
//        SPOTIFY_CLIENT_ID=...
//        SPOTIFY_CLIENT_SECRET=...
// 3. npm run spotify:authorize, open the printed link, and approve with Sammy's Spotify account.
//
// The script adds SPOTIFY_REFRESH_TOKEN to .dev.vars, so `npm run preview` shows real tracks, and
// prints the commands that store all three as secrets on the deployed Worker. Nothing is printed
// or sent anywhere else.

import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { SPOTIFY_SCOPES } from '../worker/src/spotify.js';

const DEV_VARS = new URL('../.dev.vars', import.meta.url);
const REDIRECT_URI = 'http://127.0.0.1:8888/callback';

const parseVars = (text) => Object.fromEntries(text.split(/\r?\n/).filter((line) => /^[A-Z_]+=/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]));

let vars = {};
try {
  vars = parseVars(await readFile(DEV_VARS, 'utf8'));
} catch {
  // No .dev.vars yet.
}
const clientId = process.env.SPOTIFY_CLIENT_ID || vars.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET || vars.SPOTIFY_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in dev/.dev.vars first (see the top of this file).');
  process.exit(1);
}

const state = randomBytes(16).toString('hex');
const authorizeUrl = new URL('https://accounts.spotify.com/authorize');
authorizeUrl.search = new URLSearchParams({ response_type: 'code', client_id: clientId, scope: SPOTIFY_SCOPES.join(' '), redirect_uri: REDIRECT_URI, state }).toString();

const server = createServer(async (request, response) => {
  const url = new URL(request.url, REDIRECT_URI);
  if (url.pathname !== '/callback') return response.writeHead(404).end();
  const finish = (status, message) => {
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message);
    server.close();
  };
  if (url.searchParams.get('state') !== state) return finish(400, 'State did not match; run the script again.');
  if (url.searchParams.get('error')) return finish(400, `Spotify answered: ${url.searchParams.get('error')}`);

  const token = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') ?? '', redirect_uri: REDIRECT_URI })
  });
  if (!token.ok) return finish(502, `The token exchange failed with ${token.status}.`);
  const { refresh_token: refreshToken, scope } = await token.json();

  const merged = { ...vars, SPOTIFY_CLIENT_ID: clientId, SPOTIFY_CLIENT_SECRET: clientSecret, SPOTIFY_REFRESH_TOKEN: refreshToken };
  await writeFile(DEV_VARS, `${Object.entries(merged).map(([key, value]) => `${key}=${value}`).join('\n')}\n`);
  finish(200, 'Spotify is connected. You can close this tab.');
  console.log(`\nConnected with scopes: ${scope}`);
  console.log('Saved SPOTIFY_REFRESH_TOKEN to dev/.dev.vars.');
  console.log('\nTo give the deployed Worker the same three secrets, from dev/:');
  console.log('  npx wrangler secret put SPOTIFY_CLIENT_ID');
  console.log('  npx wrangler secret put SPOTIFY_CLIENT_SECRET');
  console.log('  npx wrangler secret put SPOTIFY_REFRESH_TOKEN');
  console.log('and paste each value from .dev.vars when asked.');
});

server.listen(8888, '127.0.0.1', () => {
  console.log('Open this link and approve with the Spotify account whose plays should show:\n');
  console.log(authorizeUrl.href);
});
