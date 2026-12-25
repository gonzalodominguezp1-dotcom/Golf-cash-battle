import * as THREE from 'three';
import { disposeDecor } from './decorKit.js';

// Matas del musgo húmedo (theme.sandMoss): briznas cortas y anchas que nacen en el borde de las zonas `sand` y sueltas por
// dentro. Dan el volumen y el filo que el dibujo plano no tiene. Bajas (4-8 cm): nunca tapan la bola. Solo dibujo.
// Todas las zonas del hoyo van en una malla. Sin rng: el sitio sale de un número fijo por mata.

export const MOSS_TUFT_H = 0.08;
/** Matas por metro de borde y por metro cuadrado de dentro, y briznas por mata. */
const DENSITY = { low: [6, 5, 3], medium: [11, 10, 4], high: [15, 14, 5] };
const fixed = (a, b) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453;
  return v - Math.floor(v);
};

/** zones: course.sand ({ x, z, w, d }); lift(x, z): altura del césped; color y tip: base y punta de la brizna. */
export function makeMossTufts(zones, { level = 'medium', lift = () => 0, color, tip }) {
  const [edge, area, blades] = DENSITY[level] ?? DENSITY.medium;
  const pos = [], nor = [], col = [], low = new THREE.Color(color).multiplyScalar(0.45), mid = new THREE.Color(color), top = new THREE.Color(tip), c = new THREE.Color();
  const tuft = (x, z, k, size) => {
    const y = lift(x, z);
    for (let i = 0; i < blades; i++) {
      const a = (i / blades + fixed(k, i + 3) * 0.2) * Math.PI * 2, h = size * (0.6 + 0.4 * fixed(k, i + 11)), out = size * (0.35 + 0.5 * fixed(k, i + 19));
      const [dx, dz] = [Math.cos(a), Math.sin(a)], w = 0.012 + 0.008 * fixed(k, i + 29);
      pos.push(x - dz * w, y + 0.004, z + dx * w, x + dz * w, y + 0.004, z - dx * w, x + dx * out, y + h, z + dz * out);
      // la normal mira casi arriba: se ilumina como el suelo, sin caras negras
      for (let v = 0; v < 3; v++) nor.push(dx * 0.35, 0.94, dz * 0.35);
      c.lerpColors(mid, top, fixed(k, i + 41));
      for (const q of [low, low, c]) col.push(q.r, q.g, q.b);
    }
  };
  zones.forEach((s, n) => {
    const around = 2 * (s.w + s.d), count = Math.round(around * edge);
    for (let i = 0; i < count; i++) {
      const k = n * 1000 + i, at = ((i + fixed(k, 1) * 0.8) / count) * around, off = (fixed(k, 2) - 0.6) * 0.13;
      const hw = s.w / 2 + off, hd = s.d / 2 + off;
      let x, z;
      if (at < s.w) [x, z] = [at - s.w / 2, -hd];
      else if (at < s.w + s.d) [x, z] = [hw, at - s.w - s.d / 2];
      else if (at < 2 * s.w + s.d) [x, z] = [s.w * 1.5 + s.d - at, hd];
      else [x, z] = [-hw, around - s.d / 2 - at];
      // esquinas redondeadas, como el contorno del búnker
      const r = Math.min(0.3, s.w / 3, s.d / 3), ex = Math.abs(x) - (s.w / 2 - r), ez = Math.abs(z) - (s.d / 2 - r), l = Math.hypot(ex, ez);
      if (ex > 0 && ez > 0 && l > r) (x = Math.sign(x) * (s.w / 2 - r + (ex / l) * r)), (z = Math.sign(z) * (s.d / 2 - r + (ez / l) * r));
      tuft(s.x + x, s.z + z, k, MOSS_TUFT_H * (0.6 + 0.4 * fixed(k, 5)));
    }
    const inner = Math.round(s.w * s.d * area);
    for (let i = 0; i < inner; i++) {
      const k = n * 1000 + 500 + i;
      tuft(s.x + (fixed(k, 1) - 0.5) * (s.w - 0.2), s.z + (fixed(k, 2) - 0.5) * (s.d - 0.2), k, MOSS_TUFT_H * (0.4 + 0.3 * fixed(k, 5)));
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ name: 'moss-tufts', vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  // las dos caras de la brizna con la misma normal (hacia arriba): si se voltea, la de atrás sale negra
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  mat.customProgramCacheKey = () => 'moss-tufts';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'moss-tufts';
  mesh.receiveShadow = true;
  mesh.raycast = () => {};
  const group = new THREE.Group();
  group.name = 'moss-tufts';
  group.userData.gcbLayer = 'sand';
  group.add(mesh);
  return { group, dispose: () => disposeDecor(group) };
}
