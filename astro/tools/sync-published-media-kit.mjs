// Explicit release-time refresh of the already-public aggregate snapshot.
// No provider credentials, paid requests or raw/private payloads are accepted.
import fs from 'node:fs/promises';
import {socialPoller} from '../worker/src/social-poller.js';
import {mergeSnapshot,audience} from '../src/data/media-kit.mjs';
import {durableSnapshot} from './poll-media-kit.mjs';
import { toolFetch } from './lib/http.mjs';
const target=new URL('../public/assets/data/media-kit.json',import.meta.url);
const previous=JSON.parse(await fs.readFile(target,'utf8'));
const response=await socialPoller(new Request('https://akasammythepuppy.me/api/social-poller/media-kit'),{
  SOCIAL_POLLER:{fetch:()=>toolFetch('https://social-poller.kc3wca.workers.dev/v1/media-kit/akasammythepuppy',{redirect:'error',signal:AbortSignal.timeout(10000),headers:{accept:'application/json'}})},
});
if(!response.ok||response.headers.get('x-metrics-source')!=='social-poller')throw Error('Published source unavailable; saved snapshot was not changed');
const next=mergeSnapshot(previous,await response.json());
await fs.writeFile(target,JSON.stringify(durableSnapshot(next),null,2)+'\n');
console.log(JSON.stringify({generatedAt:next.generatedAt,audience:audience(next),source:'already-public collector snapshot'}));
