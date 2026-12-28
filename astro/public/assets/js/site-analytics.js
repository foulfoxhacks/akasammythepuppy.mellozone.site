(() => {
    const META_PIXEL_ID = '1366628518782776';
    const META_CAPI_ENDPOINT = '/api/meta/events';
    const vitalsOnly = document.currentScript?.dataset.vitalsOnly === 'true';
    const WEB_VITALS_LIBRARY = '/assets/vendor/web-vitals/6.2.3/web-vitals.js';
    const GA_MEASUREMENT_ID = 'G-MGJELF5Z4R';
    const METRICOOL_PIXEL_URL = 'https://tracker.metricool.com/c3po.jpg?hash=d3632bf973602757368f50d6bce70b94';
    // Built by tools/build-sentry-browser.mjs; the DSN is the Worker's (wrangler.jsonc).
    const SENTRY_LIBRARY = '/assets/vendor/sentry/11.10.0/sentry.min.js';
    const SENTRY_DSN = 'https://8190afe61b40972b2b266656e6b9eb20@o4510801594679296.ingest.us.sentry.io/4510801596514304';
    const pageTitle = document.title;
    const isLocalPreview = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
    const pendingBrowserEvents = [];
    const getPageCategory = () => document.body?.dataset?.metaCategory || document.body?.className || 'creator-site';

    // Consent. Nothing optional loads until the visitor agrees in the cookie bar (vendor/cookieconsent,
    // loaded only when it has something to ask or the visitor opens Cookie choices). The choice lives
    // in the first-party cc_cookie, which the Worker also reads before forwarding events to Meta.
    // Raising CONSENT_REVISION asks everyone again, for when what the site loads changes.
    const CONSENT_COOKIE = 'cc_cookie';
    // 4: Metricool's website-visit pixel joined Analytics, November 2026, so earlier answers are asked again.
    const CONSENT_REVISION = 4;
    const CONSENT_LIBRARY = '/assets/vendor/cookieconsent/3.1.0/cookieconsent.umd.js';
    const CONSENT_STYLES = '/assets/vendor/cookieconsent/3.1.0/cookieconsent.css';

    const isTrackingOptOut = () =>
      navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === '1' ||
      window.doNotTrack === '1';

    // The consent text follows the page's language from the table tools/i18n.mjs puts on translated
    // pages, like site-v18.js; an English page has no table.
    let clientStrings = null;
    const say = (english) => {
      if (!clientStrings) {
        try { clientStrings = JSON.parse(document.getElementById('client-strings')?.textContent || '{}'); } catch { clientStrings = {}; }
      }
      return clientStrings[english] || english;
    };

    const readConsent = () => {
      try {
        const entry = document.cookie.split('; ').find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
        if (!entry) return null;
        const value = JSON.parse(decodeURIComponent(entry.slice(CONSENT_COOKIE.length + 1)));
        if (value.revision !== CONSENT_REVISION) return null;
        if (value.expirationTime && value.expirationTime < Date.now()) return null;
        return value;
      } catch {
        return null;
      }
    };

    let granted = new Set(readConsent()?.categories || []);
    const allowed = (category) => granted.has(category) && !isTrackingOptOut() && !isLocalPreview && (!vitalsOnly || category === 'analytics');
    const loaded = new Set();

    const runWhenIdle = (callback) => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(callback, { timeout: 3000 });
      } else {
        window.setTimeout(callback, 1500);
      }
    };

    const eventId = () => {
      if (window.crypto?.randomUUID) return window.crypto.randomUUID();
      return `sammy-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    };

    const sendServerEvent = (eventName, id, customData = {}, extra = {}) => {
      if (!allowed('marketing')) return Promise.resolve();
      const payload = {
        event_name: eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: id,
        event_source_url: window.location.href,
        custom_data: customData,
        ...extra
      };
      return fetch(META_CAPI_ENDPOINT, {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(() => {});
    };

    const trackMeta = (eventName, customData = {}, extra = {}) => {
      if (!allowed('marketing')) return null;
      const id = eventId();
      if (window.fbq) window.fbq('track', eventName, customData, { eventID: id });
      else pendingBrowserEvents.push({ eventName, customData, id });
      sendServerEvent(eventName, id, customData, extra);
      return id;
    };

    // Public hooks for real future actions. They are not auto-fired when the site
    // does not actually contain the corresponding user action.
    window.sammyConversions = {
      track: trackMeta,
      contact: (data = {}) => trackMeta('Contact', data),
      lead: (data = {}) => trackMeta('Lead', data),
      subscribe: (data = {}) => trackMeta('Subscribe', data),
      search: (searchString, data = {}) => trackMeta('Search', { ...data, search_string: String(searchString || '').slice(0, 200) }),
      leadSubmitted: (data = {}, extra = {}) => trackMeta('LeadSubmitted', data, extra)
    };

    // Google Consent Mode: every Google tag starts denied and follows the visitor's categories.
    const googleConsent = () => ({
      analytics_storage: granted.has('analytics') ? 'granted' : 'denied',
      ad_storage: !vitalsOnly && granted.has('marketing') ? 'granted' : 'denied',
      ad_user_data: !vitalsOnly && granted.has('marketing') ? 'granted' : 'denied',
      ad_personalization: !vitalsOnly && granted.has('marketing') ? 'granted' : 'denied'
    });

    let vitalsStarted = false;
    const startWebVitals = () => {
      if (vitalsStarted || !allowed('analytics')) return;
      vitalsStarted = true;
      import(WEB_VITALS_LIBRARY).then(({ onCLS, onINP, onLCP }) => {
        if (!allowed('analytics')) return;
        const report = ({ name, value, delta, id, rating }) => {
          if (!allowed('analytics') || !Number.isFinite(value) || !Number.isFinite(delta)) return;
          // GA4 receives final values (CLS is unitless, INP/LCP milliseconds), not raw
          // interaction targets, attribution, query parameters, or persistent custom IDs.
          loadAnalytics();
          window.gtag?.('event', name, {
            value: Math.round(name === 'CLS' ? value * 1000 : value),
            metric_value: value, metric_delta: delta, metric_id: id, metric_rating: rating,
            page_location: location.origin + location.pathname, non_interaction: true
          });
        };
        onCLS(report);
        onINP(report);
        onLCP(report);
      }).catch(() => { vitalsStarted = false; });
    };

    const loadAnalytics = () => {
      if (!allowed('analytics') || loaded.has('analytics')) return;
      loaded.add('analytics');

      // Pixel-only Metricool tracking counts visits and geographic data. It runs only after Analytics consent.
      if (!vitalsOnly) {
        const metricoolPixel = new Image(1, 1);
        metricoolPixel.src = METRICOOL_PIXEL_URL;
      }

      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
      window.gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      window.gtag('consent', 'update', googleConsent());
      window.gtag('js', new Date());
      window.gtag('config', GA_MEASUREMENT_ID, vitalsOnly ? { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false } : {});
      const google = document.createElement('script');
      google.async = true;
      google.dataset.sammyGoogle = 'true';
      google.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
      document.head.appendChild(google);
      startWebVitals();
      if (vitalsOnly) return;

      if (!window.clarity && !document.querySelector('script[data-sammy-clarity]')) {
        window.clarity = function(){ (window.clarity.q = window.clarity.q || []).push(arguments); };
        const clarity = document.createElement('script');
        clarity.async = true;
        clarity.dataset.sammyClarity = 'true';
        clarity.src = 'https://www.clarity.ms/tag/y7m4r2kc59';
        document.head.appendChild(clarity);
      }
      window.clarity('consentv2', { analytics_Storage: 'granted', ad_Storage: granted.has('marketing') ? 'granted' : 'denied' });

      // Sentry reports errors in this site's own scripts and times one page load in ten. Like the
      // Worker's reports, these leave out cookies, headers and the query string, and never fill in
      // who the visitor is (/privacy/, Analytics and measurement).
      if (!document.querySelector('script[data-sammy-sentry]')) {
        const sentry = document.createElement('script');
        sentry.async = true;
        sentry.dataset.sammySentry = 'true';
        sentry.src = SENTRY_LIBRARY;
        sentry.addEventListener('load', () => window.Sentry?.init({
          dsn: SENTRY_DSN,
          environment: 'production',
          allowUrls: [/^https:\/\/akasammythepuppy\.me\//],
          integrations: [window.Sentry.browserTracingIntegration()],
          tracesSampleRate: 0.1,
          tracePropagationTargets: [/^\//, /^https:\/\/akasammythepuppy\.me\//],
          dataCollection: {
            userInfo: false,
            cookies: false,
            httpHeaders: { request: false, response: false },
            httpBodies: [],
            urlQueryParams: false
          }
        }));
        document.head.appendChild(sentry);
      }
    };

    const loadMeta = () => {
      if (!allowed('marketing') || loaded.has('marketing')) return;
      loaded.add('marketing');
      if (!window.fbq) {
        const fbq = function(){ fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments); };
        window.fbq = fbq;
        if (!window._fbq) window._fbq = fbq;
        fbq.push = fbq;
        fbq.loaded = true;
        fbq.version = '2.0';
        fbq.queue = [];
        const meta = document.createElement('script');
        meta.async = true;
        meta.dataset.sammyMeta = 'true';
        meta.src = 'https://connect.facebook.net/en_US/fbevents.js';
        document.head.appendChild(meta);
        fbq('init', META_PIXEL_ID);
        pendingBrowserEvents.splice(0).forEach(({ eventName, customData, id }) => {
          fbq('track', eventName, customData, { eventID: id });
        });
      }
    };

    // Google AdSense fills the ad spaces the admin panel has set up (worker/src/site-settings.js),
    // which only blog and changelog pages have. Like Meta it is marketing: until marketing is
    // allowed nothing loads from Google and the spaces stay hidden, so they never leave a gap.
    const loadAds = () => {
      if (!allowed('marketing') || loaded.has('ads')) return;
      const slots = [...document.querySelectorAll('[data-ad-box] ins.adsbygoogle')];
      const client = slots[0]?.dataset.adClient ?? '';
      if (!slots.length || !/^ca-pub-\d{16}$/.test(client)) return;
      loaded.add('ads');
      const loader = document.createElement('script');
      loader.async = true;
      loader.crossOrigin = 'anonymous';
      loader.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
      document.head.appendChild(loader);
      window.adsbygoogle = window.adsbygoogle || [];
      for (const slot of slots) {
        slot.closest('[data-ad-box]').hidden = false;
        window.adsbygoogle.push({});
      }
    };

    const loadBrowserAnalytics = () => {
      loadAnalytics();
      loadMeta();
    };

    // CAPI records the real page view without making third-party JavaScript part
    // of the critical rendering path. The browser copies load on first engagement
    // and reuse the same event IDs so Meta can deduplicate both channels.
    let pageEventsSent = false;
    const sendPageEvents = () => {
      if (pageEventsSent || !allowed('marketing')) return;
      pageEventsSent = true;
      trackMeta('PageView', { page_title: pageTitle });
      trackMeta('ViewContent', {
        content_name: pageTitle,
        content_category: getPageCategory(),
        content_type: 'website'
      });
    };

    const pageLoaded = new Promise((resolve) => {
      if (document.readyState === 'complete') resolve();
      else window.addEventListener('load', resolve, { once: true });
    });
    pageLoaded.then(() => runWhenIdle(sendPageEvents));
    pageLoaded.then(() => runWhenIdle(loadAds));
    // With a previous affirmative choice, observe buffered metrics on first load even for readers
    // who never click. The Google tag itself still starts after load/idle or the first interaction.
    startWebVitals();
    pageLoaded.then(() => runWhenIdle(loadAnalytics));

    ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
      window.addEventListener(eventName, loadBrowserAnalytics, { once: true, passive: true });
    });

    // A choice made in the bar or in Cookie choices applies at once. Taking back a category whose
    // scripts already run reloads the page, so they stop; the library has already removed their
    // cookies.
    const applyConsent = (categories, { revoked = false } = {}) => {
      granted = new Set(categories);
      window.gtag?.('consent', 'update', googleConsent());
      if (revoked) {
        window.location.reload();
        return;
      }
      loadBrowserAnalytics();
      sendPageEvents();
      loadAds();
    };

    const consentConfig = () => {
      const privacy = document.querySelector('.footer-policy a[href$="/privacy/"]')?.getAttribute('href') || '/privacy/';
      return {
        revision: CONSENT_REVISION,
        mode: 'opt-in',
        autoShow: true,
        hideFromBots: false,
        disablePageInteraction: false,
        cookie: { name: CONSENT_COOKIE, expiresAfterDays: 182, sameSite: 'Lax' },
        guiOptions: {
          consentModal: { layout: 'bar', position: 'bottom', equalWeightButtons: true, flipButtons: false },
          preferencesModal: { layout: 'box', equalWeightButtons: true, flipButtons: false }
        },
        categories: {
          necessary: { enabled: true, readOnly: true },
          analytics: { autoClear: { cookies: [{ name: /^_ga/ }, { name: '_clck' }, { name: '_clsk' }] } },
          marketing: { autoClear: { cookies: [{ name: '_fbp' }, { name: '_fbc' }] } }
        },
        onConsent: ({ cookie }) => applyConsent(cookie.categories),
        onChange: ({ cookie, changedCategories }) => applyConsent(cookie.categories, {
          revoked: changedCategories.some((category) => loaded.has(category) && !cookie.categories.includes(category))
        }),
        onModalReady: ({ modal }) => {
          modal.closest('#cc-main')?.setAttribute('data-nosnippet', '');
          if (!modal.classList.contains('cm')) return;
          // The bottom bar is non-blocking, unlike the preferences dialog. The vendor marks
          // both as modal and traps Tab inside the bar, even with disablePageInteraction off.
          // Keep the browser's native Tab navigation, while leaving preferences modal behavior intact.
          modal.setAttribute('aria-modal', 'false');
          document.addEventListener('keydown', (event) => {
            if (event.key === 'Tab' && modal.contains(event.target) && modal.getAttribute('aria-hidden') !== 'true') {
              event.stopPropagation();
            }
          }, true);
        },
        language: {
          default: 'page',
          translations: {
            page: {
              consentModal: {
                title: say('Cookies on this site'),
                description: `${say('This site works without cookies. If you agree, Microsoft Clarity and Google Analytics measure how pages are used, Metricool counts website visits and country data, Meta Pixel measures visits that come from Facebook and Instagram, and Google AdSense shows ads on blog and changelog pages. None of them load until you choose.')} <a href="${privacy}">${say('Privacy policy')}</a>`,
                acceptAllBtn: say('Accept all'),
                acceptNecessaryBtn: say('Reject all'),
                showPreferencesBtn: say('Choose')
              },
              preferencesModal: {
                title: say('Cookie choices'),
                acceptAllBtn: say('Accept all'),
                acceptNecessaryBtn: say('Reject all'),
                savePreferencesBtn: say('Save choices'),
                closeIconLabel: say('Close'),
                sections: [
                  { description: say('Pick what may load. You can change this at any time with Cookie choices at the bottom of every page.') },
                  {
                    title: say('Necessary'),
                    description: say('Remembers this choice in a cookie on this site for six months, and keeps your display and language settings in your browser if you change them. Cloudflare handles each request to deliver and protect the site.'),
                    linkedCategory: 'necessary'
                  },
                  {
                    title: say('Analytics'),
                    description: say('Microsoft Clarity records how pages are used, such as clicks and scrolling. Google Analytics counts visits and the pages viewed. Metricool counts website visits and country data through a tracking pixel that does not set cookies. Sentry reports errors in the site’s scripts and sets none.') + ' ' + say("Google Analytics also measures Core Web Vitals: loading, responsiveness and layout stability."),
                    linkedCategory: 'analytics'
                  },
                  {
                    title: say('Marketing'),
                    description: say("Meta Pixel and the Meta Conversions API record page views so Sammy can measure visits from Meta's apps, using Meta's cookies (_fbp and _fbc). Google AdSense shows ads on blog and changelog pages and may set Google's advertising cookies."),
                    linkedCategory: 'marketing'
                  },
                  { description: say("If your browser sends Global Privacy Control or Do Not Track, everything optional stays off and this banner isn't shown.") }
                ]
              }
            }
          }
        }
      };
    };

    let consentLibrary = null;
    let consentStarted = null;
    const loadConsentLibrary = () => {
      consentLibrary ||= new Promise((resolve, reject) => {
        const styles = document.createElement('link');
        styles.rel = 'stylesheet';
        styles.href = CONSENT_STYLES;
        document.head.appendChild(styles);
        const script = document.createElement('script');
        script.src = CONSENT_LIBRARY;
        script.onload = () => resolve(window.CookieConsent);
        script.onerror = reject;
        document.head.appendChild(script);
      });
      return consentLibrary;
    };
    const startConsent = () => {
      consentStarted ||= loadConsentLibrary().then((library) => library.run(consentConfig()).then(() => library));
      return consentStarted;
    };

    // First visit: ask, once the page has loaded, unless the browser already says no with Global
    // Privacy Control or Do Not Track; then nothing optional loads and there is nothing to ask.
    if (!readConsent() && !isTrackingOptOut()) pageLoaded.then(() => startConsent().catch(() => {}));

    document.addEventListener('click', (event) => {
      if (!event.target.closest?.('[data-cookie-choices]')) return;
      startConsent().then((library) => library.showPreferences()).catch(() => {});
    });

    document.addEventListener('click', (event) => {
      const link = event.target.closest?.('a[href^="mailto:"]');
      if (!link) return;
      window.sammyConversions?.contact({
        content_name: 'Direct email contact',
        content_category: 'contact'
      });
    }, { passive: true });
  })();

