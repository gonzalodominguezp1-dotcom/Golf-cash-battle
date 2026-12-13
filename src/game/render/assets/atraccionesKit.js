import * as THREE from 'three';

// Piezas comunes de los molinos (molinos.js) y los loopings (loopings.js). Todo se escribe en un DecorBuilder
// (decorKit.js): triángulos sueltos con normal, color y brillo propio. Sin aspecto propio y sin rng.
// Regla: cada cara recibe la dirección «de fuera» y se gira sola si hace falta; así nunca queda una normal del revés.
// Las caras degeneradas (más finas que EPS) no se escriben.

export const TAU = Math.PI * 2;
const EPS = 1e-8;

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (v) => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};
/** Base (u, v) perpendicular a `n`. */
export const basis = (n) => {
  const u = unit(Math.abs(n[1]) > 0.9 ? cross([1, 0, 0], n) : cross([0, 1, 0], n));
  return [u, cross(n, u)];
};

export const paint = (hex, glow = 0) => ({ color: new THREE.Color(hex), glow });
export const shade = (hex, k, glow = 0) => ({ color: new THREE.Color(hex).multiplyScalar(k), glow });

/** Triángulo con una normal por vértice (sombreado liso). Si el giro no casa con las normales, se le da la vuelta. */
export function smoothTri(b, p, q, r, np, nq, nr, cp, cq = cp, cr = cp) {
  const g = cross(sub(q, p), sub(r, p));
  if (Math.hypot(g[0], g[1], g[2]) < EPS) return;
  if (dot(g, add(add(np, nq), nr)) < 0) {
    [q, r, nq, nr, cq, cr] = [r, q, nr, nq, cr, cq];
  }
  b.vertex(p, np, cp.color, cp.glow);
  b.vertex(q, nq, cq.color, cq.glow);
  b.vertex(r, nr, cr.color, cr.glow);
}

/** Triángulo plano que mira hacia `out`. */
export function flatTri(b, p, q, r, out, c) {
  let g = cross(sub(q, p), sub(r, p));
  const len = Math.hypot(g[0], g[1], g[2]);
  if (len < EPS) return;
  if (dot(g, out) < 0) {
    [q, r] = [r, q];
    g = mul(g, -1);
  }
  const n = mul(g, 1 / len);
  b.vertex(p, n, c.color, c.glow);
  b.vertex(q, n, c.color, c.glow);
  b.vertex(r, n, c.color, c.glow);
}
/** Cuadrilátero plano p, q, r, s (en orden alrededor) que mira hacia `out`. */
export function flatQuad(b, p, q, r, s, out, c) {
  flatTri(b, p, q, r, out, c);
  flatTri(b, p, r, s, out, c);
}

/** Caja alineada con los ejes. skip: caras que no se escriben ('bottom', 'top', '-x', '+x', '-z', '+z'). */
export function cuboid(b, [x0, x1], [y0, y1], [z0, z1], c, { skip = [], top = c } = {}) {
  const P = (x, y, z) => [x, y, z];
  const faces = {
    bottom: [[P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], [0, -1, 0], c],
    top: [[P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], [0, 1, 0], top],
    '-x': [[P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], [-1, 0, 0], c],
    '+x': [[P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], [1, 0, 0], c],
    '-z': [[P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], [0, 0, -1], c],
    '+z': [[P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], [0, 0, 1], c],
  };
  for (const [name, [pts, out, col]] of Object.entries(faces)) if (!skip.includes(name)) flatQuad(b, ...pts, out, col);
}

/**
 * Barra recta de p a q, de sección rectangular: `hu` de medio ancho hacia `side` y `hv` hacia la otra dirección.
 * caps: tapas [en p, en q].
 */
export function beam(b, p, q, hu, hv, c, { side = null, caps = [true, true] } = {}) {
  const t = unit(sub(q, p));
  const u = side ? unit(sub(side, mul(t, dot(side, t)))) : basis(t)[0];
  const v = cross(t, u);
  const ring = (o) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, d]) => add(add(o, u, a * hu), v, d * hv));
  const A = ring(p), B = ring(q);
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4, mid = add(add(A[k], A[j]), mul(p, -2));
    flatQuad(b, A[k], A[j], B[j], B[k], mid, c);
  }
  if (caps[0]) flatQuad(b, A[0], A[1], A[2], A[3], mul(t, -1), c);
  if (caps[1]) flatQuad(b, B[0], B[1], B[2], B[3], t, c);
}

/**
 * Cuerpo de revolución alrededor del eje `w` que pasa por `o`. profile = [[r, h], ...]; color(k) por tramo.
 * Los radios 0 cierran en punta.
 */
