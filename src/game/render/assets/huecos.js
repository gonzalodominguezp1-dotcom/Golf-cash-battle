import * as THREE from 'three';
import { DecorBuilder, decorLevel } from './decorKit.js';
import { THEMES } from '../../themes.js';
import { THEME_DECOR } from '../../themeDecor.js';

// Huecos de la pista (pits), según el tema. SOLO ASPECTO: la física los ve como un polígono sin suelo (inPit) y la
// plataforma ya lleva el recorte (pitRect en course.js). Esto es lo que se ve dentro del recorte y en su borde.
//
// - UNA malla y un material (1 llamada): paredes con estratos que se apagan hacia el fondo, una pestaña que tapa la
//   rendija entre la pared y el corte del césped, el fondo, el remate de aviso del borde y los adornos del tema
//   (vetas de lava en las paredes o carámbanos colgando del borde).
// - Dentro del rectángulo del recorte nada sube de y = 0 (la bola cae en cuanto entra). El remate va FUERA, pegado al
//   suelo (RIM_Y, menos de 1 cm): la bola rueda por encima sin notar nada.
// - Sin rng ni luces (F2). Las irregularidades salen de la posición: el mismo hueco sale siempre igual.
// - La calidad solo cambia cuántas columnas y filas tienen las paredes y cuántos adornos hay.
// - Lo que brilla (aGlow) puede latir: en JS solo cambia un uniforme.

export const PIT_CALLS = 1;
/** Tope de triángulos por metro de contorno del recorte (las paredes y el remate crecen con él). */
export const PIT_BUDGET_PER_M = { low: 24, medium: 34, high: 56 };
/** Antes: caja abierta (4 caras dibujadas), suelo y 2-4 franjas; 4 + 1 + franjas llamadas por hueco. */
export const PIT_OLD_CALLS_BASE = 5;
/** Altura del remate sobre el suelo (m) y tope de lo que puede levantar. */
export const RIM_Y = 0.006;
export const RIM_MAX_Y = 0.01;
/** La pared va así de metida dentro del recorte; la pestaña tapa ese hueco a la altura FLANGE_Y. */
export const PIT_INSET = 0.01;
export const FLANGE_Y = -0.003;

const COL_STEP = { low: 1.0, medium: 0.6, high: 0.4 };
const ROWS = {
  low: [0, 0.15, 0.45, 1.0],
  medium: [0, 0.1, 0.3, 0.6, 1.1],
  high: [0, 0.07, 0.18, 0.32, 0.55, 0.95, 1.5],
};
const ICICLE_SIDES = { low: 3, medium: 4, high: 5 };
const UP = [0, 1, 0];
const TIME_WRAP = 120;

const fixed = (a, b = 0, c = 0) => {
  const v = Math.sin(a * 91.7 + b * 217.3 + c * 53.9 + 5.1) * 24634.6345;
  return v - Math.floor(v);
};
const tmp = new THREE.Color();

/** Color y brillo a `d` metros bajo el borde, entre las paradas [[d, hex, glow], ...] de la ficha. */
function wallPaint(stops, d, shade) {
  let k = 0;
  while (k + 1 < stops.length && stops[k + 1][0] <= d) k++;
  const [d0, c0, g0] = stops[k];
  const [d1, c1, g1] = stops[Math.min(k + 1, stops.length - 1)];
  const t = d1 > d0 ? Math.min(1, Math.max(0, (d - d0) / (d1 - d0))) : 0;
  const color = new THREE.Color(c0).lerp(tmp.set(c1), t).multiplyScalar(shade);
  return { color, glow: g0 + (g1 - g0) * t };
}
const paint = (hex, glow = 0) => ({ color: new THREE.Color(hex), glow });

/** Triángulo que mira hacia `n` (se da la vuelta si hace falta); se salta si no tiene área. */
function face(b, p, q, r, n, cp, cq = cp, cr = cp) {
  const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
  const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const area = Math.hypot(f[0], f[1], f[2]);
  if (area < 1e-7) return;
  const put = (v, c) => b.vertex(v, n, c.color, c.glow);
  put(p, cp);
  if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0) {
    put(q, cq);
    put(r, cr);
  } else {
    put(r, cr);
    put(q, cq);
  }
}
const quad = (b, p, q, r, s, n, cp, cq = cp, cr = cp, cs = cp) => {
  face(b, p, q, r, n, cp, cq, cr);
  face(b, p, r, s, n, cp, cr, cs);
};

