/*
  The report form. It posts to /api/report, which does every check that matters.
  Turnstile loads when someone starts using the form, so people who only read the page never
  fetch it.
*/
(() => {
  const form = document.querySelector('[data-report-form]');
  if (!form) return;

  const status = form.querySelector('[data-report-status]');
  const holder = form.querySelector('[data-report-turnstile]');
  const button = form.querySelector('button[type="submit"]');
  const MESSAGES = {
    invalid: 'Please check the highlighted fields.',
    verification_failed: 'The bot check didn’t finish. Please try again.',
    too_many_reports: 'That’s a lot of reports in a short time. Please wait a minute and try again.',
    waiting: 'The bot check is still running. Please send again in a moment.',
    failed: 'The form isn’t working right now. Please email contact@akasammythepuppy.me instead.'
  };
  let widget = null;
  let token = '';

  const say = (message) => {
    status.textContent = message;
  };

  // Built here, not in the page, so readers without JavaScript never get a thank-you for nothing.
  const showThanks = () => {
    const done = document.createElement('div');
    done.className = 'report-done';
    done.tabIndex = -1;
    done.dataset.reportDone = '';
    const title = document.createElement('p');
    const strong = document.createElement('strong');
    strong.textContent = 'Thanks. Your report reached me.';
    title.append(strong);
    const note = document.createElement('p');
    note.textContent = 'You won’t get an automatic email. If you left an address, I’ll reply if I need more.';
    done.append(title, note);
    form.replaceWith(done);
    done.focus();
  };

  const render = () => {
    widget = window.turnstile.render(holder, {
      sitekey: form.dataset.siteKey,
      action: 'report',
      callback: (value) => { token = value; },
      'expired-callback': () => { token = ''; },
      'error-callback': () => { token = ''; }
    });
  };

  const loadTurnstile = () => {
    window.onReportTurnstile = render;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onReportTurnstile&render=explicit';
    script.async = true;
    document.head.append(script);
  };
  form.addEventListener('focusin', loadTurnstile, { once: true });

  const markInvalid = (names) => {
    for (const field of form.elements) {
      if (!field.name) continue;
      if (names.includes(field.name)) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    }
    form.querySelector('[aria-invalid="true"]')?.focus();
  };

  // The same rules the Worker applies, so a mistake does not use up a Turnstile token.
  const mistakes = (data) => [
    !data.topic && 'topic',
    !data.place && 'place',
    data.details.trim().length < 10 && 'details',
    data.email && !form.elements.email.checkValidity() && 'email',
    !data.ageConfirmed && 'ageConfirmed'
  ].filter(Boolean);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = {
      topic: form.elements.topic.value,
      place: form.elements.place.value,
      link: form.elements.link.value,
      when: form.elements.when.value,
      details: form.elements.details.value,
      email: form.elements.email.value.trim(),
      ageConfirmed: form.elements.ageConfirmed.checked
    };
    const wrong = mistakes(data);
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
      const response = await fetch('/api/report', {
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
