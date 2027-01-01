import * as THREE from 'three';
import { DecorBuilder, decorLevel, disposeDecor, FOG_AMOUNT_GLSL, ownRng } from './decorKit.js';

// Nubes del decorado (todos los temas menos los de neón, que las tienen ASCII, y meadowDay, que usa las lush).
//
// - Una malla por nube y un solo material: la cámara descarta las que no ve (juntas en una malla se enviaban
//   siempre las 12 y, desde el tee, se dibujaban más triángulos que antes: medido el 2026-12-01).
// - Cada nube son CLOUD_PUFFS bultos con la base aplanada: uno grande en el centro y los demás a los lados, cada
//   vez más bajos.
// - La silueta es de cada tema (theme.decor.clouds): cúmulos altos en la selva, bancos alargados en el cañón...
// - Sombreado propio, sin luces de la escena: vientre oscuro, parte alta clara y un borde de color hacia el sol.
// - SITIO: en la franja de cielo que ve la cámara del juego (mira hacia abajo: en horizontal solo ve hasta 7-10° sobre
//   el horizonte) y por encima de las lomas. Antes volaban casi todas más arriba y la niebla tapaba las demás: el
//   2026-12-01 ocupaban entre el 0 y el 0,7 % de la pantalla. Van repartidas: una en cada doceavo de vuelta.
// - DERIVA: giran despacio alrededor del hoyo, todas a la vez, con su lado largo de frente. No cambian de altura ni de
//   distancia, no pasan por encima de la pista (la vista general no se tapa) y siguen repartidas. Función pura del
//   tiempo, con vueltas enteras en CLOUD_WRAP: no salta.
// - NIEBLA: la de la escena, pero solo hasta `haze` (a su distancia las borraría).
// - La calidad solo cambia las caras de cada bulto. rng: una tirada.

export const CLOUD_COUNT = 12;
export const CLOUD_PUFFS = 5;
/** Como mucho (sin descartar ninguna); las mismas que antes. */
export const CLOUDS_CALLS = CLOUD_COUNT;
export const CLOUDS_RNG_DRAWS = 1;
export const CLOUD_WRAP = 2400;
/** Vueltas al hoyo en CLOUD_WRAP: [mín, máx] (a 80 m, entre 0,4 y 0,8 m/s). */
export const CLOUD_LAPS = [2, 4];
/** [lados, anillos intermedios] de cada bulto. */
export const CLOUD_GRID = { low: [6, 4], medium: [8, 4], high: [9, 4] };
/** Triángulos del conjunto: cada bulto tiene 2 · lados · anillos (los polos cierran en punta). Antes, 7.560 como poco. */
export const CLOUDS_BUDGET = Object.fromEntries(
  Object.entries(CLOUD_GRID).map(([level, [sides, rings]]) => [level, CLOUD_COUNT * CLOUD_PUFFS * 2 * sides * rings]),
);

const FLAT = 0.3; // cuánto baja la panza respecto a la parte de arriba

const VERTEX = [
  '#include <common>',
  '#include <fog_pars_vertex>',
  'attribute float aGlow;', // 0 panza .. 1 parte alta
  'varying vec3 vN;',
  'varying float vTop;',
  'void main() {',
  '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
  '  gl_Position = projectionMatrix * mvPosition;',
  '  vN = mat3(modelMatrix) * normal;', // cada nube está girada: la luz, en el mundo
  '  vTop = aGlow;',
  '  #include <fog_vertex>',
  '}',
].join('\n');

const FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  FOG_AMOUNT_GLSL,
  'uniform float uHaze;',
  'uniform vec3 uTop;',
  'uniform vec3 uBelly;',
  'uniform vec3 uRim;',
  'uniform vec3 uSun;',
  'varying vec3 vN;',
  'varying float vTop;',
  'void main() {',
  '  vec3 n = normalize(vN);',
  '  float sun = dot(n, uSun);',
  '  float lit = clamp(0.55 * vTop + 0.3 * n.y + 0.25 * sun + 0.1, 0.0, 1.0);',
  '  vec3 col = mix(uBelly, uTop, smoothstep(0.0, 1.0, lit));',
  '  col = mix(col, uRim, 0.45 * smoothstep(0.55, 1.0, sun));',
  '  gl_FragColor = vec4(col, 1.0);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '  #ifdef USE_FOG',
  '    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogAmount() * uHaze);',
  '  #endif',
  '}',
].join('\n');

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;

