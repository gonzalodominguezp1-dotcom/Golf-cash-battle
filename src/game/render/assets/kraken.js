// El Barco del Kraken: los tentáculos, la cabeza del kraken y el mar.
//
// - makeStrikeTentacle: el obstáculo. Es un «molino» de courses.js (windmills) con otro cuerpo: cae y se levanta con la
//   misma cuenta que windmillBlocks (physics.js), así que está tumbado en la cubierta justo cuando la física cierra el paso.
// - darVidaBarco: solo dibujo. El tentáculo de la brecha, los que asoman del mar, la cabeza (nodo `kraken_cabeza` del
//   modelo) que respira y mira a la bola, y el oleaje. Con movimiento reducido (still) todo queda quieto salvo el obstáculo.
// - Nada estorba: lo que está sobre la pista va pegado a ella (obstáculo) o por debajo del salto (brecha). Un tentáculo que
//   queda entre la cámara y la bola se transparenta.
// - Cada tentáculo es una malla con huesos: se modela recto y cada fotograma se coloca sobre su curva.
import * as THREE from 'three';
import { BLADE_HALF } from '../../physics.js';
import { groundHeight } from '../terrain.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a + (b - a) * k;
/** Azar fijo por índice, 0..1. */
const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

const SKIN = { back: 0x4b515b, dark: 0x2a2e36, ridge: 0x5f6570, belly: 0xa39c92, cup: 0xd2c8b8, hole: 0x40383a, spike: 0x767d8a };
// ángulos de la sección (0 = vientre): más juntos en el labio que separa el vientre del lomo
const SIDES = {
  low: [0, 0.55, 0.95, 1.2, 1.9, 2.6],
  medium: [0, 0.4, 0.82, 1, 1.25, 1.8, 2.4, 2.85],
  high: [0, 0.32, 0.62, 0.84, 0.99, 1.2, 1.6, 2.05, 2.5, 2.85],
};
// púa: [salida, avance hacia la punta, radio, color] de cada anillo, de la base a casi la punta
const SPIKE_NEAR = [[-0.06, 0, 1.05, SKIN.dark], [0.14, 0.02, 0.74, SKIN.dark], [0.46, 0.13, 0.45, SKIN.back], [0.78, 0.34, 0.2, SKIN.spike]];
const SPIKE_FAR = [[-0.04, 0, 1.05, SKIN.dark], [0.42, 0.12, 0.5, SKIN.back]];
const DETAIL = {
  low: { rings: 40, cups: 1.7, cupSides: 6, thorns: 0, spikes: 2, spikeSides: 5, spikeRings: SPIKE_FAR },
  medium: { rings: 60, cups: 1.2, cupSides: 8, thorns: 0, spikes: 1.6, spikeSides: 6, spikeRings: SPIKE_FAR },
  high: { rings: 88, cups: 0.95, cupSides: 11, thorns: 6, spikes: 1.35, spikeSides: 8, spikeRings: SPIKE_NEAR },
};

