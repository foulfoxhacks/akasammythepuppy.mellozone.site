/*
  Sammy creator-page interaction layer.
  Vanilla JS only: navigation, section transitions, lazy public presence data.
*/
(() => {
  const header = document.querySelector('.site-header');
  const nav = document.querySelector('.site-nav');
  const toggle = document.querySelector('.nav-toggle');
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const reduceMotion = motionQuery.matches;
  const sections = [...document.querySelectorAll('main .creator-scene[id], main .section[id]')];
  const hashNavLinks = [...document.querySelectorAll('.site-nav a[href^="#"]')];
  // Match the stylesheet breakpoints without forcing layout of the entire page.
  const navViewport = window.matchMedia(document.body.classList.contains('creator-home') ? '(max-width: 64rem)' : '(max-width: 58rem)');
  let mobileNav = Boolean(toggle && navViewport.matches);

  const installScrollStateObservers = () => {
    if (!('IntersectionObserver' in window)) return;

    const makeSentinel = (name, top) => {
      const sentinel = document.createElement('i');
      sentinel.dataset.scrollSentinel = name;
      sentinel.setAttribute('aria-hidden', 'true');
      Object.assign(sentinel.style, {
        position: 'absolute',
        insetInlineStart: '0',
        top: `${top}px`,
        width: '1px',
        height: '1px',
        pointerEvents: 'none',
        visibility: 'hidden'
      });
      document.body.prepend(sentinel);
      return sentinel;
    };

    const headerSentinel = makeSentinel('header', 24);
    const topSentinel = makeSentinel('top', 650);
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
  if (reduceMotion || !('IntersectionObserver' in window)) {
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
      discordStats.textContent = `${data.name || 'Mello Zone'}: ${online} online now, ${visible} members visible through the public widget.`;
    } catch {
      discordStats.textContent = 'Live community status is available through the official Mello Zone Discord.';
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

  const DISCORD_USER_ID = '1200276108474601534';
  const lanyardCard = document.querySelector('[data-lanyard-card]');
  const lanyardAvatar = document.querySelector('[data-lanyard-avatar]');
  const lanyardName = document.querySelector('[data-lanyard-name]');
  const lanyardStatus = document.querySelector('[data-lanyard-status]');
  const lanyardActivity = document.querySelector('[data-lanyard-activity]');
  const lanyardDevices = document.querySelector('[data-lanyard-devices]');
  let presenceTimer = null;
  let presenceLoaded = false;

  const titleCase = (value) => value ? value.charAt(0).toUpperCase() + value.slice(1) : 'Offline';

  const describeActivity = (presence) => {
    if (presence.spotify) return `Listening to ${presence.spotify.song} by ${presence.spotify.artist}`;
    const activity = (presence.activities || []).find((item) => item.type !== 4);
    if (!activity) return 'No shared activity right now.';
    const types = ['Playing', 'Streaming', 'Listening to', 'Watching', 'Custom', 'Competing in'];
    const label = types[activity.type] || 'Active in';
    const details = [activity.name, activity.details, activity.state].filter(Boolean).join(' · ');
    return `${label} ${details}`;
  };

  const describeDevices = (presence) => {
    const devices = [
      presence.active_on_discord_web ? 'web' : null,
      presence.active_on_discord_desktop ? 'desktop' : null,
      presence.active_on_discord_mobile ? 'mobile' : null,
      presence.active_on_discord_embedded ? 'embedded' : null,
      presence.active_on_discord_vr ? 'VR' : null
    ].filter(Boolean);
    if (!devices.length) return '';
    return `Active on Discord ${devices.join(', ')}.`;
  };

  const setPresenceFallback = () => {
    if (lanyardStatus) {
      lanyardStatus.textContent = 'Unavailable';
      lanyardStatus.className = 'status-pill offline';
    }
    if (lanyardActivity) lanyardActivity.textContent = 'Live Discord presence is temporarily unavailable.';
    if (lanyardDevices) lanyardDevices.textContent = '';
  };

  const updatePresence = async () => {
    if (!lanyardCard) return;
    presenceLoaded = true;
    try {
      const response = await fetch(`https://api.lanyard.rest/v1/users/${DISCORD_USER_ID}`);
      if (!response.ok) throw new Error('Lanyard user unavailable');
      const payload = await response.json();
      if (!payload.success) throw new Error('Lanyard returned an error');
      const presence = payload.data;
      const user = presence.discord_user || {};
      const avatar = user.avatar
        ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
        : '/assets/images/site-logo-96.webp';

      if (lanyardAvatar) lanyardAvatar.src = avatar;
      if (lanyardName) lanyardName.textContent = user.global_name || user.username || 'Sammy';
      if (lanyardStatus) {
        lanyardStatus.textContent = titleCase(presence.discord_status);
        lanyardStatus.className = `status-pill ${presence.discord_status || 'offline'}`;
      }
      if (lanyardActivity) lanyardActivity.textContent = describeActivity(presence);
      if (lanyardDevices) lanyardDevices.textContent = describeDevices(presence);
    } catch {
      setPresenceFallback();
    }
  };

  if (lanyardCard) {
    if (!('IntersectionObserver' in window)) {
      updatePresence();
      presenceTimer = window.setInterval(updatePresence, 60000);
    } else {
      const presenceObserver = new IntersectionObserver((entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (visible) {
          if (!presenceLoaded) updatePresence();
          if (!presenceTimer) presenceTimer = window.setInterval(updatePresence, 60000);
        } else if (presenceTimer) {
          window.clearInterval(presenceTimer);
          presenceTimer = null;
        }
      }, { rootMargin: '250px 0px', threshold: 0 });
      presenceObserver.observe(lanyardCard);
    }
  }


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
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).format(date);
  };
  const platformLabel = (platform) => ({ tiktok: 'TikTok', instagram: 'Instagram', bluesky: 'Bluesky', youtube: 'YouTube' }[platform] || platform || 'Post');
  const platformGlyph = (platform) => ({ tiktok: 'TT', instagram: 'IG', bluesky: 'BS', youtube: 'YT' }[platform] || 'POST');
  const platformUrl = (platform) => ({
    tiktok: 'https://www.tiktok.com/@akasammythepuppy',
    instagram: 'https://www.instagram.com/akasammythepuppy',
    bluesky: 'https://bsky.app/profile/akasammythepuppy.me',
    youtube: 'https://www.youtube.com/@akasammythepuppy/shorts'
  }[platform] || '/connect/');
  const platformIconUrl = (platform) => ({
    tiktok: '/assets/icons/tiktok.svg',
    instagram: '/assets/icons/instagram.svg',
    bluesky: '/assets/icons/bluesky.svg',
    youtube: '/assets/icons/youtube.svg'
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
    heading.textContent = options[random[0] % options.length];
  });

  const renderFeedCard = (item) => {
    const link = document.createElement('a');
    link.className = 'social-feed-card';
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = escapeText(item.title || item.text || `${platformLabel(item.platform)} post`);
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
    const title = document.createElement('h3'); title.className = 'feed-card-title'; title.textContent = escapeText(item.title || item.text || `${platformLabel(item.platform)} post`); body.appendChild(title);
    if (item.text && escapeText(item.text) !== escapeText(item.title)) { const text = document.createElement('p'); text.className = 'feed-card-text'; text.textContent = escapeText(item.text); body.appendChild(text); }
    const meta = document.createElement('div'); meta.className = 'feed-card-meta';
    const date = document.createElement('time'); date.dateTime = item.published || ''; date.textContent = formatFeedDate(item.published);
    const open = document.createElement('span'); open.className = 'feed-card-open'; open.textContent = 'Open ↗'; meta.append(date, open); body.appendChild(meta); link.append(media, body); applySemanticTitles(link); return link;
  };

  const renderSourceFallback = (platform) => {
    const item = { platform, url: platformUrl(platform), title: `${platformLabel(platform)} feed pending`, text: `Open my ${platformLabel(platform)} profile while this source is being connected.` };
    const card = renderFeedCard(item); card.classList.add('is-fallback'); return card;
  };

  const renderContainerFeed = (container, items) => {
    const limit = Math.max(1, Math.min(12, Number(container.dataset.feedLimit || 6)));
    if (container.dataset.feedMode === 'one-per-source') {
      const platforms = ['tiktok', 'instagram', 'bluesky'];
      const selected = platforms.map((platform) => items.find((item) => item.platform === platform));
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
        feedContainers.forEach((container) => renderContainerFeed(container, items));
        if (data.generatedAt) {
          const generated = new Date(data.generatedAt);
          if (!Number.isNaN(generated.getTime())) {
            const label = `Feed refreshed ${generated.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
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
        feedUpdatedLabels.forEach((element) => { element.textContent = 'A social source may be temporarily unavailable; official profile links remain active.'; });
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
    reading.textContent = item.readingTime || 'Read article';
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
            const label = `Blog cache refreshed ${generated.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
            communityBlogUpdated.forEach((element) => { element.textContent = label; });
          }
        }
        return data;
      })
      .catch((error) => {
        console.info('[mellozone-blog]', error.message);
        communityBlogUpdated.forEach((element) => { element.textContent = 'Showing the last packaged Mello Zone articles while the feed cache refreshes.'; });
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
    const move = (direction) => track.scrollBy({ left: direction * Math.max(track.clientWidth * .82, 280), behavior: reduceMotion ? 'auto' : 'smooth' });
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

  applySemanticTitles();
})();
