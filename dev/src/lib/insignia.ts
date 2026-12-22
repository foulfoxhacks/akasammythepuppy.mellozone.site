// The FoulFoxHacks insignia: an abstract fox mask assembled from six flat plates.
//
// This file is the single source of the shape. The header mark, the static drawing that stands in
// for the WebGL scene, each project page's part drawing (src/components/Insignia.astro) and the
// Three.js assembly (src/scripts/scene/assembly.ts) all read these plates, so the logo, the
// fallback and the 3D object can never disagree.
//
// Coordinates are in assembly units, y up, centred near the origin; the mask is about 2 × 2.2.
// Each plate is one project's part: plate n belongs to the nth project record, in the order
// astro/src/data/projects.json lists them.

export type Point = readonly [number, number];

export interface Plate {
  /** Part number, as printed in the bill of materials. */
  part: string;
  /** What the plate is, in drawing terms. */
  name: string;
  /** Outline, counter-clockwise. */
  points: readonly Point[];
  /** Fold out of the face plane, radians: x tips the top back, y turns the plate toward the side. */
  fold: { x: number; y: number };
  /** Forward offset in the assembled state. */
  z: number;
  metal: 'steel' | 'copper';
}

// The vertices the plates share. Mirrored pairs are built from the left side.
const EAR_TIP: Point = [-0.92, 1.12];
const EAR_INNER: Point = [-0.2, 0.5];
const TEMPLE: Point = [-0.64, 0.2];
const EYE: Point = [-0.3, -0.1];
const BRIDGE: Point = [0, -0.26];
const JAW: Point = [-0.44, -0.58];
const CHEEK: Point = [-1.02, -0.06];
const CHIN: Point = [0, -1.08];

const mirror = ([x, y]: Point): Point => [-x, y];

export const PLATES: readonly Plate[] = [
  {
    part: 'FFH-01',
    name: 'Brow',
    points: [EAR_INNER, EYE, BRIDGE, mirror(EYE), mirror(EAR_INNER)],
    fold: { x: -0.12, y: 0 },
    z: 0.06,
    metal: 'copper'
  },
  { part: 'FFH-02', name: 'Left ear', points: [EAR_TIP, TEMPLE, EAR_INNER], fold: { x: -0.32, y: 0.2 }, z: -0.04, metal: 'steel' },
  { part: 'FFH-03', name: 'Right ear', points: [mirror(EAR_TIP), mirror(EAR_INNER), mirror(TEMPLE)], fold: { x: -0.32, y: -0.2 }, z: -0.04, metal: 'steel' },
  { part: 'FFH-04', name: 'Left cheek', points: [CHEEK, JAW, EYE, EAR_INNER, TEMPLE], fold: { x: 0.02, y: 0.42 }, z: -0.02, metal: 'steel' },
  { part: 'FFH-05', name: 'Right cheek', points: [mirror(CHEEK), mirror(TEMPLE), mirror(EAR_INNER), mirror(EYE), mirror(JAW)], fold: { x: 0.02, y: -0.42 }, z: -0.02, metal: 'steel' },
  { part: 'FFH-06', name: 'Muzzle', points: [EYE, JAW, CHIN, mirror(JAW), mirror(EYE), BRIDGE], fold: { x: 0.22, y: 0 }, z: 0.12, metal: 'steel' }
];

/** The gap machined between neighbouring plates, in assembly units. */
export const KERF = 0.035;

export const centroid = (points: readonly Point[]): Point => {
  // Area-weighted centroid, so a long thin plate's centre sits where its mass is.
  let area = 0;
  let cx = 0;
  let cy = 0;
  points.forEach(([x0, y0], index) => {
    const [x1, y1] = points[(index + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  });
  area /= 2;
  return [cx / (6 * area), cy / (6 * area)];
};

const signedArea = (points: readonly Point[]) =>
  points.reduce((sum, [x0, y0], index) => {
    const [x1, y1] = points[(index + 1) % points.length];
    return sum + (x0 * y1 - x1 * y0);
  }, 0) / 2;

/**
 * The outline moved inward by `distance` on every edge: each edge is offset along its inward
 * normal and neighbouring offset edges are intersected. Half the kerf on each side of a shared
 * edge leaves an even gap between plates.
 */
export function inset(points: readonly Point[], distance = KERF / 2): Point[] {
  const ccw = signedArea(points) > 0;
  const lines = points.map(([x0, y0], index) => {
    const [x1, y1] = points[(index + 1) % points.length];
    const length = Math.hypot(x1 - x0, y1 - y0);
    // Inward normal: left of the edge for a counter-clockwise outline.
    const nx = ((ccw ? -(y1 - y0) : y1 - y0) / length) * distance;
    const ny = ((ccw ? x1 - x0 : -(x1 - x0)) / length) * distance;
    return { x: x0 + nx, y: y0 + ny, dx: x1 - x0, dy: y1 - y0 };
  });
  return lines.map((line, index) => {
    const previous = lines[(index - 1 + lines.length) % lines.length];
    const denominator = previous.dx * line.dy - previous.dy * line.dx;
    if (Math.abs(denominator) < 1e-9) return [line.x, line.y] as Point;
    const t = ((line.x - previous.x) * line.dy - (line.y - previous.y) * line.dx) / denominator;
    return [previous.x + previous.dx * t, previous.y + previous.dy * t] as Point;
  });
}

/** The assembly's centre, the point plates move away from when it comes apart. */
export const ASSEMBLY_CENTRE: Point = [0, 0.02];

/** Where a plate sits in the exploded view, as an offset from its assembled position. */
export function explodeOffset(plate: Plate): { x: number; y: number; z: number } {
  const [cx, cy] = centroid(plate.points);
  const dx = cx - ASSEMBLY_CENTRE[0];
  const dy = cy - ASSEMBLY_CENTRE[1];
  const length = Math.hypot(dx, dy) || 1;
  // Outward in the face plane, and forward by part number so the plates stagger in depth.
  const reach = 0.46;
  const index = PLATES.indexOf(plate);
  return { x: (dx / length) * reach, y: (dy / length) * reach * 0.8, z: 0.25 + index * 0.09 };
}

const round = (value: number) => Math.round(value * 1000) / 1000;

/** An SVG path for a plate outline in a y-down drawing space (`scale` units per assembly unit). */
export function platePath(plate: Plate, scale = 100, inward = KERF / 2): string {
  return (
    inset(plate.points, inward)
      .map(([x, y], index) => `${index ? 'L' : 'M'}${round(x * scale)} ${round(-y * scale)}`)
      .join('') + 'Z'
  );
}

/** The drawing's bounds in the same y-down space, for an SVG viewBox. */
export function drawingBounds(scale = 100, margin = 0.08) {
  const xs = PLATES.flatMap((plate) => plate.points.map(([x]) => x));
  const ys = PLATES.flatMap((plate) => plate.points.map(([, y]) => -y));
  const minX = (Math.min(...xs) - margin) * scale;
  const minY = (Math.min(...ys) - margin) * scale;
  return { x: round(minX), y: round(minY), width: round((Math.max(...xs) + margin) * scale - minX), height: round((Math.max(...ys) + margin) * scale - minY) };
}
