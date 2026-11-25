import fs from 'node:fs/promises';
import path from 'node:path';
import {PROJECT_ROOT} from './feed-contract.mjs';
import {checkFeed, checkPublished} from './check-feed-delivery.mjs';
import {getGoogleAccessToken} from './google-service-account.mjs';
import { toolFetch } from './lib/http.mjs';

// Preserve the existing livestream notification, but never ask Google to fetch
// a state that is still waiting in a local file or deployment queue.
const {data} = await checkFeed('live','health');
const receipt = JSON.parse(await fs.readFile(path.join(PROJECT_ROOT,'.astro/feed-checks/live.json'),'utf8'));
if (!receipt.changed) console.log('[live-indexing] Unchanged; no notification required');
else if (!data.live) console.log('[live-indexing] Offline portfolio remains indexable; no eligible BroadcastEvent notification');
else if (!process.env.GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON) console.log('::warning::Live indexing credentials are not configured');
else {
  await checkPublished('live');
  const token = await getGoogleAccessToken(process.env.GOOGLE_SEARCH_CONSOLE_SERVICE_ACCOUNT_JSON,['https://www.googleapis.com/auth/indexing']);
  const response = await toolFetch('https://indexing.googleapis.com/v3/urlNotifications:publish',{
    method:'POST',signal:AbortSignal.timeout(15000),
    headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},
    body:JSON.stringify({url:'https://akasammythepuppy.me/live/',type:'URL_UPDATED'})
  });
  if(!response.ok) throw Error(`Live indexing notification failed: HTTP ${response.status}`);
  console.log(`[live-indexing] Published livestream update acknowledged: HTTP ${response.status}`);
}
