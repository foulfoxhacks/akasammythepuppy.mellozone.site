/*
  The guestbook. Approved messages come from /api/guestbook, and new ones wait for Sammy to read.
  Every message is written with textContent, so nothing a visitor types can run as HTML.
  Turnstile loads when someone starts using the form.
*/
(() => {
  const list = document.querySelector('[data-guestbook-list]');
  const form = document.querySelector('[data-guestbook-form]');
  if (!list || !form) return;

  const status = form.querySelector('[data-guestbook-status]');
  const holder = form.querySelector('[data-guestbook-turnstile]');
  const button = form.querySelector('button[type="submit"]');
  const MESSAGES = {
    invalid: 'Please check the highlighted fields.',
    verification_failed: 'The bot check didn’t finish. Please try again.',
    too_many_messages: 'That’s a lot of messages in a short time. Please wait a minute and try again.',
    guestbook_closed: 'The guestbook is closed to new messages right now.',
    waiting: 'The bot check is still running. Please send again in a moment.',
    failed: 'The guestbook isn’t working right now. Please try again later.'
  };
  let widget = null;
  let token = '';

  const say = (message) => {
    status.textContent = message;
  };

  const entryOf = ({ name, message, date }) => {
    const item = document.createElement('li');
    const text = document.createElement('p');
    text.textContent = message;
    const meta = document.createElement('p');
    meta.className = 'guestbook-meta';
    meta.textContent = `${name}, ${new Date(date).toLocaleDateString(undefined, { dateStyle: 'medium' })}`;
    item.append(text, meta);
    return item;
  };

  const load = async () => {
    try {
      const response = await fetch('/api/guestbook');
      const { entries } = await response.json();
      if (entries.length) list.replaceChildren(...entries.map(entryOf));
    } catch {
      // The form still works, and the empty message is already showing.
    }
  };
  load();

  const render = () => {
    widget = window.turnstile.render(holder, {
      sitekey: form.dataset.siteKey,
      action: 'guestbook',
      callback: (value) => { token = value; },
      'expired-callback': () => { token = ''; },
      'error-callback': () => { token = ''; }
    });
  };

  form.addEventListener('focusin', () => {
    window.onGuestbookTurnstile = render;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onGuestbookTurnstile&render=explicit';
    script.async = true;
    document.head.append(script);
  }, { once: true });

  const markInvalid = (names) => {
    for (const field of form.elements) {
      if (!field.name) continue;
      if (names.includes(field.name)) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
    form.querySelector('[aria-invalid="true"]')?.focus();
  };

  const showThanks = () => {
    const done = document.createElement('div');
    done.className = 'report-done';
    done.tabIndex = -1;
    const title = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = 'Thanks for signing!';
    title.append(strong);
    const note = document.createElement('p');
    note.textContent = 'Your message will appear here once I’ve read it.';
    done.append(title, note);
    form.replaceWith(done);
    done.focus();
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = {
      name: form.elements.name.value.trim(),
      message: form.elements.message.value.trim(),
      ageConfirmed: form.elements.ageConfirmed.checked
    };
    const wrong = [
      !data.name && 'name',
      data.message.length < 2 && 'message',
      !data.ageConfirmed && 'ageConfirmed'
    ].filter(Boolean);
    markInvalid(wrong);
    if (wrong.length) {
      say(MESSAGES.invalid);
      return;
    }
    if (!token) {
      say(MESSAGES.waiting);
      return;
    }

    button.disabled = true;
    try {
      const response = await fetch('/api/guestbook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...data, token })
      });
      const body = await response.json().catch(() => ({}));
      if (response.ok && body.ok) {
        showThanks();
        return;
      }
      if (body.fields) markInvalid(body.fields);
      say(MESSAGES[body.error] ?? MESSAGES.failed);
    } catch {
      say(MESSAGES.failed);
    }
    // A token works once, so anything but success needs a new one.
    token = '';
    if (widget !== null) window.turnstile.reset(widget);
    button.disabled = false;
  });
})();