/** Remate redondo de los últimos milímetros: la punta acaba en fino, sin corte. */
const cap = (s, w = 0.01) => { const k = clamp((1 - s) / w); return Math.sqrt(k * (2 - k)); };
/** Grueso relativo a lo largo del tentáculo (0 = raíz, 1 = punta): afina seguido, sin escalones. */
export const taper = (s) => (0.02 + 0.98 * (1 - clamp(s)) ** 0.72) * cap(s);
/** Curva suave y sin rebotes que pasa por [[x, y], ...] (Hermite monótona). */
function through(knots) {
  const n = knots.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((knots[i + 1][1] - knots[i][1]) / (knots[i + 1][0] - knots[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > knots[i + 1][0]) i++;
    const h = knots[i + 1][0] - knots[i][0], t = clamp((x - knots[i][0]) / h), t2 = t * t, t3 = t2 * t;
    return knots[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + knots[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}
/** Reparto de huesos y anillos: más juntos hacia la punta, que es donde se enrosca. */
const SPREAD = 1.8, spread = (k) => 1 - (1 - k) ** SPREAD;

/**
 * Tentáculo recto a lo largo de +Y, de largo `len` y radio `r` en la raíz: lomo oscuro con púas hacia -X y vientre claro
 * con dos filas de ventosas hacia +X. Ventosas y púas miden y se separan según el grueso de cada sitio, hasta la punta.
 * Colores por vértice y pesos de `bones` + 1 huesos repartidos con `spread`.
 */
export function tentacleGeometry({ len, r, level = 'high', seed = 0, spike = 1, shape = taper, bones = 32 }) {
  const D = DETAIL[level] ?? DETAIL.high, half = SIDES[level] ?? SIDES.high;
  const angles = [...half, Math.PI, ...half.slice(1).reverse().map((a) => TAU - a), TAU];
  const pos = [], nor = [], col = [], idx = [], ww = [], tris = [], c = new THREE.Color(), c2 = new THREE.Color();
  const at = Array.from({ length: bones + 1 }, (_, i) => spread(i / bones));
  const put = (p, n, color) => {
    pos.push(...p);
    nor.push(...n);
    col.push(color.r, color.g, color.b);
    const s = clamp(p[1] / len), i = Math.min(bones - 1, Math.max(0, Math.floor((1 - (1 - s) ** (1 / SPREAD)) * bones + 1e-9))), k = clamp((s - at[i]) / (at[i + 1] - at[i]));
    idx.push(i, i + 1, 0, 0);
    ww.push(1 - k, k, 0, 0);
    return pos.length / 3 - 1;
  };
  /** Radio en el ángulo a: vientre algo plano y un labio donde empieza el lomo. */
  const girth = (s, a) => {
    const b = Math.abs(a > Math.PI ? a - TAU : a);
    return r * shape(s) * (1 - 0.15 * smooth(0.85, 0.1, b) + 0.07 * Math.exp(-(((b - 1) / 0.17) ** 2)));
  };
  const point = (s, a) => { const g = girth(s, a); return [Math.cos(a) * g, s * len, Math.sin(a) * g]; };
  /** Normal de la superficie, con la pendiente de la punta y el labio incluidos. */
  const normal = (s, a) => {
    const e = 1e-3, g = girth(s, a), da = (girth(s, a + 0.02) - girth(s, a - 0.02)) / 0.04, s0 = Math.max(0, s - e), s1 = Math.min(1, s + e), dy = (girth(s1, a) - girth(s0, a)) / ((s1 - s0) * len);
    const q = g > 1e-6 ? clamp(da / g, -2, 2) : 0, n = [Math.cos(a) + q * Math.sin(a), Math.max(-dy, -1), Math.sin(a) - q * Math.cos(a)], l = Math.hypot(...n);
    return n.map((v) => v / l);
  };
  const tone = (s, a) => {
    const b = Math.abs(a > Math.PI ? a - TAU : a), y = (s * len) / r;
    const blot = Math.sin(y * 2.1 + Math.sin(b * 3.1 + seed) * 2) * Math.sin(b * 4.3 + y * 0.9 + seed * 1.7) + 0.5 * Math.sin(y * 5.3 + b * 6 + seed);
    c.setHex(SKIN.back).lerp(c2.setHex(SKIN.dark), smooth(-0.3, 0.9, blot)).lerp(c2.setHex(SKIN.ridge), 0.7 * Math.exp(-(((b - 1.02) / 0.14) ** 2)));
    return c.lerp(c2.setHex(SKIN.belly).multiplyScalar(0.86 + 0.14 * Math.sin(y * 3.7)), smooth(0.97, 0.84, b));
  };
  const w = angles.length;
  for (let i = 0; i <= D.rings; i++) {
    const s = spread(i / D.rings);
    for (let j = 0; j < w; j++) {
      put(point(s, angles[j]), s > 0.999 ? [0, 1, 0] : normal(s, angles[j]), tone(s, angles[j]));
      if (i && j) {
        const q = i * w + j;
        tris.push(q - w - 1, q - 1, q, q - w - 1, q, q - w);
      }
    }
  }
  // ventosas: rosco claro con el centro hundido y, de cerca, dientes alrededor. La siguiente va a una distancia propia de su tamaño
  for (const side of [-1, 1]) {
    let y = r * (side > 0 ? 0.9 : 0.45);
    for (let guard = 0; guard < 140 && y < len; guard++) {
      const s = y / len, R = r * shape(s), size = R * 0.33;
      if (R < 0.035 || size < 0.012) break;
      const a = side * 0.5, g = girth(s, a), sides = size > 0.07 ? D.cupSides : Math.min(D.cupSides, 7);
      const n = normal(s, a), u = [-Math.sin(a), 0, Math.cos(a)], v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const o = [Math.cos(a) * g, y, Math.sin(a) * g];
      const spot = (rad, out, b) => [0, 1, 2].map((k) => o[k] + n[k] * out + (u[k] * Math.cos(b) + v[k] * Math.sin(b)) * rad);
      const lean = (b, k) => { const q = [0, 1, 2].map((d) => n[d] + (u[d] * Math.cos(b) + v[d] * Math.sin(b)) * k), l = Math.hypot(...q); return q.map((x) => x / l); };
      const rows = size > 0.07
        ? [[1.02, -0.3, 1.2, SKIN.belly], [1, 0.22, 1, SKIN.cup], [0.84, 0.42, 0.2, SKIN.cup], [0.58, 0.36, -0.7, SKIN.cup], [0.46, 0.02, -0.8, SKIN.hole]]
        : [[1, -0.25, 1.2, SKIN.belly], [0.84, 0.38, 0.4, SKIN.cup], [0.48, 0.12, -0.7, SKIN.hole]];
      const base = pos.length / 3;
      for (const [rad, out, k, hex] of rows) {
        for (let j = 0; j < sides; j++) {
          const b = (j / sides) * TAU;
          put(spot(rad * size, out * size, b), lean(b, k), c.setHex(hex));
        }
      }
      const hub = put(spot(0, 0, 0), n, c.setHex(SKIN.hole).multiplyScalar(0.5));
      for (let q = 0; q < rows.length; q++) {
        for (let j = 0; j < sides; j++) {
          const j2 = (j + 1) % sides, A = base + q * sides + j, B = base + q * sides + j2;
          if (q === rows.length - 1) tris.push(A, hub, B);
          else tris.push(A, B + sides, B, A, A + sides, B + sides);
        }
      }
      if (D.thorns && size > 0.08) {
        for (let j = 0; j < D.thorns; j++) {
          const b = ((j + 0.5) / D.thorns) * TAU, f = [spot(size * 0.86, size * 0.34, b - 0.2), spot(size * 0.86, size * 0.34, b + 0.2), spot(size * 1.06, size * 0.05, b)], tip = spot(size * 1.2, size * 0.52, b);
          for (const [p, q, k] of [[f[1], f[0], -0.4], [f[0], f[2], 1], [f[2], f[1], 1]]) tris.push(put(p, lean(b, k), c.setHex(SKIN.cup)), put(q, lean(b, k), c), put(tip, lean(b, k), c));
        }
      }
      y += R * D.cups;
    }
  }
  // púas del lomo: tres filas alternas, curvadas hacia la punta
  let y = r * 0.6;
  for (let k = 0; k < 90 && y < len; k++) {
    const s = y / len, R = r * shape(s);
    if (R < 0.05) break;
    for (const row of k % 2 ? [-1, 1] : [0]) {
      const a = Math.PI + row * (0.66 + 0.12 * hash(k + seed)), g = girth(s, a), h = R * (0.42 + 0.26 * hash(k * 3 + row + seed)) * spike, wide = h * 0.46;
      const n = [Math.cos(a), 0, Math.sin(a)], u = [-Math.sin(a), 0, Math.cos(a)];
      const ring = (b, out, up, rad) => [n[0] * (g * 0.95 + out) + u[0] * Math.cos(b) * rad, y + up + Math.sin(b) * rad * 1.3, n[2] * (g * 0.95 + out) + u[2] * Math.cos(b) * rad];
      const m = D.spikeSides, base = pos.length / 3, rings = D.spikeRings;
      for (const [out, up, rad, hex] of rings) {
        for (let j = 0; j < m; j++) {
          const b = (j / m) * TAU, nn = [n[0] * 0.35 + u[0] * Math.cos(b), Math.sin(b), n[2] * 0.35 + u[2] * Math.cos(b)], l = Math.hypot(...nn);
          put(ring(b, h * out, h * up, wide * rad), nn.map((q) => q / l), c.setHex(hex));
        }
      }
      const tip = put(ring(0, h * 1.02, h * 0.6, 0), [n[0] * 0.8, 0.6, n[2] * 0.8], c.setHex(SKIN.spike)), top = base + (rings.length - 1) * m;
      for (let j = 0; j < m; j++) {
        const j2 = (j + 1) % m;
        for (let q = base; q < top; q += m) tris.push(q + j, q + m + j2, q + j2, q + j, q + m + j, q + m + j2);
        tris.push(top + j, tip, top + j2);
      }
    }
    y += R * 0.62 * D.spikes;
  }
  // cada cara mira hacia donde apuntan sus normales
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, d] = [tris[i] * 3, tris[i + 1] * 3, tris[i + 2] * 3], e = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), f = [0, 1, 2].map((k) => pos[d + k] - pos[a + k]);
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    if ([0, 1, 2].reduce((q, k) => q + n[k] * (nor[a + k] + nor[b + k] + nor[d + k]), 0) < 0) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(ww, 4));
  geo.setIndex(tris);
  return geo;
}

const skinMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.05, emissive: 0x141826, transparent: true });

/**
 * Tentáculo con huesos. bend(path, count): `path` es el eje como lista de números [x, y, z, vx, vy, vz] seguidos (v: hacia
 * dónde mira el vientre), con los puntos a la distancia que sea. Los huesos se reparten por metros recorridos, no por punto:
 * así la piel no se estira ni se encoge aunque la curva tenga tramos más densos. `spine` son los huesos ya colocados.
 */
