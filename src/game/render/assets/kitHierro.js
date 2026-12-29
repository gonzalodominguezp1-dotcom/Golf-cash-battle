import * as THREE from 'three';

// Piezas de hierro de La Fortaleza de los Espectros (rastrillo.js, portalJaula.js, espectro.js), sobre un DecorBuilder.
// Cada cara se da con la dirección hacia la que mira: el orden de los puntos no importa.

const TAU = Math.PI * 2;
export const paint = (hex, k = 1, glow = 0) => ({ color: new THREE.Color(hex).multiplyScalar(k), glow });
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

export function tri(b, p, q, r, out, c0, c1 = c0, c2 = c0) {
  const n = cross(sub(q, p), sub(r, p)), l = Math.hypot(...n);
  if (l < 1e-10) return;
  const up = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0, f = n.map((v) => (up ? v : -v) / l);
  for (const [v, c] of up ? [[p, c0], [q, c1], [r, c2]] : [[p, c0], [r, c2], [q, c1]]) b.vertex(v, f, c.color, c.glow);
}
/** p, q con el color c; r, s con el color d. */
export function quad(b, p, q, r, s, out, c, d = c) {
  tri(b, p, q, r, out, c, c, d);
  tri(b, p, r, s, out, c, d, d);
}

/** Caja cerrada [x0, x1], [y0, y1], [z0, z1]. */
export function box(b, [x0, x1], [y0, y1], [z0, z1], c, top = c) {
  quad(b, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], c);
  quad(b, [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], c);
  quad(b, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], c);
  quad(b, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], c);
  quad(b, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], top);
  quad(b, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], c);
}

/** Barra redonda por los puntos, con las puntas cerradas; radii = un radio o uno por punto. closed: la última se une a la primera. */
export function bar(b, pts, radii, sides, c, { closed = false, colors = null } = {}) {
  const n = pts.length, at = (i) => (closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
  let ref = null;
  const rings = pts.map((p, i) => {
    const t = unit(sub(pts[at(i + 1)], pts[at(i - 1)]));
    // la referencia se arrastra de aro en aro: así la barra no se retuerce
    ref = ref && Math.abs(ref[0] * t[0] + ref[1] * t[1] + ref[2] * t[2]) < 0.95 ? ref : Math.abs(t[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
    const u = unit(cross(ref, t)), v = cross(t, u);
    ref = v;
    const r = Array.isArray(radii) ? radii[i] : radii;
    return Array.from({ length: sides }, (_, k) => { const a = (k / sides) * TAU, d = add([0, 0, 0], u, Math.cos(a)).map((x, q) => x + v[q] * Math.sin(a)); return { p: add(p, d, r), n: d }; });
  });
  const col = (i) => colors?.[i] ?? c;
  for (let i = 0; i + 1 < n + (closed ? 1 : 0); i++) {
    const A = rings[i], B = rings[(i + 1) % n], ca = col(i), cb = col((i + 1) % n);
    // si el último aro no cae sobre el primero, se busca el giro que menos se separa
    let turn = 0;
    if (closed && i === n - 1) {
      let best = Infinity;
      for (let k = 0; k < sides; k++) { const d = Math.hypot(...sub(A[0].p, B[k].p)); if (d < best) { best = d; turn = k; } }
    }
    for (let k = 0; k < sides; k++) {
      const p = A[k], q = A[(k + 1) % sides], r = B[(k + 1 + turn) % sides], s = B[(k + turn) % sides];
      const face = (...vs) => {
        const [x, y, z] = vs, f = cross(sub(y[0].p, x[0].p), sub(z[0].p, x[0].p)), m = add(add(x[0].n, y[0].n), z[0].n);
        if (Math.hypot(...f) < 1e-10) return;
        for (const [w, cc] of f[0] * m[0] + f[1] * m[1] + f[2] * m[2] >= 0 ? [x, y, z] : [x, z, y]) b.vertex(w.p, w.n, cc.color, cc.glow);
      };
      face([p, ca], [q, ca], [r, cb]);
      face([p, ca], [r, cb], [s, cb]);
    }
  }
  if (closed) return;
  for (const [ring, i, j] of [[rings[0], 0, 1], [rings[n - 1], n - 1, n - 2]]) {
    const out = sub(pts[i], pts[j]);
    for (let k = 1; k + 1 < sides; k++) tri(b, ring[0].p, ring[k].p, ring[k + 1].p, out, col(i));
  }
}
/** Aro tumbado de radio R alrededor del eje vertical. */
export const ring = (b, [x, y, z], R, r, steps, sides, c) => bar(b, Array.from({ length: steps }, (_, k) => [x + Math.cos((k / steps) * TAU) * R, y, z + Math.sin((k / steps) * TAU) * R]), r, sides, c, { closed: true });

/** Punta de cuatro caras de `base` a `tip`; la base va clavada en otra pieza. */
export function spike(b, base, tip, w, c0, c1 = c0) {
  const t = unit(sub(tip, base)), u = unit(cross(Math.abs(t[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0], t)), v = cross(t, u);
  const at = (k) => add(add(base, u, Math.cos((k * TAU) / 4) * w), v, Math.sin((k * TAU) / 4) * w);
  for (let k = 0; k < 4; k++) tri(b, at(k), at(k + 1), tip, sub(add(at(k), at(k + 1)), add(base, base)), c0, c0, c1);
}

/** Cadena recta de eslabones de a a c: rombos de canto y tumbados por turnos. size = medio ancho del eslabón (m). */
export function chain(b, a, c, size, one, two = one) {
  const d = sub(c, a), len = Math.hypot(...d), t = unit(d), u = unit(cross(Math.abs(t[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0], t)), v = cross(t, u);
  const n = Math.max(1, Math.round(len / (size * 3.2))), h = (len / n) * 0.62;
  for (let k = 0; k < n; k++) {
    const m = add(a, d, (k + 0.5) / n), [w, s] = k % 2 ? [u, v] : [v, u], col = k % 2 ? one : two;
    const wide = [add(m, w, size), add(m, w, -size)], thin = [add(m, s, size * 0.35), add(m, s, -size * 0.35)], ends = [add(m, t, h), add(m, t, -h)];
    for (const W of wide) for (const S of thin) for (const E of ends) tri(b, W, S, E, sub(add(W, S), add(m, m)), col);
  }
}
