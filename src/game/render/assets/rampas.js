import * as THREE from 'three';
import { DecorBuilder, decorLevel } from './decorKit.js';
import { flatQuad, flatTri } from './atraccionesKit.js';
import { THEMES } from '../../themes.js';
import { THEME_DECOR } from '../../themeDecor.js';

// Rampas de salto por tema (laboratorio, 2026-12-02). Solo aspecto: la física (physics.js, rampHeight) no cambia.
// - Una malla y un material por rampa. La cubierta es el plano exacto de la cuña física (sube h a lo largo de L).
//   Nada sube por encima de la cubierta ni sale del rectángulo w × d: lo que se ve es lo que hay.
// - Debajo de la cubierta va una losa de grosor `slab` y, metido `inset` hacia dentro, el apoyo (piedra, basalto o
//   hielo). Las caras de la losa y del apoyo dan el volumen sin salir de la cuña.
// - El dibujo (flechas que corren hacia el labio, placas, tablones, cuerdas, vetas, franjas del labio) sale del
//   sombreador a partir de la posición local: sin texturas, sin rng. La calidad cambia el detalle del dibujo, no la malla.
// - Sin luces (F2). update(t) solo mueve el tiempo del sombreador.
//
// Ejes locales (como buildRamp de course.js): la rampa sube hacia -z; el pie está en z = +L/2 (altura 0) y el labio en
// z = -L/2 (altura h). x va de -W/2 a W/2. El llamante gira con RAMP_ROTATION y coloca el grupo en (r.x, suelo, r.z).

/** Superficies (atributo aSurf): cubierta, canto de la losa, bajo de la losa, apoyo, labio de la losa, labio del apoyo. */
export const RAMP_SURF = Object.freeze({ deck: 0, edge: 1, under: 2, support: 3, lip: 4, lipLow: 5 });
/** Triángulos por rampa (iguales en las tres calidades) y llamadas de dibujo. */
export const RAMP_TRIS = 16;
export const RAMP_CALLS = 1;
export const RAMP_KINDS = Object.freeze(['basalt', 'wood', 'ice', 'stadium', 'timber', 'bridge']);

/**
 * Fichas por tema (se pasarán a themeDecor.js como `ramp`). Una ficha completa por tema, sin herencia.
 * kind: 'basalt' | 'wood' | 'ice' | 'stadium' | 'timber' (tablones entre dos largueros con pletinas: stripeA larguero,
 * stripeB hueco en sombra, accent hierro) | 'bridge' (tablas de puente viejo y partido: stripeA madera astillada, clara;
 * stripeB hueco en sombra, accent hierro de los clavos). Colores en hex. slab/inset en metros. speed: m/s de las flechas.
 */
// las fichas viven en themeDecor.js (theme.decor.ramp): aquí solo se leen, por id de tema
export const RAMP_FICHAS = Object.fromEntries(Object.entries(THEME_DECOR).filter(([, d]) => d.ramp).map(([id, d]) => [id, d.ramp]));

const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;

/** Ficha de la rampa del tema: la de su decorado (theme.decor.ramp) o la de RAMP_FICHAS; sin ninguna, la de volcano. */
export function rampStyleOf(theme) {
  if (theme?.decor?.ramp) return theme.decor.ramp;
  return RAMP_FICHAS[themeIdOf(theme)] ?? RAMP_FICHAS.volcano;
}

/** Giro del grupo para que la rampa suba hacia r.dir (igual que buildRamp). */
export const rampRotation = (r) => Math.atan2(-r.dir[0], -r.dir[1]);
/** Largo (a lo largo de dir) y ancho de la rampa. */
export const rampSize = (r) => (r.dir[0] !== 0 ? { L: r.w, W: r.d } : { L: r.d, W: r.w });

