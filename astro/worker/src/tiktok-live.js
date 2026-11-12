// Whether Sammy is live on TikTok right now.
//
// TikTok publishes no live-status API. Its own web player asks this endpoint, which answers without
// a token: data.liveRoom.status is 2 while the room is live and 4 while it is not. The endpoint is
// undocumented and can start answering a Worker with a challenge, so every failure is "unknown"
// rather than "offline": the caller leaves TikTok out of the snapshot and Twitch still counts.
// The request says what it is. It doesn't pretend to be a browser: if TikTok turns away an honest
// request, TikTok is left out, which the rest of the site already handles.

const CHANNEL = 'akasammythepuppy';
const ROOM = `https://www.tiktok.com/api-live/user/room/?aid=1988&sourceType=54&uniqueId=${CHANNEL}`;
const LIVE = 2;
const OFFLINE = 4;
// The home page waits on the combined answer, so TikTok must not hold it longer than Twitch can.
const TIMEOUT_MS = 1500;

export async function tiktokLive({ fetchImpl = fetch, now = Date.now(), timeoutMs = TIMEOUT_MS } = {}) {
  try {
    const response = await fetchImpl(ROOM, {
      headers: {
        accept: 'application/json',
        'user-agent': 'akasammythepuppy-live-status (+https://akasammythepuppy.me/live/)'
      },
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) return null;
    const status = (await response.json())?.data?.liveRoom?.status;
    if (status !== LIVE && status !== OFFLINE) return null;
    return { live: status === LIVE, polledAt: new Date(now).toISOString() };
  } catch {
    return null;
  }
}
