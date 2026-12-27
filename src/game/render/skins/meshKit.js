import * as THREE from 'three';

// Taller de mallas de los objetos del hoyo (`HoleProp`): junta piezas (rejillas suaves, tubos, púas, facetas) en UNA
// geometría, que se dibuja en una sola llamada. Cada vértice lleva `color` (lineal) y los datos que pida su shader:
// `aLook` (u, v, material, brillo) y `aRig` (hueso, mandíbula).

const lin = new THREE.Color();
/** '#rrggbb' -> [r, g, b] lineal. */
export const rgb = (hex) => lin.set(hex).toArray();
export const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const DEFAULTS = { color: [1, 1, 1], look: [0, 0, 0, 0], rig: [0, 0] };

export class MeshKit {
  constructor() {
    this.p = []; this.n = []; this.c = []; this.l = []; this.r = [];
  }

  /** `v`: { p, n, color, look, rig }. */
  #vertex(v) {
    this.p.push(...v.p); this.n.push(...v.n); this.c.push(...(v.color ?? DEFAULTS.color)); this.l.push(...(v.look ?? DEFAULTS.look)); this.r.push(...(v.rig ?? DEFAULTS.rig));
  }

  /** Triángulo de cara plana cuya normal se aleja de `inside`. `style(i)`: datos de cada vértice. */
  facet(a, b, c, inside, style) {
    let n = unit(cross(sub(b, a), sub(c, a)));
    const mid = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const out = dot(n, sub(mid, inside)) >= 0;
    if (!out) n = [-n[0], -n[1], -n[2]];
    const s = [0, 1, 2].map((i) => ({ ...(typeof style === 'function' ? style(i) : style) }));
    const pts = [a, b, c];
    for (const i of out ? [0, 1, 2] : [0, 2, 1]) this.#vertex({ ...s[i], p: pts[i], n });
  }

  /**
   * Rejilla suave P[fila][columna]. `centers[fila]`: punto interior (decide el lado de fuera); `closed`: la última
   * columna se une con la primera; `style(fila, columna)`: datos del vértice.
   */
  grid(P, centers, closed, style) {
    const R = P.length, C = P[0].length, N = [];
    for (let i = 0; i < R; i++) {
      N.push([]);
      for (let j = 0; j < C; j++) {
        const l = closed ? P[i][(j + C - 1) % C] : P[i][Math.max(0, j - 1)], r = closed ? P[i][(j + 1) % C] : P[i][Math.min(C - 1, j + 1)];
        let n = cross(sub(r, l), sub(P[Math.min(R - 1, i + 1)][j], P[Math.max(0, i - 1)][j]));
        if (Math.hypot(...n) < 1e-9) n = sub(P[i][j], centers[i]);
        n = unit(n);
        if (dot(n, sub(P[i][j], centers[i])) < 0) n = [-n[0], -n[1], -n[2]];
        N[i].push(n);
      }
    }
    const V = (i, j) => ({ ...style(i, j), p: P[i][j % C], n: N[i][j % C] });
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < (closed ? C : C - 1); j++) {
      const a = V(i, j), b = V(i, j + 1), c = V(i + 1, j), d = V(i + 1, j + 1);
      const flip = dot(cross(sub(b.p, a.p), sub(c.p, a.p)), a.n) + dot(cross(sub(d.p, b.p), sub(c.p, b.p)), d.n) < 0;
      for (const v of flip ? [a, c, b, b, c, d] : [a, b, c, b, d, c]) this.#vertex(v);
    }
  }

  /** Tubo por los puntos `pts` con radios `rad`; `flat`: aplastado en su segundo eje. `style(k 0..1, j)`. */
  tube(pts, rad, sides, style, flat = 1, up = [0, 1, 0]) {
    const P = pts.map((p, i) => {
      const t = unit(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      const s = unit(cross(t, up)), b = cross(s, t);
      return Array.from({ length: sides }, (_, j) => {
        const a = (j / sides) * Math.PI * 2;
        return add(add(p, s, Math.cos(a) * rad[i] * flat), b, Math.sin(a) * rad[i]);
      });
    });
    this.grid(P, pts, true, (i, j) => style(i / (pts.length - 1), j / sides));
  }

  /** Púa: hoja de sección en rombo, de `base` a `tip`. `wide`: medio ancho (vector); `thick`: medio grueso (vector). */
  spike(base, tip, wide, thick, low, high) {
    const w1 = add(base, wide), w2 = add(base, wide, -1), t1 = add(base, thick), t2 = add(base, thick, -1);
    const mid = add(base, sub(tip, base), 0.25);
    for (const [a, b] of [[w1, t1], [t1, w2], [w2, t2], [t2, w1]]) this.facet(a, b, tip, mid, (i) => (i === 2 ? high : low));
  }

  /** Bola o elipsoide con radios `r`, facetada (`flat`) o suave. */
  ball(c, r, cols, rows, style, flat = false) {
    const P = [];
    for (let i = 0; i <= rows; i++) {
      const a = (i / rows) * Math.PI, y = Math.cos(a), s = Math.sin(a);
      P.push(Array.from({ length: cols }, (_, j) => { const b = (j / cols) * Math.PI * 2; return [c[0] + Math.cos(b) * s * r[0], c[1] + y * r[1], c[2] + Math.sin(b) * s * r[2]]; }));
    }
    if (!flat) return this.grid(P, P.map(() => c), true, () => style);
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const k = (j + 1) % cols;
      if (i > 0) this.facet(P[i][j], P[i][k], P[i + 1][j], c, style);
      if (i < rows - 1) this.facet(P[i][k], P[i + 1][k], P[i + 1][j], c, style);
    }
  }

  /** Geometría final; quien la recibe la libera. */
  build() {
    const g = new THREE.BufferGeometry();
    for (const [name, a, k] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['aLook', this.l, 4], ['aRig', this.r, 2]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), k));
    return g;
  }
}
