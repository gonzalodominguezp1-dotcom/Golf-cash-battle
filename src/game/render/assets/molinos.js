import * as THREE from 'three';
import { DecorBuilder, decorLevel, glowLambert } from './decorKit.js';
import { makeMuleta } from './ventasPiezas.js';
import { TAU, beam, cuboid, fader, flatQuad, gem, mirrorZ, paint, revolve, shade } from './atraccionesKit.js';

// Molino de minigolf por tema (laboratorio, 2026-12-01). SOLO ASPECTO: la física y las paredes no leen nada de aquí.
//
// - Familias (theme.decor.mill.kind):
//   wood   casa de madera de tablas sobre zócalo de piedra, tejado de paja a cuatro aguas, contraventanas y aspas de
//          celosía con lona a rayas
//   tower  torre encalada con esquinas de sillar, banda pintada, tejado de teja, farol sobre la puerta y bombillas en las
//          aspas (de noche)
//   neon   paneles oscuros con aristas, bandas y tejado de luz, rótulo sobre la puerta y aspas con celdas de luz
// - Lo que se ve es lo que choca: el paso de la puerta tiene sus paredes justo en ±(w/2 - WALL_HALF) hasta el dintel
//   (MILL_DOOR_H) y en todo el fondo; nada entra en el paso ni sale del grueso de las paredes del molino por debajo
//   del dintel. Las velas de las aspas ocupan lo mismo que antes y giran igual (blade 0 hacia abajo en rotación 0).
// - DOS mallas y dos materiales propios: el cuerpo (quieto) y el buje con las aspas (gira). Se transparentan juntas
//   cuando la bola está dentro o el molino la tapa, como antes.
// - La luz (PointLight, fase F2) es la de antes: mismo color, intensidad, alcance y sitio.
// - Sin rng: todo sale de la ficha, del molino y de la calidad (que solo cambia caras y adornos).

export const MILL_KINDS = ['wood', 'tower', 'neon'];
export const MILL_CALLS = 2;
/**
 * Tope de triángulos por molino (cuerpo + aspas). Hoy: 800-870 en Bajo, 1.050-1.140 en Medio y 1.120-1.240 en Alto.
 * Antes: 220-244 triángulos, pero en 16-18 llamadas (ahora 2): en el móvil pesan más las llamadas.
 */
export const MILL_BUDGET = { low: 950, medium: 1250, high: 1350 };
/** Medidas de siempre (m). */
export const MILL_W = 1.9;
export const MILL_H = 1.6;
export const MILL_DOOR_H = 0.55;
export const MILL_BLADE_LEN = 1.3;
const HUB_Y = MILL_BLADE_LEN + 0.12;
const ROOF_H = 0.85;

const SIDES = { low: 8, medium: 10, high: 12 };
const BARS = { low: 3, medium: 4, high: 5 };
const STONE = { low: 0.34, medium: 0.26, high: 0.2 };
const ROWS = { low: 3, medium: 4, high: 5 };

// Fichas por estilo de atracción, para un tema sin la suya (theme.decor.mill).
const FALLBACK = {
  wood: {
    kind: 'wood', base: 0x9a958a, body: 0xa8713f, bodyAlt: 0x8f5c30, trim: 0x5e3b1e, roof: 0x8a5a30, roofAlt: 0x7a4c28,
    window: 0x4a6fa5, windowGlow: 0, door: 0x3a2a1e, arm: 0x7a4a24, sail: 0xfff6e0, sailAlt: 0xf0e2c4, cap: 0x5a3a24, tip: null, edge: null, glow: 0, bulbs: false,
  },
  tower: {
    kind: 'tower', base: 0x8f8a84, body: 0xf4efe6, bodyAlt: 0x3d8bff, trim: 0xb8b0a4, roof: 0xd8433a, roofAlt: 0xb0342e,
    window: 0x4a6fa5, windowGlow: 0, door: 0x3a3238, arm: 0x7a4a24, sail: 0xfff6e0, sailAlt: 0xf0e2c4, cap: 0x3d3d5c, tip: null, edge: null, glow: 0, bulbs: false,
  },
  night: {
    kind: 'tower', base: 0x6f6a78, body: 0xd9d2c5, bodyAlt: 0x3f5a8a, trim: 0x8a8496, roof: 0xb8403a, roofAlt: 0x8f2f2c,
    window: 0xffc46b, windowGlow: 1, door: 0x2a2630, arm: 0x5a3a24, sail: 0xe8dcc0, sailAlt: 0xc9b48a, cap: 0x3d3d5c, tip: 0xffd27a, edge: null, glow: 0.9, bulbs: true,
  },
};