function makeTentacle({ len, r, level, seed = 0, shadow = true, spike = 1, shape = taper, bones: B = { low: 20, medium: 30, high: 44 }[level] ?? 44 }) {
  const geometry = tentacleGeometry({ len, r, level, seed, spike, shape, bones: B }), material = skinMaterial();
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'tentaculo';
  mesh.frustumCulled = false; // se dobla lejos de su caja
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  const where = Array.from({ length: B + 1 }, (_, i) => spread(i / B)), radii = where.map((s) => r * shape(s));
  const bones = where.map(() => new THREE.Bone());
  for (const b of bones) {
    b.matrixAutoUpdate = false;
    mesh.add(b);
  }
  mesh.bind(new THREE.Skeleton(bones, where.map((s) => new THREE.Matrix4().makeTranslation(0, -s * len, 0))), new THREE.Matrix4());
  const spine = bones.map(() => new THREE.Vector3()), belly = bones.map(() => new THREE.Vector3());
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), prev = new THREE.Vector3(), next = new THREE.Vector3();
  let run = new Float64Array(0), opacity = 1;
  return {
    mesh, spine, radii, where,
    bend(path, count = path.length / 6) {
      if (run.length < count) run = new Float64Array(count);
      for (let i = 1; i < count; i++) run[i] = run[i - 1] + Math.hypot(path[i * 6] - path[i * 6 - 6], path[i * 6 + 1] - path[i * 6 - 5], path[i * 6 + 2] - path[i * 6 - 4]);
      const total = run[count - 1];
      for (let i = 0, k = 1; i <= B; i++) {
        const d = where[i] * total;
        while (k < count - 1 && run[k] < d) k++;
        const f = clamp((d - run[k - 1]) / (run[k] - run[k - 1] || 1)), a = k * 6 - 6, b = k * 6;
        spine[i].set(mix(path[a], path[b], f), mix(path[a + 1], path[b + 1], f), mix(path[a + 2], path[b + 2], f));
        belly[i].set(mix(path[a + 3], path[b + 3], f), mix(path[a + 4], path[b + 4], f), mix(path[a + 5], path[b + 5], f));
      }
      for (let i = 0; i <= B; i++) {
        // tangente repartida entre los dos tramos, con más peso del corto
        if (i > 0) prev.subVectors(spine[i], spine[i - 1]);
        if (i < B) next.subVectors(spine[i + 1], spine[i]);
        if (i === 0) Y.copy(next);
        else if (i === B) Y.copy(prev);
        else Y.copy(prev).divideScalar(prev.lengthSq() || 1).addScaledVector(next, 1 / (next.lengthSq() || 1));
        Y.normalize();
        X.copy(belly[i]).addScaledVector(Y, -belly[i].dot(Y));
        if (X.lengthSq() < 1e-6) X.set(1, 0, 0).addScaledVector(Y, -Y.x);
        X.normalize();
        Z.crossVectors(X, Y);
        bones[i].matrix.makeBasis(X, Y, Z).setPosition(spine[i]);
        bones[i].matrixWorldNeedsUpdate = true;
      }
    },
    /** Se transparenta si pasa entre la cámara y la bola. */
    fade(cam, ball) {
      let hides = false;
      if (cam && ball) {
        const dx = ball.x - cam.x, dy = ball.y - cam.y, dz = ball.z - cam.z, l2 = dx * dx + dy * dy + dz * dz || 1;
        for (let i = 0; i <= B && !hides; i++) {
          const p = spine[i], k = ((p.x - cam.x) * dx + (p.y - cam.y) * dy + (p.z - cam.z) * dz) / l2;
          if (k < 0.02 || k > 0.96) continue;
          hides = Math.hypot(p.x - cam.x - dx * k, p.y - cam.y - dy * k, p.z - cam.z - dz * k) < radii[i] + 0.22;
        }
      }
      opacity += ((hides ? 0.16 : 1) - opacity) * 0.2;
      material.opacity = opacity;
      material.depthWrite = opacity > 0.95;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.skeleton.dispose();
      mesh.removeFromParent();
    },
  };
}

// ---------- el que golpea ----------
// Todo sale del reloj del hoyo (sin estado): la misma cuenta que windmillBlocks. Tiempos en segundos desde que la física
// cierra el paso (`shut`) o lo abre (`open`). El golpe es una onda: cae primero lo pegado a la borda y la punta, la última.
const HINGE = { x: 1.05, y: 0.86 }; // el canto de la borda: por fuera de la calle y sobre la cubierta
const ROOT = { x: 3.1, y: -2.9 }; // de dónde sale del mar, respecto al borde de la calle. Fijo: ahí está la espuma
const KERB = 0.37, GRATE = 0.29; // alto del bordillo y de la rejilla de la escotilla
const PAST = 1.7; // m de punta que pasan de la calle: la punta que se enrosca, sobre el islote
export const STRIKE = { base: 0.16, tip: 0.07, windup: 0.75, hang: 0.4, lift: 0.7, lag: 0.16 };
/** Parte del brazo (0 = borda, 1 = punta) en la que empieza y acaba la calle. */
export const strikeSpan = (wm) => { const reach = HINGE.x + wm.w + PAST; return { reach, u0: HINGE.x / reach, u1: (HINGE.x + wm.w) / reach }; };
/** Cuándo toca la cubierta el punto u, en segundos respecto al cierre: la borda, 0,16 s antes; el final de la calle, justo; la punta, después. */
export function strikeLanding(wm, u) {
  const { u0, u1 } = strikeSpan(wm);
  return u <= u1 ? -STRIKE.base * (1 - clamp((u - u0) / (u1 - u0))) : (STRIKE.tip * (u - u1)) / (1 - u1);
}
/** Segundos desde el último cierre (shut, negativo si está por venir) y desde la apertura (open). */
export function strikeClock(wm, t) {
  const period = TAU / wm.blades, a = wm.speed * t + (wm.phase ?? 0);
  let ph = a - Math.floor(a / period) * period;
  if (ph > period / 2) ph -= period;
  return { shut: (ph + BLADE_HALF) / wm.speed, open: (ph - BLADE_HALF) / wm.speed };
}
/**
 * Postura del punto u del brazo en el instante t: { down: 0 (en alto) .. 1 (tumbado), rear: cuánto se echa atrás para coger
 * impulso, whip: cuánto se ha desenroscado la punta en la caída, since: segundos desde que ese punto tocó la cubierta (negativo: aún no) }.
 */
export function strikePose(wm, t, u = 0.5) {
  const { shut, open } = strikeClock(wm, t), since = shut - strikeLanding(wm, u);
  const fall = mix(0.36, 0.2, u), k = clamp(since / fall + 1);
  const up = smooth(0, 1, (open - STRIKE.lag * u) / STRIKE.lift);
  const rear = open > 0 ? 0 : smooth(-STRIKE.windup - STRIKE.hang, -STRIKE.hang, shut);
  // al caer, la punta se desenrosca y se queda atrás: es la última en llegar
  const whip = open > 0 ? 0 : smooth(-STRIKE.hang, -0.2, shut);
  return { down: open > 0 ? 1 - up : k ** 2.6, rear, whip, since };
}