const SURF_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec4 uRamp; // W, L, h, seed
  uniform float uSpeed;
  uniform vec3 uArrow; uniform float uArrowGlow;
  uniform vec3 uAccent; uniform float uAccentGlow;
  uniform vec3 uStripeA; uniform vec3 uStripeB; uniform vec3 uSeam;
  varying float vSurf;
  varying vec3 vLoc;
  float rHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

// Dibujo por tipo. Entra: u (de lado a lado), v (desde el pie, en metros), y (altura); sale: col y glow.
const KIND_GLSL = {
  basalt: /* glsl */ `
    if (vSurf < 0.5) {
      #if RAMP_Q >= 1
        // placas de basalto con juntas
        vec2 cell = vec2(u * 2.6, v * 2.6 + floor(u * 2.6) * 0.5);
        vec2 f = fract(cell);
        float seam = 1.0 - smoothstep(0.0, 0.07, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
        col *= 0.82 + 0.3 * rHash(floor(cell) + uRamp.w);
        col = mix(col, uSeam, seam * 0.8);
        glow += uAccent * uAccentGlow * seam * 0.35 * (0.6 + 0.4 * sin(uTime * 2.0 + v * 3.0));
      #endif
    } else if (vSurf > 3.5 && vSurf < 4.5) {
      // labio: banda de lava
      glow += uAccent * uAccentGlow * (0.8 + 0.2 * sin(uTime * 3.0 + u * 4.0));
      col = mix(col, uStripeA, 0.5);
    } else {
      #if RAMP_Q >= 2
        // vetas de lava en los costados
        float w = abs(sin(y * 26.0 + sin(v * 5.0 + u * 3.0 + uRamp.w) * 1.8));
        float vein = 1.0 - smoothstep(0.0, 0.12, w);
        glow += uAccent * uAccentGlow * vein * 0.7;
      #endif
    }
  `,
  wood: /* glsl */ `
    if (vSurf < 0.5 || (vSurf > 0.5 && vSurf < 1.5) || (vSurf > 3.5 && vSurf < 4.5)) {
      // tablones de lado a lado
      float k = floor(v / 0.16);
      #if RAMP_Q >= 1
        float fv = fract(v / 0.16);
        col *= 0.84 + 0.28 * rHash(vec2(k, uRamp.w));
        col = mix(col, uSeam, 1.0 - smoothstep(0.0, 0.08, min(fv, 1.0 - fv)));
        #if RAMP_Q >= 2
          col *= 0.94 + 0.06 * sin(u * 38.0 + rHash(vec2(k, 7.0)) * 6.0);
        #endif
      #endif
      // cuerdas que atan los tablones, cada tres, cerca de los bordes
      float rope = step(mod(k, 3.0), 0.5) * step(abs(abs(u) - (uRamp.x * 0.5 - 0.1)), 0.035);
      if (vSurf > 0.5 && vSurf < 1.5) rope = step(mod(k, 3.0), 0.5);
      col = mix(col, uAccent * (0.85 + 0.15 * sin(v * 120.0)), rope);
      if (vSurf > 3.5) {
        // labio: franjas de aviso pintadas
        float s = step(0.5, fract((u + y) * 4.0));
        col = mix(uStripeA, uStripeB, s);
      }
    } else if (vSurf > 2.5) {
      #if RAMP_Q >= 1
        // apoyo de piedra: hiladas con llagas
        float row = floor(y / 0.09);
        vec2 b = vec2((v + u + row * 0.11) / 0.22, y / 0.09);
        vec2 fb = fract(b);
        col *= 0.86 + 0.22 * rHash(floor(b) + uRamp.w);
        col = mix(col, col * 0.55, 1.0 - smoothstep(0.0, 0.08, min(min(fb.x, 1.0 - fb.x), min(fb.y, 1.0 - fb.y))));
      #endif
    }
  `,
  ice: /* glsl */ `
    if (vSurf < 0.5) {
      #if RAMP_Q >= 2
        // nieve pisada: motas
        col *= 0.95 + 0.07 * rHash(floor(vec2(u, v) * 40.0));
      #endif
      #if RAMP_Q >= 1
        // huellas de la cuchilla a lo largo
        col = mix(col, uSeam, 0.35 * (1.0 - smoothstep(0.0, 0.015, abs(fract(u * 3.0 + 0.5) - 0.5))));
      #endif
    } else if (vSurf > 3.5 && vSurf < 4.5) {
      float s = step(0.5, fract((u + y) * 4.0));
      col = mix(uStripeA, uStripeB, s);
      glow += uStripeB * uArrowGlow * s * 0.6;
    } else {
      // hielo: más claro arriba, brillo frío
      col = mix(col, uAccent, smoothstep(0.0, uRamp.z, y) * 0.4);
      glow += uAccent * uAccentGlow * 0.5;
    }
  `,
  // estadio: rampa de entrenamiento de césped artificial. Cubierta con franjas de segado y líneas de cal a los lados;
  // cantos acolchados (azul) con una línea de LED oro que corre hacia el labio; labio con LED azul y blanco que
  // corren a lo ancho; apoyo de andamio oscuro con tirantes en diagonal
  stadium: /* glsl */ `
    if (vSurf < 0.5) {
      // franjas de segado a lo ancho, cada 0,25 m
      float band = step(0.5, fract(v / 0.5));
      col *= 0.9 + 0.16 * band;
      #if RAMP_Q >= 2
        col *= 0.95 + 0.08 * rHash(floor(vec2(u, v) * 60.0));
      #endif
      float line = step(abs(abs(u) - (uRamp.x * 0.5 - 0.07)), 0.018);
      col = mix(col, vec3(0.95), line);
    } else if (vSurf > 0.5 && vSurf < 1.5) {
      col = uStripeA * 0.8;
      // a media losa por debajo de la cubierta (la losa del estadio mide 5 cm)
      float led = step(abs(y - (uRamp.z * v / uRamp.y - 0.025)), 0.01);
      float run = step(0.55, fract(v / 0.35 - uTime * 1.4));
      col = mix(col, uAccent, led);
      glow += uAccent * uAccentGlow * led * (0.4 + 0.8 * run);
    } else if (vSurf > 3.5 && vSurf < 4.5) {
      float s = step(0.5, fract(u / 0.16 - uTime * 0.8));
      col = mix(uStripeA, uStripeB, s);
      glow += col * uAccentGlow * 0.55;
    } else if (vSurf > 2.5) {
      #if RAMP_Q >= 1
        // andamio: tirantes en diagonal y travesaños
        float d1 = abs(fract((v + y * 1.6) / 0.3) - 0.5);
        float d2 = abs(fract((v - y * 1.6) / 0.3) - 0.5);
        float brace = max(step(d1, 0.035), step(d2, 0.035));
        col = mix(col, uSeam * 0.6 + vec3(0.25), brace * 0.6);
      #endif
    }
  `,
};