/** Ficha del molino del tema; sin ella, la de su estilo de atracciones (attractions.js). */
export function millStyleOf(theme) {
  if (theme.decor?.mill) return theme.decor.mill;
  if (theme.neon) {
    const [a, b, c] = theme.neon;
    return {
      kind: 'neon', base: 0x0e0c1e, body: 0x14122a, bodyAlt: 0x1d1a3a, trim: 0x2c2a4a, roof: 0x1d0f33, roofAlt: 0x26143f,
      window: c, windowGlow: 0.9, door: 0x0a0914, arm: 0x222244, sail: 0x1a1830, sailAlt: b, cap: a, tip: b, edge: a, glow: 0.9, bulbs: false,
    };
  }
  const night = theme.attractions ? theme.attractions === 'night' : theme.lanterns || theme.stars;
  return night || theme.caldera ? FALLBACK.night : theme.woodMill ? FALLBACK.wood : FALLBACK.tower;
}

// ---------- cuerpo ----------

/** Franjas de las paredes, de abajo arriba: [y0, y1, papel]. Siempre hay un corte en MILL_DOOR_H. */
function bandsOf(kind) {
  if (kind === 'wood') {
    const out = [[0, 0.2, 'stone'], [0.2, 0.4, 'stone']];
    for (let y = 0.4, k = 0; y < MILL_H - 1e-6; y += 0.15, k++) out.push([y, Math.min(MILL_H, y + 0.15), k % 2 ? 'alt' : 'body']);
    return out;
  }
  if (kind === 'tower') return [[0, 0.18, 'stone'], [0.18, 0.36, 'stone'], [0.36, MILL_DOOR_H, 'body'], [MILL_DOOR_H, 1.32, 'body'], [1.32, 1.4, 'alt'], [1.4, MILL_H, 'body']];
  return [[0, 0.06, 'edge'], [0.06, MILL_DOOR_H, 'panel'], [MILL_DOOR_H, 1.0, 'panel'], [1.0, 1.05, 'edge'], [1.05, MILL_H, 'panel']];
}

