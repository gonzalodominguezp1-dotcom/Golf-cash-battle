// El aire y el agua de La Fortaleza de los Espectros: cielo de tormenta, mar gris, agua de la mazmorra, haces de las
// rendijas y brumas. Solo dibujo; lo monta fortaleza.js.
//
// - Una llamada de dibujo por pieza. Las brumas (niebla de la base y de lo alto, rociones, bocanadas de las rendijas,
//   vaho de los espectros y goteras) son una sola malla instanciada: cada bocanada nace, se mueve y se apaga en el sombreador.
// - Cada pieza devuelve { mesh, update(t), dispose() }, o null si no tiene nada que dibujar.
import * as THREE from 'three';

const TAU = Math.PI * 2;
/** Azar fijo por índice, 0..1. */
export const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const WRAP = 3600;
const NOISE = /* glsl */ `
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }`;
const OUT = /* glsl */ `
      #include <tonemapping_fragment>
      #include <colorspace_fragment>`;

const color = (hex) => ({ value: new THREE.Color(hex) });
function piece(name, geometry, material, order = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.raycast = () => {};
  return {
    mesh,
    update(t) { material.uniforms.uT.value = t % WRAP; },
    dispose() { geometry.dispose(); material.dispose(); mesh.removeFromParent(); },
  };
}

// ---------- relámpago ----------
const STORM = { every: 13, rise: 0.25, fall: 1.1 };
/**
 * Resplandor de la tormenta detrás de las nubes, 0..1. Un solo latido suave cada 13 s, sin parpadeo: muy por debajo de los
 * 3 destellos por segundo. En t = 0 no hay (es lo que se ve con movimiento reducido).
 */
export function relampago(t) {
  const n = Math.floor(t / STORM.every), at = 2 + hash(n + 71) * (STORM.every - 4), k = t - n * STORM.every - at;
  if (k < 0 || k > STORM.rise + STORM.fall) return 0;
  const v = k < STORM.rise ? k / STORM.rise : 1 - (k - STORM.rise) / STORM.fall;
  return v * v * (3 - 2 * v) * (0.6 + 0.4 * hash(n + 5));
}

// ---------- cielo ----------
const SKY_R = 460, HORIZON = 0x87949f; // el horizonte, donde se juntan nubes y mar
/** Bóveda de nubes plomizas. En el horizonte se funde con el color del cielo del tema: el mar acaba en el mismo tono. */
export function makeStormSky(theme, level) {
  const mat = new THREE.ShaderMaterial({
    name: 'fort_cielo', side: THREE.BackSide, transparent: true, depthWrite: false, defines: { OCTAVES: { low: 2, medium: 3, high: 4 }[level] ?? 4 },
    uniforms: { uT: { value: 0 }, uFlash: { value: 0 }, dark: color(0x2c353f), light: color(0x77848f), hor: color(HORIZON) },
    vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }',
    fragmentShader: `uniform float uT, uFlash; uniform vec3 dark, light, hor; varying vec3 vD; ${NOISE}
    float fbm(vec2 p) { float s = 0.0, a = 0.55; for (int i = 0; i < OCTAVES; i++) { s += noise(p) * a; p = p * 2.07 + 9.1; a *= 0.48; } return s; }
    void main() {
      vec3 d = normalize(vD); float up = max(d.y, 0.0);
      vec2 p = d.xz / (up + 0.16) * 1.15 + uT * vec2(0.011, 0.006);
      float a = fbm(p), b = fbm(p * 1.9 + a * 1.6 - uT * vec2(0.008, 0.013));
      float k = smoothstep(0.25, 0.85, a * 0.55 + b * 0.6);
      vec3 col = mix(dark, light, k);
      col += vec3(0.55, 0.68, 0.85) * uFlash * (0.25 + 0.75 * k) * smoothstep(1.0, 0.1, length(d.xz - vec2(-0.45, -0.7)));
      col = mix(hor, col, smoothstep(0.0, 0.3, d.y));
      gl_FragColor = vec4(col, smoothstep(-0.28, -0.2, d.y)); ${OUT}
    }`,
  });
  const p = piece('fort_cielo', new THREE.SphereGeometry(SKY_R, 32, 16, 0, TAU, 0, Math.PI * 0.6), mat, -5);
  const tick = p.update;
  p.update = (t) => { tick(t); mat.uniforms.uFlash.value = relampago(t); };
  return p;
}