KIND_GLSL.timber = /* glsl */ `
    if (vSurf < 0.5) {
      // tablones de lado a lado con veta y dos clavos, entre dos largueros a lo largo
      float beamW = 0.11, side = uRamp.x * 0.5 - abs(u);
      float k = floor(v / 0.17), fv = fract(v / 0.17), h = rHash(vec2(k, uRamp.w));
      float rail = step(side, beamW);
      vec3 plank = col * (0.8 + 0.32 * h);
      #if RAMP_Q >= 1
        plank *= 0.93 + 0.07 * sin(v * 160.0 + sin(u * 5.0 + h * 40.0) * 2.2) * (0.6 + 0.4 * h);
        plank = mix(plank, uSeam, 1.0 - smoothstep(0.02, 0.09, min(fv, 1.0 - fv)));
        vec2 nail = vec2(side - beamW - 0.05, (fv - 0.5) * 0.17);
        plank = mix(plank, uAccent, 1.0 - smoothstep(0.009, 0.014, length(nail)));
      #endif
      vec3 beam = uStripeA;
      #if RAMP_Q >= 1
        beam *= 0.92 + 0.08 * sin(side * 210.0 + sin(v * 3.0 + uRamp.w) * 3.0);
        // sombra del larguero sobre las tablas
        plank *= 1.0 - 0.45 * (1.0 - smoothstep(beamW, beamW + 0.035, side));
      #endif
      col = mix(plank, beam, rail);
      // pletinas de hierro que cosen el larguero en las dos puntas y en el medio
      float strap = rail * step(min(min(abs(v - 0.12), abs(v - uRamp.y * 0.5)), abs(v - uRamp.y + 0.06)), 0.035);
      col = mix(col, uAccent, strap);
      #if RAMP_Q >= 1
        float bolt = 1.0 - smoothstep(0.011, 0.016, length(vec2(side - beamW * 0.5, min(min(abs(v - 0.12), abs(v - uRamp.y * 0.5)), abs(v - uRamp.y + 0.06)))));
        col = mix(col, uAccent * 1.9, bolt * rail);
      #endif
    } else if (vSurf < 1.5 || (vSurf > 3.5 && vSurf < 4.5)) {
      // canto: la tabla del larguero; en el labio, una pletina con remaches
      col = uStripeA * 0.86;
      #if RAMP_Q >= 1
        col *= 0.92 + 0.08 * sin(y * 190.0 + sin((u + v) * 4.0) * 2.0);
      #endif
      if (vSurf > 3.5) {
        col = uAccent;
        float bolt = 1.0 - smoothstep(0.011, 0.016, length(vec2((fract(u / 0.2) - 0.5) * 0.2, y - uRamp.z + 0.035)));
        col = mix(col, uAccent * 1.9, bolt);
      }
    } else if (vSurf > 2.5) {
      // bastidor: postes y tirantes de madera sobre el hueco en sombra
      float s = (vSurf > 4.5 ? u : v) / 0.46, f = fract(s);
      float post = step(min(f, 1.0 - f) * 0.46, 0.045);
      float brace = step(abs(f - clamp(y / max(uRamp.z, 0.01), 0.0, 1.0)) * 0.46, 0.035);
      float sill = step(y, 0.05);
      col = mix(uStripeB, col * (0.8 + 0.2 * post), max(max(post, brace), sill));
    } else col = uStripeB;
  `;

