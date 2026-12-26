import * as THREE from 'three';
import { CUP_R } from '../../physics.js';
import { DecorBuilder, decorLevel, disposeDecor, glowLambert } from './decorKit.js';

// Lo que rodea al hoyo, según el tema. SOLO ASPECTO: la física no lo ve. Lo coloca course.js (visto bueno del
// 2026-12-01).
//
// - UNA malla plana (1 llamada), pegada al green: la bola rueda por encima sin hundirse y no puede tapar el hoyo.
// - Siempre empieza con un aro claro (`ring`) del ancho de siempre: el hoyo se distingue igual en todos los temas.
// - Dibujos (theme.decor.cupRim.kind): petals, shells, glyphs, frost, sunburst, leaves, stars, magma, tech, stadium, casino, vortex y arcade.
// - Las piezas que se solapan se pintan por orden de triángulos: no escribe profundidad y va desplazada hacia la
//   cámara (polygonOffset), para no parpadear ni con el césped ni entre piezas.
// - Lo que brilla (aGlow) puede latir (`pulse`): en JS solo cambia un uniforme. Sin luces.
// - Sin rng: las irregularidades son fijas. La calidad solo cambia en cuántos tramos se parten los arcos.

export const CUP_RIM_KINDS = ['petals', 'shells', 'glyphs', 'frost', 'sunburst', 'leaves', 'stars', 'magma', 'tech', 'stadium', 'casino', 'vortex', 'arcade'];
export const CUP_RIM_CALLS = 1;
/** Tope de triángulos. Antes: aro de 80; con lava, además, 194 entre roca, anillo y grietas (11 llamadas más). */
export const CUP_RIM_BUDGET = { low: 195, medium: 260, high: 340 };
/** Ancho del aro y hasta dónde llega el dibujo desde el borde del hoyo (m). */
export const CUP_RING_W = 0.035;
export const CUP_RIM_REACH = 0.62;

const TAU = Math.PI * 2;
const TIME_WRAP = 120;
const RING_SEGS = { low: 24, medium: 32, high: 40 };
const ARC_SEGS = { low: 1, medium: 2, high: 3 };
const DISC_SIDES = { low: 5, medium: 6, high: 8 };
const R0 = CUP_R + CUP_RING_W;
const UP = [0, 1, 0];

const fixed = (a, b = 0) => {
  const v = Math.sin(a * 91.7 + b * 217.3 + 5.1) * 24634.6345;
  return v - Math.floor(v);
};
const paint = (hex, glow = 0) => ({ color: new THREE.Color(hex), glow });
const polar = (r, a) => [Math.cos(a) * r, 0, Math.sin(a) * r];

/** Triángulo del suelo: se da la vuelta si hace falta para que mire hacia arriba. */
function flat(b, p, q, r, c0, c1 = c0, c2 = c0) {
  const up = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
  const put = (v, c) => b.vertex(v, UP, c.color, c.glow);
  put(p, c0);
  if (up >= 0) {
    put(q, c1);
    put(r, c2);
  } else {
    put(r, c2);
    put(q, c1);
  }
}
/** Trozo de corona entre dos radios y dos ángulos. */
function arc(b, r0, r1, a0, a1, segs, inner, outer = inner) {
  for (let i = 0; i < segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs, d = a0 + ((a1 - a0) * (i + 1)) / segs;
    flat(b, polar(r0, a), polar(r0, d), polar(r1, a), inner, inner, outer);
    flat(b, polar(r0, d), polar(r1, d), polar(r1, a), inner, outer, outer);
  }
}
/** Hoja en el ángulo `a`: nace en r, mide `len` y `width`; `bend` (rad) la inclina y `belly` pone su parte ancha. */
function leaf(b, a, r, len, width, base, tip, bend = 0, belly = 0.5) {
  const o = polar(r, a), dx = Math.cos(a + bend), dz = Math.sin(a + bend);
  const at = (along, side) => [o[0] + dx * along - dz * side, 0, o[2] + dz * along + dx * side];
  const l = at(len * belly, -width / 2), k = at(len * belly, width / 2), end = at(len, 0);
  flat(b, o, l, end, base, base, tip);
  flat(b, o, end, k, base, tip, base);
}
function disc(b, c, radius, sides, color, turn = 0) {
  const at = (j) => [c[0] + Math.cos((j / sides) * TAU + turn) * radius, 0, c[2] + Math.sin((j / sides) * TAU + turn) * radius];
  for (let j = 1; j + 1 < sides; j++) flat(b, at(0), at(j), at(j + 1), color);
}
/** Estrella de `n` puntas; con inner pequeño es fina y con inner grande, rechoncha. */
function star(b, c, radius, n, inner, mid, tip, turn = 0) {
  for (let j = 0; j < n; j++) {
    const a = (j / n) * TAU + turn, h = TAU / n / 2;
    const at = (r, ang) => [c[0] + Math.cos(ang) * r, 0, c[2] + Math.sin(ang) * r];
    flat(b, c, at(radius * inner, a - h), at(radius, a), mid, mid, tip);
    flat(b, c, at(radius, a), at(radius * inner, a + h), mid, tip, mid);
  }
}