/** Salpicaduras, polvo y astillas de un golpe: cada partícula es una parábola que depende solo del tiempo desde el golpe. */
function makeImpactFx(wm, side, edge, lift, level) {
  const rate = { low: 0.4, medium: 0.7, high: 1 }[level] ?? 1, rnd = ((n) => () => hash(n++))(side * 50 + 400);
  const uniforms = { age: { value: -9 }, px: { value: 420 } };
  const dots = { o: [], v: [], b: [] }, chips = { p: [], o: [], v: [], b: [], c: [] };
  const span = strikeSpan(wm), alongLane = (q) => ({ x: edge - side * q * wm.w, birth: strikeLanding(wm, mix(span.u0, span.u1, q)) });
  const dot = (o, v, birth, life, size, kind) => { dots.o.push(...o); dots.v.push(...v); dots.b.push(birth, life, size, kind); };
  for (let i = 0; i < 46 * rate; i++) { // el mar, donde el brazo tira de sí al caer
    const a = rnd() * TAU, f = 0.6 + rnd() * 1.1;
    dot([edge + side * ROOT.x + Math.cos(a) * 0.5, lift + ROOT.y + 0.35, wm.gateZ + Math.sin(a) * 0.5], [Math.cos(a) * f * 1.3, 2.6 + rnd() * 3.4, Math.sin(a) * f * 1.3], -0.34 + rnd() * 0.16, 0.7 + rnd() * 0.5, 0.09 + rnd() * 0.13, 0);
  }
  for (let i = 0; i < 40 * rate; i++) { // agua que suelta el brazo sobre la cubierta
    const { x, birth } = alongLane(rnd()), s = rnd() < 0.5 ? -1 : 1;
    dot([x, lift + 0.12, wm.gateZ + s * 0.2], [(rnd() - 0.5) * 1.2, 0.9 + rnd() * 1.7, s * (0.7 + rnd() * 1.9)], birth, 0.35 + rnd() * 0.3, 0.04 + rnd() * 0.06, 0);
  }
  for (let i = 0; i < 26 * rate; i++) { // polvo a ras de tabla
    const { x, birth } = alongLane((i + rnd()) / (26 * rate)), s = i % 2 ? -1 : 1;
    dot([x, lift + 0.1, wm.gateZ + s * 0.22], [(rnd() - 0.5) * 0.5, 0.25 + rnd() * 0.3, s * (0.9 + rnd() * 0.8)], birth, 0.55 + rnd() * 0.35, 0.3 + rnd() * 0.3, 1);
  }
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute('position', new THREE.Float32BufferAttribute(dots.o, 3));
  dotGeo.setAttribute('v', new THREE.Float32BufferAttribute(dots.v, 3));
  dotGeo.setAttribute('b', new THREE.Float32BufferAttribute(dots.b, 4));
  const dotMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `attribute vec3 v; attribute vec4 b; uniform float age, px; varying float vA; varying float vK;
      void main() { float t = age - b.x, k = t / b.y; vK = b.w; bool on = t > 0.0 && k < 1.0; vA = on ? 1.0 - k * k : 0.0;
        float drag = b.w > 0.5 ? (1.0 - exp(-4.0 * t)) / 4.0 : t; vec3 p = position + v * drag; if (b.w < 0.5) p.y -= 5.2 * t * t;
        vec4 q = modelViewMatrix * vec4(p, 1.0); gl_Position = on ? projectionMatrix * q : vec4(0.0, 0.0, 2.0, 1.0);
        gl_PointSize = b.z * (b.w > 0.5 ? 0.6 + 1.6 * k : 1.0) * px * projectionMatrix[1][1] / max(-q.z, 0.3); }`,
    fragmentShader: `varying float vA; varying float vK; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;
      gl_FragColor = vK > 0.5 ? vec4(0.62, 0.5, 0.38, (1.0 - d) * vA * 0.4) : vec4(mix(vec3(0.95, 1.0, 0.99), vec3(0.5, 0.8, 0.82), smoothstep(0.3, 1.0, d)), vA * 0.9 * (1.0 - smoothstep(0.75, 1.0, d)));
      #include <colorspace_fragment>
    }`,
  });
  const water = new THREE.Points(dotGeo, dotMat);
  for (let i = 0; i < 22 * rate; i++) { // astillas: listones finos que saltan girando
    const { x, birth } = alongLane((i + rnd()) / (22 * rate)), s = i % 2 ? -1 : 1, l = 0.07 + rnd() * 0.13, w = 0.012 + rnd() * 0.02, tone = 0.7 + rnd() * 0.5;
    const o = [x, lift + 0.04, wm.gateZ + s * 0.24], v = [(rnd() - 0.5) * 1.8, 1.5 + rnd() * 2.1, s * (0.6 + rnd() * 1.6)], spin = 9 + rnd() * 16;
    const a = [-l, 0, -w], b = [-l, 0, w], e = [l, 0, 0], h = [-l * 0.4, w * 1.6, 0];
    for (const p of [a, b, h, b, e, h, e, a, h, a, e, b]) {
      chips.p.push(...p);
      chips.o.push(...o);
      chips.v.push(...v);
      chips.b.push(birth, 0.75 + (i % 5) * 0.08, spin, i * 1.3);
      chips.c.push(0.72 * tone, 0.42 * tone, 0.2 * tone);
    }
  }
  const chipGeo = new THREE.BufferGeometry();
  for (const [name, list, n] of [['position', chips.p, 3], ['o', chips.o, 3], ['v', chips.v, 3], ['b', chips.b, 4], ['color', chips.c, 3]]) chipGeo.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  const chipMat = new THREE.ShaderMaterial({
    vertexColors: true, side: THREE.DoubleSide, uniforms,
    vertexShader: `attribute vec3 o, v; attribute vec4 b; uniform float age; varying vec3 vC;
      void main() { float t = age - b.x, k = t / b.y; vC = color * (0.75 + position.y * 12.0); float a = b.w + b.z * min(t, 0.6), c = cos(a), s = sin(a), c2 = cos(b.w * 2.0 + a * 0.4), s2 = sin(b.w * 2.0 + a * 0.4);
        vec3 p = position * (1.0 - smoothstep(0.75, 1.0, k)); p = vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); p = vec3(c2 * p.x - s2 * p.z, p.y, s2 * p.x + c2 * p.z);
        p += o + v * t; p.y = max(p.y - 5.2 * t * t, o.y - 0.02); gl_Position = t > 0.0 && k < 1.0 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(0.0, 0.0, 2.0, 1.0); }`,
    fragmentShader: `varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0);
      #include <colorspace_fragment>
    }`,
  });
  const wood = new THREE.Mesh(chipGeo, chipMat), all = [water, wood];
  for (const o of all) {
    o.frustumCulled = false;
    o.renderOrder = 3;
  }
  return {
    all,
    update(shut) {
      uniforms.age.value = shut;
      for (const o of all) o.visible = shut > -0.4 && shut < 1.4;
    },
    dispose() { for (const o of all) { o.geometry.dispose(); o.material.dispose(); } },
  };
}

