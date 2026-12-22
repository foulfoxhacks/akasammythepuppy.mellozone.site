// The Three.js stage for "The things I'm building": the focus projects as machined plates on a
// slowly turning ring, in a field of drifting dust. Scrolling the section through the window turns
// the ring; the plate under the pointer lifts; a click opens that project's write-up below. It
// renders only while it is on screen and the tab is visible.

import {
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
  MeshBasicMaterial,
  NoToneMapping,
  type Material,
  type Texture
} from 'three';

export interface OrbitProject {
  slug: string;
  name: string;
  category: string;
  status: string;
  /** The project's picture, same-origin, at plate size. */
  image: string;
}

export interface OrbitOptions {
  canvas: HTMLCanvasElement;
  host: HTMLElement;
  projects: OrbitProject[];
  reducedMotion: boolean;
  quality: 'high' | 'mid' | 'low';
  onPoint: (index: number | null) => void;
  /** The plate facing the visitor changed. */
  onFront: (index: number) => void;
  onSelect: (index: number) => void;
  onFirstFrame: () => void;
  onContextLost: () => void;
}

const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

const PLATE = { width: 3, height: 1.87, depth: 0.1 };
const TEXTURE = { width: 1024, height: 638 };

type Palette = Record<'surface' | 'surface2' | 'bg' | 'ink' | 'ink2' | 'ink3' | 'line' | 'accent' | 'copper' | 'phosphor', string>;

/**
 * The face of one plate, drawn like a card on the page in the current theme: the project's picture
 * across the top, a hairline under it, then its category, name and status in the site's type, with
 * the copper and phosphor bands in the corner. The picture is drawn in when it has loaded.
 */
function faceTexture(project: OrbitProject, colours: Palette, fonts: { display: string; mono: string }, maxAnisotropy: number, onUpdate: () => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE.width;
  canvas.height = TEXTURE.height;
  const g = canvas.getContext('2d')!;
  const { width: w, height: h } = TEXTURE;
  const pad = 40;
  const picture = { x: pad, y: pad, w: w - pad * 2, h: Math.round(h * 0.54) };
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);

  const draw = (image?: HTMLImageElement) => {
    g.fillStyle = colours.surface;
    g.fillRect(0, 0, w, h);

    // The picture, cropped from the top like the screenshots on the page.
    g.fillStyle = colours.surface2;
    g.fillRect(picture.x, picture.y, picture.w, picture.h);
    if (image) {
      const scale = Math.max(picture.w / image.naturalWidth, picture.h / image.naturalHeight);
      const sw = picture.w / scale;
      const sh = picture.h / scale;
      g.drawImage(image, (image.naturalWidth - sw) / 2, 0, sw, sh, picture.x, picture.y, picture.w, picture.h);
    }
    g.strokeStyle = colours.line;
    g.lineWidth = 2;
    g.strokeRect(picture.x, picture.y, picture.w, picture.h);

    // The site's stripes, small, in the lower right corner.
    g.save();
    g.beginPath();
    g.rect(0, picture.y + picture.h, w, h);
    g.clip();
    g.translate(w - 250, h - 70);
    g.rotate(-0.18);
    for (const [offset, colour] of [[0, colours.copper], [30, colours.phosphor]] as const) {
      g.fillStyle = colour;
      g.fillRect(0, offset, 320, 20);
    }
    g.restore();

    const textX = pad;
    let y = picture.y + picture.h + 58;
    g.textBaseline = 'alphabetic';
    g.fillStyle = colours.ink3;
    g.font = `500 26px ${fonts.mono}`;
    g.fillText(project.category, textX, y);

    y += 78;
    g.fillStyle = colours.ink;
    let size = 72;
    do {
      g.font = `640 ${size}px ${fonts.display}`;
      size -= 2;
    } while (g.measureText(project.name).width > w - pad * 2 - 40 && size > 36);
    g.fillText(project.name, textX, y);

    y += 56;
    g.fillStyle = colours.accent;
    g.font = `500 26px ${fonts.mono}`;
    g.fillText(project.status, textX, y);

    // The card's outline.
    g.strokeStyle = colours.line;
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, w - 3, h - 3);
    texture.needsUpdate = true;
    if (image) onUpdate();
  };

  draw();
  if (project.image) {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => draw(image);
    image.src = project.image;
  }
  return texture;
}

