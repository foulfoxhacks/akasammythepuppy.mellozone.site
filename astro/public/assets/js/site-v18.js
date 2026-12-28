/*
  Sammy creator-page interaction layer.
  Vanilla JS only: navigation, section transitions, lazy Discord community stats.
*/
(() => {
  const header = document.querySelector('.site-header');
  const nav = document.querySelector('.site-nav');
  const toggle = document.querySelector('.nav-toggle');
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Reduced motion comes from the device setting or from the Display settings panel.
  const reduceMotion = () => motionQuery.matches || document.documentElement.dataset.motion === 'reduce';
  const sections = [...document.querySelectorAll('main .creator-scene[id], main .section[id]')];
  const hashNavLinks = [...document.querySelectorAll('.site-nav a[href^="#"]')];
  // Match the stylesheet breakpoint without forcing layout of the entire page. Every page, the home
  // page included, now shares one header stylesheet, so there is one breakpoint.
  const navViewport = window.matchMedia('(max-width: 58rem)');
  let mobileNav = Boolean(toggle && navViewport.matches);
  // Sentences this script writes into the page. A translated page carries its language's versions,
  // keyed by the English, in #client-strings (tools/i18n.mjs adds it); an English page has none.
  // Dates on a translated page follow its language; English pages keep US dates for the feed cards
  // and the visitor's own format for refresh times, as before.
  const pageLanguage = document.documentElement?.lang || 'en-US';
  const translatedPage = !pageLanguage.startsWith('en');
  let clientStrings = null;
  const say = (english, values = {}) => {
    if (!clientStrings) {
      try { clientStrings = JSON.parse(document.getElementById?.('client-strings')?.textContent || '{}'); } catch { clientStrings = {}; }
    }
    return (clientStrings[english] || english).replace(/\{(\w+)\}/g, (match, name) => (name in values ? values[name] : match));
  };

  const installScrollStateObservers = () => {
    if (!('IntersectionObserver' in window)) return;

    const makeSentinel = (name, top, height = 1) => {
      const sentinel = document.createElement('i');
      sentinel.dataset.scrollSentinel = name;
      sentinel.setAttribute('aria-hidden', 'true');
      Object.assign(sentinel.style, {
        position: 'absolute',
        insetInlineStart: '0',
        top: `${top}px`,
        width: '1px',
        height: `${height}px`,
        pointerEvents: 'none',
        visibility: 'hidden'
      });
      document.body.prepend(sentinel);
      return sentinel;
    };

    const headerSentinel = makeSentinel('header', 24);
    // The back-to-top marker covers the first 650px rather than sitting at 650px. A 1px marker
    // there starts below the fold on a screen shorter than that, and a scroll that jumps straight
    // past it (always, with reduced motion; often, with a fast flick) never sees it in view, so the
    // observer never fires and back-to-top never appears. A marker that starts on screen can't be
    // skipped: it reports the moment its last pixel leaves the top.
    const topSentinel = makeSentinel('top', 0, 650);
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const passed = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        if (entry.target === headerSentinel && header) header.classList.toggle('scrolled', passed);
        if (entry.target === topSentinel) document.body.classList.toggle('show-top', passed);
      });
    });
    observer.observe(headerSentinel);
    observer.observe(topSentinel);
  };

  const closeNav = (restoreFocus = false) => {
    if (!nav || !toggle) return;
    if (restoreFocus && mobileNav && nav.contains(document.activeElement)) toggle.focus();
    nav.classList.remove('open');
    nav.inert = mobileNav;
    toggle.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('nav-open');
  };

  const setCurrentHashNav = (id) => {
    hashNavLinks.forEach((link) => {
      if (link.getAttribute('href') === `#${id}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  };

  if (toggle && nav) {
    closeNav();
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      nav.inert = mobileNav && !open;
      toggle.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('nav-open', open);
    });

    nav.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeNav();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeNav(true);
    });

    document.addEventListener('click', (event) => {
      if (!nav.classList.contains('open')) return;
      if (nav.contains(event.target) || toggle.contains(event.target)) return;
      closeNav();
    });

    document.addEventListener('focusin', (event) => {
      if (nav.classList.contains('open') && !nav.contains(event.target) && !toggle.contains(event.target)) closeNav();
    });

    window.addEventListener('resize', () => {
      const nextMobileNav = navViewport.matches;
      if (nextMobileNav === mobileNav) return;
      mobileNav = nextMobileNav;
      closeNav(true);
    }, { passive: true });
  }

  installScrollStateObservers();

  const year = document.querySelector('[data-current-year]');
  if (year) year.textContent = new Date().getFullYear();

  // Tell the visitor which privacy signal their browser sends. These are the same checks
  // site-analytics.js makes before loading any analytics.
  const privacySignal = document.querySelector('[data-privacy-signal]');
  if (privacySignal) {
    const state = navigator.globalPrivacyControl === true ? 'gpc'
      : navigator.doNotTrack === '1' || window.doNotTrack === '1' ? 'dnt'
        : 'none';
    const sentence = privacySignal.dataset[{ gpc: 'textGpc', dnt: 'textDnt', none: 'textNone' }[state]];
    const text = privacySignal.querySelector('[data-privacy-signal-text]');
    if (sentence && text) text.textContent = sentence;
    privacySignal.dataset.state = state;
  }

  // The header language menu works without JavaScript; this closes it on Escape and on a click
  // elsewhere, and remembers a language the visitor picks.
  const languageMenu = document.querySelector('.language-menu');
  if (languageMenu) {
    const LANGUAGE_KEY = 'sammy-language';
    const chosenLanguage = () => { try { return localStorage.getItem(LANGUAGE_KEY); } catch { return null; } };
    const chooseLanguage = (tag) => { try { localStorage.setItem(LANGUAGE_KEY, tag); } catch {} };
    const languageLinks = [...languageMenu.querySelectorAll('a[lang]')];
    languageLinks.forEach((link) => link.addEventListener('click', () => chooseLanguage(link.lang)));
    document.addEventListener('click', (event) => {
      if (languageMenu.open && !languageMenu.contains(event.target)) languageMenu.open = false;
    });
    languageMenu.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !languageMenu.open) return;
      languageMenu.open = false;
      languageMenu.querySelector('summary')?.focus();
    });

    // A visitor whose browser prefers a language this page also has is offered it once, in that
    // language. Nothing redirects: search engines and shared links always get the page asked for.
    // The first preference the site has, or the page's own language, decides; Simplified Chinese is
    // not offered to readers who ask for Traditional.
    const primary = (tag) => tag.toLowerCase().split('-')[0];
    const offerFor = (tag) => {
      const wanted = tag.toLowerCase();
      if (primary(wanted) === 'zh' && !/^zh(-(hans|cn|sg)(-|$)|$)/.test(wanted)) return null;
      return languageLinks.find((link) => link.lang.toLowerCase() === wanted)
        || languageLinks.find((link) => primary(link.lang) === primary(wanted)) || null;
    };
    const showOffer = (link) => {
      const offer = document.createElement('aside');
      offer.className = 'language-offer';
      offer.lang = link.lang;
      offer.setAttribute('aria-label', link.textContent);
      const sentence = document.createElement('p');
      sentence.textContent = link.dataset.offer;
      const actions = document.createElement('div');
      const go = document.createElement('a');
      go.href = link.getAttribute('href');
      go.hreflang = link.hreflang;
      go.textContent = link.dataset.offerGo;
      go.addEventListener('click', () => chooseLanguage(link.lang));
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.textContent = link.dataset.offerDismiss;
      dismiss.addEventListener('click', () => { chooseLanguage(pageLanguage); offer.remove(); });
      actions.append(go, dismiss);
      offer.append(sentence, actions);
      document.body.append(offer);
    };
    // A first visit is asked about cookies first (site-analytics.js). The offer waits until the
    // cookie bar is answered, so the two never stack at the bottom of the screen.
    const consentPending = !/(?:^|;\s*)cc_cookie=/.test(document.cookie)
      && navigator.globalPrivacyControl !== true && navigator.doNotTrack !== '1' && window.doNotTrack !== '1';
    const afterConsent = (show) => (consentPending ? window.addEventListener('cc:onConsent', show, { once: true }) : show());
    if (!chosenLanguage()) {
      for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language || '']) {
        if (!tag || primary(tag) === primary(pageLanguage)) break;
        const link = offerFor(tag);
        if (!link) continue;
        if (!link.hasAttribute('aria-current') && link.dataset.offer) afterConsent(() => showOffer(link));
        break;
      }
    }
  }

  // Keep Android Open ticker (src/lib/site-chrome.ts). The countdown is written in the page's
  // language, to the minute: ticking seconds would make the strip flicker. The scroll is CSS, over
  // enough copies of the message for a seamless loop at one slow speed; the copies are inert, so
  // screen readers and the keyboard meet the message once. Reduced motion shows one still copy.
  const ticker = document.querySelector('[data-android-ticker]');
  const root = document.documentElement;
  const TICKER_HIDDEN_KEY = 'sammy-ticker-hidden';
  const tickerDeadline = ticker ? Date.parse(ticker.querySelector('[data-android-countdown]').getAttribute('datetime')) : 0;
  let tickerStarted = false;
  // Closing the ticker hides it for 30 days (display-preferences.ts); Display settings can bring
  // it back sooner, or close it.
  const showTicker = (show) => {
    try {
      if (show) localStorage.removeItem(TICKER_HIDDEN_KEY);
      else localStorage.setItem(TICKER_HIDDEN_KEY, String(Date.now()));
    } catch { /* Private windows can refuse storage; the choice still applies to this page. */ }
    if (show && Date.now() < tickerDeadline) {
      delete root.dataset.ticker;
      startTicker();
    } else {
      root.dataset.ticker = 'hidden';
    }
  };
  function startTicker() {
    if (!ticker || tickerStarted) return;
    tickerStarted = true;
    const TICKER_SPEED = 32; // pixels a second
    const track = ticker.querySelector('.android-ticker-track');
    const original = track.querySelector('.android-ticker-item');
    const deadline = tickerDeadline;
    const units = Object.fromEntries(['day','hour','minute'].map(unit => [unit, new Intl.NumberFormat(pageLanguage, { style: 'unit', unit, unitDisplay: 'long' })]));
    const list = Intl.ListFormat ? new Intl.ListFormat(pageLanguage, { type: 'unit', style: 'long' }) : null;
    const amount = (value, unit) => units[unit].format(value);
    const both = (first, second) => list ? list.format([first, second]) : `${first} ${second}`;
    const remaining = () => {
      const left = deadline - Date.now();
      const days = Math.floor(left / 864e5);
      const hours = Math.floor((left % 864e5) / 36e5);
      return days > 0 ? both(amount(days, 'day'), amount(hours, 'hour')) : both(amount(hours, 'hour'), amount(Math.floor((left % 36e5) / 6e4), 'minute'));
    };
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const moving = () => !motion.matches && root.dataset.motion !== 'reduce';
    const viewport = ticker.querySelector('.android-ticker-viewport');
    let itemWidth = 0;
    let viewportWidth = 0;
    let copies = 0;
    let resizeFrame = 0;
    const layout = () => {
      resizeFrame = 0;
      const active = moving();
      ticker.toggleAttribute('data-moving', active);
      if (active && (!itemWidth || !viewportWidth)) return;
      const perHalf = active ? Math.max(1, Math.ceil(viewportWidth / itemWidth)) : 0;
      const desired = active ? perHalf * 2 - 1 : 0;
      if (desired !== copies) {
        track.querySelectorAll('[data-ticker-copy]').forEach(copy => copy.remove());
        const fragment = document.createDocumentFragment();
        for (let index = 0; index < desired; index += 1) {
          const copy = original.cloneNode(true);
          copy.dataset.tickerCopy = '';
          copy.setAttribute('aria-hidden', 'true');
          copy.inert = true;
          fragment.append(copy);
        }
        track.append(fragment);
        copies = desired;
      }
      if (active) {
        const duration = `${Math.max(1, Math.round(perHalf * itemWidth / TICKER_SPEED))}s`;
        if (ticker.style.getPropertyValue('--ticker-duration') !== duration) ticker.style.setProperty('--ticker-duration', duration);
      }
      ticker.setAttribute('data-ready', '');
    };
    const queueLayout = () => { if (!resizeFrame) resizeFrame = requestAnimationFrame(layout); };
    let countdownTimer;
    const tick = () => {
      if (Date.now() >= deadline) {
        root.dataset.ticker = 'hidden';
        clearInterval(countdownTimer);
        return;
      }
      const text = remaining();
      track.querySelectorAll('[data-android-countdown]').forEach(time => { if (time.textContent !== text) time.textContent = text; });
    };
    tick();
    ticker.toggleAttribute('data-moving', moving());
    if ('ResizeObserver' in window) {
      // Browser-provided measurements arrive after layout. Never remove clones or change styles
      // and then synchronously query geometry during startup or the minute tick.
      const observer = new ResizeObserver(entries => {
        for (const entry of entries) {
          const width = entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
          if (entry.target === original) itemWidth = width;
          else viewportWidth = width;
        }
        queueLayout();
      });
      observer.observe(original, { box: 'border-box' });
      observer.observe(viewport, { box: 'border-box' });
      motion.addEventListener('change', queueLayout);
      new MutationObserver(queueLayout).observe(root, { attributes: true, attributeFilter: ['data-motion'] });
    } else {
      ticker.removeAttribute('data-moving');
      ticker.setAttribute('data-ready', '');
    }
    countdownTimer = window.setInterval(tick, 60000);

    const pause = ticker.querySelector('[data-android-ticker-pause]');
    pause.addEventListener('click', () => {
      const paused = pause.getAttribute('aria-pressed') !== 'true';
      pause.setAttribute('aria-pressed', String(paused));
      ticker.toggleAttribute('data-paused', paused);
    });
    ticker.querySelector('[data-android-ticker-close]').addEventListener('click', () => showTicker(false));
  }
  if (ticker && root.dataset.ticker !== 'hidden') startTicker();

  // Boop the snoot on /now/. The button and the total are built here, so a reader without
  // JavaScript just sees the art.
  const boop = document.querySelector('[data-boop]');
  if (boop) {
    const art = boop.querySelector('.boop-art');
    const button = document.createElement('button');
    button.className = 'boop-button';
    button.type = 'button';
    button.setAttribute('aria-label', 'Boop the snoot');
    art.append(button);
    const tally = document.createElement('p');
    tally.className = 'boop-tally';
    tally.setAttribute('aria-live', 'polite');
    boop.append(tally);
    let boops = 0;
    const show = () => { tally.textContent = `Boops so far: ${boops.toLocaleString()}`; };
    fetch('/api/boop').then((response) => (response.ok ? response.json() : null)).then((data) => {
      if (data) { boops = data.boops; show(); }
    }).catch(() => {});
    button.addEventListener('click', async () => {
      boops += 1;
      show();
      art.classList.remove('is-booped');
      void art.offsetWidth;
      art.classList.add('is-booped');
      try {
        const response = await fetch('/api/boop', { method: 'POST' });
        if (response.ok) { boops = (await response.json()).boops; show(); }
      } catch {
        // The count catches up on the next visit.
      }
    });
  }

  // The live badge in the header. Each platform in the snapshot carries its own polledAt, so a
  // poller that stops cannot leave every page saying Sammy is live; a platform whose check failed
  // is simply absent, and the other still counts. The labels are client strings because a
  // translated page must name TikTok and Twitch in its own language.
  const liveBadge = document.querySelector('[data-live-badge]');
  const LIVE_FRESH_MS = 10 * 60 * 1000;
  const LIVE_LABELS = {
    twitch: 'LIVE now on Twitch',
    tiktok: 'LIVE now on TikTok',
    both: 'LIVE now on Twitch and TikTok'
  };
  // The live page is built saying offline, and only the slow GitHub schedule rebuilds it, so it
  // follows the badge here.
  const liveState = document.querySelector('[data-live-state="offline"]');
  const offlineLabel = liveState?.textContent;
  const liveDeck = document.querySelector('.live-state-deck');
  const fresh = (entry) => entry?.live === true
    && Number.isFinite(Date.parse(entry.polledAt))
    && Date.now() - Date.parse(entry.polledAt) < LIVE_FRESH_MS;
  const livePlatforms = (snapshot) => {
    if (!snapshot) return [];
    // Snapshots written before TikTok carry one platform at the top level. They keep the same
    // freshness rule as before, so a snapshot with no polledAt is still not trusted.
    if (!snapshot.twitch && !snapshot.tiktok) {
      return fresh(snapshot) && (snapshot.platform ?? 'twitch') === 'twitch' ? ['twitch'] : [];
    }
    return [fresh(snapshot.twitch) && 'twitch', fresh(snapshot.tiktok) && 'tiktok'].filter(Boolean);
  };
  const showLive = (platforms) => {
    const live = platforms.length > 0;
    if (!liveBadge) return;
    liveBadge.hidden = !live;
    if (live) {
      liveBadge.setAttribute('aria-label', say(platforms.length > 1 ? LIVE_LABELS.both : platforms[0] === 'tiktok' ? LIVE_LABELS.tiktok : LIVE_LABELS.twitch));
      liveBadge.dataset.platforms = platforms.join(' ');
    } else {
      liveBadge.removeAttribute('data-platforms');
    }
    if (!liveState) return;
    liveState.dataset.liveState = live ? 'live' : 'offline';
    liveState.textContent = live ? liveBadge.getAttribute('aria-label') : offlineLabel;
    if (liveDeck) liveDeck.hidden = live;
  };
  const checkLive = async () => {
    try {
      const response = await fetch('/api/feeds/live');
      const snapshot = response.ok ? await response.json() : null;
      showLive(livePlatforms(snapshot));
    } catch {
      showLive([]);
    }
  };
  if (liveBadge) {
    (window.requestIdleCallback ?? ((run) => setTimeout(run, 1500)))(checkLive);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) checkLive();
    });
  }

  // Display settings. The head script from src/lib/display-preferences.ts has already applied the
  // saved choices; this runs the panel that changes them. Each change applies at once and is saved
  // in this browser only.
  const displayDialog = document.getElementById('display-settings');
  const displayOpen = document.querySelector('[data-display-open]');
  if (displayDialog && displayOpen && typeof displayDialog.showModal === 'function') {
    const STORAGE_KEY = 'sammy-display';
    const root = document.documentElement;
    const form = displayDialog.querySelector('form');
    const contrastQuery = window.matchMedia('(prefers-contrast: more)');
    const lightQuery = window.matchMedia('(prefers-color-scheme: light)');
    const readSaved = () => {
      try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; } catch { return {}; }
    };
    const save = (prefs) => {
      try {
        if (Object.keys(prefs).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
        else localStorage.removeItem(STORAGE_KEY);
      } catch { /* Private windows can refuse storage; the choice still applies to this page. */ }
    };
    const resolveTheme = (choice) => (choice !== 'system' ? choice
      : contrastQuery.matches ? 'contrast' : lightQuery.matches ? 'light' : 'dark');
    const apply = (prefs) => {
      const choice = prefs.theme || 'system';
      root.dataset.themeChoice = choice;
      root.dataset.theme = resolveTheme(choice);
      for (const key of ['text', 'spacing', 'font', 'links', 'motion']) {
        if (prefs[key]) root.dataset[key] = prefs[key];
        else delete root.dataset[key];
      }
    };
    const fill = (prefs) => {
      form.elements.theme.value = prefs.theme || 'system';
      form.elements.text.value = prefs.text || 'default';
      for (const key of ['spacing', 'font', 'links']) form.elements[key].checked = Boolean(prefs[key]);
      // A device that asks for reduced motion always gets it, so the box is checked and fixed.
      form.elements.motion.checked = motionQuery.matches || Boolean(prefs.motion);
      form.elements.motion.disabled = motionQuery.matches;
      // The ticker's own switch, not one of the saved preferences; gone once its date has passed.
      if (form.elements.ticker) {
        form.elements.ticker.checked = root.dataset.ticker !== 'hidden';
        form.elements.ticker.closest('label').hidden = !ticker || Date.now() >= tickerDeadline;
      }
    };
    form.elements.ticker?.addEventListener('change', () => showTicker(form.elements.ticker.checked));
    const fromForm = () => {
      const prefs = {};
      const theme = form.elements.theme.value;
      const text = form.elements.text.value;
      if (theme && theme !== 'system') prefs.theme = theme;
      if (text && text !== 'default') prefs.text = text;
      for (const key of ['spacing', 'font', 'links']) if (form.elements[key].checked) prefs[key] = form.elements[key].value;
      if (form.elements.motion.checked && !motionQuery.matches) prefs.motion = 'reduce';
      return prefs;
    };

    form.addEventListener('change', () => {
      const prefs = fromForm();
      save(prefs);
      apply(prefs);
    });
    displayDialog.querySelector('[data-display-reset]')?.addEventListener('click', () => {
      save({});
      apply({});
      if (ticker) showTicker(true);
      fill({});
    });
    displayOpen.addEventListener('click', () => {
      fill(readSaved());
      displayOpen.setAttribute('aria-expanded', 'true');
      displayDialog.showModal();
    });
    displayDialog.addEventListener('close', () => {
      displayOpen.setAttribute('aria-expanded', 'false');
      displayOpen.focus();
    });
    // A click on the backdrop, outside the panel, closes it.
    displayDialog.addEventListener('click', (event) => {
      if (event.target === displayDialog) displayDialog.close();
    });
    // "Match my device" follows the device when its setting changes while the page is open.
    const followDevice = () => {
      if (!readSaved().theme) root.dataset.theme = resolveTheme('system');
    };
    contrastQuery.addEventListener?.('change', followDevice);
    lightQuery.addEventListener?.('change', followDevice);
  }

  document.querySelectorAll('[data-load-embed]').forEach((button) => {
    const frame = document.getElementById(button.dataset.loadEmbed);
    if (!frame?.dataset.embedSrc) return;
    button.hidden = false;
    button.addEventListener('click', () => {
      frame.src = frame.dataset.embedSrc;
      frame.hidden = false;
      button.closest('.embed-consent').hidden = true;
      frame.focus();
    }, { once: true });
  });

  const revealItems = [...document.querySelectorAll('.reveal')];
  if (reduceMotion() || !('IntersectionObserver' in window)) {
    revealItems.forEach((item) => item.classList.add('is-visible'));
    sections.forEach((section, index) => section.classList.toggle('is-active', index === 0));
    if (sections[0]) setCurrentHashNav(sections[0].id);
  } else {
    const revealFallback = window.setTimeout(() => {
      revealItems.forEach((item) => item.classList.add('is-visible'));
    }, 2400);
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealItems.forEach((item) => {
      if (item.classList.contains('is-visible')) return;
      item.classList.add('reveal-pending');
      revealObserver.observe(item);
    });
    window.addEventListener('pagehide', () => window.clearTimeout(revealFallback), { once: true });

    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle('is-active', entry.isIntersecting);
        if (entry.isIntersecting) setCurrentHashNav(entry.target.id);
      });
    }, { rootMargin: '-38% 0px -38% 0px', threshold: 0 });
    sections.forEach((section) => sectionObserver.observe(section));
  }

  const discordStats = document.querySelector('[data-discord-stats]');
  let discordLoaded = false;
  const loadDiscordStatus = async () => {
    if (!discordStats || discordLoaded) return;
    discordLoaded = true;
    try {
      const response = await fetch('https://discord.com/api/guilds/1483048984745345099/widget.json');
      if (!response.ok) throw new Error('Discord widget request failed');
      const data = await response.json();
      const online = Number(data.presence_count || 0);
      const visible = Array.isArray(data.members) ? data.members.length : 0;
      discordStats.textContent = say('{name}: {online} online now, {visible} members visible through the public widget.', { name: data.name || 'Mello Zone', online, visible });
    } catch {
      discordStats.textContent = say('Live community status is available through the official Mello Zone Discord.');
    }
  };

  if (discordStats) {
    if (!('IntersectionObserver' in window)) loadDiscordStatus();
    else {
      const discordObserver = new IntersectionObserver((entries, observer) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        loadDiscordStatus();
        observer.disconnect();
      }, { rootMargin: '300px 0px', threshold: 0 });
      discordObserver.observe(discordStats);
    }
  }

  // Live Discord presence is a Svelte island now: src/components/LanyardPresence.svelte.


  const feedContainers = [...document.querySelectorAll('[data-social-feed]')];
  const feedUpdatedLabels = [...document.querySelectorAll('[data-social-feed-updated]')];
  let socialFeedPromise = null;

  const escapeText = (value = '') => String(value).replace(/\s+/g, ' ').trim();
  const semanticTitle = (element) => {
    const candidate = element.getAttribute('aria-label')
      || element.querySelector?.('.feed-card-title, h1, h2, h3, strong')?.textContent
      || element.textContent
      || '';
    return escapeText(candidate).replace(/[↗←→]+$/u, '').trim().slice(0, 180);
  };
  const applySemanticTitles = (root = document) => {
    root.querySelectorAll?.('a[href]:not([title])').forEach((link) => {
      const title = semanticTitle(link);
      if (title) link.title = title;
    });
    root.querySelectorAll?.('img[alt]:not([title])').forEach((image) => {
      const alt = escapeText(image.alt);
      if (alt) image.title = alt;
    });
  };
  const formatFeedDate = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(translatedPage ? pageLanguage : 'en-US', { month: 'short', day: 'numeric', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(date);
  };
  const platformLabel = (platform) => ({ tiktok: 'TikTok', instagram: 'Instagram', bluesky: 'Bluesky', youtube: 'YouTube', reddit: 'Reddit' }[platform] || platform || 'Post');
  const platformGlyph = (platform) => ({ tiktok: 'TT', instagram: 'IG', bluesky: 'BS', youtube: 'YT', reddit: 'RD' }[platform] || 'POST');
  const platformUrl = (platform) => ({
    tiktok: 'https://www.tiktok.com/@akasammythepuppy',
    instagram: 'https://www.instagram.com/akasammythepuppy',
    bluesky: 'https://bsky.app/profile/akasammythepuppy.me',
    youtube: 'https://www.youtube.com/@akasammythepuppy/shorts',
    reddit: 'https://www.reddit.com/user/luvzfurrz01998'
  }[platform] || '/connect/');
  const platformIconUrl = (platform) => ({
    tiktok: '/assets/icons/tiktok.svg',
    instagram: '/assets/icons/instagram.svg',
    bluesky: '/assets/icons/bluesky.svg',
    youtube: '/assets/icons/youtube.svg',
    reddit: '/assets/icons/reddit.svg'
  }[platform] || '');
  const feedTitleOptions = {
    tiktok: ['TikTok: Sammy in Motion', 'TikTok: Clips from Sammy’s Timeline', 'TikTok: Fox-Fast Moments'],
    instagram: ['Instagram: Content from the Life of Sammy', 'Instagram: Frames from Sammy’s World', 'Instagram: Through Sammy’s Lens'],
    bluesky: ['Bluesky: Content from the Blue Cloud', 'Bluesky: Notes from the Blue Cloud', 'Bluesky: Sammy Across the Skyline'],
    youtube: ['YouTube: Recent Shorts from Sammy', 'YouTube Shorts: Sammy in Motion', 'YouTube Shorts: Fresh from the Fox']
  };

  document.querySelectorAll('[data-feed-title]').forEach((heading) => {
    const options = feedTitleOptions[heading.dataset.feedTitle] || [];
    if (options.length < 2) return;
    const random = new Uint32Array(1);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(random);
    else random[0] = Date.now();
    heading.textContent = say(options[random[0] % options.length]);
  });

  const renderFeedCard = (item) => {
    const link = document.createElement('a');
    link.className = 'social-feed-card';
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = escapeText(item.title || item.text || say('{platform} post', { platform: platformLabel(item.platform) }));
    const media = document.createElement('div');
    media.className = 'feed-card-media';
    if (item.image) {
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = item.imageAlt || `${platformLabel(item.platform)} preview: ${escapeText(item.title || item.text || 'creator post')}`;
      img.title = img.alt;
      img.width = Number(item.imageWidth) || 1280;
      img.height = Number(item.imageHeight) || 720;
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
    } else {
      const noImage = document.createElement('div'); noImage.className = 'feed-card-no-image'; noImage.setAttribute('aria-hidden', 'true'); noImage.textContent = platformGlyph(item.platform); media.appendChild(noImage);
    }
    const badge = document.createElement('span'); badge.className = 'feed-platform'; badge.dataset.platform = item.platform || '';
    const iconUrl = platformIconUrl(item.platform);
    if (iconUrl) { const icon = document.createElement('img'); icon.src = iconUrl; icon.alt = platformLabel(item.platform); icon.width = 15; icon.height = 15; icon.setAttribute('aria-hidden', 'true'); badge.appendChild(icon); }
    badge.append(document.createTextNode(platformLabel(item.platform))); media.appendChild(badge);
    const body = document.createElement('div'); body.className = 'feed-card-body';
    const title = document.createElement('h3'); title.className = 'feed-card-title'; title.textContent = escapeText(item.title || item.text || say('{platform} post', { platform: platformLabel(item.platform) })); body.appendChild(title);
    if (item.text && escapeText(item.text) !== escapeText(item.title)) { const text = document.createElement('p'); text.className = 'feed-card-text'; text.textContent = escapeText(item.text); body.appendChild(text); }
    const meta = document.createElement('div'); meta.className = 'feed-card-meta';
    const date = document.createElement('time'); date.dateTime = item.published || ''; date.textContent = formatFeedDate(item.published);
    const open = document.createElement('span'); open.className = 'feed-card-open'; open.textContent = say('Open ↗'); meta.append(date, open); body.appendChild(meta); link.append(media, body); applySemanticTitles(link); return link;
  };

  const renderSourceFallback = (platform) => {
    const item = { platform, url: platformUrl(platform), title: say('{platform} feed pending', { platform: platformLabel(platform) }), text: say('Open my {platform} profile while this source is being connected.', { platform: platformLabel(platform) }) };
    const card = renderFeedCard(item); card.classList.add('is-fallback'); return card;
  };

  // The home row, as the build draws it (renderSocialHome in src/lib/feed-render.js): the shown
  // platforms, home ones first, and each platform's newest post that is not a cross-post of a card
  // already in the row.
  const homePlatforms = (sources) => {
    const all = ['tiktok', 'instagram', 'bluesky', 'youtube', 'facebook'];
    const shown = sources && typeof sources === 'object'
      ? all.filter((platform) => sources[platform] && (sources[platform].shown ?? sources[platform].configured))
      : ['tiktok', 'instagram', 'bluesky'];
    return [...new Set(['tiktok', 'instagram', 'bluesky', ...all])].filter((platform) => shown.includes(platform)).slice(0, 3);
  };
  const storyKey = (item) => String(item?.title || item?.text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 60);

  const renderContainerFeed = (container, items, sources) => {
    const limit = Math.max(1, Math.min(12, Number(container.dataset.feedLimit || 6)));
    if (container.dataset.feedMode === 'one-per-source') {
      const platforms = homePlatforms(sources);
      const selected = [];
      for (const platform of platforms) {
        const own = items.filter((item) => item.platform === platform);
        const taken = new Set(selected.filter(Boolean).map(storyKey));
        selected.push(own.find((item) => !taken.has(storyKey(item))) || own[0] || null);
      }
      container.replaceChildren(...selected.map((item, i) => item ? renderFeedCard(item) : renderSourceFallback(platforms[i])));
      return;
    }
    const requestedPlatform = container.dataset.feedPlatform;
    const scopedItems = requestedPlatform ? items.filter((item) => item.platform === requestedPlatform) : items;
    if (scopedItems.length) container.replaceChildren(...scopedItems.slice(0, limit).map(renderFeedCard));
    else if (requestedPlatform) container.replaceChildren(renderSourceFallback(requestedPlatform));
  };

  const loadSocialFeed = async () => {
    if (socialFeedPromise) return socialFeedPromise;
    socialFeedPromise = fetch('/assets/data/social-feed.json', { cache: 'no-cache' })
      .then((response) => { if (!response.ok) throw new Error('Social feed cache unavailable'); return response.json(); })
      .then((data) => {
        const items = Array.isArray(data.items) ? data.items : [];
        feedContainers.forEach((container) => renderContainerFeed(container, items, data.sources));
        if (data.generatedAt) {
          const generated = new Date(data.generatedAt);
          if (!Number.isNaN(generated.getTime())) {
            const label = say('Feed refreshed {time}', { time: generated.toLocaleString(translatedPage ? pageLanguage : undefined, { dateStyle: 'medium', timeStyle: 'short' }) });
            feedUpdatedLabels.forEach((element) => { element.textContent = label; });
          }
        }
        return data;
      })
      .catch((error) => {
        console.info('[social-feed]', error.message);
        feedContainers.forEach((container) => {
          if (container.dataset.feedMode === 'one-per-source') container.replaceChildren(...['tiktok','instagram','bluesky'].map(renderSourceFallback));
          else if (container.dataset.feedPlatform) container.replaceChildren(renderSourceFallback(container.dataset.feedPlatform));
        });
        feedUpdatedLabels.forEach((element) => { element.textContent = say('A social source may be temporarily unavailable; official profile links remain active.'); });
        return null;
      });
    return socialFeedPromise;
  };

  // Work is the feed destination, so its categorized sections should be ready as
  // soon as the page opens. On other pages the feed sits below the fold; waiting
  // until it is near the viewport avoids post-load DOM work competing with LCP/TBT.
  const staticSocialFeedsReady = feedContainers.length > 0
    && feedContainers.every((container) => container.querySelector('.social-feed-card'));
  if (feedContainers.length && !staticSocialFeedsReady) {
    if (document.body.classList.contains('work-page') || !('IntersectionObserver' in window)) {
      loadSocialFeed();
    } else {
      const feedObserver = new IntersectionObserver((entries, observer) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        loadSocialFeed();
        observer.disconnect();
      }, { rootMargin: '800px 0px', threshold: 0 });
      feedObserver.observe(feedContainers[0]);
    }
  }

  // Mello Zone blog cache. GitHub Actions refreshes a small local JSON file,
  // so the community page never needs to call the Mello Zone feed from a visitor's browser.
  const communityBlogContainers = [...document.querySelectorAll('[data-mellozone-blog]')];
  const communityBlogUpdated = [...document.querySelectorAll('[data-mellozone-blog-updated]')];
  let communityBlogPromise = null;

  const renderCommunityBlogCard = (item, index) => {
    const link = document.createElement('a');
    link.className = `community-blog-card${index === 0 ? ' is-featured' : ''}`;
    link.href = item.url || 'https://mellozone.site/blog';

    const media = document.createElement('div');
    media.className = 'community-blog-media';
    if (item.image) {
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = item.imageAlt || `Mello Zone article preview: ${escapeText(item.title || 'article')}`;
      img.title = img.alt;
      img.width = Number(item.imageWidth) || 1280;
      img.height = Number(item.imageHeight) || 720;
      img.loading = 'lazy';
      img.decoding = 'async';
      media.appendChild(img);
    } else {
      const mark = document.createElement('span');
      mark.textContent = 'MZ BLOG';
      mark.setAttribute('aria-hidden', 'true');
      media.appendChild(mark);
    }

    const copy = document.createElement('div');
    copy.className = 'community-blog-copy';

    const taxonomy = document.createElement('p');
    taxonomy.className = 'community-blog-taxonomy';
    taxonomy.textContent = escapeText(item.category || (Array.isArray(item.tags) ? item.tags.slice(0, 2).join(' / ') : '') || 'Mello Zone Blog');

    const title = document.createElement('h3');
    title.textContent = escapeText(item.title || 'Mello Zone article');

    const summary = document.createElement('p');
    summary.textContent = escapeText(item.summary || 'Open the latest guide from the Mello Zone editorial library.');

    const meta = document.createElement('div');
    meta.className = 'community-blog-meta';
    const date = document.createElement('time');
    date.dateTime = item.published || '';
    date.textContent = formatFeedDate(item.published);
    const reading = document.createElement('span');
    reading.textContent = item.readingTime || say('Read article');
    meta.append(date, reading);

    copy.append(taxonomy, title, summary, meta);
    link.append(media, copy);
    link.title = escapeText(item.title || 'Mello Zone article');
    applySemanticTitles(link);
    return link;
  };

  const loadCommunityBlog = async () => {
    if (communityBlogPromise) return communityBlogPromise;
    communityBlogPromise = fetch('/assets/data/mellozone-blog.json', { cache: 'no-cache' })
      .then((response) => {
        if (!response.ok) throw new Error('Mello Zone blog cache unavailable');
        return response.json();
      })
      .then((data) => {
        const items = Array.isArray(data.items) ? data.items.filter((item) => item?.url && item?.title).slice(0, 3) : [];
        if (items.length) {
          communityBlogContainers.forEach((container) => container.replaceChildren(...items.map(renderCommunityBlogCard)));
        }
        if (data.generatedAt) {
          const generated = new Date(data.generatedAt);
          if (!Number.isNaN(generated.getTime())) {
            const label = say('Blog cache refreshed {time}', { time: generated.toLocaleString(translatedPage ? pageLanguage : undefined, { dateStyle: 'medium', timeStyle: 'short' }) });
            communityBlogUpdated.forEach((element) => { element.textContent = label; });
          }
        }
        return data;
      })
      .catch((error) => {
        console.info('[mellozone-blog]', error.message);
        communityBlogUpdated.forEach((element) => { element.textContent = say('Showing the last packaged Mello Zone articles while the feed cache refreshes.'); });
        return null;
      });
    return communityBlogPromise;
  };

  if (communityBlogContainers.length && !communityBlogContainers.every(container => container.dataset.staticCommunityFeed === 'true')) {
    if (!('IntersectionObserver' in window)) loadCommunityBlog();
    else {
      const communityBlogObserver = new IntersectionObserver((entries, observer) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        loadCommunityBlog();
        observer.disconnect();
      }, { rootMargin: '500px 0px', threshold: 0 });
      communityBlogObserver.observe(communityBlogContainers[0]);
    }
  }

  // Generic horizontal carousels. Controls can be inside the carousel or in the
  // immediately preceding heading row.
  document.querySelectorAll('[data-scroll-carousel]').forEach((carousel) => {
    const track = carousel.querySelector('[data-carousel-track]');
    if (!track) return;
    const scope = carousel.parentElement || carousel;
    const findControl = (selector) => carousel.querySelector(selector) || scope.querySelector(selector);
    const prev = findControl('[data-carousel-prev]');
    const next = findControl('[data-carousel-next]');
    const move = (direction) => track.scrollBy({ left: direction * Math.max(track.clientWidth * .82, 280), behavior: reduceMotion() ? 'auto' : 'smooth' });
    prev?.addEventListener('click', () => move(-1));
    next?.addEventListener('click', () => move(1));
  });

  // Each avatar card has its own lightweight local image gallery.
  document.querySelectorAll('[data-gallery]').forEach((gallery) => {
    const slides = [...gallery.querySelectorAll('.project-gallery-slide')];
    const count = gallery.querySelector('[data-gallery-count]');
    let index = Math.max(0, slides.findIndex((slide) => slide.classList.contains('is-active')));
    const show = (nextIndex) => {
      index = (nextIndex + slides.length) % slides.length;
      slides.forEach((slide, i) => { const active = i === index; slide.classList.toggle('is-active', active); slide.setAttribute('aria-hidden', String(!active)); });
      if (count) count.textContent = `${index + 1} / ${slides.length}`;
    };
    gallery.querySelector('[data-gallery-prev]')?.addEventListener('click', () => show(index - 1));
    gallery.querySelector('[data-gallery-next]')?.addEventListener('click', () => show(index + 1));
    gallery.addEventListener('keydown', (event) => { if (event.key === 'ArrowLeft') { event.preventDefault(); show(index - 1); } if (event.key === 'ArrowRight') { event.preventDefault(); show(index + 1); } });
    show(index);
  });

  // The header puts Sammy's name in the middle, between the two groups of links, only when they fit
  // there in this language and at this text size (site-v18.css). The links keep their size in
  // both layouts, so they are measured as they are, and checked again whenever the header resizes.
  {
    const navHeader = document.querySelector('.site-header');
    const inner = navHeader?.querySelector('.header-inner');
    const groupStart = navHeader?.querySelector('.nav-group-start');
    const groupEnd = navHeader?.querySelector('.nav-group-end');
    const tools = navHeader?.querySelector('.header-tools');
    const brand = navHeader?.querySelector('.brand');
    const toggle = navHeader?.querySelector('.nav-toggle');
    if (inner && groupStart && groupEnd && tools && brand && toggle && 'ResizeObserver' in window) {
      // Narrower than this the name is hidden beside the avatar (site-v18.css), so it isn't centred.
      const wide = matchMedia('(min-width: 72.01rem)');
      let queued = false;
      const place = () => {
        queued = false;
        // Mobile uses the collapsed header; measuring the hidden desktop link groups forces
        // layout during startup for no benefit. Clear desktop state when crossing the breakpoint.
        if (!wide.matches) {
          navHeader.removeAttribute('data-nav-centered');
          navHeader.style.removeProperty('--header-tools-width');
          return;
        }
        const width = (element) => element.getBoundingClientRect().width;
        const badge = navHeader.querySelector('.live-badge:not([hidden])');
        const gap = parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.5;
        const toolsWidth = width(tools);
        const side = Math.max(width(groupStart), width(groupEnd) + toolsWidth + (badge ? width(badge) : 0) + gap);
        const fits = width(brand) + 2 * (side + gap) <= inner.clientWidth;
        const value = `${Math.ceil(toolsWidth)}px`;
        if (navHeader.style.getPropertyValue('--header-tools-width') !== value) navHeader.style.setProperty('--header-tools-width', value);
        if (navHeader.hasAttribute('data-nav-centered') !== fits) navHeader.toggleAttribute('data-nav-centered', fits);
      };
      const queue = () => { if (!queued) { queued = true; requestAnimationFrame(place); } };
      const observer = new ResizeObserver(queue);
      for (const element of [inner, groupStart, groupEnd, tools, brand]) observer.observe(element);
      wide.addEventListener('change', queue);
      queue();
    }
  }

  // Ko-fi and Discord buttons (site-chrome.ts). They show once the cookie choice is made, so they
  // never sit on the consent bar. There is no bar for a browser sending GPC or Do Not Track, or on
  // pages that run no analytics (such as the error/restricted shell), so there they show at once.
  // Each panel creates its frame on first open, so ko-fi.com and WidgetBot are only contacted then.
  const floaters = document.querySelector('[data-site-floaters]');
  if (floaters) {
    const asks = !!document.querySelector('script[src*="site-analytics"]');
    const choiceMade = () => !asks || /(?:^|;\s*)cc_cookie=/.test(document.cookie) || navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1';
    const reveal = () => floaters.setAttribute('data-ready', '');
    if (choiceMade()) reveal();
    else {
      for (const name of ['cc:onFirstConsent', 'cc:onConsent', 'cc:onChange']) window.addEventListener(name, reveal, { once: true });
      const poll = setInterval(() => { if (choiceMade()) { reveal(); clearInterval(poll); } }, 1000);
      setTimeout(() => clearInterval(poll), 120000);
    }
    const wirePanel = (panelId, openSelector) => {
      const panel = document.getElementById(panelId);
      const open = floaters.querySelector(openSelector);
      if (!panel || !open || typeof panel.showModal !== 'function') return;
      open.addEventListener('click', (event) => {
        event.preventDefault();
        const holder = panel.querySelector('[data-panel-frame]');
        if (!holder.firstElementChild) {
          const frame = document.createElement('iframe');
          frame.src = panel.dataset.panelSrc;
          frame.title = panel.querySelector('.site-panel-title')?.textContent.trim() || 'Panel';
          frame.setAttribute('loading', 'lazy');
          frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          // WidgetBot needs scripts, forms, storage and popups for the Discord sign-in; the
          // attribute is on the dialog so the policy is visible where the panel is defined.
          if (panel.dataset.panelSandbox) frame.setAttribute('sandbox', panel.dataset.panelSandbox);
          holder.append(frame);
        }
        panel.showModal();
      });
      panel.querySelector('[data-panel-close]')?.addEventListener('click', () => panel.close());
      panel.addEventListener('click', (event) => { if (event.target === panel) panel.close(); });
      panel.addEventListener('close', () => open.focus());
    };
    wirePanel('kofi-panel', '[data-kofi-open]');
    wirePanel('discord-panel', '[data-discord-open]');
  }

  applySemanticTitles();
})();

/*
  The birthday wall. Unless the console's "age-gate-off" flag is on (worker/src/site-settings.js,
  written into <html data-flags>), a visitor is asked for their date of birth once per browser session.
  The date never leaves the browser: only "18+ checked" is kept, in sessionStorage, which ends when
  the browser closes. It is a dialog over the page, so crawlers and link previews read the page as
  before. Automated browsers (navigator.webdriver: the site's own tests, Lighthouse) aren't asked.
  The privacy, terms and trust pages stay readable without it.
*/
(() => {
  const root = document.documentElement;
  const KEY = 'age-gate';
  if ((root.dataset.flags || '').split(' ').includes('age-gate-off') || navigator.webdriver) return;
  if (/^\/(privacy|terms|trust)(\/|$)/.test(location.pathname)) return;
  let state = null;
  try { state = sessionStorage.getItem(KEY); } catch { /* storage blocked: ask every page */ }
  if (state === 'ok') return;
  if (typeof HTMLDialogElement !== 'function') return;

  const dialog = document.createElement('dialog');
  dialog.className = 'age-gate';
  dialog.setAttribute('aria-labelledby', 'age-gate-title');
  const today = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const max = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  dialog.innerHTML = `<form method="dialog" class="age-gate-form">
    <p class="age-gate-mark" aria-hidden="true">18+</p>
    <h2 id="age-gate-title">This community is for adults</h2>
    <p>Enter your date of birth to continue. It stays in this browser and is forgotten when you close it.</p>
    <label class="age-gate-field"><span>Date of birth</span><input type="date" name="birthday" required min="1900-01-01" max="${max}" autocomplete="bday"></label>
    <p class="age-gate-error" role="alert" hidden></p>
    <div class="age-gate-actions"><button type="submit" class="age-gate-go">Continue</button><a class="age-gate-leave" href="https://www.google.com/" rel="noopener">Leave</a></div>
  </form>`;
  const form = dialog.querySelector('form');
  const input = dialog.querySelector('input');
  const error = dialog.querySelector('.age-gate-error');

  const refuse = () => {
    form.querySelector('.age-gate-field').hidden = true;
    form.querySelector('.age-gate-go').hidden = true;
    error.hidden = false;
    error.textContent = 'Sorry, this site is only for people 18 and over.';
  };
  const adult = (value) => {
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return null;
    const now = new Date();
    let age = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
    return age >= 18 && age < 125;
  };

  // Escape doesn't dismiss it.
  dialog.addEventListener('cancel', (event) => event.preventDefault());
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const result = adult(input.value);
    if (result === null) { error.hidden = false; error.textContent = 'Enter a full date of birth.'; input.focus(); return; }
    if (!result) {
      try { sessionStorage.setItem(KEY, 'no'); } catch { /* nothing to keep */ }
      refuse();
      return;
    }
    try { sessionStorage.setItem(KEY, 'ok'); } catch { /* asked again next page */ }
    dialog.close();
    dialog.remove();
    root.classList.remove('age-gate-open');
  });

  document.body.append(dialog);
  root.classList.add('age-gate-open');
  dialog.showModal();
  if (state === 'no') refuse();
})();