// ---------- mar ----------
const SEA_R = 420, SEA_MID = [0, 5];
/** Disco con más caras cerca de la roca. */
function discGeometry(level) {
  const R = { low: 24, medium: 38, high: 54 }[level] ?? 54, A = { low: 44, medium: 68, high: 96 }[level] ?? 96, pos = [0, 0, 0], tris = [];
  for (let i = 1; i <= R; i++) {
    const r = (SEA_R - 12) * (i / R) ** 2.6 + 12 * (i / R);
    for (let j = 0; j < A; j++) pos.push(Math.cos((j / A) * TAU) * r, 0, Math.sin((j / A) * TAU) * r);
  }
  for (let j = 0; j < A; j++) tris.push(0, 1 + ((j + 1) % A), 1 + j);
  for (let i = 1; i < R; i++) {
    for (let j = 0; j < A; j++) {
      const a = 1 + (i - 1) * A + j, b = 1 + (i - 1) * A + ((j + 1) % A);
      tris.push(a, b, a + A, b, b + A, a + A);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(tris);
  return g;
}

export const ROMPIENTES_MAX = 24;
/** Mar gris y violento. `rocks` = [[x, z]]: donde rompe contra la roca (hasta 24, repartidos si hay más). */
export function makeStormSea(theme, y, rocks, level) {
  const step = Math.max(1, rocks.length / ROMPIENTES_MAX), spots = [];
  for (let i = 0; i < rocks.length && spots.length < ROMPIENTES_MAX; i += step) spots.push(new THREE.Vector2(...rocks[Math.floor(i)]));
  const N = spots.length; // en GLSL no hay listas de 0: sin rompientes, sin bucle
  const mat = new THREE.ShaderMaterial({
    name: 'fort_mar',
    uniforms: {
      uT: { value: 0 }, deep: color(0x18242c), mid: color(0x33454f), crest: color(0x6d828c), foam: color(0xdde7ec), hor: color(HORIZON),
      sun: color(theme.sunColor), sunDir: { value: new THREE.Vector3(...theme.sunDir).normalize() }, ...(N ? { spots: { value: spots } } : {}),
    },
    vertexShader: `uniform float uT; varying vec3 vW, vN; varying float vH;
    void wave(vec2 p, vec2 d, float k, float a, float w, inout float h, inout vec2 g) { float f = dot(p, d) * k + uT * w, s = sin(f) * 0.5 + 0.5; h += a * (2.0 * s * s - 0.75); g += d * k * a * 2.0 * s * cos(f); }
    void main() {
      vec3 p = (modelMatrix * vec4(position, 1.0)).xyz; float far = 1.0 - smoothstep(90.0, 260.0, length(p.xz)), h = 0.0; vec2 g = vec2(0.0);
      wave(p.xz, vec2(0.83, 0.56), 0.19, 0.95, 0.95, h, g); wave(p.xz, vec2(-0.35, 0.94), 0.31, 0.5, 1.25, h, g);
      wave(p.xz, vec2(0.98, -0.2), 0.56, 0.24, 1.7, h, g); wave(p.xz, vec2(0.45, 0.89), 0.97, 0.1, 2.2, h, g);
      p.y += h * far; vH = h; vN = normalize(vec3(-g.x * far, 1.0, -g.y * far)); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform float uT; uniform vec3 deep, mid, crest, foam, hor, sun, sunDir; ${N ? `uniform vec2 spots[${N}];` : ''} varying vec3 vW, vN; varying float vH; ${NOISE}
    void main() {
      vec2 p = vW.xz; vec3 to = cameraPosition - vW, V = normalize(to); float seen = length(to), near = 1.0 - smoothstep(25.0, 110.0, seen);
      float n1 = noise(p * 0.55 + uT * vec2(0.3, 0.16)), n2 = noise(p * 1.7 - uT * vec2(0.25, 0.4)), n3 = noise(p * 0.06 + uT * 0.02);
      vec3 N = normalize(vN + vec3(n1 - 0.5, 0.0, n2 - 0.5) * mix(0.12, 0.6, near));
      float up = clamp(vH * 0.42 + 0.42 + (n1 - 0.5) * 0.3, 0.0, 1.0);
      vec3 col = mix(deep, mid, smoothstep(0.1, 0.6, up)); col = mix(col, crest, smoothstep(0.55, 1.0, up) * 0.6); col *= 0.8 + 0.4 * n3;
      col = mix(col, hor * 0.8, 0.04 + 0.45 * pow(1.0 - max(dot(N, V), 0.0), 4.0));
      col += sun * pow(max(dot(reflect(-sunDir, N), V), 0.0), 30.0) * 0.16;
      // espuma: crestas rotas, estelas largas que arrastra el viento y el anillo de cada rompiente
      float n4 = noise(p * 4.3 + n2 * 1.5), lace = (1.0 - smoothstep(0.02, 0.2, abs(n2 * 0.65 + n4 * 0.35 - 0.5))) * (0.45 + 0.55 * n1);
      lace = mix(0.22, lace, 1.0 - smoothstep(30.0, 75.0, seen)); // de lejos el encaje solo daría manchas
      float streak = smoothstep(0.62, 0.85, noise(vec2(dot(p, vec2(0.83, 0.56)) * 0.12, dot(p, vec2(-0.56, 0.83)) * 0.8) + uT * vec2(-0.12, 0.0)));
      float f = smoothstep(0.7, 1.0, up) * max(lace, 0.25) * 0.85 + streak * lace * 0.2;
      ${N ? `for (int i = 0; i < ${N}; i++) {
        float d = length(p - spots[i]) + (n2 - 0.5) * 1.6 + (n1 - 0.5) * 1.4, q = fract(uT * 0.17 + float(i) * 0.37);
        f = max(f, (1.0 - smoothstep(1.4, 3.4, d)) * (0.55 + 0.45 * n2));
        f = max(f, (1.0 - smoothstep(0.0, 0.5, abs(d - 2.0 - q * 4.5))) * (1.0 - q) * 0.75 * (0.4 + lace));
      }` : ''}
      col = mix(col, foam, clamp(f, 0.0, 1.0) * (1.0 - smoothstep(80.0, 240.0, seen) * 0.9));
      col = mix(col, hor, smoothstep(70.0, ${(SEA_R * 0.86).toFixed(1)}, length(p)));
      gl_FragColor = vec4(col, 1.0); ${OUT}
    }`,
  });
  const p = piece('fort_mar', discGeometry(level), mat);
  p.mesh.position.set(SEA_MID[0], y, SEA_MID[1]);
  p.spots = N;
  return p;
}

// ---------- agua de la mazmorra ----------
/** Láminas quietas y negras con el borde helado, para que se vea dónde acaba la piedra. rects = [[x0, z0, x1, z1, y]]. */
export function makeDungeonWater(rects) {
  if (!rects.length) return null;
  const pos = [], edge = [], size = [];
  for (const [x0, z0, x1, z1, y] of rects) {
    const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0), a = Math.min(x0, x1), c = Math.min(z0, z1);
    for (const [u, v] of [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]]) { pos.push(a + u * w, y, c + v * d); edge.push(u * w, v * d); size.push(w, d); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(edge, 2));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 2));
  const mat = new THREE.ShaderMaterial({
    name: 'fort_agua', uniforms: { uT: { value: 0 }, deep: color(0x0c1a22), mid: color(0x2b4a58), ice: color(0xb9e4fb) },
    vertexShader: 'attribute vec2 aAt, aSize; varying vec2 vAt, vSize; varying vec3 vW; void main() { vAt = aAt; vSize = aSize; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT; uniform vec3 deep, mid, ice; varying vec2 vAt, vSize; varying vec3 vW; ${NOISE}
    void main() {
      vec2 p = vW.xz; float a = noise(p * 1.1 + uT * vec2(0.1, 0.06)), b = noise(p * 2.6 - uT * vec2(0.09, 0.14));
      vec3 V = normalize(cameraPosition - vW), N = normalize(vec3((a - 0.5) * 0.35, 1.0, (b - 0.5) * 0.35));
      vec3 col = mix(deep, mid, 0.25 + 0.6 * a); col += ice * 0.22 * pow(1.0 - max(dot(N, V), 0.0), 3.0);
      col += ice * 0.14 * smoothstep(0.045, 0.0, abs(a + b * 0.45 - 0.72)); // reflejos que serpentean
      vec2 e = min(vAt, vSize - vAt); float rim = 1.0 - smoothstep(0.03, 0.2, min(e.x, e.y) + (b - 0.5) * 0.14);
      gl_FragColor = vec4(mix(col, ice, rim * 0.6), 1.0); ${OUT}
    }`,
  });
  return piece('fort_agua', g, mat);
}

// ---------- haces de las rendijas ----------
const BEAM = { reach: 2.6, drop: 2.4, w0: 0.16, w1: 0.62, h0: 1.1, h1: 1.9 };
/** Luz gris que entra por las rendijas: dos planos cruzados por haz. slits = [[x, y, z, dx, dz]], hacia dentro. */
export function makeBeams(slits) {
  if (!slits.length) return null;
  const pos = [], uv = [], seed = [];
  slits.forEach(([x, y, z, dx, dz], i) => {
    const l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, s = hash(i + 3);
    const end = [x + fx * BEAM.reach, y - BEAM.drop, z + fz * BEAM.reach];
    const quad = (a, b) => {
      // a, b: medio ancho del plano en la rendija y al final, como vector
      const P = [[x - a[0], y - a[1], z - a[2]], [x + a[0], y + a[1], z + a[2]], [end[0] - b[0], end[1] - b[1], end[2] - b[2]], [end[0] + b[0], end[1] + b[1], end[2] + b[2]]];
      const U = [[0, 0], [1, 0], [0, 1], [1, 1]];
      for (const k of [0, 1, 2, 2, 1, 3]) { pos.push(...P[k]); uv.push(...U[k]); seed.push(s); }
    };
    quad([-fz * BEAM.w0, 0, fx * BEAM.w0], [-fz * BEAM.w1, 0, fx * BEAM.w1]);
    quad([0, BEAM.h0 / 2, 0], [0, BEAM.h1 / 2, 0]);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    name: 'fort_haces', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, tint: color(0xa9c4d8) },
    vertexShader: 'attribute float aSeed; varying vec2 vUv; varying float vS; varying vec3 vW; void main() { vUv = uv; vS = aSeed; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uT; uniform vec3 tint; varying vec2 vUv; varying float vS; varying vec3 vW; ${NOISE}
    void main() {
      float side = 1.0 - abs(vUv.x * 2.0 - 1.0), dust = noise(vec2(vUv.x * 3.0 + vS * 20.0, vUv.y * 5.0 - uT * 0.22));
      float a = smoothstep(0.0, 0.7, side) * (1.0 - vUv.y) * (0.55 + 0.45 * dust) * 0.2;
      vec3 to = cameraPosition - vW, N = normalize(cross(dFdx(vW), dFdy(vW))); // de canto se apaga: si no, sería una raya
      a *= smoothstep(0.08, 0.6, abs(dot(N, normalize(to))));
      a *= smoothstep(0.6, 2.4, length(to));
      gl_FragColor = vec4(tint * a, 1.0); ${OUT}
    }`,
  });
  return piece('fort_haces', g, mat, 4);
}

