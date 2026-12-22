// Mounts the home page scene into [data-scene]. The static drawing in the HTML is the scene until
// WebGL is ready and has drawn its first frame, and stays the scene when WebGL is missing, the
// visitor asked to save data, or the GPU loses the context. Three.js and GSAP load only when the
// scene is near the viewport and the browser is idle, so they never hold up the page.

import type { Quality, Stage } from './stage';
import { motionReduced } from '../../lib/display';

const DESKTOP = '(min-width: 62.0625rem)';

function webglAvailable() {
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2'));
  } catch {
    return false;
  }
}

function pickQuality(): Quality {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (!coarse && cores >= 8 && memory >= 8) return 'high';
  if (coarse && (cores <= 4 || memory <= 4)) return 'low';
  return 'mid';
}

const idle = (callback: () => void) =>
  'requestIdleCallback' in window ? window.requestIdleCallback(callback, { timeout: 1500 }) : setTimeout(callback, 200);

export function setupScene() {
  const host = document.querySelector<HTMLElement>('[data-scene]');
  if (!host) return;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!webglAvailable() || saveData) {
    host.dataset.state = 'static';
    return;
  }

  const rows = [...document.querySelectorAll<HTMLElement>('[data-part]')];
  const labels = [...host.querySelectorAll<HTMLElement>('[data-callout]')];
  const leaders = [...host.querySelectorAll<SVGLineElement>('[data-leader]')];
  const ends = [...host.querySelectorAll<SVGCircleElement>('[data-leader-end]')];
  const hero = host.closest<HTMLElement>('[data-hero]') ?? host;

  let stage: Stage | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let visible = false;
  const cleanups: Array<() => void> = [];

  const markPointed = (index: number | null) => {
    rows.forEach((row) => row.classList.toggle('is-pointed', Number(row.dataset.part) === index));
    labels.forEach((label) => label.classList.toggle('is-pointed', Number(label.dataset.callout) === index));
  };

  // Callouts: each part number sits in a margin column on its plate's side, at the plate's
  // height; labels on one side are pushed apart so they never overlap. The leader runs from the
  // plate to the label's inner end.
  const placeCallouts = (points: Array<{ x: number; y: number }>, explode: number) => {
    host.style.setProperty('--explode', explode.toFixed(3));
    const width = host.clientWidth;
    const height = host.clientHeight;
    const margin = width * (width < 520 ? 0.03 : 0.04);
    const sides: Record<'left' | 'right', Array<{ index: number; y: number }>> = { left: [], right: [] };
    points.forEach((point, index) => sides[point.x < width / 2 ? 'left' : 'right'].push({ index, y: point.y }));
    for (const [side, items] of Object.entries(sides) as Array<['left' | 'right', Array<{ index: number; y: number }>]>) {
      items.sort((a, b) => a.y - b.y);
      const gap = (labels[0]?.offsetHeight ?? 16) + 8;
      // Push down, then back up from the bottom edge.
      let floor = gap;
      for (const item of items) {
        item.y = Math.max(item.y, floor);
        floor = item.y + gap;
      }
      let ceiling = height - 12;
      for (const item of [...items].reverse()) {
        item.y = Math.min(item.y, ceiling);
        ceiling = item.y - gap;
      }
      for (const { index, y } of items) {
        const label = labels[index];
        const leader = leaders[index];
        if (!label || !leader) continue;
        const left = side === 'left';
        const x = left ? margin : width - margin;
        const end = left ? x + label.offsetWidth : x - label.offsetWidth;
        label.style.transform = `translate(${left ? x : end}px, ${y - label.offsetHeight - 3}px)`;
        leader.setAttribute('x1', points[index].x.toFixed(1));
        leader.setAttribute('y1', points[index].y.toFixed(1));
        leader.setAttribute('x2', end.toFixed(1));
        leader.setAttribute('y2', y.toFixed(1));
        ends[index]?.setAttribute('cx', points[index].x.toFixed(1));
        ends[index]?.setAttribute('cy', points[index].y.toFixed(1));
      }
    }
  };

  const fallBack = () => {
    host.dataset.state = 'static';
    cleanups.splice(0).forEach((cleanup) => cleanup());
    stage?.dispose();
    stage = null;
    canvas?.remove();
    canvas = null;
  };

  async function start() {
    if (stage) return;
    const [{ createStage }, { gsap }, { ScrollTrigger }] = await Promise.all([import('./stage'), import('gsap'), import('gsap/ScrollTrigger')]);
    gsap.registerPlugin(ScrollTrigger);
    canvas = document.createElement('canvas');
    canvas.className = 'scene-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.prepend(canvas);
    try {
      stage = createStage({
        canvas,
        host,
        quality: pickQuality(),
        reducedMotion: motionReduced(),
        onPointPlate: markPointed,
        onSelectPlate: (index) => {
          const link = rows.find((row) => Number(row.dataset.part) === index)?.querySelector<HTMLAnchorElement>('a[href]');
          if (link) window.location.assign(link.href);
        },
        onFrame: placeCallouts,
        onFirstFrame: () => (host.dataset.state = 'live'),
        onContextLost: fallBack
      });
    } catch {
      fallBack();
      return;
    }
    const live = stage;
    live.setActive(visible && document.visibilityState === 'visible');
    (window as Window & { __ffhScene?: Stage }).__ffhScene = live;

    // The table takes the page's colours, so the scene follows the light and contrast themes.
    const matchTheme = () => {
      const style = getComputedStyle(document.documentElement);
      live.setTheme(style.getPropertyValue('--bg').trim() || '#0a0b0d', style.getPropertyValue('--ink').trim() || '#e8e4dc');
    };
    matchTheme();
    const scheme = matchMedia('(prefers-color-scheme: light)');
    scheme.addEventListener('change', matchTheme);
    document.addEventListener('ffh:display', matchTheme);
    cleanups.push(() => {
      scheme.removeEventListener('change', matchTheme);
      document.removeEventListener('ffh:display', matchTheme);
    });

    // Rows of the bill of materials lift their plate.
    for (const row of rows) {
      const index = Number(row.dataset.part);
      const on = () => {
        live.setHighlight(index);
        markPointed(index);
      };
      const off = () => {
        live.setHighlight(null);
        markPointed(null);
      };
      row.addEventListener('pointerenter', on);
      row.addEventListener('pointerleave', off);
      row.addEventListener('focusin', on);
      row.addEventListener('focusout', off);
      cleanups.push(() => {
        row.removeEventListener('pointerenter', on);
        row.removeEventListener('pointerleave', off);
        row.removeEventListener('focusin', on);
        row.removeEventListener('focusout', off);
      });
    }

    // Scrolling through the opening section takes the assembly apart. Under reduced motion it
    // holds a fixed, half-exploded pose so the callouts still read.
    const media = gsap.matchMedia();
    const scrub = () => {
      if (motionReduced()) {
        live.setExplode(0.6);
        return;
      }
      const desktop = matchMedia(DESKTOP).matches;
      const proxy = { value: 0 };
      gsap.to(proxy, {
        value: 1,
        ease: 'none',
        onUpdate: () => live.setExplode(proxy.value),
        scrollTrigger: desktop
          ? { trigger: hero, start: 'top top', end: 'bottom bottom', scrub: 0.6 }
          : { trigger: host, start: 'top 55%', end: 'bottom top', scrub: 0.6 }
      });
    };
    media.add({ desktop: DESKTOP, phone: `not ${DESKTOP}` }, () => scrub());
    const onDisplay = () => {
      live.setReducedMotion(motionReduced());
      media.revert();
      media.add({ desktop: DESKTOP, phone: `not ${DESKTOP}` }, () => scrub());
    };
    document.addEventListener('ffh:display', onDisplay);
    cleanups.push(() => {
      document.removeEventListener('ffh:display', onDisplay);
      media.revert();
    });
  }

  const sync = () => stage?.setActive(visible && document.visibilityState === 'visible');
  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible && !stage) idle(() => void start().catch(fallBack));
      sync();
    },
    { rootMargin: '240px 0px' }
  );
  observer.observe(host);
  document.addEventListener('visibilitychange', sync);
  // Leaving the page frees the GPU; coming back from the back/forward cache starts again.
  window.addEventListener('pagehide', () => {
    fallBack();
    host.dataset.state = '';
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && visible) void start().catch(fallBack);
  });
}
