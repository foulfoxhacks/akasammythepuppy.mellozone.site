// The "connected via" line of the social archive (src/pages/social.astro), from one source entry of
// social-feed.json. The poller (tools/poll-social-feed.mjs, resolveSource) records only three facts
// per platform: ok (the last fetch worked), configured (it has credentials or a public endpoint to
// call) and count. Everything said here follows from those and from the endpoint each platform's
// fetcher calls; nothing else is guessed.

// The endpoint each fetcher calls. YouTube tries the Data API and falls back to the public channel
// feed when the API fails, and the snapshot does not record which one answered.
const OFFICIAL = {
  tiktok: 'the official TikTok API',
  instagram: 'the official Instagram API',
  bluesky: 'the official Bluesky public API',
  facebook: 'the official Facebook Pages API',
  youtube: 'the official YouTube Data API or, when that fails, YouTube’s public channel feed (the snapshot does not record which)'
};

export function socialConnection(platform, source, polledAt) {
  if (!source || !OFFICIAL[platform]) return null;
  const count = Number(source.count) || 0;
  const posts = `${count} post${count === 1 ? '' : 's'}`;
  if (source.ok && source.configured) {
    return { status: 'official', state: 'Synced', via: OFFICIAL[platform], detail: `Last synced ${polledAt}; that fetch returned ${posts}.` };
  }
  if (source.configured) {
    return { status: 'unverified', state: 'Fallback', via: `a fallback: the copy kept from the last good fetch of ${OFFICIAL[platform]}`, detail: `The fetch on ${polledAt} failed, so ${posts} from earlier are shown.` };
  }
  return { status: 'unverified', state: 'Fallback', via: 'a fallback: the copy kept from an earlier fetch, because the API is not connected', detail: `Checked ${polledAt}; ${posts} from earlier are shown.` };
}