/**
 * Tentáculo que golpea la calle (wm: courses.js, windmills con `side`: -1 babor, 1 estribor). Misma firma que makeWindmill.
 * onHit({ x, z, side }) avisa una vez por golpe, cuando la mitad del brazo toca la cubierta. still: sin partículas.
 */
export function makeStrikeTentacle(wm, { level = 'high', lift = 0, still = false, onHit = null } = {}) {
  const side = wm.side < 0 ? -1 : 1, edge = wm.x + (side * wm.w) / 2, { reach } = strikeSpan(wm);
  const climb = 5.6, len = climb + reach, r = 0.58, half = wm.half ?? 0.3; // climb: del fondo a la borda, con margen para estirarse
  // sobre la calle mide lo que choca (wm.half a cada lado, ±0,05) y afina seguido hasta la punta
  const lane = climb + HINGE.x, girthAt = through([[0, r], [climb * 0.5, 0.48], [climb, half + 0.12], [lane + 1, half + 0.045], [lane + wm.w - 0.6, half - 0.04], [lane + wm.w + 0.2, half - 0.075], [len, 0.012]]);
  const shape = (s) => (girthAt(s * len) / r) * cap(s, 0.006);
  const group = new THREE.Group();
  group.name = 'tentaculo-golpe';
  const arm = makeTentacle({ len, r, level, seed: side + 2, shape });
  // sombra de aviso: crece en el sitio del golpe mientras el tentáculo coge impulso
  const shadeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { k: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main() { vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float k; varying vec2 vU; void main() { float d = max(pow(abs(vU.x), 6.0), pow(abs(vU.y), 2.0)); gl_FragColor = vec4(0.03, 0.02, 0.06, k * (1.0 - smoothstep(0.35, 1.0, d))); }',
  });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(wm.w, 1.5).rotateX(-Math.PI / 2), shadeMat);
  shade.position.set(wm.x, lift + 0.012, wm.gateZ);
  shade.renderOrder = 2;
  const fx = still ? null : makeImpactFx(wm, side, edge, lift, level);
  group.add(arm.mesh, shade, ...(fx?.all ?? []));

  const M = 18, N = 72, path = new Float64Array((M + N + 2) * 6);
  /** Punto i del eje en el plano del golpe: u hacia dentro del barco, y altura; tu, ty: hacia dónde avanza. */
  const set = (i, x, y, z, tx, ty) => {
    path[i * 6] = x;
    path[i * 6 + 1] = y;
    path[i * 6 + 2] = z;
    path[i * 6 + 3] = -side * ty; // vientre hacia la cubierta y por dentro de la rosca
    path[i * 6 + 4] = side * tx;
    path[i * 6 + 5] = 0;
  };
  /** Ángulo del brazo en u sobre la horizontal: en alto (S con la punta enroscada) y tumbado (la punta se riza hacia arriba). */
  const angle = (u, t, pose) => {
    const { down, rear, whip, since } = pose, idle = 1 - rear, breath = Math.sin(t * 1.5 + side - u * 2.6);
    const high = 1.3 + rear * 0.75 + 0.1 * breath * (0.4 + u) - (1.75 - 0.5 * rear - 1.1 * whip) * u * u - (2.5 + 0.7 * rear) * (1 - whip) * smooth(0.52, 1.02, u) ** 1.4 + 0.5 * whip * u - 0.1 * idle * Math.sin(t * 0.9 + u * 4);
    const ring = since > 0 ? Math.exp(-5 * since) * Math.sin(since * 21) : 0;
    const low = 0.16 - 0.72 * smooth(0, 0.16, u) + (2.9 + 0.12 * breath + 0.7 * ring) * smooth(0.855, 1.03, u) ** 1.25;
    return mix(high, low, down);
  };
  /** Altura en la que se apoya a d metros del borde de la calle: bordillo, calle, el otro bordillo y la rejilla del islote. */
  const rest = (d) => Math.max(KERB * smooth(0.55, 0.14, d), d < wm.w + 0.1 ? KERB * smooth(wm.w - 0.5, wm.w - 0.12, d) : mix(KERB, GRATE, smooth(wm.w + 0.1, wm.w + 0.45, d)));
  let beat = null, lastT = 0;
  function update(t, ball, cam) {
    const { shut } = strikeClock(wm, t), root = strikePose(wm, t, 0);
    // la borda: el brazo se despega de ella al coger impulso y cae encima lo primero
    const up = 1 - root.down, hx = edge + side * (HINGE.x + 0.28 * root.rear * up), hy = lift + HINGE.y + up * (0.16 + 0.05 * Math.sin(t * 1.5 + side) + 0.5 * root.rear);
    const a0 = angle(0, t, root), sway = (u) => (Math.sin(t * 1.2 + u * 3.2 + side * 2) * 0.24 * u) + 0.05 * Math.sin(u * 9 + side) * u;
    // del mar a la borda: raíz quieta y el lomo que se hincha hacia fuera al cargar y se tensa al golpear
    const rx = edge + side * ROOT.x, ry = lift + ROOT.y, out = 0.25 + 0.75 * root.rear * up + 0.12 * Math.sin(t * 1.5 + side + 0.8) * up;
    const ax = rx + side * out, ay = ry + 1.9 + 0.5 * root.rear * up, grip = 0.9 + 0.5 * up;
    const bx = hx + side * Math.cos(a0) * grip, by = hy - Math.sin(a0) * grip;
    const at = (v, p0, p1, p2, p3) => { const w = 1 - v; return w * w * w * p0 + 3 * w * w * v * p1 + 3 * w * v * v * p2 + v * v * v * p3; };
    const climbLen = (() => { let l = 0, px = rx, py = ry; for (let i = 1; i <= M; i++) { const x = at(i / M, rx, ax, bx, hx), y = at(i / M, ry, ay, by, hy); l += Math.hypot(x - px, y - py); px = x; py = y; } return l; })();
    // lo que sobra de brazo queda bajo el agua: la calle siempre cae a la misma distancia de la raíz
    const spare = Math.max(0.05, climb - climbLen), sl = Math.hypot(ax - rx, ay - ry);
    set(0, rx - ((ax - rx) / sl) * spare, ry - ((ay - ry) / sl) * spare, wm.gateZ, ax - rx, ay - ry);
    for (let i = 0; i <= M; i++) {
      const v = i / M, x = at(v, rx, ax, bx, hx), y = at(v, ry, ay, by, hy), e = 1e-2, v0 = Math.max(0, v - e), v1 = Math.min(1, v + e);
      set(i + 1, x, y, wm.gateZ, at(v1, rx, ax, bx, hx) - at(v0, rx, ax, bx, hx), at(v1, ry, ay, by, hy) - at(v0, ry, ay, by, hy));
    }
    // de la borda a la punta: cada tramo avanza en su ángulo; donde tocaría la cubierta, se tumba en ella
    let x = hx, y = hy;
    const step = reach / N;
    for (let i = 1; i <= N; i++) {
      const u = i / N, pose = strikePose(wm, t, u), a = angle(u, t, pose), floor = lift + rest((edge - x) * side + Math.max(0, Math.cos(a)) * step) + girthAt(climb + u * reach) * 0.97;
      let dx = Math.cos(a) * step, dy = Math.sin(a) * step;
      if (y + dy < floor) {
        dy = Math.max(-step * 0.98, Math.min(step * 0.98, floor - y));
        dx = Math.sqrt(step * step - dy * dy) * (Math.cos(a) < 0 ? -1 : 1);
      }
      x -= side * dx;
      y += dy;
      // rebote corto que corre detrás de la onda: nunca deja pasar la bola
      const hop = pose.since > 0 && pose.down > 0.999 ? 0.1 * Math.exp(-7 * pose.since) * Math.abs(Math.sin(pose.since * 19)) * smooth(0.06, 0.2, u) : 0;
      const wriggle = mix(sway(u), 0.05 * Math.sin(u * 11 + t * 0.8), pose.down);
      set(M + 1 + i, x, y + hop, wm.gateZ + wriggle, -side * dx, dy);
    }
    arm.bend(path);
    shadeMat.uniforms.k.value = 0.24 * root.rear * up + 0.5 * strikePose(wm, t, 0.6).down;
    fx?.update(shut);
    arm.fade(cam, ball);
    // un aviso por golpe; al reiniciar el hoyo o dar un salto en el tiempo no suena
    const period = TAU / wm.blades, now = Math.floor((wm.speed * (t + STRIKE.base / 2) + (wm.phase ?? 0) + BLADE_HALF) / period);
    if (beat !== null && now === beat + 1 && t > lastT && t - lastT < 0.3) onHit?.({ x: wm.x, z: wm.gateZ, side });
    beat = now;
    lastT = t;
  }
  update(0, null, null);
  return { group, update, spine: arm.spine, radius: (i) => arm.radii[i], dispose: () => { arm.dispose(); fx?.dispose(); shade.geometry.dispose(); shadeMat.dispose(); group.removeFromParent(); } };
}