KIND_GLSL.bridge = /* glsl */ `
    // puente viejo: tablas torcidas, cada una de su largo, con huecos en sombra, clavos de hierro y la punta partida en astillas
    float side = uRamp.x * 0.5 - abs(u);
    float w = v + u * 0.05 * sin(uRamp.w), k = floor(w / 0.2), fv = fract(w / 0.2), h = rHash(vec2(k, uRamp.w)), g = rHash(vec2(k, uRamp.w + step(0.0, u) * 9.0 + 3.0));
    if (vSurf < 0.5) {
      vec3 plank = col * (0.72 + 0.5 * h);
      #if RAMP_Q >= 1
        // veta gris de madera a la intemperie y alguna raja
        plank *= 0.88 + 0.14 * sin(w * 150.0 + sin(u * 4.0 + h * 40.0) * 2.6);
        plank = mix(plank, vec3(dot(plank, vec3(0.33))) * 1.15, 0.35 * g);
        float crack = step(0.55, h) * (1.0 - smoothstep(0.004, 0.012, abs((fv - 0.5) * 0.2 + 0.02 * sin(u * 9.0 + h * 20.0)))) * step(side, 0.2 + 0.5 * g);
        plank = mix(plank, uSeam, crack * 0.85);
      #endif
      // clavos: dos por punta
      float nail = 1.0 - smoothstep(0.012, 0.018, length(vec2(side - 0.17, (abs(fv - 0.5) - 0.22) * 0.2)));
      plank = mix(plank, uAccent, nail);
      // hueco entre tablas y puntas de distinto largo
      float gap = max(1.0 - smoothstep(0.035, 0.075, min(fv, 1.0 - fv)), 1.0 - smoothstep(0.0, 0.012, side - 0.09 * g * g - 0.012 * abs(fract(w * 21.0) - 0.5)));
      col = mix(plank, uStripeB, gap);
      // la punta partida: astillas claras que entran en la tabla
      float tooth = abs(fract(u * 7.0 + 0.3 * sin(u * 19.0)) - 0.5) * 2.0;
      float raw = step(uRamp.y - 0.045 - 0.13 * tooth * (0.5 + 0.5 * rHash(vec2(floor(u * 7.0), uRamp.w))), v);
      col = mix(col, uStripeA * (0.85 + 0.2 * sin(u * 170.0)), raw);
      glow += uStripeA * uAccentGlow * raw;
    } else if (vSurf > 3.5 && vSurf < 4.5) {
      col = uStripeA * (0.7 + 0.3 * step(0.4, fract(u * 23.0 + 0.4 * sin(y * 60.0))));
      glow += uStripeA * uAccentGlow;
    } else if (vSurf < 1.5) {
      // canto: la testa de cada tabla y, entre ellas, el hueco
      col = mix(col * (0.75 + 0.45 * h), uStripeB, 1.0 - smoothstep(0.035, 0.075, min(fv, 1.0 - fv)));
    } else if (vSurf > 2.5) {
      // pilotes sueltos sobre la sombra, con un travesaño
      float f = fract((vSurf > 4.5 ? u : v) / 0.42);
      float post = step(min(f, 1.0 - f) * 0.42, 0.05), beam = step(abs(y - uRamp.z * 0.45), 0.025);
      col = mix(uStripeB, col, max(post, beam));
    } else col = uStripeB;
  `;

