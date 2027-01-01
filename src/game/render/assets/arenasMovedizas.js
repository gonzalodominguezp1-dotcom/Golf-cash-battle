import * as THREE from 'three';
import { decorLevel } from './decorKit.js';

// Arenas movedizas de La Tumba del Faraón (theme.decor.quicksand): cada pit con kind 'quicksand' es un embudo de arena que se
// hunde de verdad, con surcos en espiral que giran despacio hacia un sumidero oscuro. Se distingue de la arena normal por la
// forma (hoyo con relieve) y por el movimiento. Material con luz, sombras y niebla del juego; una malla por remolino.

const GRID = { low: [8, 28], medium: [12, 40], high: [16, 56] };
/** Lo que el borde se mete por debajo del suelo de alrededor (m), y cuánto baja ahí: tapa la junta sin asomar. */
export const LIP = { over: 0.05, drop: 0.012 };

/** Hondura (m, negativa) a k = distancia al centro / radio: suave en el borde y a pico en el sumidero. */
export const funnelY = (k, depth) => -LIP.drop - depth * Math.max(0, 1 - k) ** 1.45;

/** Al tragarse la bola, el remolino se acelera: vueltas de más (rad) y cuánto dura (s). Sin pasar de 3 estrías por segundo. */
export const GULP = { turn: 0.7, s: 1.1 };
const smooth = (v) => { const k = Math.min(1, Math.max(0, v)); return k * k * (3 - 2 * k); };

/** La bola que se hunde: segundos, vueltas en espiral y cuánto baja bajo el fondo (m). Casa con los dos «glup» de tumbaSfx.js. */
export const SWALLOW = { s: 0.95, turns: 1.25, sink: 0.36 };

/**
 * Dónde se dibuja una bola de radio `ballR` a los `age` segundos de caer en (x, z) del remolino `pit`: gira con la arena
 * hacia el centro y se hunde. y va sobre la altura de la pista. null cuando ya se la ha tragado. Con movimiento reducido
 * (still) baja al centro sin dar vueltas. Solo dibujo: para la física, la bola ya ha vuelto al sitio del golpe.
 */
export function swallowPose(pit, x, z, age, { depth, ballR, still = false }) {
  if (!(age >= 0) || age >= SWALLOW.s) return null;
  const p = age / SWALLOW.s, dx = x - pit.x, dz = z - pit.z;
  const k = Math.min(1, Math.hypot(dx, dz) / pit.r) * (1 - smooth(p / 0.85));
  const a = Math.atan2(dz, dx) - (still ? 0 : SWALLOW.turns * Math.PI * 2 * p ** 1.5);
  return { x: pit.x + Math.cos(a) * k * pit.r, y: funnelY(k, depth) + ballR - SWALLOW.sink * smooth((p - 0.55) / 0.45), z: pit.z + Math.sin(a) * k * pit.r };
}