// ---------- el mar ----------
const SEA_Y = -2.6;
const seaMaterial = (theme, spots, hull) => new THREE.ShaderMaterial({
  uniforms: {
    uT: { value: 0 },
    deep: { value: new THREE.Color(0x0a4454) }, mid: { value: new THREE.Color(0x0d5f70) }, crest: { value: new THREE.Color(0x2c9a9a) },
    foam: { value: new THREE.Color(0xe8f6f0) }, sun: { value: new THREE.Color(theme.sunColor) }, sunDir: { value: new THREE.Vector3(...theme.sunDir).normalize() },
    hor: { value: new THREE.Color(theme.skyHorizon) }, away: { value: new THREE.Color(theme.skyAway ?? theme.skyHorizon) },
    spots: { value: spots }, hull: { value: new THREE.Vector4(...hull) },
  },
  vertexShader: `uniform float uT; varying vec3 vW; varying float vH; varying vec3 vN;
    void wave(vec2 p, vec2 d, float k, float a, float w, inout float h, inout vec2 g) { float f = dot(p, d) * k + uT * w; h += a * sin(f); g += d * k * a * cos(f); }
    void main() {
      vec3 p = (modelMatrix * vec4(position, 1.0)).xyz; float far = 1.0 - smoothstep(45.0, 120.0, length(p.xz)); float h = 0.0; vec2 g = vec2(0.0);
      wave(p.xz, vec2(0.80, 0.60), 0.42, 0.20, 0.95, h, g); wave(p.xz, vec2(-0.45, 0.89), 0.67, 0.12, 1.25, h, g);
      wave(p.xz, vec2(0.97, -0.26), 1.15, 0.07, 1.7, h, g); wave(p.xz, vec2(0.24, 0.97), 0.21, 0.16, 0.6, h, g);
      p.y += h * far; vH = h; vN = normalize(vec3(-g.x, 1.0, -g.y)); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
  fragmentShader: `uniform float uT; uniform vec3 deep, mid, crest, foam, sun, sunDir, hor, away; uniform vec3 spots[${spots.length}]; uniform vec4 hull; varying vec3 vW; varying float vH; varying vec3 vN;
    float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }
    void main() {
      vec2 p = vW.xz; vec3 V = normalize(cameraPosition - vW); float dist = length(p); // desde el barco: en la vista aérea el mar sigue siendo mar
      float n1 = noise(p * 0.9 + uT * vec2(0.25, 0.12)), n2 = noise(p * 2.3 - uT * vec2(0.2, 0.33)), n3 = noise(p * 0.12 + uT * 0.02);
      float seen = length(cameraPosition - vW); // de lejos y desde arriba el rizo fino solo daría manchas
      vec3 N = normalize(vN + vec3(n1 - 0.5, 0.0, n2 - 0.5) * mix(0.55, 0.12, smoothstep(18.0, 60.0, seen) * smoothstep(0.15, 0.5, V.y)));
      float up = clamp(vH * 1.6 + 0.45 + (n1 - 0.5) * 0.35, 0.0, 1.0);
      vec3 col = mix(deep, mid, smoothstep(0.05, 0.6, up)); col = mix(col, crest, smoothstep(0.55, 1.05, up) * 0.55); col *= 0.85 + 0.35 * n3;
      float side = 0.5 - 0.5 * dot(normalize(-V.xz + 1e-5), normalize(sunDir.xz)); vec3 sky = mix(hor, away, smoothstep(0.15, 0.95, side));
      float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0); col = mix(col, sky * 0.7, 0.05 + 0.42 * fres);
      col += sun * pow(max(dot(reflect(-sunDir, N), V), 0.0), 48.0) * 0.35;
      // espuma: crestas sueltas, la línea del casco y los sitios donde algo sale del agua
      float web = abs(n1 + n2 * 0.5 - 0.75), lace = 1.0 - smoothstep(0.02, 0.13, web);
      float f = smoothstep(0.84, 1.0, up) * lace * 0.5;
      float beam = hull.x * (1.0 - pow(clamp(abs(p.y - hull.z) / hull.y, 0.0, 1.0), 3.2)), ends = abs(p.y - hull.z) - hull.y;
      float away2 = max(abs(p.x) - beam, ends) + (n2 - 0.5) * 0.7;
      float out1 = smoothstep(-0.9, -0.2, away2); // bajo el casco no hay espuma: por la brecha se ve el agua
      f = max(f, out1 * (1.0 - smoothstep(0.1, 0.9 + 0.3 * sin(uT * 0.8 + p.y * 0.6), away2)) * 0.95);
      f = max(f, out1 * (1.0 - smoothstep(0.6, 3.4, away2)) * lace * 0.75);
      for (int i = 0; i < ${spots.length}; i++) { float d = length(p - spots[i].xy) + (n2 - 0.5) * 0.5, r = spots[i].z, q = fract(uT * 0.28 + float(i) * 0.37);
        f = max(f, (1.0 - smoothstep(r * 0.9, r * 1.45, d)) * (0.55 + 0.45 * n1)); f = max(f, (1.0 - smoothstep(0.0, 0.16, abs(d - r * (1.3 + q * 1.6)))) * (1.0 - q) * 0.7); }
      col = mix(col, foam, clamp(f, 0.0, 1.0) * (1.0 - smoothstep(50.0, 120.0, dist) * 0.8));
      col = mix(col, sky, smoothstep(70.0, 168.0, dist) * (1.0 - 0.75 * max(V.y, 0.0)));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

/** Disco con más caras cerca del barco: rejilla polar que se abre hacia el horizonte. */
function seaGeometry(level) {
  const R = { low: 26, medium: 40, high: 56 }[level] ?? 56, A = { low: 48, medium: 72, high: 104 }[level] ?? 104, pos = [0, 0, 0], tris = [];
  for (let i = 1; i <= R; i++) {
    const r = 174 * (i / R) ** 2.1 + 0.6 * (i / R);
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

// ---------- la vida del barco ----------
/** Lee `kraken` del nodo raíz del modelo: { brecha: z, asoman: [[x, z, alto, giro]], casco: [manga, media eslora, z] } o null. */
export function parseKraken(raw) {
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const ok = v && Number.isFinite(v.brecha) && Array.isArray(v.asoman) && v.asoman.every((p) => Array.isArray(p) && p.length === 4 && p.every(Number.isFinite));
    return ok && Array.isArray(v.casco) && v.casco.length === 3 && v.casco.every(Number.isFinite) ? v : null;
  } catch {
    return null;
  }
}

/** El tentáculo enorme de la brecha: sale por estribor, cruza bajo la pasarela, se levanta al otro lado y acaba en rosca. */
const BREACH = [[12.2, -3.8, -0.6], [11.4, -0.6, -0.5], [9.5, 0.35, -0.25], [6.4, -0.72, 0.05], [3.4, -0.86, 0.05], [-0.4, -0.42, -0.12], [-3.8, -0.26, 0.05], [-6.6, -0.1, 0.12], [-8.9, 0.75, 0.05], [-10.1, 2.7, -0.1], [-10.2, 4.7, -0.15]];
const COIL = 6.2; // m de la rosca
/** Punto de una quebrada suavizada (Catmull-Rom) en s. */
function onSpline(pts, s, out) {
  const f = clamp(s) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)), k = f - i;
  const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
  for (let q = 0; q < 3; q++) out[q] = 0.5 * (2 * b[q] + (c[q] - a[q]) * k + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * k * k + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * k * k * k);
}