// ---------- brumas ----------
/**
 * list = [{ at: [x, y, z], size, grow, move: [dx, dy, dz], arc, life, phase, alpha, tint, flat }].
 * Cada bocanada va de `at` a `at + move` en `life` s, con un salto de `arc` m en medio, y crece hasta size · grow.
 * flat: alto respecto al ancho. Lo que queda por debajo de una cámara alta se aclara: desde arriba no tapa el recorrido.
 */
export function makeMists(list, theme) {
  if (!list.length) return null;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const c = new THREE.Color();
  const inst = (k, n, f) => g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(f)), n));
  inst('aAt', 4, (m) => [...m.at, m.size]);
  inst('aMove', 4, (m) => [...(m.move ?? [0, 0, 0]), m.arc ?? 0]);
  inst('aLife', 4, (m) => [m.life ?? 8, m.phase ?? 0, m.alpha ?? 0.3, m.flat ?? 1]);
  inst('aTint', 4, (m) => { c.set(m.tint ?? 0xa9b8c4); return [c.r, c.g, c.b, m.grow ?? 1.4]; });
  g.instanceCount = list.length;
  const mat = new THREE.ShaderMaterial({
    name: 'fort_brumas', transparent: true, depthWrite: false,
    uniforms: { uT: { value: 0 }, uFog: color(theme.fogColor ?? 0x76838f), uFogAt: { value: new THREE.Vector2(theme.fogNear ?? 48, theme.fogFar ?? 340) } },
    vertexShader: `attribute vec4 aAt, aMove, aLife, aTint; uniform float uT; varying vec2 vP; varying vec3 vC; varying float vA, vS, vFar;
    void main() {
      float k = fract(uT / aLife.x + aLife.y); vP = position.xy; vC = aTint.rgb; vS = aLife.y;
      vec3 at = aAt.xyz + aMove.xyz * k + vec3(0.0, aMove.w * 4.0 * k * (1.0 - k), 0.0); float s = aAt.w * mix(1.0, aTint.w, k);
      vec3 to = cameraPosition - at; vFar = length(to);
      vA = aLife.z * sin(3.14159 * k) * smoothstep(s * 0.7, s * 1.9 + 0.8, vFar);
      vA *= 1.0 - 0.75 * step(1.5, s) * smoothstep(1.0, 9.0, to.y) * step(0.0, at.y); // la niebla alta, vista desde encima
      vec4 v = viewMatrix * vec4(at, 1.0); v.xy += position.xy * s * vec2(1.0, aLife.w); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float uT; uniform vec3 uFog; uniform vec2 uFogAt; varying vec2 vP; varying vec3 vC; varying float vA, vS, vFar; ${NOISE}
    void main() {
      float r = dot(vP, vP); if (r > 1.0 || vA < 0.004) discard;
      float soft = (1.0 - r) * (1.0 - r), wisp = noise(vP * 2.2 + vec2(vS * 50.0, uT * 0.12));
      gl_FragColor = vec4(mix(vC, uFog, smoothstep(uFogAt.x, uFogAt.y, vFar) * 0.6), vA * soft * (0.45 + 0.8 * wisp)); ${OUT}
    }`,
  });
  const p = piece('fort_brumas', g, mat, 5);
  p.count = list.length;
  return p;
}

// ---------- escarcha ----------
/** Placas de escarcha en el suelo, bajo los espectros quietos. spots = [[x, y, z, r]]. No se mueve. */
export function makeFrost(spots) {
  if (!spots.length) return null;
  const pos = [], uv = [];
  for (const [x, y, z, r] of spots) for (const [u, v] of [[-1, -1], [-1, 1], [1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(x + u * r, y, z + v * r); uv.push(u, v); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mat = new THREE.ShaderMaterial({
    name: 'fort_escarcha', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -48,
    uniforms: { uT: { value: 0 }, ice: color(0xcdeaf8) },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 ice; varying vec2 vUv; ${NOISE}
    void main() {
      float r = length(vUv), a = atan(vUv.y, vUv.x + 1e-5), rays = noise(vec2(a * 5.0, r * 2.0)) * 0.6 + noise(vUv * 9.0) * 0.4;
      gl_FragColor = vec4(ice, smoothstep(0.0, 0.35, rays * 1.1 - r) * 0.6); ${OUT}
    }`,
  });
  return piece('fort_escarcha', g, mat, 2);
}
