import * as THREE from 'three';
import { decorLevel, disposeDecor, FOG_AMOUNT_GLSL, ownRng, POINT_SIZE_GLSL, trackViewport } from './decorKit.js';

// Motas que flotan alrededor de la pista. Un THREE.Points (1 llamada, 0 triángulos). Solo dibujo.
//
// Tipos (theme.decor.motes.kind), cada uno con su forma y su movimiento:
// - firefly (luciérnagas): núcleo claro con halo; cada una se enciende de golpe y se apaga despacio, a su ritmo.
// - neon (motas de neón): rombo nítido con halo; alterna entre los dos colores del tema.
// - ember (brasas del decorado): pavesa pequeña e irregular que sube girando y se enfría con la altura. No tiene
//   estela ni sale del cráter: eso es de la erupción (eruption.js), y así no se confunden.
// - leaf (hojas de otoño): hoja con nervio que cae dando vueltas. No brilla.
//
// - stadium (confeti del estadio): papelitos rectangulares blancos y oro que caen dando vueltas y aleteando. No brilla.
//
// - snow (nieve que cae): copos pequeños y redondos y, de cerca, algunos cristales de seis puntas que giran. Las
//   ráfagas empujan a todos a la vez. No brilla. Sale de theme.decor.snow (temas con snowfall).
//
// - El movimiento es función pura del tiempo y va en el sombreador: en JS solo cambia uTime (antes se recalculaban
//   y subían todas las posiciones en cada fotograma). Todo da vueltas ENTERAS en MOTES_WRAP: no salta al volver a 0.
// - Siempre se generan las de Alto y cada calidad dibuja las primeras: las que se ven, en el mismo sitio en las tres.
// - rng: una tirada.

export const MOTE_KINDS = ['firefly', 'neon', 'ember', 'leaf', 'snow', 'stadium'];
/** Parte de las motas de Alto (las de hoy) que dibuja cada calidad. */
export const MOTES_SHARE = { low: 0.85, medium: 0.93, high: 1 };
export const MOTES_CALLS = 1;
export const MOTES_RNG_DRAWS = 1;
/** Caja en la que flotan (m), centrada en el origen como antes. */
export const MOTES_BOX = { size: 40, height: 14 };
export const MOTES_WRAP = 1200;

export const motesCount = (style, level) => Math.ceil(style.count * MOTES_SHARE[decorLevel(level)]);

const MAX_PX = { low: 20, medium: 32, high: 48 };