/** Opacidad de las velas: entera jugando; en el mapa completo, casi entera si no tapa nada, media sobre el recorrido y poca sobre la bola o el hoyo. */
export const SAIL = { solid: 1, free: 0.92, map: 0.5, clear: 0.3 };
/** Velas del modelo (`nocast_velas_*`, una por palo): se aclaran cuando la cámara pasa por encima de `top`. */
function makeSails(root, course, top) {
  const sails = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.name.startsWith('nocast_velas')) return;
    o.material = o.material.clone();
    o.material.transparent = true;
    sails.push({ mesh: o, mat: o.material, box: new THREE.Box3().setFromObject(o).expandByScalar(0.25), opacity: null });
  });
  const spot = ([x, z]) => new THREE.Vector3(x, groundHeight(course, x, z), z), cup = spot(course.cup);
  const route = [course.tee, ...(course.waypoints ?? []), ...(course.ramps ?? []).map((r) => [r.x, r.z]), ...(course.windmills ?? []).map((w) => [w.x, w.gateZ])].map(spot);
  const eye = new THREE.Vector3(), at = new THREE.Vector3(), ray = new THREE.Ray(), hit = new THREE.Vector3();
  const covers = (box, to) => {
    ray.origin.copy(eye);
    ray.direction.subVectors(to, eye).normalize();
    return !!ray.intersectBox(box, hit) && hit.distanceTo(eye) < to.distanceTo(eye);
  };
  return {
    sails,
    update(ball, cam) {
      const above = !cam || cam.y > top;
      if (cam) eye.set(cam.x, cam.y, cam.z);
      if (ball) at.set(ball.x, ball.y, ball.z);
      for (const s of sails) {
        const goal = !above ? SAIL.solid : cam && (covers(s.box, cup) || (ball && covers(s.box, at))) ? SAIL.clear : !cam || route.some((p) => covers(s.box, p)) ? SAIL.map : SAIL.free;
        s.opacity = s.opacity === null ? goal : Math.abs(goal - s.opacity) < 0.01 ? goal : s.opacity + (goal - s.opacity) * 0.15;
        s.mat.opacity = s.opacity;
        s.mat.depthWrite = s.opacity > 0.95;
        s.mesh.renderOrder = s.opacity > 0.95 ? 0 : 4; // translúcida: encima de los tentáculos, que también son transparentes
      }
    },
    dispose() { for (const s of sails) s.mat.dispose(); },
  };
}

