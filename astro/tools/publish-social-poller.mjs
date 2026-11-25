import {readFile} from 'node:fs/promises';
import { toolFetch } from './lib/http.mjs';
const token=process.env.SOCIAL_POLLER_IMPORT_TOKEN;
const origin=process.env.SOCIAL_POLLER_URL;
if(!token||!origin)throw Error('Social Poller publisher configuration is missing');
const url=new URL('/v1/import/media-kit',origin);
if(url.protocol!=='https:'||url.username||url.password||url.hostname!=='social-poller.kc3wca.workers.dev')throw Error('Unexpected Social Poller destination');
// Prefer this run's ignored transient snapshot; YouTube counts never enter Git.
let body;
try{body=await readFile(new URL('../.astro/media-kit-live.json',import.meta.url),'utf8');}
catch(error){if(error.code!=='ENOENT')throw error;body=await readFile(new URL('../public/assets/data/media-kit.json',import.meta.url),'utf8');}
const data=JSON.parse(body);
if(data.version!==1||!data.platforms||!Number.isFinite(Date.parse(data.generatedAt))||Buffer.byteLength(body)>65536)throw Error('Invalid aggregate snapshot');
const response=await toolFetch(url,{method:'POST',redirect:'manual',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body,signal:AbortSignal.timeout(15000)});
if(!response.ok){await response.body?.cancel();throw Error(`Social Poller rejected publication (${response.status})`);}
const result=await response.json();
const expected=7+(Object.hasOwn(data.platforms,'kick')?1:0);
if(result.accepted!==expected)throw Error('Unexpected Social Poller acknowledgement');
console.log(`Published ${expected} aggregate platform snapshots observed ${data.generatedAt}; no platform credentials transferred.`);