// Flechas que corren hacia el labio por la cubierta (todas las clases); se dejan 0,15 m a cada lado, como antes.
const ARROW_GLSL = /* glsl */ `
  if (vSurf < 0.5) {
    float inner = step(abs(u), uRamp.x * 0.5 - (RAMP_TIMBER == 1 ? 0.24 : 0.15)) * step(0.12, v) * step(v, uRamp.y - 0.12);
    float c = fract((v + abs(u) * 0.7 - uTime * uSpeed) / 0.42);
    float a = smoothstep(0.5, 0.54, c) * (1.0 - smoothstep(0.76, 0.8, c)) * inner;
    col = mix(col, uArrow, a);
    glow += uArrow * uArrowGlow * a;
  }
`;

function rampMaterial(s, kind, q, W, L, h, seed) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const uniforms = {
    uTime: { value: 0 },
    uRamp: { value: new THREE.Vector4(W, L, h, seed) },
    uSpeed: { value: s.speed },
    uArrow: { value: new THREE.Color(s.arrow) },
    uArrowGlow: { value: s.arrowGlow },
    uAccent: { value: new THREE.Color(s.accent) },
    uAccentGlow: { value: s.accentGlow },
    uStripeA: { value: new THREE.Color(s.stripeA) },
    uStripeB: { value: new THREE.Color(s.stripeB) },
    uSeam: { value: new THREE.Color(s.seam) },
  };
  mat.defines = { RAMP_Q: q, RAMP_TIMBER: kind === 'timber' || kind === 'bridge' ? 1 : 0 };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSurf;\nvarying float vSurf;\nvarying vec3 vLoc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSurf = aSurf;\n  vLoc = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURF_GLSL}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 col = diffuseColor.rgb;
        vec3 glow = vec3(0.0);
        float u = vLoc.x, v = uRamp.y * 0.5 - vLoc.z, y = vLoc.y;
        ${KIND_GLSL[kind]}
        ${ARROW_GLSL}
        diffuseColor.rgb = col;`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += glow;');
  };
  mat.customProgramCacheKey = () => `ramp-${kind}-${q}`;
  mat.userData.uniforms = uniforms;
  return mat;
}

const C = (hex) => ({ color: new THREE.Color(hex), glow: 0 });

/** Geometría de la cuña: cubierta, losa y apoyo metido hacia dentro. 16 triángulos. */
function wedge(b, W, L, h, slab, inset, s) {
  const hw = W / 2, iw = hw - inset, zf = L / 2, zl = -L / 2, hs = h - slab;
  const z0 = zf - (slab * L) / h; // donde el bajo de la losa toca el suelo
  const up = [0, 1, h / L], down = [0, -1, -h / L];
  const surf = [];
  const put = (id, fn) => {
    const n0 = b.pos.length;
    fn();
    for (let k = n0 / 3; k < b.pos.length / 3; k++) surf.push(id);
  };
  // cubierta: el plano exacto de la cuña física
  put(RAMP_SURF.deck, () => flatQuad(b, [-hw, 0, zf], [hw, 0, zf], [hw, h, zl], [-hw, h, zl], up, C(s.deck)));
  for (const sx of [-1, 1]) {
    const xo = sx * hw, xi = sx * iw;
    // canto de la losa (de la cubierta a slab por debajo; al pie llega al suelo)
    put(RAMP_SURF.edge, () => flatQuad(b, [xo, 0, zf], [xo, h, zl], [xo, hs, zl], [xo, 0, z0], [sx, 0, 0], C(s.edge)));
    // bajo de la losa, paralelo a la cubierta
    put(RAMP_SURF.under, () => flatQuad(b, [xi, 0, z0], [xo, 0, z0], [xo, hs, zl], [xi, hs, zl], down, C(s.under)));
    // apoyo, metido inset hacia dentro
    put(RAMP_SURF.support, () => flatTri(b, [xi, 0, z0], [xi, 0, zl], [xi, hs, zl], [sx, 0, 0], C(s.support)));
  }
  // labio: canto de la losa (ancho entero) y frente del apoyo
  put(RAMP_SURF.lip, () => flatQuad(b, [-hw, hs, zl], [hw, hs, zl], [hw, h, zl], [-hw, h, zl], [0, 0, -1], C(s.edge)));
  put(RAMP_SURF.lipLow, () => flatQuad(b, [-iw, 0, zl], [iw, 0, zl], [iw, hs, zl], [-iw, hs, zl], [0, 0, -1], C(s.support)));
  return surf;
}

const QUALITY = { low: 0, medium: 1, high: 2 };

/**
 * Rampa nueva. r = la de courses.js ({ x, z, w, d, dir, h }); style = ficha del tema (rampStyleOf).
 * Devuelve { group, mesh, update(t) }. El grupo sale girado (RAMP_ROTATION) y en el origen: el llamante lo coloca en
 * (r.x, altura del suelo, r.z). Sin rng.
 */
export function makeRamp(r, { level = 'medium', style = null } = {}) {
  const s = style ?? RAMP_FICHAS.volcano;
  const kind = RAMP_KINDS.includes(s.kind) ? s.kind : 'basalt';
  const q = QUALITY[decorLevel(level)];
  const { L, W } = rampSize(r);
  const h = r.h;
  const slab = Math.min(s.slab, h * 0.5), inset = Math.min(s.inset, W * 0.2);
  const b = new DecorBuilder();
  const surf = wedge(b, W, L, h, slab, inset, s);
  const geo = b.geometry();
  geo.deleteAttribute('aGlow');
  geo.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 1));
  // semilla del dibujo: de la posición de la rampa (sin rng)
  const seed = (((Math.round(r.x * 100) * 73856093) ^ (Math.round(r.z * 100) * 19349663)) >>> 0) % 997;
  const mat = rampMaterial(s, kind, q, W, L, h, seed);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'ramp';
  mesh.castShadow = mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.name = 'ramp';
  group.add(mesh);
  group.rotation.y = rampRotation(r);
  const uTime = mat.userData.uniforms.uTime;
  return {
    group,
    mesh,
    update(t) {
      uTime.value = t;
    },
  };
}