export function darVidaBarco(root, course, theme, { level = 'high', still = false } = {}) {
  let data = null, head = null, flag = null;
  root.traverse((o) => {
    if (!data && o.userData?.kraken) data = parseKraken(o.userData.kraken);
    if (!head && o.name === 'kraken_cabeza') head = o;
    if (!flag && o.name === 'bandera') flag = o;
  });
  if (!data) return null;
  const group = new THREE.Group();
  group.name = 'vida-barco';
  const own = [];

  const spots = [new THREE.Vector3(11, data.brecha - 0.5, 1.1), ...(course.windmills ?? []).map((w) => new THREE.Vector3(w.x + (w.side * w.w) / 2 + w.side * ROOT.x, w.gateZ, 0.75)), ...data.asoman.map(([x, z]) => new THREE.Vector3(x, z, 0.62))];
  if (head) spots.push(new THREE.Vector3(head.position.x, head.position.z, 3));
  const sea = new THREE.Mesh(seaGeometry(level), seaMaterial(theme, spots, data.casco.length === 3 ? [data.casco[0], data.casco[1], data.casco[2], 0] : [8, 28, 0, 0]));
  sea.name = 'mar';
  sea.position.y = SEA_Y;
  sea.frustumCulled = false;
  own.push(sea.geometry, sea.material);
  group.add(sea);

  // largo real de su curva: así ventosas y púas salen con su forma
  const BN = 64, CN = 48, breachPath = new Float64Array((BN + CN + 1) * 6);
  const breachLen = (() => { const p = [0, 0, 0], q = [0, 0, 0]; let l = COIL; for (let i = 0; i < BN; i++) { onSpline(BREACH, i / BN, p); onSpline(BREACH, (i + 1) / BN, q); l += Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); } return l; })();
  const breach = makeTentacle({ len: breachLen, r: 1.02, level, seed: 5, spike: 0.4, bones: { low: 34, medium: 50, high: 72 }[level] }); // púas bajas: por encima pasan la bola y la pasarela
  const count = { low: 3, medium: 5, high: data.asoman.length }[level] ?? data.asoman.length;
  const wild = data.asoman.slice(0, count).map(([x, z, h, turn], i) => ({ x, z, h, turn, i, arm: makeTentacle({ len: h * 1.9, r: 0.3 + h * 0.045, level: level === 'high' ? 'medium' : 'low', seed: i + 9, shadow: false }) }));
  group.add(breach.mesh, ...wild.map((w) => w.arm.mesh));

  // la cabeza es del modelo: respira, cabecea y se vuelve un poco hacia la bola
  const rest = head && { p: head.position.clone(), r: head.rotation.clone() };
  for (const o of [head, flag]) if (o) o.matrixAutoUpdate = true;
  const sails = makeSails(root, course, (course.model?.ceilingY ?? 5.6) - 0.3);
  let look = 0;
  const wildPath = new Float64Array(45 * 6);

  let done = false;
  function update(t, ball, cam) {
    sails.update(ball, cam);
    if (still) {
      if (done) { for (const a of [breach, ...wild.map((w) => w.arm)]) a.fade(cam, ball); return; }
      t = 0;
    }
    done = true;
    sea.material.uniforms.uT.value = t % 3600;
    // la espuma de los que golpean se abre cuando el brazo tira de sí
    (course.windmills ?? []).forEach((w, i) => {
      const { shut } = strikeClock(w, t);
      spots[1 + i].z = 0.75 + 0.55 * smooth(-0.4, -0.05, shut) * Math.exp(-1.6 * Math.max(0, shut));
    });
    const p = [0, 0, 0];
    let px = 0, py = 0, pz = 0, tx = 0, ty = 0;
    /** Vientre a la izquierda de la marcha (abajo sobre el barco); al levantarse, el brazo gira sobre sí y lo mete dentro de la rosca. */
    const lay = (i, x, y, z, dx, dy, twist) => {
      const l = Math.hypot(dx, dy) || 1, c = Math.cos(twist), o = i * 6;
      breachPath[o] = x;
      breachPath[o + 1] = y;
      breachPath[o + 2] = z;
      breachPath[o + 3] = (-dy / l) * c;
      breachPath[o + 4] = (dx / l) * c;
      breachPath[o + 5] = Math.sin(twist);
    };
    for (let i = 0; i <= BN; i++) {
      const s = i / BN, free = smooth(0.72, 1, s);
      onSpline(BREACH, s, p);
      let y = p[1] + Math.sin(t * 0.9 - s * 7) * (0.05 + 0.1 * free);
      if (Math.abs(p[0]) < 7.2) y = Math.min(y, 0.05); // sobre la brecha nunca sube: la rampa lo salta
      const x = p[0] + Math.sin(t * 0.7 + 1) * 0.28 * free, z = data.brecha + p[2] + Math.sin(t * 0.6 - s * 5) * 0.12;
      if (i) {
        tx = x - px;
        ty = y - py;
        lay(i, x, y, z, tx, ty, Math.PI * smooth(0.74, 1.04, s));
        if (i === 1) lay(0, px, py, pz, tx, ty, 0);
      }
      px = x;
      py = y;
      pz = z;
    }
    const a0 = Math.atan2(ty, tx), twist0 = Math.PI * smooth(0.74, 1.04, 1);
    for (let i = 1; i <= CN; i++) {
      const v = i / CN, a = a0 - (6.1 + 0.35 * Math.sin(t * 0.8)) * v ** 1.75 + 0.1 * Math.sin(t * 0.9 - v * 4) * v;
      px += (Math.cos(a) * COIL) / CN;
      py += (Math.sin(a) * COIL) / CN;
      lay(BN + i, px, py, pz + 0.35 * v * v, Math.cos(a), Math.sin(a), mix(twist0, Math.PI, smooth(0, 0.2, v)));
    }
    breach.bend(breachPath);
    breach.fade(cam, ball);
    for (const w of wild) {
      const k = hash(w.i + 3), cs = Math.cos(w.turn), sn = Math.sin(w.turn), L = w.h * 1.9, n = 44;
      // cada punto suma pasos: sube, se arquea y se enrosca en la punta
      let x = 0, y = SEA_Y - 0.9;
      for (let i = 0; i <= n; i++) {
        const u = i / n, a = 1.5 + Math.sin(t * 0.55 + w.i * 2) * 0.1 - 0.5 * u - (3.9 + 1.5 * k) * u ** 2.3 + 0.32 * Math.sin(t * 0.8 + w.i * 1.7 - u * 4) * u, o = i * 6;
        if (i) {
          x += (Math.cos(a) * L) / n;
          y += (Math.sin(a) * L) / n;
        }
        const z = Math.sin(t * 0.7 + u * 3 + w.i) * 0.25 * u, bx = Math.sin(a), by = -Math.cos(a); // el vientre, por dentro de la rosca
        wildPath[o] = w.x + x * cs - z * sn;
        wildPath[o + 1] = y;
        wildPath[o + 2] = w.z + x * sn + z * cs;
        wildPath[o + 3] = bx * cs;
        wildPath[o + 4] = by;
        wildPath[o + 5] = bx * sn;
      }
      w.arm.bend(wildPath);
      w.arm.fade(cam, ball);
    }
    if (flag) flag.rotation.set(0, 0.12 + Math.sin(t * 1.6) * 0.16 + Math.sin(t * 3.7) * 0.05, Math.sin(t * 2.3) * 0.03);
    if (head) {
      const aim = ball ? Math.atan2(ball.z - rest.p.z, rest.p.x - ball.x) : 0;
      look += (clamp(aim, -0.55, 0.55) - look) * (still ? 1 : 0.03);
      head.position.y = rest.p.y + Math.sin(t * 0.75) * 0.22;
      head.rotation.set(rest.r.x + Math.sin(t * 0.5) * 0.03, rest.r.y + look, rest.r.z + Math.sin(t * 0.75 + 0.8) * 0.04);
      head.scale.setScalar(1 + Math.sin(t * 1.1) * 0.012);
    }
  }
  root.add(group);
  update(0, null, null);
  return {
    group, update, sails: sails.sails, breach: breach.spine, breachRadius: (i) => breach.radii[i], 
    /** Tensión de la música: 1 en la brecha, 0 a más de 17 m. */
    tension: (ball) => 1 - smooth(4, 17, Math.abs(ball.z - data.brecha)), wild: wild.map((w) => w.arm.spine),
    dispose() {
      sails.dispose();
      breach.dispose();
      wild.forEach((w) => w.arm.dispose());
      own.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}
