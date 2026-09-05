(() => {
    const META_PIXEL_ID = '1366628518782776';
    const META_CAPI_ENDPOINT = '/api/meta/events';
    const pageTitle = document.title;
    const isLocalPreview = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
    const pendingBrowserEvents = [];
    const getPageCategory = () => document.body?.dataset?.metaCategory || document.body?.className || 'creator-site';

    const isTrackingOptOut = () =>
      navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === '1' ||
      window.doNotTrack === '1';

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
      if (isTrackingOptOut() || isLocalPreview) return Promise.resolve();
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
      if (isTrackingOptOut()) return null;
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

    const loadBrowserAnalytics = () => {
      if (isTrackingOptOut() || isLocalPreview) return;

      if (!window.clarity && !document.querySelector('script[data-sammy-clarity]')) {
        window.clarity = function(){ (window.clarity.q = window.clarity.q || []).push(arguments); };
        const clarity = document.createElement('script');
        clarity.async = true;
        clarity.dataset.sammyClarity = 'true';
        clarity.src = 'https://www.clarity.ms/tag/y7m4r2kc59';
        document.head.appendChild(clarity);
      }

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

    // CAPI records the real page view without making third-party JavaScript part
    // of the critical rendering path. The browser copies load on first engagement
    // and reuse the same event IDs so Meta can deduplicate both channels.
    window.addEventListener('load', () => runWhenIdle(() => {
      trackMeta('PageView', { page_title: pageTitle });
      trackMeta('ViewContent', {
        content_name: pageTitle,
        content_category: getPageCategory(),
        content_type: 'website'
      });
    }), { once: true });

    ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
      window.addEventListener(eventName, loadBrowserAnalytics, { once: true, passive: true });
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