function body(b, s, L, wm) {
  const door = wm.w / 2 - 0.15, X = MILL_W / 2, H = MILL_H;
  const zf = 0.05, zb = -wm.depth - 0.05, zc = (zf + zb) / 2;
  const trim = paint(s.trim), edge = s.edge == null ? null : paint(s.edge, s.glow);
  const roleColor = (role, i, row) => {
    if (role === 'stone') return shade(s.base, [1, 0.84, 0.92][(i + row * 2) % 3]);
    if (role === 'alt') return paint(s.bodyAlt);
    if (role === 'edge') return edge;
    if (role === 'panel') return i % 2 ? paint(s.bodyAlt) : paint(s.body);
    return paint(s.body);
  };
  const blockOf = (role) => (role === 'stone' ? STONE[L] : role === 'panel' ? 0.38 : 0);

  /** Pared: tramo [a0, a1] a lo largo, de y0 a y1; at(a, y) da el punto; colores por bloque. */
  const wall = (a0, a1, y0, y1, row, role, at, out) => {
    const w = blockOf(role), n = w ? Math.max(1, Math.round((a1 - a0) / w)) : 1;
    for (let i = 0; i < n; i++) {
      const p = a0 + ((a1 - a0) * i) / n, q = a0 + ((a1 - a0) * (i + 1)) / n;
      flatQuad(b, at(p, y0), at(q, y0), at(q, y1), at(p, y1), out, roleColor(role, i, row));
    }
  };
  bandsOf(s.kind).forEach(([y0, y1, role], row) => {
    const spans = y1 <= MILL_DOOR_H + 1e-9 ? [[-X, -door], [door, X]] : [[-X, X]];
    for (const [a0, a1] of spans) {
      wall(a0, a1, y0, y1, row, role, (a, y) => [a, y, zf], [0, 0, 1]);
      wall(a0, a1, y0, y1, row, role, (a, y) => [a, y, zb], [0, 0, -1]);
    }
    for (const sx of [-1, 1]) wall(zb, zf, y0, y1, row, role, (a, y) => [sx * X, y, a], [sx, 0, 0]);
  });

  // paso de la puerta: paredes de dentro en ±door y techo en el dintel
  const dark = paint(s.door), darker = shade(s.door, 0.8);
  for (const sx of [-1, 1]) flatQuad(b, [sx * door, 0, zf], [sx * door, 0, zb], [sx * door, MILL_DOOR_H, zb], [sx * door, MILL_DOOR_H, zf], [-sx, 0, 0], dark);
  const ceil = (x0, x1, c) => flatQuad(b, [x0, MILL_DOOR_H, zf], [x1, MILL_DOOR_H, zf], [x1, MILL_DOOR_H, zb], [x0, MILL_DOOR_H, zb], [0, -1, 0], c);
  if (edge) {
    ceil(-door, -0.04, darker);
    ceil(-0.04, 0.04, edge);
    ceil(0.04, door, darker);
  } else ceil(-door, door, darker);

  // esquinas: postes de madera, sillares o aristas de luz (sobresalen menos de 5 cm)
  for (const sx of [-1, 1]) {
    for (const z of [zf, zb]) {
      if (s.kind === 'neon') beam(b, [sx * X, 0, z], [sx * X, H, z], 0.02, 0.02, edge, { caps: [false, true] });
      else if (s.kind === 'wood') beam(b, [sx * X, 0.4, z], [sx * X, H, z], 0.045, 0.045, trim, { side: [1, 0, 0], caps: [false, true] });
      else {
        const n = L === 'low' ? 3 : 5;
        for (let k = 0; k < n; k++) {
          const y0 = 0.36 + ((H - 0.36) * k) / n, y1 = 0.36 + ((H - 0.36) * (k + 1)) / n;
          const w = k % 2 ? 0.035 : 0.045;
          beam(b, [sx * X, y0, z], [sx * X, y1, z], w, w, k % 2 ? shade(s.trim, 0.82) : trim, { side: [1, 0, 0], caps: [false, k === n - 1] });
        }
      }
    }
  }
  if (s.kind === 'neon') {
    for (const z of [zf, zb]) beam(b, [-X, H, z], [X, H, z], 0.02, 0.02, edge, { caps: [false, false] });
    for (const sx of [-1, 1]) beam(b, [sx * X, H, zb], [sx * X, H, zf], 0.02, 0.02, edge, { caps: [false, false] });
  }

  // marcos de la puerta delante (como antes) y detrás; el poste por dentro queda en la pared del paso
  for (const [z0, z1, out] of [[0.02, 0.1, 1], [zb - 0.05, zb + 0.03, -1]]) {
    const skip = ['bottom', out > 0 ? '-z' : '+z'];
    const frame = edge ?? trim;
    cuboid(b, [door, door + 0.08], [0, 0.6], [z0, z1], frame, { skip });
    cuboid(b, [-door - 0.08, -door], [0, 0.6], [z0, z1], frame, { skip });
    cuboid(b, [-door - 0.08, door + 0.08], [0.56, 0.64], [z0, z1], frame, { skip: [out > 0 ? '-z' : '+z'] });
  }

  // ventanas: cristal, marco, alféizar y cruz (delante y, salvo en Bajo, detrás)
  const pane = paint(s.window, s.windowGlow ?? 0);
  for (const out of L === 'low' ? [1] : [1, -1]) {
    const z = out > 0 ? zf : zb, zz = (d) => (out > 0 ? [z, z + d] : [z - d, z]), skip = [out > 0 ? '-z' : '+z'];
    for (const wx of [-0.55, 0.55]) {
      const pz = z + out * 0.004;
      flatQuad(b, [wx - 0.14, 0.99, pz], [wx + 0.14, 0.99, pz], [wx + 0.14, 1.31, pz], [wx - 0.14, 1.31, pz], [0, 0, out], pane);
      cuboid(b, [wx - 0.17, wx + 0.17], [1.31, 1.35], zz(0.03), trim, { skip });
      cuboid(b, [wx - 0.19, wx + 0.19], [0.95, 0.99], zz(0.05), trim, { skip });
      for (const sx of [-1, 1]) cuboid(b, sx < 0 ? [wx - 0.17, wx - 0.14] : [wx + 0.14, wx + 0.17], [0.99, 1.31], zz(0.03), trim, { skip: [...skip, 'top', 'bottom'] });
      if (L !== 'low') {
        cuboid(b, [wx - 0.012, wx + 0.012], [0.99, 1.31], zz(0.018), trim, { skip: [...skip, 'top', 'bottom'] });
        cuboid(b, [wx - 0.14, wx + 0.14], [1.14, 1.162], zz(0.016), trim, { skip: [...skip, '-x', '+x'] });
      }
      // contraventanas abiertas (madera)
      if (s.kind === 'wood' && out > 0 && L !== 'low') {
        for (const sx of [-1, 1]) cuboid(b, sx < 0 ? [wx - 0.3, wx - 0.18] : [wx + 0.18, wx + 0.3], [0.99, 1.31], zz(0.02), paint(s.bodyAlt), { skip });
      }
    }
  }

  // sobre la puerta: tablilla (madera), farol (torre) o rótulo de luz (neón)
  if (s.kind === 'wood') cuboid(b, [-0.2, 0.2], [0.7, 0.86], [zf, zf + 0.025], trim, { skip: ['-z'] });
  else if (s.kind === 'tower') {
    beam(b, [0, 0.9, zf], [0, 0.9, zf + 0.1], 0.012, 0.012, trim, { caps: [false, true] });
    gem(b, [0, 0.82, zf + 0.1], [0, 1, 0], 0.05, 0.07, 0.07, 6, paint(s.tip ?? s.window, s.glow), paint(s.tip ?? s.window, s.glow * 0.6));
  } else cuboid(b, [-0.3, 0.3], [0.72, 0.82], [zf, zf + 0.03], edge, { skip: ['-z'] });

  // tejado a cuatro aguas con alero, por hiladas, y caballete
  const ex = X + 0.1, ef = zf + 0.1, eb = zb - 0.1, rx = Math.max(0.08, ex - (ef - zc)), top = H + ROOF_H;
  const rows = ROWS[L], tile = (r) => (r % 2 ? paint(s.roofAlt) : paint(s.roof));
  const lerp = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  const slope = (e0, e1, r0, r1, out) => {
    for (let r = 0; r < rows; r++) {
      const t0 = r / rows, t1 = (r + 1) / rows;
      flatQuad(b, lerp(e0, r0, t0), lerp(e1, r1, t0), lerp(e1, r1, t1), lerp(e0, r0, t1), out, tile(r));
    }
  };
  slope([-ex, H, ef], [ex, H, ef], [-rx, top, zc], [rx, top, zc], [0, 1, 1]);
  slope([ex, H, eb], [-ex, H, eb], [rx, top, zc], [-rx, top, zc], [0, 1, -1]);
  for (const sx of [-1, 1]) slope([sx * ex, H, eb], [sx * ex, H, ef], [sx * rx, top, zc], [sx * rx, top, zc], [sx, 1, 0]);
  // alero por debajo
  const under = shade(s.roof, 0.55);
  flatQuad(b, [-X, H, zf], [X, H, zf], [ex, H, ef], [-ex, H, ef], [0, -1, 0], under);
  flatQuad(b, [-X, H, zb], [X, H, zb], [ex, H, eb], [-ex, H, eb], [0, -1, 0], under);
  for (const sx of [-1, 1]) flatQuad(b, [sx * X, H, zb], [sx * X, H, zf], [sx * ex, H, ef], [sx * ex, H, eb], [0, -1, 0], under);
  const ridge = edge ?? (s.kind === 'wood' ? trim : shade(s.roof, 0.6));
  beam(b, [-rx - 0.05, top, zc], [rx + 0.05, top, zc], 0.04, 0.06, ridge, { side: [0, 1, 0] });
  if (edge) {
    for (const sx of [-1, 1]) {
      for (const ez of [ef, eb]) beam(b, [sx * ex, H, ez], [sx * rx, top, zc], 0.016, 0.016, edge);
      beam(b, [sx * ex, H, eb], [sx * ex, H, ef], 0.016, 0.016, edge, { caps: [false, false] });
    }
    for (const ez of [ef, eb]) beam(b, [-ex, H, ez], [ex, H, ez], 0.016, 0.016, edge, { caps: [false, false] });
  }
  // remate: linterna de madera, veleta o antena
  if (s.kind === 'wood') {
    cuboid(b, [-0.12, 0.12], [top, top + 0.16], [zc - 0.12, zc + 0.12], paint(s.bodyAlt), { skip: ['bottom'] });
    gem(b, [0, top + 0.16, zc], [0, 1, 0], 0.18, 0.16, 0.01, 4, paint(s.roof), shade(s.roof, 0.55));
  } else {
    beam(b, [0, top, zc], [0, top + 0.34, zc], 0.012, 0.012, s.kind === 'neon' ? paint(s.trim) : shade(s.trim, 0.7), { caps: [false, false] });
    gem(b, [0, top + 0.37, zc], [0, 1, 0], 0.04, 0.05, 0.04, 6, s.kind === 'neon' ? paint(s.tip, s.glow) : paint(0xe8b83c, 0.1));
  }

  // eje de las aspas: sale de un remate redondo de la fachada hasta el buje
  const sides = SIDES[L];
  revolve(b, [0, HUB_Y, zf], [0, 0, 1], [[0.16, 0], [0.16, 0.03], [0.11, 0.05], [0.065, 0.05]], sides, () => trim);
  revolve(b, [0, HUB_Y, zf], [0, 0, 1], [[0.065, 0.05], [0.065, 0.3 - 0.08 - zf]], sides, () => shade(s.cap, 0.8));
}

