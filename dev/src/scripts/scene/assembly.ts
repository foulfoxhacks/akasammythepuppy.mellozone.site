// The insignia as six extruded plates (src/lib/insignia.ts), each with its outline drawn as
// edges. One geometry and one edge geometry per plate; one shader program shared by all of them.

import {
  Color,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineSegments,
  Mesh,
  Shape,
  ShaderMaterial,
  Vector2,
  Vector3,
  type IUniform
} from 'three';
import { PLATES, centroid, explodeOffset, inset } from '../../lib/insignia';
import { edgeFragment, edgeVertex, plateFragment, plateVertex } from './shaders';

const THICKNESS = 0.07;

export interface PlatePart {
  index: number;
  mesh: Mesh<ExtrudeGeometry, ShaderMaterial>;
  edges: LineSegments<EdgesGeometry, ShaderMaterial>;
  assembled: Vector3;
  offset: Vector3;
  fold: { x: number; y: number };
  /** Extra turn in the exploded view, so the parts read as separate pieces. */
  twist: { x: number; y: number; z: number };
  highlight: number;
}

export interface Lighting {
  keyDir: Vector3;
  keyColour: Color;
  rimDir: Vector3;
  rimColour: Color;
  beamColour: Color;
}

/** Uniforms every plate and edge reads; one object, so the scan updates all of them at once. */
export const shared = {
  uScan: { value: -3 } as IUniform<number>,
  uScanStrength: { value: 0 } as IUniform<number>
};

const METALS = {
  steel: new Color('#a7adb4'),
  copper: new Color('#d0814f')
};

export function buildAssembly(lighting: Lighting) {
  const group = new Group();
  const parts: PlatePart[] = PLATES.map((plate, index) => {
    const [cx, cy] = centroid(plate.points);
    const outline = inset(plate.points);
    const shape = new Shape(outline.map(([x, y]) => new Vector2(x - cx, y - cy)));
    const geometry = new ExtrudeGeometry(shape, {
      depth: THICKNESS,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
      curveSegments: 1
    });
    geometry.translate(0, 0, -THICKNESS / 2);
    geometry.computeVertexNormals();

    const material = new ShaderMaterial({
      vertexShader: plateVertex,
      fragmentShader: plateFragment,
      uniforms: {
        uBase: { value: METALS[plate.metal] },
        uHighlight: { value: 0 },
        uScan: shared.uScan,
        uScanStrength: shared.uScanStrength,
        uKeyDir: { value: lighting.keyDir },
        uKeyColor: { value: lighting.keyColour },
        uRimDir: { value: lighting.rimDir },
        uRimColor: { value: lighting.rimColour },
        uBeamColor: { value: lighting.beamColour }
      }
    });
    const mesh = new Mesh(geometry, material);
    mesh.userData.plate = index;

    const edgeGeometry = new EdgesGeometry(geometry, 30);
    const edgeMaterial = new ShaderMaterial({
      vertexShader: edgeVertex,
      fragmentShader: edgeFragment,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColour: { value: new Color('#e2a552') },
        uScan: shared.uScan,
        uScanStrength: shared.uScanStrength,
        uHighlight: { value: 0 },
        uBase: { value: 0.04 }
      }
    });
    const edges = new LineSegments(edgeGeometry, edgeMaterial);
    edges.renderOrder = 1;
    mesh.add(edges);
    group.add(mesh);

    const offset = explodeOffset(plate);
    const sign = cx < 0 ? -1 : cx > 0 ? 1 : 0;
    return {
      index,
      mesh,
      edges,
      assembled: new Vector3(cx, cy, plate.z),
      offset: new Vector3(offset.x, offset.y, offset.z),
      fold: plate.fold,
      twist: { x: (index % 2 ? 0.18 : -0.14), y: sign * 0.32, z: sign * -0.12 + (index === 0 ? 0.05 : 0) },
      highlight: 0
    };
  });
  return { group, parts };
}

/** Places every plate for an explode amount (0 assembled, 1 apart). */
export function pose(parts: PlatePart[], explode: number) {
  const e = explode * explode * (3 - 2 * explode);
  for (const part of parts) {
    const lift = part.highlight * 0.16;
    part.mesh.position.set(
      part.assembled.x + part.offset.x * e,
      part.assembled.y + part.offset.y * e,
      part.assembled.z + part.offset.z * e + lift
    );
    part.mesh.rotation.set(part.fold.x + part.twist.x * e, part.fold.y + part.twist.y * e, part.twist.z * e);
    part.mesh.material.uniforms.uHighlight.value = part.highlight;
    part.edges.material.uniforms.uHighlight.value = part.highlight;
    part.edges.material.uniforms.uBase.value = 0.04 + e * 0.22;
  }
}

export function disposeAssembly(parts: PlatePart[]) {
  for (const part of parts) {
    part.mesh.geometry.dispose();
    part.mesh.material.dispose();
    part.edges.geometry.dispose();
    part.edges.material.dispose();
  }
}
