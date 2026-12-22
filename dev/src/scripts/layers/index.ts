// The web work section's model: a website drawn as a stack of translucent layers (the page, its
// styles, its scripts, the edge it is served from), in the current theme's colours on a
// transparent canvas. Scrolling the section through the window pulls the layers apart, as the
// insignia at the top of the page explodes; with reduced motion it holds still, half apart.
//
// Like the projects ring it is decoration over content that stands on its own: the canvas is
// aria-hidden, three.js loads only when WebGL works, the visitor has not asked to save data and
// the section is near the window, and it draws only while on screen.
import { motionReduced } from '../../lib/display';

const idle = (callback: () => void) =>
  'requestIdleCallback' in window ? window.requestIdleCallback(callback, { timeout: 1500 }) : setTimeout(callback, 200);

function webglAvailable() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

async function createLayers(host: HTMLElement, section: HTMLElement) {
  const THREE = await import('three');
  const canvas = document.createElement('canvas');
  canvas.className = 'layers-canvas';
  host.append(canvas);

  const colours = {
    surface: css('--surface', '#16181c'),
    ink: css('--ink', '#e8e4dc'),
    ink3: css('--ink-3', '#8d8a84'),
    copper: css('--copper-bright', '#e0955f'),
    phosphor: css('--phosphor', '#8fdcc2')
  };
  const reduced = motionReduced();

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(5.4, 5.2, 7.2);
  camera.lookAt(0, 0, 0);

  // Four plates, bottom to top; each edge colour is one of the site's stripes or its ink.
  const stack = new THREE.Group();
  scene.add(stack);
  const edges = [colours.ink3, colours.phosphor, colours.copper, colours.ink];
  const geometry = new THREE.BoxGeometry(3.2, 0.06, 2.2);
  const outline = new THREE.EdgesGeometry(geometry);
  const disposables: Array<{ dispose: () => void }> = [geometry, outline];
  const plates = edges.map((edge, index) => {
    const plate = new THREE.Group();
    const faceMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(colours.surface), transparent: true, opacity: 0.55, depthWrite: false });
    const lineMaterial = new THREE.LineBasicMaterial({ color: new THREE.Color(edge), transparent: true, opacity: 0.95 });
    disposables.push(faceMaterial, lineMaterial);
    plate.add(new THREE.Mesh(geometry, faceMaterial), new THREE.LineSegments(outline, lineMaterial));
    // The top plate carries a page's outline: a header bar and three blocks of content.
    if (index === edges.length - 1) {
      const lines = new THREE.LineBasicMaterial({ color: new THREE.Color(colours.ink3) });
      disposables.push(lines);
      for (const [w, d, x, z] of [[2.8, 0.28, 0, -0.78], [1.6, 0.9, -0.5, 0.1], [0.9, 0.9, 0.9, 0.1], [2.8, 0.22, 0, 0.82]] as const) {
        const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.001, d));
        disposables.push(box);
        const block = new THREE.LineSegments(box, lines);
        block.position.set(x, 0.04, z);
        plate.add(block);
      }
    }
    stack.add(plate);
    return plate;
  });

  let explode = reduced ? 0.5 : 0;
  let target = explode;
  let frame = 0;
  let running = false;
  let last = performance.now();
  let spin = 0;

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  const onScroll = () => {
    const rect = section.getBoundingClientRect();
    const progress = (window.innerHeight - rect.top) / (window.innerHeight + rect.height);
    target = reduced ? 0.5 : Math.min(1, Math.max(0, progress * 1.6 - 0.15));
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  const draw = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    explode += (target - explode) * Math.min(1, dt * 5);
    if (!reduced) spin += dt * 0.12;
    stack.rotation.y = -0.5 + Math.sin(spin) * 0.18;
    plates.forEach((plate, index) => {
      plate.position.y = (index - (plates.length - 1) / 2) * (0.18 + explode * 0.75);
    });
    renderer.render(scene, camera);
    if (running) frame = requestAnimationFrame(draw);
  };

  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    },
    stop() {
      running = false;
      cancelAnimationFrame(frame);
    },
    dispose() {
      this.stop();
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      disposables.forEach((item) => item.dispose());
      renderer.dispose();
      canvas.remove();
    }
  };
}

export function setupLayers() {
  const host = document.querySelector<HTMLElement>('[data-layers]');
  const section = host?.closest<HTMLElement>('section');
  if (!host || !section) return;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (!webglAvailable() || saveData) return;

  let layers: Awaited<ReturnType<typeof createLayers>> | null = null;
  let loading = false;
  let visible = false;

  const mount = () => {
    if (layers || loading) return;
    loading = true;
    idle(async () => {
      try {
        layers = await createLayers(host, section);
        host.dataset.state = 'live';
        if (visible) layers.start();
      } catch {
        host.dataset.state = 'static';
      } finally {
        loading = false;
      }
    });
  };

  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      if (visible) {
        mount();
        layers?.start();
      } else layers?.stop();
    },
    { rootMargin: '100% 0px' }
  ).observe(host);

  // A theme or motion change redraws the model in the new colours.
  document.addEventListener('ffh:display', () => {
    layers?.dispose();
    layers = null;
    host.dataset.state = '';
    if (visible) mount();
  });
}