// s = ficha (a, b, c = colores del dibujo; glow), L = calidad
const DRAW = {
  // flores: hojas verdes detrás y dos coronas de pétalos
  petals(b, s, L) {
    const [p, q, green] = [paint(s.a, s.glow), paint(s.b, s.glow), paint(s.c)];
    for (let k = 0; k < 10; k++) leaf(b, ((k + 0.5) / 10) * TAU, R0, 0.27 + 0.05 * fixed(k), 0.09, green, green, 0.12 * (fixed(k, 1) - 0.5));
    for (let k = 0; k < 10; k++) leaf(b, (k / 10) * TAU, R0 - 0.005, 0.2, 0.13, k % 2 ? q : p, paint(s.tip, s.glow), 0, 0.62);
    for (let k = 0; k < 10; k++) disc(b, polar(R0 + 0.27 + 0.1 * fixed(k, 2), ((k + 0.5 * fixed(k, 3)) / 10) * TAU), 0.018, DISC_SIDES[L], k % 2 ? p : q);
  },
  // playa: arena clara, estrellas de mar y guijarros
  shells(b, s, L) {
    for (let k = 0; k < 16; k++) arc(b, R0, R0 + 0.1 + 0.07 * fixed(k), (k / 16) * TAU, ((k + 1) / 16) * TAU, 1, paint(s.a), paint(s.tip));
    for (let k = 0; k < 5; k++) star(b, polar(R0 + 0.25 + 0.04 * fixed(k, 4), ((k + 0.2) / 5) * TAU), 0.075, 5, 0.42, paint(s.b, s.glow), paint(s.c, s.glow), fixed(k, 5) * TAU);
    for (let k = 0; k < 12; k++) disc(b, polar(R0 + 0.2 + 0.2 * fixed(k, 6), ((k + fixed(k, 7)) / 12) * TAU), 0.014 + 0.016 * fixed(k, 8), DISC_SIDES[L], k % 3 ? paint(s.tip) : paint(s.c));
  },
  // templo: losas con junta, una marca de oro en cada una y una greca por fuera
  glyphs(b, s, L) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU, w = TAU / 8;
      arc(b, R0 + 0.01, R0 + 0.24, a + 0.035, a + w - 0.035, 1 + ARC_SEGS[L], paint(k % 2 ? s.a : s.tip));
      leaf(b, a + w / 2, R0 + 0.05, 0.14, 0.09, paint(s.b, s.glow), paint(s.b, s.glow));
    }
    for (let k = 0; k < 24; k++) arc(b, R0 + (k % 2 ? 0.27 : 0.3), R0 + (k % 2 ? 0.3 : 0.34), (k / 24) * TAU, ((k + 1) / 24) * TAU, 1, paint(s.c));
  },
  // nieve: copo de seis brazos sobre placas de hielo
  frost(b, s, L) {
    for (let k = 0; k < 12; k++) arc(b, R0 + 0.005, R0 + 0.09 + 0.03 * (k % 2), (k / 12) * TAU + 0.03, ((k + 1) / 12) * TAU - 0.03, ARC_SEGS[L], paint(k % 2 ? s.a : s.b), paint(s.tip));
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU;
      leaf(b, a, R0 + 0.07, 0.42, 0.035, paint(s.tip, s.glow), paint(s.c, s.glow), 0, 0.3);
      for (const [r, len] of [[0.2, 0.14], [0.32, 0.09]]) for (const side of [-1, 1]) leaf(b, a, R0 + r, len, 0.024, paint(s.c, s.glow), paint(s.tip, s.glow), side * 1.0, 0.4);
      disc(b, polar(R0 + 0.24, a + TAU / 12), 0.022, DISC_SIDES[L], paint(s.tip, s.glow));
    }
  },
  // cañón y atardecer: sol con rayos largos y cortos
  sunburst(b, s, L) {
    arc(b, R0, R0 + 0.07, 0, TAU, RING_SEGS[L] / 2, paint(s.a, s.glow), paint(s.b, s.glow));
    for (let k = 0; k < 24; k++) {
      const long = k % 2 === 0;
      leaf(b, (k / 24) * TAU, R0 + 0.085, long ? 0.3 : 0.15, long ? 0.075 : 0.05, paint(long ? s.b : s.c, s.glow), paint(s.tip, s.glow), 0, 0.12);
    }
    for (let k = 0; k < 12; k++) disc(b, polar(R0 + 0.29, ((k + 0.5) / 12) * TAU), 0.017, DISC_SIDES[L], paint(s.a, s.glow));
  },
  // otoño: hojas caídas, cada una a su aire
  leaves(b, s, L) {
    const colors = [s.a, s.b, s.c];
    for (let k = 0; k < 26; k++) {
      const a = ((k + 0.6 * fixed(k)) / 26) * TAU, r = R0 + 0.02 + 0.26 * fixed(k, 1), len = 0.11 + 0.08 * fixed(k, 2);
      leaf(b, a, r, len, len * 0.55, paint(colors[k % 3]), paint(s.tip), (fixed(k, 3) - 0.5) * 2.4, 0.45);
    }
    for (let k = 0; k < 8; k++) disc(b, polar(R0 + 0.1 + 0.3 * fixed(k, 5), ((k + fixed(k, 6)) / 8) * TAU), 0.015, DISC_SIDES[L], paint(s.c));
  },
  // noche: estrellas de cuatro y cinco puntas entre dos órbitas
  stars(b, s, L) {
    arc(b, R0 + 0.06, R0 + 0.072, 0, TAU, RING_SEGS[L] / 2, paint(s.a, s.glow * 0.6));
    arc(b, R0 + 0.36, R0 + 0.37, 0, TAU, RING_SEGS[L] / 2, paint(s.a, s.glow * 0.4));
    for (let k = 0; k < 6; k++) star(b, polar(R0 + 0.21, (k / 6) * TAU), 0.085, 4, 0.3, paint(s.tip, s.glow), paint(s.b, s.glow), (k / 6) * TAU);
    for (let k = 0; k < 6; k++) star(b, polar(R0 + 0.21 + 0.07 * (fixed(k) - 0.5), ((k + 0.5) / 6) * TAU), 0.04, 4, 0.35, paint(s.tip, s.glow), paint(s.c, s.glow), fixed(k, 1));
  },
  // lava: magma entre placas de basalto y grietas que salen
  magma(b, s, L) {
    const hot = paint(s.a, s.glow), cool = paint(s.b, s.glow * 0.7);
    arc(b, R0, R0 + 0.3, 0, TAU, RING_SEGS[L] / 2, hot, cool);
    for (let k = 0; k < 11; k++) {
      const a = ((k + 0.25 * (fixed(k) - 0.5)) / 11) * TAU, d = ((k + 1 + 0.25 * (fixed((k + 1) % 11) - 0.5)) / 11) * TAU;
      const cut = 0.12 + 0.05 * fixed(k, 1);
      arc(b, R0 + 0.015, R0 + cut, a + 0.05, d - 0.05, ARC_SEGS[L], paint(s.c), paint(s.tip));
      arc(b, R0 + cut + 0.025, R0 + 0.29 + 0.07 * fixed(k, 2), a + 0.04, d - 0.04, ARC_SEGS[L], paint(s.tip), paint(s.c));
    }
    for (let k = 0; k < 9; k++) leaf(b, (k / 9) * TAU + 0.2 * (k % 3), R0 + 0.29, 0.14 + 0.16 * fixed(k, 4), 0.035, hot, cool, 0.5 * (fixed(k, 5) - 0.5), 0.2);
  },
  // neón: anillos de trazos, arcos largos y marcas
  tech(b, s, L) {
    for (let k = 0; k < 16; k++) arc(b, R0 + 0.04, R0 + 0.07, (k / 16) * TAU + 0.06, ((k + 1) / 16) * TAU - 0.06, 1, paint(s.a, s.glow));
    for (let k = 0; k < 3; k++) arc(b, R0 + 0.14, R0 + 0.17, (k / 3) * TAU + 0.2, ((k + 1) / 3) * TAU - 0.2, 4 + 2 * ARC_SEGS[L], paint(s.b, s.glow));
    for (let k = 0; k < 24; k++) arc(b, R0 + 0.24, R0 + (k % 6 ? 0.27 : 0.36), (k / 24) * TAU - 0.02, (k / 24) * TAU + 0.02, 1, paint(k % 6 ? s.a : s.c, s.glow));
    for (let k = 0; k < 4; k++) leaf(b, ((k + 0.5) / 4) * TAU, R0 + 0.42, -0.1, 0.11, paint(s.c, s.glow), paint(s.c, s.glow), 0, 0.02);
  },
  // estadio: punto de cal del centro del campo. Aro de cal ancho, corona de pentágonos de balón (azul y oro),
  // círculo de cal a trazos y cuatro flechas de oro hacia fuera
  stadium(b, s, L) {
    const chalk = paint(s.a, s.glow * 0.5);
    arc(b, R0, R0 + 0.06, 0, TAU, RING_SEGS[L] / 2, chalk, paint(s.tip, s.glow * 0.3));
    for (let k = 0; k < 10; k++) disc(b, polar(R0 + 0.16, ((k + 0.5) / 10) * TAU), 0.045, 5, paint(k % 2 ? s.c : s.b, s.glow), ((k + 0.5) / 10) * TAU);
    for (let k = 0; k < 20; k++) arc(b, R0 + 0.3, R0 + 0.33, (k / 20) * TAU + 0.05, ((k + 1) / 20) * TAU - 0.05, ARC_SEGS[L], chalk);
    for (let k = 0; k < 4; k++) leaf(b, (k / 4) * TAU, R0 + 0.4, 0.12, 0.1, paint(s.c, s.glow), paint(s.tip, s.glow), 0, 0.05);
  },
  // ruinas: el ojo de la espiral de luz (espiralHoyo.js). Un filo violeta pegado al aro y trazos finos que se enroscan
  vortex(b, s, L) {
    arc(b, R0, R0 + 0.022, 0, TAU, RING_SEGS[L] / 2, paint(s.a, s.glow), paint(s.b, s.glow * 0.4));
    for (let k = 0; k < 9; k++) leaf(b, (k / 9) * TAU, R0 + 0.035, 0.13 + 0.05 * (k % 3), 0.016, paint(k % 3 ? s.a : s.c, s.glow), paint(s.tip, s.glow * 0.6), 1.05, 0.35);
  },
  // recreativa: aro fino de luz blanca con su resplandor pegado y, por fuera, un filete del segundo color y ocho pilotos
  arcade(b, s, L) {
    const segs = RING_SEGS[L] / 2;
    arc(b, R0, R0 + 0.014, 0, TAU, segs, paint(s.a, s.glow), paint(s.b, s.glow * 0.5));
    arc(b, R0 + 0.085, R0 + 0.097, 0, TAU, segs, paint(s.b, s.glow * 0.8));
    for (let k = 0; k < 8; k++) disc(b, polar(R0 + 0.05, (k / 8) * TAU), 0.011, DISC_SIDES[L], paint(k % 2 ? s.c : s.tip, s.glow));
  },
  // casino: el plato de una ruleta. Las 37 casillas (rojo y negro alternos, el 0 verde con destello) que se oscurecen
  // hacia el hoyo (el bolsillo cónico), separadas por trastes de latón (Medio y Alto), aro de latón pulido, los ocho
  // rombos de latón de la pista (de pie y tumbados, como en la rueda) y un filete fino de latón por fuera
  casino(b, s, L) {
    const r1 = R0 + 0.075, segs = RING_SEGS[L] / 2;
    for (let k = 0; k < 37; k++) {
      const hex = k === 0 ? s.c : k % 2 ? s.a : s.b, glow = k === 0 ? s.glow * 2.2 : s.glow * 0.4;
      const deep = { color: new THREE.Color(hex).multiplyScalar(0.45), glow: glow * 0.5 };
      arc(b, R0, r1, (k / 37) * TAU, ((k + 1) / 37) * TAU, 1, deep, paint(hex, glow));
    }
    if (L !== 'low') {
      const fret = paint(s.tip, s.glow * 0.8);
      for (let k = 0; k < 37; k++) {
        const a = (k / 37) * TAU, w = 0.0028 / r1;
        if (L === 'high') arc(b, R0, r1, a - w, a + w, 1, fret);
        else flat(b, polar(R0, a), polar(r1, a - w * 1.6), polar(r1, a + w * 1.6), fret);
      }
    }
    arc(b, r1, R0 + 0.11, 0, TAU, segs, paint(s.tip, s.glow), paint(s.ring, s.glow));
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * TAU, standing = k % 2 === 0;
      if (standing) leaf(b, a, R0 + 0.15, 0.09, 0.045, paint(s.tip, s.glow), paint(s.ring, s.glow), 0, 0.5);
      else leaf(b, a - 0.11, R0 + 0.19, 0.075, 0.04, paint(s.tip, s.glow), paint(s.ring, s.glow), Math.PI / 2, 0.5);
    }
    arc(b, R0 + 0.255, R0 + 0.27, 0, TAU, segs, paint(s.tip, s.glow * 0.6));
  },
};