/**
 * Qué bordes del recorte llevan remate, con la regla de buildPits: el remate de cada lado se salta si su centro (a
 * 9 cm del borde) queda fuera del contorno de la pista. rect = { x0, x1, z0, z1 } (pitRect).
 */
export function pitEdges(outline, rect) {
  const xs = outline.map((q) => q[0]), zs = outline.map((q) => q[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const inside = (x, z) => !(x < minX || x > maxX || z < minZ || z > maxZ);
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  return {
    z0: inside(cx, rect.z0 - 0.09),
    z1: inside(cx, rect.z1 + 0.09),
    x0: inside(rect.x0 - 0.09, cz),
    x1: inside(rect.x1 + 0.09, cz),
  };
}

/** Material: Lambert con color por vértice y brillo propio que late (uPulse). */
function pitMaterial(pulse) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const uPulse = { value: 1 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPulse = uPulse;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPulse;\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vGlow * uPulse;');
  };
  mat.customProgramCacheKey = () => 'pit-glow';
  mat.userData.uPulse = uPulse;
  mat.userData.pulse = pulse;
  return mat;
}

/**
 * Hueco nuevo. rect = { x0, x1, z0, z1 } del recorte (pitRect), en coordenadas del mundo; el grupo se coloca en su
 * centro. depth = cuánto baja (en el juego, PLATFORM_DEPTH - 0,2). edges = qué bordes llevan remate (pitEdges).
 * Devuelve { group, mesh, update(t) }. mesh.userData.parts dice qué triángulos son de cada parte (para los tests).
 */
export function makePit(rect, { level = 'medium', style, depth = 2.2, edges = { x0: true, x1: true, z0: true, z1: true } } = {}) {
  if (!style) throw new Error('makePit: falta style (theme.decor.pit)');
  const lv = decorLevel(level);
  const w = rect.x1 - rect.x0, d = rect.z1 - rect.z0;
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  const hx = w / 2 - PIT_INSET, hz = d / 2 - PIT_INSET;
  const b = new DecorBuilder();
  const parts = {};
  const mark = (name, fn) => {
    const start = b.pos.length / 9;
    fn();
    parts[name] = [start, b.pos.length / 9 - start];
  };
  const rows = [...ROWS[lv], depth];
  const step = COL_STEP[lv];
  // lados de la pared, en orden alrededor del hueco, con su normal hacia dentro
  const sides = [
    { a: [-hx, -hz], b: [hx, -hz], n: [0, 0, 1] },
    { a: [hx, -hz], b: [hx, hz], n: [-1, 0, 0] },
    { a: [hx, hz], b: [-hx, hz], n: [0, 0, -1] },
    { a: [-hx, hz], b: [-hx, -hz], n: [1, 0, 0] },
  ].map((s) => ({ ...s, len: Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) }));
  const at = (s, u) => [s.a[0] + ((s.b[0] - s.a[0]) * u) / s.len, s.a[1] + ((s.b[1] - s.a[1]) * u) / s.len];
  // profundidad de la fila k en (x, z): las del medio bailan un poco para que los estratos no sean rectos
  const rowDepth = (k, x, z) => {
    if (k === 0) return -FLANGE_Y;
    if (k === rows.length - 1) return depth;
    const gap = Math.min(rows[k] - rows[k - 1], rows[k + 1] - rows[k]);
    return rows[k] + (fixed(x, z, k) - 0.5) * gap * 0.6;
  };
  const shade = (x, z, k) => 1 + (fixed(z * 1.3, x * 0.7, k + 9) - 0.5) * style.shadeJitter;

  mark('walls', () => {
    for (const s of sides) {
      const cols = Math.max(1, Math.ceil(s.len / step));
      for (let j = 0; j < cols; j++) {
        const [px, pz] = at(s, (s.len * j) / cols), [qx, qz] = at(s, (s.len * (j + 1)) / cols);
        for (let k = 0; k + 1 < rows.length; k++) {
          const dp0 = rowDepth(k, px, pz), dq0 = rowDepth(k, qx, qz), dp1 = rowDepth(k + 1, px, pz), dq1 = rowDepth(k + 1, qx, qz);
          quad(
            b,
            [px, -dp0, pz], [qx, -dq0, qz], [qx, -dq1, qz], [px, -dp1, pz], s.n,
            wallPaint(style.wall, dp0, shade(px, pz, k)), wallPaint(style.wall, dq0, shade(qx, qz, k)),
            wallPaint(style.wall, dq1, shade(qx, qz, k + 1)), wallPaint(style.wall, dp1, shade(px, pz, k + 1)),
          );
        }
      }
    }
  });

  // pestaña: del pie de la pared al corte del césped, un pelo por debajo del suelo
  mark('flange', () => {
    const top = paint(style.wall[0][1], style.wall[0][2]);
    const X = w / 2, Z = d / 2, y = FLANGE_Y;
    quad(b, [-X, y, -Z], [X, y, -Z], [hx, y, -hz], [-hx, y, -hz], UP, top);
    quad(b, [X, y, -Z], [X, y, Z], [hx, y, hz], [hx, y, -hz], UP, top);
    quad(b, [X, y, Z], [-X, y, Z], [-hx, y, hz], [hx, y, hz], UP, top);
    quad(b, [-X, y, Z], [-X, y, -Z], [-hx, y, -hz], [-hx, y, hz], UP, top);
  });

  // floor.open (La Estación Orbital): sin fondo, por el hueco se ve el espacio del modelo de Blender
  mark('floor', () => {
    if (style.floor.open) return;
    const f = paint(style.floor.color, style.floor.glow);
    quad(b, [-hx, -depth, -hz], [hx, -depth, -hz], [hx, -depth, hz], [-hx, -depth, hz], UP, f);
  });

  // vetas de lava: zigzag brillante pegado a la pared (3 mm por dentro), lejos de las esquinas
  mark('veins', () => {
    const v = style.veins, n = v.count[lv];
    const perim = sides.reduce((t, s) => t + s.len, 0);
    for (let i = 0; i < n; i++) {
      let u = perim * ((i + 0.5 + (fixed(i, 3.1) - 0.5) * 0.6) / n);
      let s = sides[0];
      for (const side of sides) {
        s = side;
        if (u <= side.len) break;
        u -= side.len;
      }
      u = Math.min(s.len - 0.15, Math.max(0.15, u));
      if (s.len < 0.3) continue;
      const len = v.len * (0.7 + fixed(i, 7.7) * 0.6);
      const pts = [0.02, len * 0.35, len * 0.7, len].map((dd, k) => {
        const du = k === 0 ? 0 : (fixed(i, k, 2.2) - 0.5) * 0.12;
        const [x, z] = at(s, Math.min(s.len - 0.05, Math.max(0.05, u + du)));
        return [x + s.n[0] * 0.003, -dd, z + s.n[2] * 0.003];
      });
      const tang = [(s.b[0] - s.a[0]) / s.len, (s.b[1] - s.a[1]) / s.len];
      const hot = paint(v.color, v.glow), tip = paint(v.color, v.glow * 0.35);
      for (let k = 0; k + 1 < pts.length; k++) {
        const p = pts[k], q = pts[k + 1];
        const wd = (v.width * (1 - k / pts.length)) / 2;
        const off = [tang[0] * wd, 0, tang[1] * wd];
        quad(
          b,
          [p[0] - off[0], p[1], p[2] - off[2]], [p[0] + off[0], p[1], p[2] + off[2]],
          [q[0] + off[0] * 0.6, q[1], q[2] + off[2] * 0.6], [q[0] - off[0] * 0.6, q[1], q[2] - off[2] * 0.6],
          s.n, k === 0 ? hot : tip, k === 0 ? hot : tip, tip, tip,
        );
      }
    }
  });

  // carámbanos: conos que cuelgan del borde, por dentro de la pared
  mark('icicles', () => {
    const ic = style.icicles, n = ic.count[lv];
    const perim = sides.reduce((t, s) => t + s.len, 0);
    for (let i = 0; i < n; i++) {
      let u = perim * ((i + 0.5 + (fixed(i, 5.3) - 0.5) * 0.7) / n);
      let s = sides[0];
      for (const side of sides) {
        s = side;
        if (u <= side.len) break;
        u -= side.len;
      }
      if (s.len < 0.3) continue;
      u = Math.min(s.len - 0.12, Math.max(0.12, u));
      const r = ic.radius * (0.7 + fixed(i, 1.9) * 0.6);
      const len = ic.len[0] + (ic.len[1] - ic.len[0]) * fixed(i, 4.4);
      const [x, z] = at(s, u);
      const base = [x + s.n[0] * (r + 0.004), FLANGE_Y - 0.001, z + s.n[2] * (r + 0.004)];
      b.revolve([[0, -len], [r, 0]], ICICLE_SIDES[lv], base, [paint(ic.tip, ic.glow), paint(ic.color, ic.glow * 0.5)], fixed(i, 8.8) * 6);
    }
  });

  // remate de aviso: línea que brilla en el borde y franjas en diagonal con el canto de fuera roto
  mark('rim', () => {
    const r = style.rim;
    const list = [
      ['z0', w, (u, off) => [u, RIM_Y, -d / 2 - off]],
      ['z1', w, (u, off) => [u, RIM_Y, d / 2 + off]],
      ['x0', d, (u, off) => [-w / 2 - off, RIM_Y, u]],
      ['x1', d, (u, off) => [w / 2 + off, RIM_Y, u]],
    ];
    list.forEach(([key, L, P], e) => {
      if (!edges[key]) return;
      const h = L / 2;
      const line = paint(r.edge, r.edgeGlow);
      quad(b, P(-h, 0), P(h, 0), P(h, r.edgeW), P(-h, r.edgeW), UP, line);
      const clamp = (u) => Math.min(h, Math.max(-h, u));
      const outer = (u) => r.width + (fixed(u * 7.3, e * 3.7) - 0.5) * 2 * r.jag;
      const half = r.stripe / 2;
      const count = Math.ceil((L + r.slant) / half) + 1;
      for (let m = 0; m < count; m++) {
        const ta = -h - r.slant + m * half, tb = ta + half;
        if (tb + r.slant <= -h || ta >= h) continue;
        const c = m % 2 === 0 ? paint(r.a, r.aGlow) : paint(r.b, r.bGlow);
        const ia = clamp(ta), ib = clamp(tb), oa = clamp(ta + r.slant), ob = clamp(tb + r.slant);
        quad(b, P(ia, r.edgeW), P(ib, r.edgeW), P(ob, outer(ob)), P(oa, outer(oa)), UP, c);
      }
    });
  });

  const geo = b.geometry();
  const mat = pitMaterial(style.pulse);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'pit';
  mesh.receiveShadow = true;
  mesh.userData.parts = parts;
  const group = new THREE.Group();
  group.name = 'pit';
  group.position.set(cx, 0, cz);
  group.add(mesh);
  const phase = cx * 1.3 + cz * 0.7;
  return {
    group,
    mesh,
    update(t) {
      const tt = t % TIME_WRAP;
      mat.userData.uPulse.value = 1 + Math.sin(tt * style.pulse.speed + phase) * style.pulse.amount;
    },
  };
}

/** Fichas por tema (se moverán a themeDecor.js como `pit`). Cada tema lleva todo lo suyo, sin herencia. */
// las fichas viven en themeDecor.js (theme.decor.pit): aquí solo se leen, por id de tema
export const PIT_FICHAS = Object.fromEntries(Object.entries(THEME_DECOR).filter(([, d]) => d.pit).map(([id, d]) => [id, d.pit]));

/** Ficha del hueco del tema: la de theme.decor.pit o la de PIT_FICHAS (las mismas, leídas de themeDecor.js por id) (null si el tema no tiene). */
export function pitStyleOf(theme) {
  if (theme?.decor?.pit) return theme.decor.pit;
  const id = Object.keys(THEMES).find((k) => THEMES[k] === theme);
  return PIT_FICHAS[id] ?? null;
}