const VERTEX = [
  '#include <fog_pars_vertex>',
  POINT_SIZE_GLSL,
  'attribute vec4 aMove;', // fase, vueltas de subida (con signo), vueltas de vaivén, vueltas de parpadeo o giro
  'attribute float aMix;', // 0..1: tamaño y mezcla de los dos colores
  'uniform float uSize;',
  'uniform float uSway;',
  'uniform float uTime;',
  'uniform vec3 uColor;',
  'uniform vec3 uAccent;',
  'varying vec3 vCol;',
  'varying float vA;',
  'varying vec2 vRot;',
  'varying float vFlip;',
  'varying float vCrystal;',
  'const float TAU = 6.28318531;',
  'void main() {',
  `  float u = uTime / ${MOTES_WRAP.toFixed(1)};`,
  `  const float H = ${MOTES_BOX.height.toFixed(1)};`,
  '  vec3 p = position;',
  '  p.y = mod(p.y + H * fract(u * aMove.y), H);',
  '  float s = TAU * fract(u * aMove.z) + aMove.x;',
  '  p.x += uSway * sin(s);',
  '  p.z += uSway * 0.7 * cos(s + aMove.x);',
  '  #if KIND == 4',
  // ráfagas: una ola lenta cruza la caja y empuja más a los copos altos
  '    float gust = sin(TAU * fract(u * 110.0) + p.x * 0.1 + p.z * 0.07) + 0.5 * sin(TAU * fract(u * 290.0) + p.z * 0.2);',
  '    p.x += gust * (0.4 + 0.08 * p.y);',
  '  #endif',
  '  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  #if KIND == 4',
  // muchos copos pequeños y unos pocos grandes
  '    float px = pointPx(uSize * (0.55 + 1.0 * aMix * aMix * aMix), mvPosition);',
  '  #else',
  '    float px = pointPx(uSize * (0.75 + 0.5 * aMix), mvPosition);',
  '  #endif',
  '  gl_PointSize = clamp(px, 1.5, uMaxPt);',
  // aparecen y desaparecen poco a poco en los bordes de la caja (antes saltaban)
  '  float edge = smoothstep(0.0, 0.5, p.y) * (1.0 - smoothstep(H - 1.5, H, p.y));',
  '  float beat = fract(u * aMove.w + aMove.x / TAU);',
  '  float turn = TAU * beat;',
  '  vFlip = 1.0;',
  '  vCrystal = 0.0;',
  '  #if KIND == 0',
  '    float lit = smoothstep(0.0, 0.12, beat) * (1.0 - smoothstep(0.15, 0.8, beat));',
  '    vA = 0.12 + 0.88 * lit;',
  '    #ifdef DUAL',
  '      vCol = mix(uColor, uAccent, step(0.5, fract(aMix * 13.0)));',
  '    #else',
  '      vCol = mix(uAccent, uColor, 0.35 + 0.65 * lit);',
  '    #endif',
  '  #elif KIND == 1',
  '    vA = 0.6 + 0.4 * sin(turn);',
  '    vCol = mix(uColor, uAccent, step(0.8, aMix));',
  '  #elif KIND == 2',
  '    vA = (0.65 + 0.35 * sin(turn * 3.0)) * (1.0 - 0.7 * p.y / H);',
  '    vCol = mix(uColor, uAccent, clamp(p.y / H + 0.25 * aMix, 0.0, 1.0));',
  '  #elif KIND == 3',
  '    vA = 0.95;',
  '    vCol = mix(uColor, uAccent, aMix);',
  '    vFlip = 0.35 + 0.65 * abs(cos(turn * 2.0));',
  '  #elif KIND == 5',
  // confeti: medio blanco y medio oro, aletea al girar
  '    vA = 0.95;',
  '    vCol = mix(uColor, uAccent, step(0.5, aMix));',
  '    vFlip = 0.15 + 0.85 * abs(cos(turn * 3.0 + aMix * 6.0));',
  '  #else',
  '    vA = 0.9;',
  '    vCol = mix(uColor, uAccent, 0.6 * fract(aMix * 7.0));',
  // cristal solo si es grande y hay píxeles para dibujarlo
  '    vCrystal = step(0.6, aMix) * smoothstep(8.0, 12.0, px);',
  '  #endif',
  '  vA *= edge * min(1.0, px / 1.5);',
  '  vRot = vec2(cos(turn), sin(turn));',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  FOG_AMOUNT_GLSL,
  'varying vec3 vCol;',
  'varying float vA;',
  'varying vec2 vRot;',
  'varying float vFlip;',
  'varying float vCrystal;',
  'void main() {',
  '  vec2 p = gl_PointCoord * 2.0 - 1.0;',
  '  vec2 q = vec2(vRot.x * p.x - vRot.y * p.y, vRot.y * p.x + vRot.x * p.y);',
  '  vec3 col = vCol;',
  '  float a;',
  '  #if KIND == 0',
  '    float d = length(p);',
  '    float core = 1.0 - smoothstep(0.1, 0.3, d);',
  '    float k = max(0.0, 1.0 - d);',
  '    a = max(core, 0.55 * k * k);',
  '    col = mix(col, vec3(1.0), core * 0.5);',
  '  #elif KIND == 1',
  '    float d = abs(p.x) + abs(p.y);',
  '    float core = 1.0 - smoothstep(0.32, 0.42, d);',
  '    float k = max(0.0, 1.0 - d);',
  '    a = max(core, 0.45 * k * k);',
  '    col = mix(col, vec3(1.0), core * 0.25);',
  '  #elif KIND == 2',
  // pavesa: elipse que gira, con el borde mordido
  '    float ang = atan(q.y, q.x);',
  '    float d = length(q * vec2(1.0, 1.6)) * (1.0 + 0.18 * sin(ang * 3.0) + 0.1 * sin(ang * 5.0 + 1.0));',
  '    a = 1.0 - smoothstep(0.45, 0.9, d);',
  '    col += vec3(0.25, 0.12, 0.02) * (1.0 - smoothstep(0.0, 0.5, d));',
  '  #elif KIND == 3',
  // hoja: dos arcos que acaban en punta y el nervio; vFlip la estrecha al darse la vuelta
  '    float w = 0.5 * (1.0 - q.x * q.x) * vFlip;',
  '    a = 1.0 - smoothstep(w - 0.1, w, abs(q.y));',
  '    col *= 0.8 + 0.2 * smoothstep(0.0, 0.1, abs(q.y));',
  '    col *= 0.75 + 0.25 * vFlip;',
  '  #elif KIND == 5',
  // papelito: rectángulo que se estrecha al darse la vuelta y brilla un poco de cara
  '    float pw = 0.32 * vFlip + 0.04;',
  '    a = (1.0 - smoothstep(0.72, 0.82, abs(q.x))) * (1.0 - smoothstep(pw - 0.06, pw, abs(q.y)));',
  '    col *= 0.6 + 0.5 * vFlip;',
  '  #else',
  '    float r = length(q);',
  '    float flake = 1.0 - smoothstep(0.35, 0.95, r);',
  // cristal: se dibuja un sexto (un brazo con dos ramas) y se repite
  '    float sixth = mod(atan(q.y, q.x) + 0.5235988, 1.0471976) - 0.5235988;',
  '    vec2 s = r * vec2(cos(sixth), abs(sin(sixth)));',
  '    float arm = (1.0 - smoothstep(0.05, 0.13, s.y)) * step(s.x, 0.92);',
  '    float twig = (1.0 - smoothstep(0.04, 0.11, abs(s.y - (s.x - 0.42) * 0.8))) * step(0.42, s.x) * step(s.x, 0.74);',
  '    float crystal = max(max(arm, twig), 1.0 - smoothstep(0.1, 0.22, r));',
  '    a = mix(flake, crystal, vCrystal);',
  '  #endif',
  '  a *= vA;',
  '  #if KIND < 3',
  '    a *= 1.0 - fogAmount();',
  '  #endif',
  '  if (a < 0.01) discard;',
  '  gl_FragColor = vec4(col, a);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '  #if KIND >= 3',
  '    #include <fog_fragment>',
  '  #endif',
  '}',
].join('\n');