// la esfera de la que salen todos los bultos, una por rejilla
const balls = new Map();
function unitBall(sides, rings) {
  const key = sides * 1000 + rings;
  if (balls.has(key)) return balls.get(key);
  const b = new DecorBuilder(), profile = [];
  for (let k = 0; k <= rings + 1; k++) {
    const a = -Math.PI / 2 + (k / (rings + 1)) * Math.PI;
    profile.push([k === 0 || k === rings + 1 ? 0 : Math.cos(a), Math.sin(a)]);
  }
  b.revolve(profile, sides, [0, 0, 0], { color: new THREE.Color(1, 1, 1), glow: 0 });
  balls.set(key, b.pos);
  return b.pos;
}

/** Un bulto: elipsoide (rx, ry, rz) con la mitad de abajo aplanada. Sin color: los de las nubes son del tema. */
function addPuff(b, at, [rx, ry, rz], sides, rings) {
  const ball = unitBall(sides, rings), { pos, nor } = b;
  const n = new THREE.Vector3();
  for (let i = 0; i < ball.length; i += 3) {
    const x = ball[i], y = ball[i + 1], z = ball[i + 2];
    const hy = y < 0 ? ry * FLAT : ry;
    // normal suave del elipsoide (la del perfil saldría a facetas)
    n.set(x / rx, y / hy, z / rz).normalize();
    pos.push(at[0] + x * rx, at[1] + y * hy, at[2] + z * rz);
    nor.push(n.x, n.y, n.z);
  }
}

/**
 * Nubes de un hoyo. opts: rng (del hoyo), level, style (theme.decor.clouds), sunDir [x, y, z] (theme.sunDir) y
 * center [x, z] (el del hoyo: giran a su alrededor).
 * Devuelve { group, update(t), dispose() }.
 */
export function makeDecorClouds({ rng, level, style, sunDir = [0, 1, 0], center = [0, 0] }) {
  const [sides, rings] = CLOUD_GRID[decorLevel(level)];
  const r = ownRng(rng);
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uHaze: { value: style.haze },
        uTop: { value: new THREE.Color(style.top) },
        uBelly: { value: new THREE.Color(style.belly) },
        uRim: { value: new THREE.Color(style.rim) },
        uSun: { value: new THREE.Vector3(...sunDir).normalize() },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    fog: true,
  });
  const group = new THREE.Group();
  const laps = CLOUD_LAPS[0] + Math.floor(r() * (CLOUD_LAPS[1] - CLOUD_LAPS[0] + 1));
  for (let c = 0; c < CLOUD_COUNT; c++) {
    const b = new DecorBuilder();
    const angle = ((c + 0.15 + 0.7 * r()) / CLOUD_COUNT) * TAU;
    const dist = lerp(...style.r, r()), y = lerp(...style.y, r());
    const big = lerp(...style.puff, r());
    let left = 0, right = 0;
    for (let k = 0; k < CLOUD_PUFFS; k++) {
      // el primero, en el centro; los demás se alternan a izquierda y derecha y van menguando
      const step = Math.ceil(k / 2), side = k % 2 ? -1 : 1;
      const size = k === 0 ? big : big * (0.82 - 0.2 * (step - 1)) * (0.85 + 0.3 * r());
      let x = 0;
      if (k > 0) {
        const reach = (side < 0 ? left : right) + size * style.stretch * 0.75;
        x = side * reach;
        if (side < 0) left = reach;
        else right = reach;
      }
      // todos apoyan la panza a la misma altura: la base de la nube queda plana
      const ry = size * style.height;
      addPuff(b, [x, ry * FLAT, (r() - 0.5) * size * 0.8], [size * style.stretch, ry, size], sides, rings);
    }
    const top = big * style.height * (1 + FLAT);
    for (let v = 1; v < b.pos.length; v += 3) b.glow.push(Math.min(1, Math.max(0, b.pos[v] / top)));
    const geo = b.geometry();
    geo.deleteAttribute('color'); // los colores son uniformes del tema
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = 'decor-cloud';
    mesh.position.y = y;
    mesh.userData = { angle, dist, laps };
    group.add(mesh);
  }
  group.name = 'decor-clouds';
  const update = (t) => {
    const turn = TAU * ((((t % CLOUD_WRAP) / CLOUD_WRAP) * laps) % 1);
    for (const m of group.children) {
      const a = m.userData.angle + turn;
      m.position.x = center[0] + Math.cos(a) * m.userData.dist;
      m.position.z = center[1] + Math.sin(a) * m.userData.dist;
      m.rotation.y = -(a + Math.PI / 2); // el lado largo, de frente al hoyo
    }
  };
  update(0);
  return {
    group,
    update,
    dispose: () => disposeDecor(group),
  };
}
