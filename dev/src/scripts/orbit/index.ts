// Mounts the projects ring into [data-orbit]. The list of projects in the HTML is the section's
// content and stays usable throughout; the canvas is added over the band only when WebGL works,
// the visitor has not asked to save data, and the band is near the viewport. Three.js loads then,
// when the browser is idle, so it never holds up the page.
import { motionReduced } from '../../lib/display';
import type { Orbit, OrbitProject } from './stage';

const idle = (callback: () => void) =>
  'requestIdleCallback' in window ? window.requestIdleCallback(callback, { timeout: 1500 }) : setTimeout(callback, 200);

function webglAvailable() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

function quality(): 'high' | 'mid' | 'low' {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (!coarse && cores >= 8 && memory >= 8) return 'high';
  if (coarse && (cores <= 4 || memory <= 4)) return 'low';
  return 'mid';
}

export function setupOrbit() {
  const host = document.querySelector<HTMLElement>('[data-orbit]');
  const stageHost = host?.querySelector<HTMLElement>('[data-orbit-stage]');
  if (!host || !stageHost) return;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!webglAvailable() || saveData) {
    host.dataset.state = 'static';
    return;
  }

  const panels = [...host.querySelectorAll<HTMLElement>('[data-orbit-panel]')];
  const controls = host.querySelector<HTMLElement>('[data-orbit-controls]');
  const projects: OrbitProject[] = panels.map((panel) => ({
    slug: panel.dataset.slug ?? '',
    name: panel.dataset.name ?? '',
    category: panel.dataset.category ?? '',
    status: panel.dataset.status ?? '',
    image: panel.dataset.image ?? ''
  }));
  if (projects.length < 3) return;

  // With the ring drawn, only the front plate's details show.
  let active = -1;
  const show = (index: number) => {
    if (index === active) return;
    active = index;
    panels.forEach((panel, i) => (panel.hidden = i !== index));
  };
  const showAll = () => {
    active = -1;
    panels.forEach((panel) => (panel.hidden = false));
    if (controls) controls.hidden = true;
  };

  let orbit: Orbit | null = null;
  let loading = false;
  let visible = false;

  const progress = () => {
    const rect = host.getBoundingClientRect();
    const span = window.innerHeight + rect.height;
    return Math.min(1, Math.max(0, (window.innerHeight - rect.top) / span));
  };

  // A click on a plate turns it to the front; a click on the front plate opens its project page.
  const select = (index: number) => {
    if (!orbit) return;
    if (orbit.front === index) location.href = panels[index].querySelector<HTMLAnchorElement>('.work-name a')?.href ?? location.href;
    else orbit.turnTo(index);
  };

  const mount = async () => {
    if (loading || orbit) return;
    loading = true;
    try {
      const { createOrbit } = await import('./stage');
      await document.fonts?.ready;
      const canvas = document.createElement('canvas');
      canvas.className = 'orbit-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      stageHost.append(canvas);
      orbit = createOrbit({
        canvas,
        host: stageHost,
        projects,
        reducedMotion: motionReduced(),
        quality: quality(),
        onPoint: () => {},
        onFront: show,
        onSelect: select,
        onFirstFrame: () => {
          host.dataset.state = 'live';
          if (controls) controls.hidden = false;
        },
        onContextLost: () => {
          host.dataset.state = 'static';
          canvas.remove();
          orbit = null;
          showAll();
        }
      });
      orbit.setProgress(progress());
      if (visible && document.visibilityState === 'visible') orbit.start();
    } catch {
      host.dataset.state = 'static';
      showAll();
    } finally {
      loading = false;
    }
  };

  // Load once the band is within a screen of the viewport; run only while it is on screen.
  const near = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    near.disconnect();
    idle(mount);
  }, { rootMargin: '100% 0px' });
  near.observe(host);

  const onScreen = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible && document.visibilityState === 'visible') orbit?.start();
    else orbit?.stop();
  });
  onScreen.observe(host);

  window.addEventListener('scroll', () => visible && orbit?.setProgress(progress()), { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && visible) orbit?.start();
    else orbit?.stop();
  });

  controls?.querySelectorAll<HTMLButtonElement>('[data-orbit-step]').forEach((button) => {
    button.addEventListener('click', () => {
      if (!orbit) return;
      const next = (orbit.front + Number(button.dataset.orbitStep) + projects.length) % projects.length;
      orbit.turnTo(next);
    });
  });

  // A change in the display settings (motion) rebuilds the stage with the new preference.
  document.addEventListener('ffh:display', () => {
    if (!orbit) return;
    orbit.dispose();
    stageHost.querySelector('canvas')?.remove();
    orbit = null;
    host.dataset.state = '';
    showAll();
    mount();
  });
  window.addEventListener('pagehide', () => orbit?.stop());
}
