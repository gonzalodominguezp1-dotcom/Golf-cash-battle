import * as THREE from 'three';

// Erupción del volcán (lava y caldera): una columna de ceniza gris que sube y se
// lleva el viento, y brasas que saltan del cráter. Solo es dibujo: la física no lo ve
// y no añade luces (las luces de la lava se quedan para la fase de luces).
//
// - Dos THREE.Points: ceniza (normal, gris, vértice a vértice) y brasas (aditivas, naranja
//   y amarillo, con parpadeo). Dos llamadas de dibujo en total.
// - La posición de cada partícula es una función pura del tiempo (no se mueve en CPU por
//   fotograma, solo se recalcula el búfer): mismo t, misma escena.
// - Determinista: UNA tirada del rng del hoyo (la semilla); el resto sale de un rng propio.
// - Presupuesto por calidad (ERUPTION_BUDGET, índice = quality().lod): medido por
//   tests/eruption.test.js, que compara con el número de partículas que realmente crea.

/** Partículas por calidad: [Bajo, Medio, Alto] (ceniza y brasas). */
export const ERUPTION_BUDGET = [
  { ash: 60, embers: 24 },
  { ash: 140, embers: 50 },
  { ash: 240, embers: 90 },
];
/** Llamadas de dibujo que añade la erupción (ceniza + brasas). */
export const ERUPTION_CALLS = 2;
/** Tiradas que la erupción toma del rng del hoyo (siempre la misma). */
export const ERUPTION_RNG_DRAWS = 1;
/** Altura (m) a la que sube la columna de ceniza antes de reciclarse. */
export const ERUPTION_TOP = 24;

const ASH_COLORS = [0x5a5552, 0x6e6864, 0x4a4645, 0x7d7670];
const EMBER_COLORS = [0xff7a1a, 0xff9a2a, 0xffc24a, 0xff5a10];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Punto redondo y suave (alfa radial) sin canvas: funciona también en node. */
function softDot() {
  const n = 16, data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2;
      const a = Math.max(0, 1 - d * d);
      const i = (y * n + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crea la erupción alrededor del cráter.
 * opts: rng (del hoyo), center [x, z], radius (m, dispersión de la ceniza), base (y del
 * cráter, m), level (0/1/2 = Bajo/Medio/Alto) y wind [x, z] (dirección de la deriva).
 * Devuelve { group, counts: {ash, embers}, update(t) }.
 */
export function makeEruption({ rng, center = [0, 0], radius = 20, base = 8, level = 1, wind = [1, 0.3] }) {
  const L = Math.max(0, Math.min(2, Math.round(Number(level) || 0)));
  const B = ERUPTION_BUDGET[L];
  const r = mulberry32(Math.floor(rng() * 4294967296));
  const [cx, cz] = center;
  const wlen = Math.hypot(wind[0], wind[1]) || 1;
  const wx = wind[0] / wlen, wz = wind[1] / wlen;

  // ceniza: cada partícula tiene su fase, su velocidad y su punto de partida en la columna
  const ash = new Float32Array(B.ash * 3), ashCol = new Float32Array(B.ash * 3), ashP = new Float32Array(B.ash * 4);
  const c = new THREE.Color();
  for (let i = 0; i < B.ash; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * radius;
    ashP.set([cx + Math.cos(a) * d * 0.35, base + 0.6 + r() * 1.4, cz + Math.sin(a) * d * 0.35, r()], i * 4); // base de la columna (m)
    c.set(ASH_COLORS[Math.floor(r() * ASH_COLORS.length)]).multiplyScalar(0.9 + r() * 0.2).toArray(ashCol, i * 3);
  }
  // brasas: salen del borde del cráter (más cerca del centro), suben más rápido
  const emb = new Float32Array(B.embers * 3), embCol = new Float32Array(B.embers * 3), embP = new Float32Array(B.embers * 4);
  for (let i = 0; i < B.embers; i++) {
    const a = r() * Math.PI * 2, d = radius * (0.15 + r() * 0.25);
    embP.set([cx + Math.cos(a) * d, 0, cz + Math.sin(a) * d, r()], i * 4);
    embP[i * 4 + 1] = base + r() * 2;
    c.set(EMBER_COLORS[Math.floor(r() * EMBER_COLORS.length)]).toArray(embCol, i * 3);
  }

  const group = new THREE.Group();
  group.name = 'eruption';
  const ashGeo = new THREE.BufferGeometry();
  ashGeo.setAttribute('position', new THREE.BufferAttribute(ash, 3));
  ashGeo.setAttribute('color', new THREE.BufferAttribute(ashCol, 3));
  const ashMat = new THREE.PointsMaterial({ size: 0.9, sizeAttenuation: true, vertexColors: true, map: softDot(), transparent: true, opacity: 0.55, depthWrite: false, alphaTest: 0.01 });
  const ashPts = new THREE.Points(ashGeo, ashMat);
  ashPts.name = 'eruption-ash';

  const embGeo = new THREE.BufferGeometry();
  embGeo.setAttribute('position', new THREE.BufferAttribute(emb, 3));
  embGeo.setAttribute('color', new THREE.BufferAttribute(embCol, 3));
  const embMat = new THREE.PointsMaterial({ size: 0.45, sizeAttenuation: true, vertexColors: true, map: softDot(), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
  const embPts = new THREE.Points(embGeo, embMat);
  embPts.name = 'eruption-embers';

  group.add(ashPts, embPts);
  group.frustumCulled = false;
  ashPts.frustumCulled = false;
  embPts.frustumCulled = false;

  const H = ERUPTION_TOP;
  const update = (t) => {
    // ceniza: sube desde la base, la lleva el viento y se ensancha con la altura
    for (let i = 0; i < B.ash; i++) {
      const [x0, y0, z0, ph] = [ashP[i * 4], ashP[i * 4 + 1], ashP[i * 4 + 2], ashP[i * 4 + 3]];
      const k = (t * (0.06 + (i % 7) * 0.008) + ph) % 1;
      const h = y0 + k * (H - 2); // y0 = base + hasta 2 m: la cima queda en base + ERUPTION_TOP
      const drift = k * k * 14; // el viento la empuja más arriba
      ash[i * 3] = x0 + wx * drift + Math.sin(t * 0.7 + i) * 0.8 * k;
      ash[i * 3 + 1] = h;
      ash[i * 3 + 2] = z0 + wz * drift + Math.cos(t * 0.5 + i) * 0.8 * k;
    }
    // brasas: saltan cortas y rápidas, con deriva y parpadeo
    for (let i = 0; i < B.embers; i++) {
      const [x0, y0, z0, ph] = [embP[i * 4], embP[i * 4 + 1], embP[i * 4 + 2], embP[i * 4 + 3]];
      const k = (t * (0.3 + (i % 5) * 0.05) + ph) % 1;
      emb[i * 3] = x0 + wx * k * 3 + Math.sin(t * 2 + i) * 0.4;
      emb[i * 3 + 1] = y0 + k * 9;
      emb[i * 3 + 2] = z0 + wz * k * 3 + Math.cos(t * 1.7 + i) * 0.4;
    }
    ashGeo.attributes.position.needsUpdate = true;
    embGeo.attributes.position.needsUpdate = true;
    embMat.opacity = 0.7 + Math.sin(t * 9) * 0.2;
  };
  update(0);
  return { group, counts: { ash: B.ash, embers: B.embers }, update, dispose() { ashGeo.dispose(); embGeo.dispose(); ashMat.map.dispose(); embMat.map.dispose(); ashMat.dispose(); embMat.dispose(); } };
}
