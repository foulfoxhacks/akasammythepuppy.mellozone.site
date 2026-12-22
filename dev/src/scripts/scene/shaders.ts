// GLSL for the home page scene. One lighting model for every plate: a raking copper key light, a
// cold silver rim, an anisotropic highlight stretched across procedural brushing, and the scan
// beam, a thin line of amber that sweeps the assembly and draws its edges as it passes.

export const plateVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vTangent;
  varying vec3 vLocal;

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    // The plates are brushed along their local x axis.
    vTangent = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, 0.0));
    vLocal = position;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const plateFragment = /* glsl */ `
  uniform vec3 uBase;
  uniform float uHighlight;
  uniform float uScan;
  uniform float uScanStrength;
  uniform vec3 uKeyDir;
  uniform vec3 uKeyColor;
  uniform vec3 uRimDir;
  uniform vec3 uRimColor;
  uniform vec3 uBeamColor;

  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vTangent;
  varying vec3 vLocal;

  float hash(float n) {
    return fract(sin(n) * 43758.5453123);
  }

  // A Ward-style anisotropic lobe: tight along the brushing, wide across it.
  float aniso(vec3 N, vec3 T, vec3 B, vec3 L, vec3 V, float ax, float ay) {
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 1e-3);
    float th = dot(H, T) / ax;
    float bh = dot(H, B) / ay;
    return exp(-2.0 * (th * th + bh * bh) / (1.0 + nh));
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 T = normalize(vTangent - N * dot(vTangent, N));
    vec3 B = cross(N, T);

    // Brushing: fine lines across the plate's local y, with coarser bands under them.
    float line = vLocal.y * 420.0 + vLocal.z * 60.0;
    float fine = mix(hash(floor(line)), hash(floor(line) + 1.0), smoothstep(0.0, 1.0, fract(line)));
    float coarse = mix(hash(floor(line * 0.11) + 11.0), hash(floor(line * 0.11) + 12.0), smoothstep(0.0, 1.0, fract(line * 0.11)));
    // Fade the brushing out where it is finer than a pixel, so it never aliases into banding.
    float resolve = clamp(1.4 - fwidth(line) * 0.9, 0.0, 1.0);
    float streak = mix(0.5, fine * 0.65 + coarse * 0.35, resolve);

    vec3 colour = uBase * 0.03;

    // A studio for the metal to reflect: one long soft box up and to the left, a dark floor.
    vec3 Rf = reflect(-V, N);
    float softbox = smoothstep(0.15, 0.85, Rf.y) * smoothstep(-0.9, 0.1, -Rf.x * 0.8 + Rf.y * 0.2);
    float horizon = smoothstep(-0.2, 0.05, Rf.y) * 0.12;
    colour += uBase * (softbox * 0.75 + horizon) * (0.85 + streak * 0.3);

    vec3 L = normalize(uKeyDir);
    float ndl = max(dot(N, L), 0.0);
    colour += uBase * uKeyColor * ndl * 0.08;
    colour += uBase * uKeyColor * aniso(N, T, B, L, V, 0.55, 0.06 + streak * 0.035) * ndl * (1.2 + streak * 0.35);

    vec3 R = normalize(uRimDir);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    colour += uRimColor * (rim * 0.45 + aniso(N, T, B, R, V, 0.5, 0.1) * max(dot(N, R), 0.0) * 0.6);

    // The scan beam.
    float d = vWorld.y - uScan;
    float band = exp(-d * d * 2600.0) * uScanStrength;
    colour += uBeamColor * band * (0.16 + streak * 0.12);

    colour += uBase * 0.22 * uHighlight;

    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export const edgeVertex = /* glsl */ `
  varying float vY;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vY = world.y;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const edgeFragment = /* glsl */ `
  uniform vec3 uColour;
  uniform float uScan;
  uniform float uScanStrength;
  uniform float uHighlight;
  uniform float uBase;
  varying float vY;
  void main() {
    float d = vY - uScan;
    // A trail: edges stay drawn for a moment below the beam as it rises.
    float trail = d < 0.0 ? exp(d * 3.5) : exp(-d * d * 400.0);
    float alpha = uBase + trail * uScanStrength * 0.85 + uHighlight * 0.55;
    gl_FragColor = vec4(uColour, clamp(alpha, 0.0, 1.0));
    #include <colorspace_fragment>
  }
`;

export const floorVertex = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const floorFragment = /* glsl */ `
  uniform vec3 uBackground;
  uniform vec3 uLine;
  uniform vec3 uPool;
  uniform vec2 uPoolCentre;
  varying vec3 vWorld;

  float grid(vec2 p, float spacing) {
    vec2 g = abs(fract(p / spacing - 0.5) - 0.5) / fwidth(p / spacing);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }

  void main() {
    vec2 p = vWorld.xz;
    float distance = length(p);
    float fade = exp(-distance * 0.28);
    float minor = grid(p, 0.25) * 0.35;
    float major = grid(p, 1.0);
    // The key light's pool on the table, and the assembly's contact shadow under it.
    float pool = exp(-dot(p - uPoolCentre, p - uPoolCentre) * 0.35);
    float shadow = 1.0 - exp(-dot(p, p) * 2.2) * 0.65;
    vec3 colour = uBackground + uPool * pool * shadow;
    colour = mix(colour, uLine, max(minor, major) * fade * (0.35 + pool * 0.65));
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;
