import * as THREE from 'three';
import { decorLevel, disposeDecor, ownRng } from './decorKit.js';

// Manto de niebla baja (theme.mistSea): unas láminas finas y translúcidas por DEBAJO de la pista, que se deslizan en
// sentidos distintos. Deja ver el arroyo junto a la pista y se cierra hacia el bosque. Nunca sube por encima de `y`, así
// que no puede tapar la bola, el hoyo ni los bordes en la vista de juego. Solo dibujo.
//
// - Una textura de ruido (calculada aquí, compartida) leída dos veces por píxel; el resto, un disco de pocos anillos.
// - Una llamada de dibujo. En Bajo no hay manto (devuelve null). rng: una tirada, la haya o no.

export const MIST_CALLS = 1;
/** Láminas por calidad y separación entre ellas (m, hacia abajo). */
export const MIST_LAYERS = { low: 0, medium: 2, high: 3 };
const LAYER_GAP = 0.15;
const RINGS = 9, SIDES = 40, MAP = 128;
const TIME_WRAP = 4000;

let noiseTex = null;
/** Ruido que se repite: R, bancos anchos; G, jirones. */
function noise() {
  if (noiseTex) return noiseTex;
  let a = 0x51ab;
  const rnd = () => (((a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
  const layer = (n) => {
    const g = Float32Array.from({ length: n * n }, rnd);
    return (x, y) => {
      const u = (x / MAP) * n, v = (y / MAP) * n, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
      const su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv), at = (p, q) => g[(q % n) * n + (p % n)];
      return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
    };
  };
  const [a1, a2, a3, b1, b2, b3] = [4, 9, 19, 7, 15, 31].map(layer);
  const data = new Uint8Array(MAP * MAP * 4);
  for (let y = 0; y < MAP; y++) {
    for (let x = 0; x < MAP; x++) {
      const k = (y * MAP + x) * 4;
      data[k] = 255 * (0.55 * a1(x, y) + 0.3 * a2(x, y) + 0.15 * a3(x, y));
      data[k + 1] = 255 * (0.5 * b1(x, y) + 0.32 * b2(x, y) + 0.18 * b3(x, y));
      data[k + 3] = 255;
    }
  }
  noiseTex = new THREE.DataTexture(data, MAP, MAP);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  noiseTex.userData.gcbShared = true;
  return noiseTex;
}

const VERTEX = /* glsl */ `
  #include <fog_pars_vertex>
  attribute float aLayer;
  uniform float uTime;
  varying vec3 vWorld;
  varying float vLayer;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    // ondula hacia abajo: la lámina de arriba nunca pasa de su altura
    w.y -= 0.07 * (1.0 + sin(w.x * 0.16 + uTime * 0.21 + aLayer * 2.0) * cos(w.z * 0.13 - uTime * 0.17));
    vWorld = w.xyz;
    vLayer = aLayer;
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAGMENT = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D uNoise; uniform float uTime; uniform vec2 uSeed;
  uniform vec3 uLight; uniform vec3 uDeep; uniform vec3 uGlow;
  uniform vec4 uShape; // centro (x, z), radio despejado y radio del manto
  uniform float uOpacity;
  varying vec3 vWorld;
  varying float vLayer;
  void main() {
    float layer = floor(vLayer + 0.5); // al interpolar no sale entero exacto: sin redondear, grano
    float way = mod(layer, 2.0) < 0.5 ? 1.0 : -1.0;
    vec2 a = vWorld.xz / 52.0 + uSeed + layer * 0.31 + uTime * vec2(0.0046, 0.0021) * way;
    vec2 b = vWorld.zx / 21.0 - uSeed + layer * 0.17 - uTime * vec2(0.0062, -0.0038) * way;
    float bank = texture2D(uNoise, a).r;
    // los jirones se retuercen con el banco que los lleva
    float wisp = texture2D(uNoise, b + (bank - 0.5) * 0.35).g;
    float dens = smoothstep(0.24, 0.78, bank * 0.72 + wisp * 0.3);
    float d = distance(vWorld.xz, uShape.xy);
    dens *= mix(0.34, 1.0, smoothstep(uShape.z, uShape.z + 20.0, d));
    // de canto las láminas se suman: menos opacas a ras de vista
    float steep = abs(normalize(cameraPosition - vWorld).y);
    float alpha = dens * uOpacity * mix(0.62, 1.0, smoothstep(0.08, 0.5, steep)) * (1.0 - smoothstep(uShape.w * 0.72, uShape.w, d));
    if (alpha < 0.01) discard;
    vec3 col = mix(uDeep, uLight, smoothstep(0.2, 0.85, wisp * 0.45 + bank * 0.55));
    col += uGlow * 0.12 * smoothstep(0.62, 0.8, wisp);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

/**
 * Manto de niebla. opts: rng (del hoyo), level, style (theme.mistSea: { y, light, deep, glow, opacity, clear, radius }) y
 * center [x, z]. Devuelve { group, update(t), dispose() }, o null en Bajo.
 */
export function makeMistSea({ rng, level, style, center = [0, 0], still = false }) {
  const r = ownRng(rng), layers = MIST_LAYERS[decorLevel(level)];
  if (!layers) return null;
  const pos = [], lay = [], idx = [];
  // de abajo arriba: las láminas no se ordenan solas
  for (let k = layers - 1; k >= 0; k--) {
    const at = pos.length / 3, y = -k * LAYER_GAP;
    pos.push(0, y, 0);
    lay.push(k);
    for (let i = 1; i <= RINGS; i++) {
      const rad = style.radius * (i / RINGS) ** 1.4;
      for (let j = 0; j < SIDES; j++) {
        const g = (j / SIDES) * Math.PI * 2;
        pos.push(Math.cos(g) * rad, y, Math.sin(g) * rad);
        lay.push(k);
      }
    }
    for (let j = 0; j < SIDES; j++) {
      const n = (j + 1) % SIDES;
      idx.push(at, at + 1 + n, at + 1 + j);
      for (let i = 0; i + 1 < RINGS; i++) {
        const p = at + 1 + i * SIDES;
        idx.push(p + j, p + n, p + SIDES + j, p + n, p + SIDES + n, p + SIDES + j);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(lay, 1));
  geo.setIndex(idx);
  const color = (hex) => ({ value: new THREE.Color(hex) });
  const uTime = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    name: 'mist-sea',
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime, uNoise: { value: noise() }, uSeed: { value: new THREE.Vector2(r(), r()) },
      uLight: color(style.light), uDeep: color(style.deep), uGlow: color(style.glow), uOpacity: { value: style.opacity },
      uShape: { value: new THREE.Vector4(center[0], center[1], style.clear, style.radius) },
    },
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, fog: true,
    // lejos la profundidad pierde precisión: sin esto la niebla parpadea contra el agua que tiene debajo
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mist-sea';
  mesh.position.set(center[0], style.y, center[1]);
  mesh.frustumCulled = false; // cubre todo el hoyo
  mesh.renderOrder = 0.5; // después del agua, antes que los portales
  mesh.raycast = () => {};
  const group = new THREE.Group();
  group.name = 'mist-sea';
  group.add(mesh);
  return {
    group,
    update: (t) => (uTime.value = (still ? 0.1 : 1) * t % TIME_WRAP),
    dispose: () => disposeDecor(group),
  };
}