// ---------- buje y aspas ----------
// En coordenadas del buje: el aspa 0 apunta hacia abajo (-y), la vela a +x del brazo, la cara de delante es +z.

function hubAndBlades(b, s, L, blades) {
  revolve(b, [0, 0, 0], [0, 0, 1], [[0, -0.08], [0.12, -0.08], [0.12, 0.03], [0.085, 0.09], [0, 0.11]], SIDES[L], (k) => (k === 3 && s.edge != null ? paint(s.cap, s.glow) : paint(s.cap, s.kind === 'neon' ? s.glow * 0.6 : 0)));
  const arm = paint(s.arm), bars = BARS[L] + 1, y0 = -0.208, y1 = -MILL_BLADE_LEN * 0.55 - (MILL_BLADE_LEN * 0.78) / 2;
  const glowSail = s.kind === 'neon' ? s.glow : 0;
  for (let k = 0; k < blades; k++) {
    const a = (k * TAU) / blades, c = Math.cos(a), sn = Math.sin(a);
    const R = (x, y, z = 0) => [x * c - y * sn, x * sn + y * c, z];
    const across = R(1, 0), along = R(0, 1);
    beam(b, R(0, -0.06), R(0, -MILL_BLADE_LEN), 0.03, 0.025, arm, { side: across, caps: [false, true] });
    // celosía: listón exterior, listón de ataque y travesaños
    beam(b, R(0.27, y0), R(0.27, y1), 0.02, 0.015, arm, { side: across });
    beam(b, R(-0.04, y0), R(-0.04, y1), 0.01, 0.012, arm, { side: across });
    const ys = Array.from({ length: bars }, (_, j) => y0 + ((y1 - y0) * j) / (bars - 1));
    for (const y of ys) beam(b, R(0.03, y), R(0.25, y), 0.012, 0.012, arm, { side: along, caps: [false, false] });
    // lona entre travesaños, por las dos caras, a rayas
    for (let j = 0; j + 1 < bars; j++) {
      const ya = ys[j] - 0.012, yb = ys[j + 1] + 0.012, col = j % 2 ? paint(s.sailAlt, glowSail) : paint(s.sail);
      for (const out of [1, -1]) {
        const z = out * 0.005;
        flatQuad(b, R(0.03, ya, z), R(0.25, ya, z), R(0.25, yb, z), R(0.03, yb, z), [0, 0, out], col);
      }
    }
    if (s.tip != null) gem(b, R(0, -MILL_BLADE_LEN - 0.035), R(0, -1), 0.045, 0.05, 0.03, 6, paint(s.tip, s.glow + 0.3), paint(s.tip, s.glow));
    if (s.bulbs) for (const y of [-0.45, -0.8, -1.12]) gem(b, R(0, y, 0.04), [0, 0, 1], 0.022, 0.03, 0.012, 4, paint(s.tip ?? 0xffd27a, s.glow + 0.3));
  }
}

