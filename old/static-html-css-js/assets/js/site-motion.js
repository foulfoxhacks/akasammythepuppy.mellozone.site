/*
  Sammy creator-page motion system.
  Native Web Animations + IntersectionObserver keep the experience expressive
  without a framework-sized startup cost or scroll-driven layout work.
*/
(() => {
  const root = document.documentElement;
  const loader = document.querySelector('[data-site-loader]');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animate = (target, keyframes, options) => target?.animate?.(keyframes, { fill: 'both', ...options });
  const after = (delay, callback) => window.setTimeout(callback, delay);

  const finishLoader = () => {
    root.classList.remove('loader-running');
    document.body.classList.remove('loader-lock');
    loader?.remove();
    try { window.sessionStorage.setItem('sammy-intro-seen', '1'); } catch {}
    startHeroMotion();
    window.dispatchEvent(new CustomEvent('sammy:intro-complete'));
  };

  const startHeroMotion = () => {
    const sequence = [
      ['.brand', [{ opacity: 0, transform: 'translateY(-18px)' }, { opacity: 1, transform: 'none' }], 0],
      ['.site-nav li', [{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], 60],
      ['.welcome-line', [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], 130],
      ['.hero-content h1 span', [{ opacity: 0, transform: 'translateY(105%) rotate(2deg)' }, { opacity: 1, transform: 'none' }], 190],
      ['.hero-lead, .creator-tagline, .hero-actions', [{ opacity: 0, transform: 'translateY(28px)' }, { opacity: 1, transform: 'none' }], 330],
      ['.instance-portal', [{ opacity: 0, transform: 'scale(.68) rotate(-24deg)' }, { opacity: 1, transform: 'none' }], 260]
    ];

    sequence.forEach(([selector, frames, baseDelay]) => {
      document.querySelectorAll(selector).forEach((element, index) => {
        animate(element, frames, {
          duration: selector.includes('portal') ? 1250 : 720,
          delay: baseDelay + index * 70,
          easing: 'cubic-bezier(.16,1,.3,1)'
        });
      });
    });
  };

  const runLoader = () => {
    root.classList.add('loader-running');
    document.body.classList.add('loader-lock');
    const tail = document.querySelector('.loader-tail');
    const tailBody = document.querySelector('.loader-tail-body');
    const brand = document.querySelector('[data-loader-brand] strong');
    const brandGroup = document.querySelector('[data-loader-brand]');
    const progress = document.querySelector('[data-loader-progress]');
    const bar = document.querySelector('[data-loader-bar]');

    animate(tail, [
      { opacity: 0, transform: 'rotate(-38deg) scale(.45)' },
      { opacity: 1, transform: 'none' }
    ], { duration: 650, easing: 'cubic-bezier(.16,1,.3,1)' });
    animate(tailBody, [
      { transform: 'scaleX(.15)', transformOrigin: 'right center' },
      { transform: 'scaleX(1)', transformOrigin: 'right center' }
    ], { duration: 800, delay: 120, easing: 'cubic-bezier(.16,1,.3,1)' });
    animate(brand, [
      { opacity: 0, letterSpacing: '.12em', transform: 'translateY(18px)' },
      { opacity: 1, letterSpacing: 'normal', transform: 'none' }
    ], { duration: 650, delay: 350, easing: 'cubic-bezier(.16,1,.3,1)' });

    after(1320, () => animate(tail, [
      { transform: 'none' },
      { transform: 'translateX(10%) rotate(18deg)' }
    ], { duration: 550, easing: 'ease-in-out' }));
    after(1830, () => animate(brandGroup, [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(-20px)' }
    ], { duration: 250, easing: 'ease-in' }));
    after(2050, () => animate(progress, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 }));
    after(2150, () => animate(bar, [
      { transform: 'scaleX(0)', transformOrigin: 'left center' },
      { transform: 'scaleX(1)', transformOrigin: 'left center' }
    ], { duration: 900, easing: 'ease-in-out' }));
    after(3120, () => {
      const drop = animate(loader, [
        { transform: 'translateY(0)' },
        { transform: 'translateY(-105%)' }
      ], { duration: 680, easing: 'cubic-bezier(.76,0,.24,1)' });
      drop?.finished.then(finishLoader, finishLoader);
    });
  };

  const addGoldTrail = () => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    let lastPixelAt = 0;
    window.addEventListener('pointermove', (event) => {
      const now = performance.now();
      if (now - lastPixelAt < 46) return;
      lastPixelAt = now;
      const pixel = document.createElement('i');
      pixel.className = 'trail-pixel';
      pixel.style.left = `${event.clientX}px`;
      pixel.style.top = `${event.clientY}px`;
      document.body.append(pixel);
      const rotation = Math.round(Math.random() * 100 - 50);
      const x = Math.round(Math.random() * 24 - 12);
      const y = Math.round(Math.random() * 16 + 12);
      const motion = animate(pixel, [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(0)` }
      ], { duration: 620, easing: 'ease-out' });
      motion?.finished.then(() => pixel.remove(), () => pixel.remove());
    }, { passive: true });
  };

  const installRevealMotion = () => {
    if (!('IntersectionObserver' in window)) return;
    const selectors = [
      '.scene-copy h2',
      '.scene-copy > *:not(h2)',
      '.feed-heading > *',
      '.links-content > *',
      '.social-feed-card',
      '.inner-page main h1',
      '.inner-page main h2',
      '.inner-page .photo-card',
      '.inner-page .portfolio-card',
      '.inner-page .featured-dev-card',
      '.inner-page .dev-project-card',
      '.inner-page .music-card',
      '.inner-page .community-blog-card',
      '.inner-page main article',
      '.inner-page main details'
    ];
    const targets = [...document.querySelectorAll(selectors.join(','))];
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        const index = Number(entry.target.dataset.motionOrder || 0);
        animate(entry.target, [
          { opacity: 0, transform: 'translateY(34px) rotate(.7deg)', clipPath: 'inset(0 0 14% 0)' },
          { opacity: 1, transform: 'none', clipPath: 'inset(0 0 0 0)' }
        ], {
          duration: 760,
          delay: Math.min(index * 45, 270),
          easing: 'cubic-bezier(.16,1,.3,1)'
        });
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: .06 });
    targets.forEach((target, index) => {
      target.dataset.motionOrder = String(index % 7);
      observer.observe(target);
    });

    const feed = document.querySelector('[data-social-feed]');
    if (feed) {
      new MutationObserver((records) => records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (node.nodeType === 1 && node.matches?.('.social-feed-card')) observer.observe(node);
        });
      })).observe(feed, { childList: true });
    }
  };

  if (reduced) {
    loader?.remove();
    return;
  }

  root.classList.add('motion-engine');
  let introSeen = false;
  try { introSeen = window.sessionStorage.getItem('sammy-intro-seen') === '1'; } catch {}
  const forceIntro = new URLSearchParams(window.location.search).get('intro') === '1';
  if (loader && (!introSeen || forceIntro)) runLoader();
  else {
    loader?.remove();
    startHeroMotion();
  }
  installRevealMotion();
  addGoldTrail();
})();