// segundos por vuelta: [mín, máx] del vaivén y del parpadeo (o giro)
const PACE = {
  firefly: { sway: [9, 18], beat: [3, 7] },
  neon: { sway: [8, 16], beat: [2, 5] },
  ember: { sway: [4, 9], beat: [1.5, 4] },
  leaf: { sway: [5, 10], beat: [4, 9] },
  snow: { sway: [6, 12], beat: [5, 12] },
  stadium: { sway: [3, 6], beat: [1.2, 2.6] },
};

/**
 * Motas de un hoyo. opts: rng (del hoyo), level y style (theme.decor.motes).
 * Devuelve { group, count, update(t), dispose() }.
 */
export function makeMotes({ rng, level, style }) {
  const L = decorLevel(level);
  const r = ownRng(rng);
  const kind = MOTE_KINDS.includes(style.kind) ? style.kind : 'firefly';
  const { size, height } = MOTES_BOX;
  const laps = ([min, max], k) => Math.round(MOTES_WRAP / (min + (max - min) * k));
  const n = motesCount(style, L);
  const pos = new Float32Array(n * 3), move = new Float32Array(n * 4), mix = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos.set([(r() - 0.5) * size, r() * height, (r() - 0.5) * size], i * 3);
    // velocidad de subida (o caída) de hoy: entre 1 y 1,8 veces la del tema
    const up = Math.max(1, Math.round((Math.abs(style.rise) * (1 + 0.8 * r()) * MOTES_WRAP) / height));
    move.set([r() * Math.PI * 2, Math.sign(style.rise) * up, laps(PACE[kind].sway, r()), laps(PACE[kind].beat, r())], i * 4);
    mix[i] = r();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aMove', new THREE.BufferAttribute(move, 4));
  geo.setAttribute('aMix', new THREE.BufferAttribute(mix, 1));
  const points = trackViewport(new THREE.Points(geo, new THREE.ShaderMaterial({
    defines: { KIND: MOTE_KINDS.indexOf(kind), ...(style.dual ? { DUAL: 1 } : {}) },
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 }, uHalfH: { value: 360 }, uMaxPt: { value: MAX_PX[L] },
        uSize: { value: style.size }, uSway: { value: style.sway },
        uColor: { value: new THREE.Color(style.color) }, uAccent: { value: new THREE.Color(style.accent) },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: kind === 'leaf' || kind === 'snow' || kind === 'stadium' ? THREE.NormalBlending : THREE.AdditiveBlending,
    fog: true,
  })));
  points.name = `motes-${kind}`;
  points.frustumCulled = false; // las mueve el sombreador
  const group = new THREE.Group();
  group.add(points);
  return {
    group,
    count: n,
    update: (t) => (points.material.uniforms.uTime.value = t % MOTES_WRAP),
    dispose: () => disposeDecor(group),
  };
}