// ---------- API ----------

function meshOf(b, name) {
  const mat = glowLambert();
  mat.transparent = true; // como antes: se transparenta cuando tapa la bola
  const mesh = new THREE.Mesh(b.geometry(), mat);
  mesh.name = name;
  mesh.castShadow = true;
  return mesh;
}

/**
 * Molino nuevo. wm = el de courses.js; style = attractionStyle(theme) (da la luz, como antes); decor = ficha del tema
 * (millStyleOf). Devuelve { group, body, hub, light, update(t, ball, cameraPos) }. El grupo va en (wm.x, lift, wm.z).
 */
export function makeWindmill(wm, style, { level = 'medium', decor = null, lift = 0, still = false, onHit = null } = {}) {
  // La Plaza de Las Ventas: en vez de molino, la muleta que cierra la Puerta Grande (misma firma de update)
  if (decor?.kind === 'muleta') return makeMuleta(wm, { level, lift, still, onHit, style: decor });
  const L = decorLevel(level), s = decor ?? FALLBACK.tower;
  const face = wm.face < 0 ? -1 : 1;
  const g = new THREE.Group();
  g.name = 'windmill';

  const bb = new DecorBuilder();
  body(bb, s, L, wm);
  if (face < 0) mirrorZ(bb);
  const bodyMesh = meshOf(bb, 'windmill-body');
  bodyMesh.receiveShadow = true;

  const hb = new DecorBuilder();
  hubAndBlades(hb, s, L, wm.blades);
  if (face < 0) mirrorZ(hb);
  const hub = meshOf(hb, 'windmill-blades');
  hub.position.set(0, HUB_Y, wm.gateZ - wm.z);
  g.add(bodyMesh, hub);

  // la luz de antes (F2), sin cambios
  const neon = style.kind === 'neon', color = style.colors[0];
  let light = null;
  const baseLightIntensity = 2.5;
  if (style.kind !== 'day') {
    light = new THREE.PointLight(neon ? color : 0xffb060, baseLightIntensity, 5, 1.5);
    light.position.set(0, 1.2, wm.face * 0.8);
    g.add(light);
  }
  g.position.set(wm.x, lift, wm.z);

  const fade = fader([bodyMesh.material, hub.material]);
  const W = MILL_W, H = MILL_H, bladeLen = MILL_BLADE_LEN, cz = -wm.face * (wm.depth / 2);
  let opacity = 1;
  return {
    group: g,
    body: bodyMesh,
    hub,
    light,
    // lo mismo que buildWindmill de antes: gira y se transparenta si la bola está dentro o el molino la tapa
    update(t, ball, cameraPos) {
      hub.rotation.z = wm.speed * t + wm.phase;
      const inside = Math.abs(ball.x - wm.x) < W / 2 + 0.3 && (ball.z - wm.z) * -wm.face > -0.4 && (ball.z - wm.z) * -wm.face < wm.depth + 0.4;
      let blocksBall = false;
      if (cameraPos && !inside) {
        const dx = ball.x - cameraPos.x, dz = ball.z - cameraPos.z;
        const lenSq = dx * dx + dz * dz;
        if (lenSq > 1e-4) {
          const midZ = (wm.z + cz + wm.gateZ) / 2;
          const tRay = ((wm.x - cameraPos.x) * dx + (midZ - cameraPos.z) * dz) / lenSq;
          if (tRay > 0.02 && tRay < 0.98) {
            const rx = cameraPos.x + tRay * dx, rz = cameraPos.z + tRay * dz;
            const reach = Math.max(W * 0.75, bladeLen + 0.25);
            if (Math.hypot(wm.x - rx, midZ - rz) < reach) {
              const ballY = ball.y != null ? ball.y : lift + 0.05;
              const rayY = cameraPos.y + tRay * (ballY - cameraPos.y);
              if (rayY >= lift - 0.1 && rayY < lift + H + 1.7) blocksBall = true;
            }
          }
        }
      }
      opacity += ((inside || blocksBall ? 0.1 : 1) - opacity) * 0.2;
      fade(opacity);
      if (light) light.intensity = baseLightIntensity * (0.1 + (0.9 * (opacity - 0.1)) / 0.9);
    },
  };
}
