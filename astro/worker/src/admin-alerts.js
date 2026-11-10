// The admin panel's Alerts section: go-live notifications. Plain HTML and forms, no scripts.

import { escapeHtml, page, when } from './admin-ui.js';

const notices = ({message, error}) => `${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}${message ? `<p class="note" role="status">${escapeHtml(message)}</p>` : ''}`;
// `value` is text, escaped here; pass {html} instead for markup that is already safe, like when().
const tile = (label, value, note, tone = '', {html} = {}) => `<div class="tile${tone ? ` ${tone}` : ''}"><span class="tile-label">${label}</span><strong>${html ?? escapeHtml(value)}</strong><span class="tile-note">${note}</span></div>`;

const EVENT_STATES = {
  enabled: ['On', 'Twitch tells the site the moment you go live'],
  webhook_callback_verification_pending: ['Waiting', 'Twitch is checking the site; reload in a minute'],
  webhook_callback_verification_failed: ['Failed', 'Twitch couldn’t reach the site; set it up again'],
  notification_failures_exceeded: ['Failed', 'The site stopped answering Twitch; set it up again'],
  authorization_revoked: ['Revoked', 'The Twitch app lost permission; set it up again'],
  user_removed: ['Revoked', 'The Twitch account is gone']
};

function eventState(status) {
  if (!status) return ['Unknown', 'Save the Twitch app secret to check'];
  if (status.error) return ['Unknown', escapeHtml(status.error)];
  const current = status.list.find((item) => item.status === 'enabled') ?? status.list[0];
  return current ? (EVENT_STATES[current.status] ?? [current.status, 'See Twitch']) : ['Off', 'Not set up yet'];
}

/**
 * `status`: {keys, secretSource, subscribers, latest, events} where events is Twitch's answer, or
 * null when it couldn't be asked.
 */
export function alertsPage(status, {message, error, counts} = {}) {
  const [eventLabel, eventNote] = eventState(status.events);
  const ready = status.keys && eventLabel === 'On';
  const latest = status.latest;
  const secret = {worker: 'From the TWITCH_CLIENT_SECRET Worker secret.', panel: 'Saved here, sealed. It’s never shown again.'}[status.secretSource] ?? 'Not saved yet.';
  return page('Live alerts', `
<div class="page-head"><h1>Live alerts</h1>
<p class="sub">Browser notifications for everyone who turned them on at <a href="/live/#alerts">/live/</a>, sent the moment your Twitch stream starts.</p></div>
${notices({message, error})}
<div class="tiles">
${tile('Devices', status.subscribers === null ? '–' : status.subscribers.toLocaleString('en-US'), status.subscribers === null ? 'Couldn’t be counted' : 'with alerts turned on')}
${tile('Go-live events', eventLabel, eventNote, eventLabel === 'On' ? 'live' : eventLabel === 'Off' ? '' : 'attention')}
${tile('Push keys', status.keys ? 'Ready' : 'Not made', status.keys ? 'made and kept by the Worker' : 'made when you set up alerts', status.keys ? '' : 'attention')}
${tile('Last alert', 'Never', latest?.sentAt ? `${latest.sent ?? 0} sent${latest.removed ? `, ${latest.removed} gone` : ''}${latest.failed ? `, ${latest.failed} failed` : ''}` : 'nothing sent yet', '', {html: latest?.sentAt ? when(latest.sentAt) : undefined})}
</div>
<div class="panels">
<section class="panel" aria-labelledby="setup-title">
<h2 id="setup-title">${ready ? 'Alerts are on' : 'Set up go-live alerts'}</h2>
<p>${ready
    ? 'Twitch calls the site when your stream starts, and every device above gets a notification with your stream’s title.'
    : 'This makes the site’s push keys and asks Twitch to tell the site when your stream starts. It needs the Twitch app’s client secret first.'}</p>
<form method="post" action="/admin/alerts/setup"><div class="actions"><button${status.secretSource ? '' : ' disabled'}>${ready ? 'Check setup again' : 'Set up go-live alerts'}</button></div></form>
${eventLabel === 'On' || eventLabel === 'Waiting' ? '<form method="post" action="/admin/alerts/stop"><button class="ghost">Turn off go-live events</button></form>' : ''}
</section>
<section class="panel" aria-labelledby="secret-title">
<h2 id="secret-title">Twitch app secret</h2>
<p>${secret}</p>
<form method="post" action="/admin/alerts/secret">
<label class="field"><span>Client secret</span><input type="password" name="secret" autocomplete="off" spellcheck="false" maxlength="64" required/><small>From your app at dev.twitch.tv. Use the same one as the TWITCH_CLIENT_SECRET Actions secret: making a new one there stops the old one working.</small></label>
<div class="actions"><button class="ghost">Save secret</button></div>
</form>
</section>
<section class="panel" aria-labelledby="send-title">
<h2 id="send-title">Send an alert now</h2>
<p>For when Twitch didn’t, or to tell everyone something live is happening somewhere else.</p>
<form method="post" action="/admin/alerts/send">
<label class="field"><span>Message</span><input type="text" name="body" maxlength="120" placeholder="Streaming now on Twitch. Come hang out."/></label>
<label class="choice"><input type="checkbox" name="confirm" value="1" required/> Send to every device now</label>
<div class="actions"><button${status.keys ? '' : ' disabled'}>Send alert</button></div>
</form>
</section>
</div>`, {current: '/admin/alerts', counts});
}
