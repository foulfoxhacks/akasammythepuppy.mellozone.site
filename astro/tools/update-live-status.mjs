import fs from 'node:fs/promises';
import {recordFeedCheck, serializeJsonLd} from './feed-contract.mjs';
import { toolFetch } from './lib/http.mjs';
const ROOT=new URL('../',import.meta.url);
const statusUrl=new URL('public/assets/data/live-status.json',ROOT); const pageUrl=new URL('src/page-source/live.html',ROOT); const videoSitemapUrl=new URL('public/video-sitemap.xml',ROOT); const mdUrl=new URL('public/live.md',ROOT);
const channel=process.env.TWITCH_USERNAME||'akasammythepuppy';
if(!process.env.TWITCH_CLIENT_ID||!process.env.TWITCH_CLIENT_SECRET){await recordFeedCheck('live',{healthy:false,detail:'Twitch credentials not configured'});console.log('[live] Twitch credentials not configured; keeping current status.');process.exit(0)}
const tokenRes=await toolFetch('https://id.twitch.tv/oauth2/token',{method:'POST',body:new URLSearchParams({client_id:process.env.TWITCH_CLIENT_ID,client_secret:process.env.TWITCH_CLIENT_SECRET,grant_type:'client_credentials'})});
if(!tokenRes.ok) throw new Error(`[live] Twitch token ${tokenRes.status}: ${(await tokenRes.text()).slice(0,300)}`);
const appToken=(await tokenRes.json()).access_token;
const streamRes=await toolFetch(`https://api.twitch.tv/helix/streams?user_login=${encodeURIComponent(channel)}`,{headers:{'Client-ID':process.env.TWITCH_CLIENT_ID,'Authorization':`Bearer ${appToken}`}});
if(!streamRes.ok) throw new Error(`[live] Twitch streams ${streamRes.status}: ${(await streamRes.text()).slice(0,300)}`);
const stream=(await streamRes.json()).data?.[0]||null; const now=new Date();
let previous={}; try{previous=JSON.parse(await fs.readFile(statusUrl,'utf8'))}catch{}
const live=Boolean(stream); const status=live?{live:true,platform:'twitch',channel,title:stream.title,gameName:stream.game_name,startedAt:stream.started_at,thumbnailUrl:stream.thumbnail_url.replace('{width}','1280').replace('{height}','720'),updatedAt:now.toISOString()}:{live:false,platform:'twitch',channel,updatedAt:now.toISOString()};
const meaningfulChange = previous.live !== live || (live && (previous.title !== status.title || previous.gameName !== status.gameName || previous.startedAt !== status.startedAt));
if(!meaningfulChange){await recordFeedCheck('live',{detail:`${live?'LIVE':'offline'} unchanged`});console.log(`[live] unchanged: ${live?'LIVE':'offline'}`);process.exit(0)}
await fs.writeFile(statusUrl,JSON.stringify(status,null,2)+'\n');
let html=await fs.readFile(pageUrl,'utf8');
const base='https://akasammythepuppy.me';
const graph=[
 {"@type":"WebSite","@id":`${base}/#website`,url:`${base}/`,name:'Sammy The Femboy Puppy',inLanguage:'en-US',publisher:{"@id":`${base}/#sammy`}},
 {"@type":"WebPage","@id":`${base}/live/#webpage`,url:`${base}/live/`,name:'Sammy Live | Twitch & VRChat Streams',description:'Current live status for Sammy The Femboy Puppy, with Twitch, VRChat and creator-stream links.',inLanguage:'en-US',about:{"@id":`${base}/#sammy`},publisher:{"@id":`${base}/#sammy`},isPartOf:{"@id":`${base}/#website`},primaryImageOfPage:{"@type":"ImageObject","url":`${base}/assets/images/sammy-live-1920.webp`,width:1920,height:1080}},
 {"@type":"Person","@id":`${base}/#sammy`,name:'Sammy The Femboy Puppy',alternateName:['AKASammyThePuppy','Sammy The Puppy','Sammy The Foxxo'],url:`${base}/`,email:'mailto:contact@akasammythepuppy.me'},
 {"@type":"BreadcrumbList","itemListElement":[{"@type":"ListItem","position":1,name:'Home',item:`${base}/`},{"@type":"ListItem","position":2,name:'Live',item:`${base}/live/`}]}
];
if(live){
  const start=new Date(stream.started_at); const end=new Date(start.getTime()+12*60*60*1000);
  graph.push({"@type":"VideoObject","@id":`${base}/live/#video`,name:stream.title||'Sammy The Femboy Puppy livestream',description:`Live Twitch broadcast from Sammy The Femboy Puppy${stream.game_name?` featuring ${stream.game_name}`:''}.`,thumbnailUrl:[status.thumbnailUrl],uploadDate:stream.started_at,embedUrl:`https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=akasammythepuppy.me`,publisher:{"@id":`${base}/#sammy`},publication:{"@type":"BroadcastEvent","name":stream.title||'Sammy livestream',"isLiveBroadcast":true,"startDate":stream.started_at,"endDate":end.toISOString()}});
}
const ld=serializeJsonLd({"@context":"https://schema.org","@graph":graph});
html=html.replace(/<!-- LIVE_STATUS_JSONLD_START -->[\s\S]*?<!-- LIVE_STATUS_JSONLD_END -->/,`<!-- LIVE_STATUS_JSONLD_START --><script type="application/ld+json">${ld}</script><!-- LIVE_STATUS_JSONLD_END -->`);
const copy=live?`<!-- LIVE_STATUS_COPY_START -->\n    <p class="live-state-label" data-live-state="live">LIVE now on Twitch</p>\n    <p class="live-state-deck"><strong>${escapeHtml(stream.title||'Live stream')}</strong>${stream.game_name?` · ${escapeHtml(stream.game_name)}`:''}. Open Twitch to watch the current broadcast.</p>\n    <!-- LIVE_STATUS_COPY_END -->`:`<!-- LIVE_STATUS_COPY_START -->\n    <p class="live-state-label" data-live-state="offline">No live stream detected</p>\n    <p class="live-state-deck">This page checks Twitch, but it can’t always see TikTok LIVE, so open TikTok to be sure. Sammy goes LIVE on TikTok every Wednesday and Friday at 9 PM Eastern; other planned streams stay on the public schedule, and spontaneous VRChat or Mello Zone community nights are usually announced close to start time.</p>\n    <!-- LIVE_STATUS_COPY_END -->`;
html=html.replace(/<!-- LIVE_STATUS_COPY_START -->[\s\S]*?<!-- LIVE_STATUS_COPY_END -->/,copy); await fs.writeFile(pageUrl,html);
await fs.writeFile(mdUrl,`# Sammy Live\n\n> Current livestream status and watch links for Sammy The Femboy Puppy.\n\nCanonical page: ${base}/live/\n\n${live?`**LIVE on Twitch:** ${stream.title||'Sammy livestream'}${stream.game_name?` (${stream.game_name})`:''}.`:'No live stream was detected on Twitch. TikTok LIVE can’t always be checked automatically, so open TikTok to be sure. Regular streams: TikTok LIVE every Wednesday and Friday at 9 PM Eastern.'}\n\n- [Watch on TikTok LIVE](https://www.tiktok.com/@akasammythepuppy/live)\n- [Watch on Twitch](https://www.twitch.tv/${channel})\n- [Watch on Kick](https://kick.com/akasammythepuppy)\n- [Public schedule](${base}/schedule/)\n`);
const sitemap=live?`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"><url><loc>${base}/live/</loc><video:video><video:thumbnail_loc>${escapeXml(status.thumbnailUrl)}</video:thumbnail_loc><video:title>${escapeXml(stream.title||'Sammy livestream')}</video:title><video:description>${escapeXml(`Live Twitch broadcast from Sammy The Femboy Puppy${stream.game_name?` featuring ${stream.game_name}`:''}.`)}</video:description><video:player_loc allow_embed="yes">${escapeXml(`https://player.twitch.tv/?channel=${channel}&parent=akasammythepuppy.me`)}</video:player_loc><video:live>yes</video:live></video:video></url></urlset>\n`:`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"></urlset>\n`;
await fs.writeFile(videoSitemapUrl,sitemap);
await recordFeedCheck('live',{changed:true,detail:live?'Twitch broadcast marked live':'Twitch broadcast marked offline'});
console.log(`[live] ${live?'LIVE':'offline'} ${live?stream.title:''}`);
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function escapeXml(v){return escapeHtml(v)}
