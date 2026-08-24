/*
  Sammy creator-page interaction layer.
  Vanilla JS only: navigation, section reveal, Lanyard presence, and public Discord status.
*/
(() => {
  const header = document.querySelector('.site-header');
  const nav = document.querySelector('.site-nav');
  const toggle = document.querySelector('.nav-toggle');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sections = [...document.querySelectorAll('main .section[id]')];
  const hashNavLinks = [...document.querySelectorAll('.site-nav a[href^="#"]')];

  const setHeaderState = () => {
    if (header) header.classList.toggle('scrolled', window.scrollY > 24);
  };

  const closeNav = () => {
    if (!nav || !toggle) return;
    nav.classList.remove('open');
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
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', String(open));
      document.body.classList.toggle('nav-open', open);
    });

    nav.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeNav();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeNav();
    });

    document.addEventListener('click', (event) => {
      if (!nav.classList.contains('open')) return;
      if (nav.contains(event.target) || toggle.contains(event.target)) return;
      closeNav();
    });
  }

  setHeaderState();
  window.addEventListener('scroll', setHeaderState, { passive: true });

  const year = document.querySelector('[data-current-year]');
  if (year) year.textContent = new Date().getFullYear();

  const revealItems = [...document.querySelectorAll('.reveal')];
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach((item) => item.classList.add('is-visible'));
    sections.forEach((section, index) => section.classList.toggle('is-active', index === 0));
    if (sections[0]) setCurrentHashNav(sections[0].id);
  } else {
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });
    revealItems.forEach((item) => revealObserver.observe(item));

    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        entry.target.classList.toggle('is-active', entry.isIntersecting);
        if (entry.isIntersecting) setCurrentHashNav(entry.target.id);
      });
    }, { rootMargin: '-35% 0px -35% 0px', threshold: 0 });
    sections.forEach((section) => sectionObserver.observe(section));
  }

  /* Public Mello Zone server status. */
  const discordStats = document.querySelector('[data-discord-stats]');
  if (discordStats) {
    fetch('https://discord.com/api/guilds/1483048984745345099/widget.json')
      .then((response) => {
        if (!response.ok) throw new Error('Discord widget request failed');
        return response.json();
      })
      .then((data) => {
        const online = Number(data.presence_count || 0);
        const visible = Array.isArray(data.members) ? data.members.length : 0;
        discordStats.textContent = `${data.name || 'Mello Zone'}: ${online} online now, ${visible} members visible through the public widget.`;
      })
      .catch(() => {
        discordStats.textContent = 'Live community status is available through the Mello Zone Discord widget.';
      });
  }

  /* Public Sammy Discord presence through Lanyard. */
  const DISCORD_USER_ID = '1200276108474601534';
  const lanyardCard = document.querySelector('[data-lanyard-card]');
  const lanyardAvatar = document.querySelector('[data-lanyard-avatar]');
  const lanyardName = document.querySelector('[data-lanyard-name]');
  const lanyardStatus = document.querySelector('[data-lanyard-status]');
  const lanyardActivity = document.querySelector('[data-lanyard-activity]');
  const lanyardDevices = document.querySelector('[data-lanyard-devices]');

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
    if (!devices.length) return 'No active Discord platform is being shared right now.';
    return `Active on Discord ${devices.join(', ')}.`;
  };

  const setPresenceFallback = () => {
    if (lanyardStatus) {
      lanyardStatus.textContent = 'Unavailable';
      lanyardStatus.className = 'status-pill offline';
    }
    if (lanyardActivity) lanyardActivity.textContent = 'Live Discord presence is temporarily unavailable.';
    if (lanyardDevices) lanyardDevices.textContent = 'Creator and community links are still available below.';
  };

  const updatePresence = async () => {
    if (!lanyardCard) return;
    try {
      const response = await fetch(`https://api.lanyard.rest/v1/users/${DISCORD_USER_ID}`);
      if (!response.ok) throw new Error('Lanyard user unavailable');
      const payload = await response.json();
      if (!payload.success) throw new Error('Lanyard returned an error');
      const presence = payload.data;
      const user = presence.discord_user || {};
      const avatar = user.avatar
        ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=256`
        : 'assets/images/favicon.png';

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
    updatePresence();
    window.setInterval(updatePresence, 30000);
  }
})();