/** pit: { x, z, r }. Devuelve { group, update(t), gulp(), dispose() } con el centro en (0, 0) y y = 0 a la altura de la pista. */
export function makeQuicksand(pit, { level = 'high', style, still = false, seed = 0 } = {}) {
  const q = decorLevel(level), [rings, sides] = GRID[q], R = pit.r + LIP.over, pos = [], idx = [];
  for (let i = 0; i <= rings; i++) for (let j = 0; j < sides; j++) {
    const rr = R * (1 - (i / rings) ** 0.85 * 0.985), a = (j / sides) * Math.PI * 2;
    pos.push(Math.cos(a) * rr, funnelY(Math.min(1, rr / pit.r), style.depth), Math.sin(a) * rr);
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = i * sides + j, b = i * sides + ((j + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, c, b, b, c, d);
  }
  const tip = pos.length / 3; // el fondo, cerrado
  pos.push(0, funnelY(0, style.depth), 0);
  for (let j = 0; j < sides; j++) idx.push(rings * sides + j, tip, rings * sides + ((j + 1) % sides));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const col = (c) => ({ value: new THREE.Color(c) });
  const u = { uSpin: { value: 0 }, uR: { value: pit.r }, uArms: { value: style.arms }, uSeed: { value: seed * 2.1 }, uPale: col(style.pale), uDark: col(style.dark), uDeep: col(style.deep) };
  const mat = new THREE.MeshStandardMaterial({ color: style.sand, roughness: 1 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vQs;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQs = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vQs;
        uniform float uSpin, uR, uArms, uSeed;
        uniform vec3 uPale, uDark, uDeep;
        float qH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float qN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(qH(i), qH(i + vec2(1.0, 0.0)), f.x), mix(qH(i + vec2(0.0, 1.0)), qH(i + vec2(1.0, 1.0)), f.x), f.y); }
        // relieve del remolino: brazos anchos en espiral y, entre ellos, estrías finas que los siguen
        float qRelief(vec2 p) {
          float k = max(length(p) / uR, 0.04), g = atan(p.y, p.x) + 2.7 * log(k) + uSpin + uSeed;
          vec2 turn = vec2(cos(g), sin(g)); // ruido que gira con la arena, sin costura
          float wob = qN(turn * 2.2 + k * 3.0) - 0.5;
          float arm = 0.5 + 0.5 * sin(uArms * g + wob * 1.5);
          float fine = 0.5 + 0.5 * sin(uArms * 4.0 * g + wob * 4.0);
          return (0.78 * arm * arm + 0.22 * fine * smoothstep(0.2, 0.5, k)) * smoothstep(0.06, 0.25, k) * (1.0 - smoothstep(0.86, 1.0, k));
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float qk = length(vQs) / uR, qh = qRelief(vQs);
        float qFade = 1.0 - smoothstep(0.84, 1.0, qk); // en el borde, la misma arena de fuera
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(mix(uDark, diffuseColor.rgb, 0.3), uPale, smoothstep(0.1, 0.75, qh)), 0.8 * qFade);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDark, 0.75 * (1.0 - smoothstep(0.2, 0.62, qk)));
        diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, 1.0 - smoothstep(0.1, 0.27, qk));
        diffuseColor.rgb *= 0.93 + 0.14 * qH(floor(vQs * 70.0)) * (1.0 - smoothstep(0.4, 1.0, fwidth(vQs.x) * 70.0));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float e = 0.025, o = qRelief(vQs);
          vec2 slope = vec2(qRelief(vQs + vec2(e, 0.0)) - o, qRelief(vQs + vec2(0.0, e)) - o) / e * 0.085;
          normal = normalize(normal - (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz); }`);
  };
  mat.customProgramCacheKey = () => 'gcb-quicksand';
  const mesh = new THREE.Mesh(geo, mat), group = new THREE.Group();
  mesh.name = 'quicksand';
  mesh.receiveShadow = true;
  mesh.raycast = () => {};
  group.name = 'quicksand';
  group.add(mesh);
  // gira despacio; con movimiento reducido se queda en su dibujo
  let extra = 0, start = null, asked = false;
  const update = (t) => {
    if (still) return;
    if (start !== null && (t < start || t - start >= GULP.s)) { extra += GULP.turn; start = null; }
    if (asked) { if (start !== null) extra += GULP.turn * smooth((t - start) / GULP.s); start = t; asked = false; }
    const more = start === null ? 0 : GULP.turn * smooth((t - start) / GULP.s);
    u.uSpin.value = (t * style.spin + extra + more) % (Math.PI * 2);
  };
  update(0);
  return { group, update, gulp() { asked = true; }, dispose: () => { geo.dispose(); mat.dispose(); } };
}

/** La arena normal (makeBunker) deja libres los remolinos: solo hace falta con la pista del motor, sin el modelo. */
export function clearOfQuicksand(mat, pits) {
  if (!pits.length) return mat;
  const base = mat.onBeforeCompile, key = mat.customProgramCacheKey(), n = pits.length;
  mat.onBeforeCompile = (sh, renderer) => {
    base(sh, renderer);
    sh.uniforms.uPits = { value: pits.map((p) => new THREE.Vector3(p.x, p.z, p.r)) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPitXZ;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPitXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vPitXZ;\nuniform vec3 uPits[${n}];`)
      .replace('#include <map_fragment>', `#include <map_fragment>\nfor (int i = 0; i < ${n}; i++) if (distance(vPitXZ, uPits[i].xy) < uPits[i].z) discard;`);
  };
  mat.customProgramCacheKey = () => `${key}|quicksand${n}`;
  return mat;
}