export function revolve(b, o, w, profile, sides, color) {
  const [u, v] = basis(w);
  const at = (r, h, a) => add(add(add(o, w, h), u, Math.cos(a) * r), v, Math.sin(a) * r);
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, h0] = profile[k], [r1, h1] = profile[k + 1];
    const len = Math.hypot(r1 - r0, h1 - h0) || 1, out = (h1 - h0) / len, along = (r0 - r1) / len;
    const c = color(k);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU, d = ((j + 1) / sides) * TAU;
      const na = add(mul(add(mul(u, Math.cos(a)), v, Math.sin(a)), out), w, along);
      const nd = add(mul(add(mul(u, Math.cos(d)), v, Math.sin(d)), out), w, along);
      smoothTri(b, at(r0, h0, a), at(r1, h1, a), at(r0, h0, d), na, na, nd, c);
      smoothTri(b, at(r0, h0, d), at(r1, h1, a), at(r1, h1, d), nd, na, nd, c);
    }
  }
}

/** Gema cerrada (dos pirámides de `sides` caras) a lo largo del eje `w`: punta a `up` y a `down` del centro `c`. */
export function gem(b, c, w, radius, up, down, sides, top, low = top) {
  const [u, v] = basis(w);
  const rim = (j) => add(add(c, u, Math.cos((j / sides) * TAU) * radius), v, Math.sin((j / sides) * TAU) * radius);
  const hi = add(c, w, up), lo = add(c, w, -down);
  for (let j = 0; j < sides; j++) {
    const p = rim(j), q = rim(j + 1);
    flatTri(b, p, q, hi, sub(add(add(p, q), hi), mul(c, 3)), top);
    flatTri(b, p, q, lo, sub(add(add(p, q), lo), mul(c, 3)), low);
  }
}

/**
 * Tubo liso por los puntos `pts`, con los anillos en el plano (us[i], vs[i]) (perpendicular al recorrido).
 * color(i) por tramo; caps cierra las puntas.
 */
export function tube(b, pts, us, vs, radius, sides, color, { caps = true } = {}) {
  const ring = (i) => Array.from({ length: sides }, (_, j) => {
    const a = (j / sides) * TAU, n = add(mul(us[i], Math.cos(a)), vs[i], Math.sin(a));
    return { p: add(pts[i], n, radius), n };
  });
  let prev = ring(0);
  for (let i = 0; i + 1 < pts.length; i++) {
    const next = ring(i + 1), c = color(i);
    for (let j = 0; j < sides; j++) {
      const a = prev[j], d = prev[(j + 1) % sides], e = next[j], f = next[(j + 1) % sides];
      smoothTri(b, a.p, e.p, d.p, a.n, e.n, d.n, c);
      smoothTri(b, d.p, e.p, f.p, d.n, e.n, f.n, c);
    }
    prev = next;
  }
  if (!caps) return;
  for (const [i, k] of [[0, 1], [pts.length - 1, pts.length - 2]]) {
    const r = ring(i), out = sub(pts[i], pts[k]);
    for (let j = 1; j + 1 < sides; j++) flatTri(b, r[0].p, r[j].p, r[j + 1].p, out, color(Math.min(i, pts.length - 2)));
  }
}

/** Da la vuelta en z (espejo) a lo ya escrito: posiciones y normales, y cambia el giro de cada triángulo. */
export function mirrorZ(b) {
  for (let i = 2; i < b.pos.length; i += 3) {
    b.pos[i] = -b.pos[i];
    b.nor[i] = -b.nor[i];
  }
  const swap = (arr, size, t) => {
    const a = (t * 3 + 1) * size, c = (t * 3 + 2) * size;
    for (let k = 0; k < size; k++) [arr[a + k], arr[c + k]] = [arr[c + k], arr[a + k]];
  };
  for (let t = 0; t < b.pos.length / 9; t++) {
    swap(b.pos, 3, t);
    swap(b.nor, 3, t);
    swap(b.col, 3, t);
    swap(b.glow, 1, t);
  }
}

/**
 * Transparencia al tapar la bola: cada material baja hasta `opacity` (0,1..1), deja de escribir profundidad y, si
 * tenía brillo (emissiveIntensity > 0), lo baja como antes. Devuelve fade(opacity).
 */
export function fader(mats) {
  const entries = mats.map((mat) => ({ mat, opacity: mat.opacity, depthWrite: mat.depthWrite, emissive: mat.emissive && mat.emissive.getHex() ? mat.emissiveIntensity : 0 }));
  for (const e of entries) e.mat.transparent = true;
  return (opacity) => {
    for (const e of entries) {
      e.mat.opacity = e.opacity * opacity;
      e.mat.depthWrite = opacity > 0.95 ? e.depthWrite : false;
      if (e.emissive > 0) e.mat.emissiveIntensity = e.emissive * (0.15 + (0.85 * (opacity - 0.1)) / 0.9);
    }
  };
}
