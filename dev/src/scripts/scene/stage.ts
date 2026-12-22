// The home page's Three.js stage: renderer, camera, light rig, the insignia assembly and the
// drafting table under it. It renders only when something moves (a scan, the pointer settling, the
// exploded view changing, a plate lifting) and stops otherwise, so an idle page costs nothing.

import {
  Clock,
  Color,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  ACESFilmicToneMapping
} from 'three';
import { buildAssembly, disposeAssembly, pose, shared } from './assembly';
import { floorFragment, floorVertex } from './shaders';

export type Quality = 'high' | 'mid' | 'low';

export interface StageOptions {
  canvas: HTMLCanvasElement;
  host: HTMLElement;
  quality: Quality;
  reducedMotion: boolean;
  /** The plate under the pointer changed (null: none). */
  onPointPlate?: (index: number | null) => void;
  /** A plate was clicked. */
  onSelectPlate?: (index: number) => void;
  /** Called after every rendered frame with each plate's position on the canvas, in CSS pixels. */
  onFrame?: (points: Array<{ x: number; y: number }>, explode: number) => void;
  onFirstFrame?: () => void;
  onContextLost?: () => void;
}

const QUALITY = {
  high: { pixelRatio: 1.75, antialias: true },
  mid: { pixelRatio: 1.5, antialias: true },
  low: { pixelRatio: 1.25, antialias: false }
} as const;

const SCAN_PERIOD = 9;
const SCAN_LENGTH = 2.8;
const SCAN_FROM = -2.0;
const SCAN_TO = 2.1;
const FIRST_SCAN_DELAY = 0.5;
const BASE_TURN = { x: 0.1, y: -0.46 };