/** Brillo con latido: el de glowLambert multiplicado por uPulse. */
function pulsingMaterial(pulse) {
  const mat = glowLambert();
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, renderer) => {
    base(sh, renderer);
    sh.uniforms.uPulse = pulse;
    sh.fragmentShader = sh.fragmentShader
      .replace('varying float vGlow;', 'varying float vGlow;\nuniform float uPulse;')
      .replace('vColor.rgb * vGlow;', 'vColor.rgb * vGlow * uPulse;');
  };
  mat.customProgramCacheKey = () => 'cup-rim';
  Object.assign(mat, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  return mat;
}

/**
 * Borde del hoyo, con el centro del hoyo en el origen y a ras de y = 0 (quien lo coloca lo sube unos milímetros).
 * opts: level y style (theme.decor.cupRim: { kind, ring, ringGlow, a, b, c, tip, glow, pulse }).
 * Devuelve { group, update(t), dispose() }.
 */
export function makeCupRim({ level, style }) {
  const L = decorLevel(level);
  const b = new DecorBuilder();
  DRAW[CUP_RIM_KINDS.includes(style.kind) ? style.kind : 'petals'](b, style, L);
  // el aro va lo último: queda por encima de todo
  arc(b, CUP_R, R0, 0, TAU, RING_SEGS[L], paint(style.ring, style.ringGlow));
  const pulse = { value: 1 };
  const mesh = new THREE.Mesh(b.geometry(), pulsingMaterial(pulse));
  mesh.name = 'cup-rim';
  mesh.receiveShadow = true;
  mesh.userData.pulse = pulse;
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    // un latido cada 2,5 s: 48 en TIME_WRAP, sin salto
    update: (t) => (pulse.value = 1 - style.pulse * (0.5 + 0.5 * Math.sin(((t % TIME_WRAP) / TIME_WRAP) * 48 * TAU))),
    dispose: () => disposeDecor(group),
  };
}