export function createOrbit(options: OrbitOptions) {
  const { canvas, host, projects, reducedMotion, quality } = options;
  // Everything takes the current theme's colours, so the ring belongs to the page in paper and
  // obsidian alike; a theme change rebuilds the stage (see index.ts).
  const colours: Palette = {
    surface: css('--surface', '#16181c'),
    surface2: css('--surface-2', '#171a1e'),
    bg: css('--bg', '#0a0b0d'),
    ink: css('--ink', '#e8e4dc'),
    ink2: css('--ink-2', '#b9b4aa'),
    ink3: css('--ink-3', '#8d8a84'),
    line: css('--line-strong', '#3a3d44'),
    accent: css('--accent-ink', '#e0955f'),
    copper: css('--copper-bright', '#e0955f'),
    phosphor: css('--phosphor', '#8fdcc2')
  };
  const fonts = { display: css('--font-display', 'system-ui, sans-serif'), mono: css('--font-mono', 'ui-monospace, monospace') };

  const renderer = new WebGLRenderer({ canvas, antialias: quality !== 'low', alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : quality === 'mid' ? 1.5 : 1));
  renderer.outputColorSpace = SRGBColorSpace;
  // No tone mapping: the faces show the theme's colours exactly as the CSS does.
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 100);

  // Light only for the plates' edges and backs; the faces are unlit, like the page.
  scene.add(new AmbientLight(0xffffff, 1.4));
  const key = new DirectionalLight(0xffffff, 1.2);
  key.position.set(4, 6, 6);
  scene.add(key);

  // The ring.
  const ring = new Group();
  scene.add(ring);
  const count = projects.length;
  const radius = Math.max(3.6, (count * PLATE.width * 1.45) / (2 * Math.PI));
  const step = (Math.PI * 2) / count;
  const geometry = new BoxGeometry(PLATE.width, PLATE.height, PLATE.depth);
  const edge = new MeshStandardMaterial({ color: new Color(colours.surface2), metalness: 0.2, roughness: 0.7 });
  const plates = projects.map((project, index) => {
    const map = faceTexture(project, colours, fonts, renderer.capabilities.getMaxAnisotropy(), () => requestRender());
    const face = new MeshBasicMaterial({ map, transparent: true });
    // Box faces: +x, -x, +y, -y, +z (front), -z (back).
    const mesh = new Mesh(geometry, [edge, edge, edge, edge, face, edge]);
    const angle = index * step;
    mesh.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
    mesh.rotation.y = angle;
    mesh.userData = { index, face, lift: 0 };
    ring.add(mesh);
    return mesh;
  });

  // Dust.
  const dustCount = quality === 'high' ? 900 : quality === 'mid' ? 520 : 260;
  const positions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i += 1) {
    const r = radius * (0.6 + Math.random() * 1.6);
    const a = Math.random() * Math.PI * 2;
    positions[i * 3] = Math.sin(a) * r;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 6;
    positions[i * 3 + 2] = Math.cos(a) * r;
  }
  const dustGeometry = new BufferGeometry();
  dustGeometry.setAttribute('position', new BufferAttribute(positions, 3));
  const dust = new Points(dustGeometry, new PointsMaterial({ color: new Color(colours.ink3), size: 0.03, transparent: true, opacity: 0.45, depthWrite: false }));
  scene.add(dust);

  // State.
  let scrollTurn = 0;
  let dragTurn = 0;
  let focusTurn: number | null = null;
  let turn = 0;
  let front = -1;
  let pointed: number | null = null;
  let running = false;
  let first = true;
  let frame = 0;
  let last = performance.now();
  const pointer = new Vector2(10, 10);
  const tilt = new Vector2();
  const raycaster = new Raycaster();

  const resize = () => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Seen from a little above, as close as lets the whole ring span the width of the section and
    // the front plate keep clear of the top and bottom.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    // On a wide screen the whole ring spans the section; on a tall one the front plate fills the
    // width and its neighbours run off the edges.
    const fitWidth = camera.aspect >= 1.8
      ? (radius + PLATE.width * 0.5) / (0.98 * half * camera.aspect)
      : radius + (PLATE.width * 0.62) / (half * camera.aspect);
    const fitHeight = radius + (PLATE.height * 0.82) / half;
    const distance = Math.max(fitWidth, fitHeight);
    camera.position.set(0, radius * 0.24 + 0.3, distance);
    camera.lookAt(0, -0.1, radius * 0.3);
    camera.updateProjectionMatrix();
    requestRender();
  };

  const frontIndex = () => {
    const turns = -turn / step;
    return ((Math.round(turns) % count) + count) % count;
  };

  const render = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;

    const target = focusTurn ?? scrollTurn + dragTurn;
    turn = reducedMotion ? target : turn + (target - turn) * Math.min(1, dt * 4);
    ring.rotation.y = turn;
    const facing = frontIndex();
    if (facing !== front) {
      front = facing;
      options.onFront(front);
    }
    ring.rotation.x = reducedMotion ? 0 : ring.rotation.x + (tilt.y * 0.08 - ring.rotation.x) * Math.min(1, dt * 3);
    if (!reducedMotion) dust.rotation.y += dt * 0.02;

    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(plates, false)[0];
    const now_pointed = hit ? (hit.object.userData.index as number) : null;
    if (now_pointed !== pointed) {
      pointed = now_pointed;
      options.onPoint(pointed);
      canvas.style.cursor = pointed === null ? '' : 'pointer';
    }

    let moving = !reducedMotion || Math.abs(target - turn) > 0.0005;
    for (const plate of plates) {
      const lifted = plate.userData.index === pointed ? 1 : 0;
      const lift = reducedMotion ? lifted : plate.userData.lift + (lifted - plate.userData.lift) * Math.min(1, dt * 8);
      if (Math.abs(lift - plate.userData.lift) > 0.001) moving = true;
      plate.userData.lift = lift;
      plate.scale.setScalar(1 + lift * 0.07);
      plate.position.y = lift * 0.18;
    }

    renderer.render(scene, camera);
    if (first) {
      first = false;
      options.onFirstFrame();
    }
    if (running && moving) frame = requestAnimationFrame(render);
    else frame = 0;
  };

  function requestRender() {
    if (!running || frame) return;
    last = performance.now();
    frame = requestAnimationFrame(render);
  }


  // Dragging turns the ring; a press that barely moves is a click on the plate under it.
  let dragging = false;
  let dragX = 0;
  let dragMoved = 0;
  const onPointerDown = (event: PointerEvent) => {
    // A drag takes over from a chosen plate, from where the ring stands.
    if (focusTurn !== null) {
      dragTurn = focusTurn - scrollTurn;
      focusTurn = null;
    }
    dragging = true;
    dragX = event.clientX;
    dragMoved = 0;
    canvas.setPointerCapture(event.pointerId);
  };
  const onPointerUp = (event: PointerEvent) => {
    dragging = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (dragging) {
      const dx = event.clientX - dragX;
      dragX = event.clientX;
      dragMoved += Math.abs(dx);
      dragTurn += (dx / Math.max(1, canvas.clientWidth)) * Math.PI * 1.6;
    }
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    tilt.set(pointer.x, pointer.y);
    requestRender();
  };
  const onPointerLeave = () => {
    pointer.set(10, 10);
    tilt.set(0, 0);
    requestRender();
  };
  const onClick = () => {
    if (dragMoved > 6) return;
    if (pointed !== null) options.onSelect(pointed);
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    stop();
    options.onContextLost();
  };
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('click', onClick);
  canvas.addEventListener('webglcontextlost', onLost);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function stop() {
    running = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  return {
    /** Section scroll progress, 0 as it enters the window to 1 as it leaves: turns the ring once. */
    setProgress(progress: number) {
      // Each plate rests at the front for a stretch of scrolling, then the ring turns to the next.
      const position = Math.min(count - 1, Math.max(0, progress * (count - 1)));
      const whole = Math.floor(position);
      const part = Math.min(1, Math.max(0, (position - whole - 0.35) / 0.3));
      const eased = part * part * (3 - 2 * part);
      scrollTurn = -(whole + eased) * step;
      requestRender();
    },
    /** Turn a project to the front, the short way round. It stays there until the ring is dragged. */
    turnTo(index: number) {
      const current = frontIndex();
      let delta = index - current;
      if (delta > count / 2) delta -= count;
      if (delta < -count / 2) delta += count;
      focusTurn = Math.round(turn / step) * step - delta * step;
      requestRender();
    },
    get front() {
      return front;
    },
    start() {
      if (running) return;
      running = true;
      requestRender();
    },
    stop,
    dispose() {
      stop();
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('webglcontextlost', onLost);
      geometry.dispose();
      dustGeometry.dispose();
      for (const plate of plates) {
        const face = plate.userData.face as MeshBasicMaterial;
        face.map?.dispose();
        face.dispose();
      }
      edge.dispose();
      (dust.material as Material).dispose();
      renderer.dispose();
    }
  };
}

export type Orbit = ReturnType<typeof createOrbit>;