export function createStage(options: StageOptions) {
  const settings = QUALITY[options.quality];
  const { canvas, host } = options;

  const renderer = new WebGLRenderer({ canvas, antialias: settings.antialias, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.pixelRatio));

  const background = new Color('#0a0b0d');
  const scene = new Scene();
  scene.background = background;

  const camera = new PerspectiveCamera(26, 1, 0.1, 60);
  const target = new Vector3(0, -0.05, 0);

  const lighting = {
    keyDir: new Vector3(-0.75, 0.62, 0.62).normalize(),
    keyColour: new Color('#f3dcc6').multiplyScalar(2.4),
    rimDir: new Vector3(0.9, 0.25, -0.55).normalize(),
    rimColour: new Color('#9fb4c8').multiplyScalar(0.9),
    beamColour: new Color('#e2a552').multiplyScalar(1.5)
  };

  const { group, parts } = buildAssembly(lighting);
  group.rotation.set(BASE_TURN.x, BASE_TURN.y, 0);
  scene.add(group);

  // The drafting table.
  const floorGeometry = new PlaneGeometry(40, 40, 1, 1);
  const floorMaterial = new ShaderMaterial({
    vertexShader: floorVertex,
    fragmentShader: floorFragment,
    uniforms: {
      uBackground: { value: background },
      uLine: { value: new Color('#2c3036') },
      uPool: { value: new Color('#16171a') },
      uPoolCentre: { value: new Vector2(-0.6, 0.4) }
    }
  });
  const floor = new Mesh(floorGeometry, floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.62;
  scene.add(floor);

  // ---------- State ----------
  let reducedMotion = options.reducedMotion;
  let explode = 0;
  let active = false;
  let frame = 0;
  let firstFrame = true;
  let scanClock = 0;
  let scannedOnce = false;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  const highlightTarget = new Array(parts.length).fill(0);
  let forcedHighlight: number | null = null;
  let pointed: number | null = null;
  const clock = new Clock(false);
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  let pendingRay: { x: number; y: number } | null = null;
  const width = { css: 1, height: 1 };

  // ---------- Layout ----------
  function resize() {
    const rect = host.getBoundingClientRect();
    width.css = Math.max(1, rect.width);
    width.height = Math.max(1, rect.height);
    renderer.setSize(width.css, width.height, false);
    camera.aspect = width.css / width.height;
    // Narrow canvases pull the camera back so the exploded plates stay in frame.
    // On a narrow screen the camera stands further back, leaving margins wide enough for the labels.
    const distance = (camera.aspect < 0.8 ? 9.4 : camera.aspect < 1.1 ? 8 : 6.8) * (width.css < 560 ? 1.22 : 1);
    camera.position.set(0.15, 0.42, distance);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    request();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);

  // ---------- Loop ----------
  const settled = () => {
    const pointerSettled = Math.abs(pointer.x - pointer.tx) < 1e-4 && Math.abs(pointer.y - pointer.ty) < 1e-4;
    const highlightsSettled = parts.every((part, index) => Math.abs(part.highlight - highlightTarget[index]) < 1e-3);
    const scanning = !reducedMotion && (scanClock >= SCAN_PERIOD - SCAN_LENGTH || scanClock < 0);
    return pointerSettled && highlightsSettled && !scanning;
  };

  function step(delta: number) {
    const ease = 1 - Math.exp(-delta * 5);
    pointer.x += (pointer.tx - pointer.x) * ease;
    pointer.y += (pointer.ty - pointer.y) * ease;
    parts.forEach((part, index) => {
      part.highlight += (highlightTarget[index] - part.highlight) * (1 - Math.exp(-delta * 9));
    });

    if (!reducedMotion) {
      scanClock += delta;
      if (scanClock >= SCAN_PERIOD) scanClock -= SCAN_PERIOD;
      // The scan runs in the last SCAN_LENGTH seconds of each period.
      const start = SCAN_PERIOD - SCAN_LENGTH;
      if (scanClock >= start) {
        const t = (scanClock - start) / SCAN_LENGTH;
        shared.uScan.value = SCAN_FROM + (SCAN_TO - SCAN_FROM) * t;
        shared.uScanStrength.value = Math.sin(Math.PI * t);
      } else {
        shared.uScanStrength.value = 0;
      }
    }

    group.rotation.set(BASE_TURN.x + pointer.y * 0.12, BASE_TURN.y + pointer.x * 0.28, 0);
    pose(parts, explode);
  }

  const projected = parts.map(() => ({ x: 0, y: 0 }));
  const scratch = new Vector3();
  function project() {
    parts.forEach((part, index) => {
      part.mesh.getWorldPosition(scratch).project(camera);
      projected[index].x = (scratch.x * 0.5 + 0.5) * width.css;
      projected[index].y = (-scratch.y * 0.5 + 0.5) * width.height;
    });
    return projected;
  }

  function pick() {
    if (!pendingRay) return;
    ndc.set((pendingRay.x / width.css) * 2 - 1, -(pendingRay.y / width.height) * 2 + 1);
    pendingRay = null;
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(parts.map((part) => part.mesh), false)[0];
    const index = hit ? (hit.object.userData.plate as number) : null;
    if (index !== pointed) {
      pointed = index;
      canvas.style.cursor = index === null ? '' : 'pointer';
      options.onPointPlate?.(index);
      applyHighlight();
    }
  }

  function render() {
    renderer.render(scene, camera);
    options.onFrame?.(project(), explode);
    if (firstFrame) {
      firstFrame = false;
      options.onFirstFrame?.();
    }
  }

  function loop() {
    frame = 0;
    if (!active) return;
    const delta = Math.min(clock.getDelta(), 0.05);
    step(delta);
    pick();
    render();
    if (!settled()) frame = requestAnimationFrame(loop);
    else clock.stop();
  }

  /** Starts the loop if it is not running; it stops itself once everything has settled. */
  function request() {
    if (!active || frame) return;
    if (!clock.running) clock.start();
    frame = requestAnimationFrame(loop);
  }

  // A scan starts on a timer; while it runs the loop renders, and between scans nothing does.
  let scanTimer: ReturnType<typeof setTimeout> | undefined;
  function scheduleScan(delay: number) {
    clearTimeout(scanTimer);
    if (reducedMotion || !active) return;
    scanTimer = setTimeout(() => {
      scannedOnce = true;
      scanClock = SCAN_PERIOD - SCAN_LENGTH;
      request();
      scheduleScan(SCAN_PERIOD * 1000);
    }, delay);
  }
  const nextScanDelay = () => (scannedOnce ? 2600 : FIRST_SCAN_DELAY * 1000);

  function applyHighlight() {
    const chosen = forcedHighlight ?? pointed;
    highlightTarget.fill(0);
    if (chosen !== null) highlightTarget[chosen] = 1;
    request();
  }

  // ---------- Input ----------
  const onPointerMove = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    if (!reducedMotion && event.pointerType === 'mouse') {
      pointer.tx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.ty = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    }
    pendingRay = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    request();
  };
  const onPointerLeave = () => {
    pointer.tx = 0;
    pointer.ty = 0;
    pendingRay = null;
    if (pointed !== null) {
      pointed = null;
      canvas.style.cursor = '';
      options.onPointPlate?.(null);
      applyHighlight();
    }
    request();
  };
  const onClick = () => {
    if (pointed !== null) options.onSelectPlate?.(pointed);
  };
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('click', onClick);

  // ---------- Context loss ----------
  const onLost = (event: Event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    frame = 0;
    clearTimeout(scanTimer);
    options.onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  resize();
  pose(parts, explode);

  return {
    setActive(next: boolean) {
      if (active === next) return;
      active = next;
      if (active) {
        request();
        scheduleScan(nextScanDelay());
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
        clock.stop();
        clearTimeout(scanTimer);
      }
    },
    setExplode(value: number) {
      explode = Math.min(1, Math.max(0, value));
      request();
    },
    setHighlight(index: number | null) {
      forcedHighlight = index;
      applyHighlight();
    },
    setReducedMotion(value: boolean) {
      reducedMotion = value;
      if (value) {
        shared.uScanStrength.value = 0;
        pointer.tx = 0;
        pointer.ty = 0;
      }
      scheduleScan(nextScanDelay());
      request();
    },
    /** Matches the page's theme: the table takes the page background, its lines a step towards the ink. */
    setTheme(backgroundCss: string, inkCss: string) {
      background.set(backgroundCss);
      floorMaterial.uniforms.uLine.value.copy(background).lerp(new Color(inkCss), 0.14);
      floorMaterial.uniforms.uPool.value.copy(background).lerp(new Color(inkCss), 0.05).sub(background);
      request();
    },
    /** Renderer memory and draw figures, for checks and the console. */
    stats() {
      const { memory, render: draws, programs } = renderer.info;
      return { geometries: memory.geometries, textures: memory.textures, programs: programs?.length ?? 0, calls: draws.calls, triangles: draws.triangles, pixelRatio: renderer.getPixelRatio() };
    },
    dispose() {
      cancelAnimationFrame(frame);
      clearTimeout(scanTimer);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('webglcontextlost', onLost);
      disposeAssembly(parts);
      floorGeometry.dispose();
      floorMaterial.dispose();
      renderer.dispose();
    }
  };
}

export type Stage = ReturnType<typeof createStage>;
