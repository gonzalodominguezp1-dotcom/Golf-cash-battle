import * as THREE from 'three';
import { decorLevel, disposeDecor, ownRng } from './decorKit.js';

// Mar de nubes (theme.cloudSea): lo que hay debajo y alrededor de un hoyo que flota.
//
// - EL MAR: un disco con ondulaciones de cúmulo. La forma sale de una textura de alturas que se repite (R altura, GB
//   pendiente), leída a dos escalas que se deslizan despacio: el vértice levanta la malla y el píxel saca la luz, así que
//   el detalle no cuesta triángulos. A lo lejos se funde con el color del horizonte del cielo: no se ve dónde acaba.
// - LOS CÚMULOS: láminas que miran a la cámara, con cuatro dibujos de nube generados aquí (bultos esféricos iluminados
//   por el sol del tema). Unos, grandes, en el horizonte; otros, bajos, entre las islas. Vistas desde arriba se apagan
//   (vista general y minimapa) para no tapar el recorrido.
// - Sin canvas ni imágenes: las texturas se calculan una vez y se comparten. Dos llamadas de dibujo. rng: una tirada.

export const CLOUD_SEA_RADIUS = 520;
export const CLOUD_SEA_CALLS = 2;
/** [anillos, lados] del disco. */
export const CLOUD_SEA_GRID = { low: [26, 40], medium: [44, 72], high: [64, 104] };
/**
 * El cielo escribe su color tal cual. Con resplandor (composer) el paso final lo convierte y lo aclara; sin él, no. Este
 * trozo lo compensa: three solo define TONE_MAPPING cuando se dibuja directo a la pantalla.
 */
export const SKY_EVEN = `
#ifndef TONE_MAPPING
  gl_FragColor.rgb = pow(gl_FragColor.rgb, vec3(1.9));
#endif`;
const HORIZON_OUT = `
vec3 horizonOut() {
#ifdef TONE_MAPPING
  return uHorizon;
#else
  return pow(uHorizon, vec3(1.9));
#endif
}`;
/** [cúmulos del horizonte, cúmulos bajos]. */
export const CLOUD_SEA_PUFFS = { low: [14, 5], medium: [24, 12], high: [32, 18] };

const TAU = Math.PI * 2;
const MAP = 256; // lado de la textura de alturas
const TILE_W = 192, TILE_H = 128, TILES = 4;

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bultos que se repiten: 1 en el centro de cada celda y 0 lejos (n × n celdas con el centro al azar). */
function billow(n, seed) {
  const r = mulberry(seed);
  const px = new Float32Array(n * n), py = new Float32Array(n * n), pr = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) (px[i] = r()), (py[i] = r()), (pr[i] = 0.75 + 0.5 * r());
  return (u, v) => {
    const x = u * n, y = v * n, cx = Math.floor(x), cy = Math.floor(y);
    let best = 0;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = ((cy + j + n) % n) * n + ((cx + i + n) % n);
        const dx = cx + i + px[k] - x, dy = cy + j + py[k] - y;
        best = Math.max(best, 1 - (dx * dx + dy * dy) / (pr[k] * pr[k]));
      }
    }
    return Math.sqrt(Math.max(0, best));
  };
}

let shared = null;
/** Texturas compartidas por todas las escenas: { height, puffs }. */
function textures() {
  if (shared) return shared;
  // alturas del mar
  const [a, b, c] = [billow(5, 11), billow(12, 23), billow(27, 37)];
  const h = new Float32Array(MAP * MAP);
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) h[y * MAP + x] = 0.56 * a(x / MAP, y / MAP) + 0.29 * b(x / MAP, y / MAP) + 0.15 * c(x / MAP, y / MAP);
  // de 0 a 1, con los valles más anchos (los bultos llenan casi todo)
  let lo = 1, hi = 0;
  for (const v of h) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  for (let i = 0; i < h.length; i++) h[i] = ((h[i] - lo) / (hi - lo)) ** 1.9;
  const data = new Uint8Array(MAP * MAP * 4);
  const at = (x, y) => h[((y + MAP) % MAP) * MAP + ((x + MAP) % MAP)];
  for (let y = 0; y < MAP; y++) {
    for (let x = 0; x < MAP; x++) {
      const k = (y * MAP + x) * 4;
      data[k] = h[y * MAP + x] * 255;
      data[k + 1] = Math.max(0, Math.min(255, 127.5 + (at(x + 1, y) - at(x - 1, y)) * 700));
      data[k + 2] = Math.max(0, Math.min(255, 127.5 + (at(x, y + 1) - at(x, y - 1)) * 700));
      data[k + 3] = 255;
    }
  }
  const height = new THREE.DataTexture(data, MAP, MAP);
  // cúmulos: por cada píxel, el bulto (esfera) que más sobresale da la normal; el borde se deshace con ruido
  const W = TILE_W * TILES, H = TILE_H, img = new Uint8Array(W * H * 4);
  const fine = billow(9, 51), finer = billow(21, 67);
  for (let t = 0; t < TILES; t++) {
    const r = mulberry(100 + t * 7);
    const balls = [];
    const n = 44;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n * 2 - 1, k = 1 - Math.abs(u) ** 1.6;
      const rad = 0.06 + 0.15 * k * (0.35 + 0.8 * r() ** 1.5);
      balls.push([u * 1.12, 0.13 + rad * 0.5 + r() ** 1.3 * 0.62 * k * (0.7 + 0.3 * ((t + 1) % 2)), rad, (r() - 0.5) * 0.3]);
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < TILE_W; x++) {
        const u = ((x + 0.5) / TILE_W) * 2 - 1, v = (y + 0.5) / H;
        const wob = fine((u * 0.5 + 0.5 + t * 0.27) % 1, v) * 0.6 + finer((u * 0.5 + 0.5 + t * 0.4) % 1, v) * 0.4;
        const px = u * 1.5, py = v * 1.02;
        let z = -9, nx = 0, ny = 1, nz = 0, near = 9;
        const swell = 0.72 + 0.46 * wob;
        for (let i = 0; i < n; i++) {
          const ball = balls[i], bx = ball[0], by = ball[1], bz = ball[3];
          const rr = ball[2] * swell, dx = px - bx, dy = (py - by) * (py < by ? 1.5 : 1), d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) {
            // fuera de él: solo cuenta si es el borde más cercano
            const edge = near + rr;
            if (edge <= 0 || d2 > edge * edge * 1.0001) continue;
            near = Math.min(near, Math.sqrt(d2) - rr);
            continue;
          }
          near = Math.min(near, Math.sqrt(d2) - rr);
          const dz = Math.sqrt(rr * rr - d2);
          if (bz + dz > z) (z = bz + dz), (nx = dx / rr + (wob - 0.6) * 0.5), (ny = dy / rr + (wob - 0.6) * 0.6), (nz = dz / rr);
        }
        const k = (y * W + t * TILE_W + x) * 4;
        const alpha = Math.max(0, Math.min(1, 0.5 - near / 0.035)) * Math.min(1, v / 0.16) * Math.min(1, (1 - Math.abs(u)) / 0.08);
        img[k] = Math.max(0, Math.min(255, 127.5 + 127.5 * nx)); // normal: hacia la derecha
        img[k + 1] = Math.max(0, Math.min(255, 127.5 + 127.5 * ny)); // hacia arriba
        img[k + 2] = 255 * Math.min(1, py * 1.15) * (0.82 + 0.18 * wob) * (0.75 + 0.25 * nz); // altura y huecos
        img[k + 3] = 255 * alpha * alpha * (3 - 2 * alpha);
      }
    }
  }
  const puffs = new THREE.DataTexture(img, W, H);
  for (const tex of [height, puffs]) {
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    tex.userData.gcbShared = true;
  }
  height.wrapS = height.wrapT = THREE.RepeatWrapping;
  shared = { height, puffs };
  return shared;
}

const OUTPUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

const SEA_VERTEX = `
  uniform sampler2D uHeight; uniform float uTime; uniform float uSwell;
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    float far = length(position.xz);
    vec2 a = w.xz / 150.0 + uTime * vec2(0.0011, 0.0005), b = w.zx / 58.0 - uTime * vec2(0.0016, 0.0009);
    float h = textureLod(uHeight, a, 1.0).r * 0.68 + textureLod(uHeight, b, 1.0).r * 0.32;
    w.y += (h - 0.5) * uSwell * (1.0 + smoothstep(60.0, 300.0, far) * 1.2);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const SEA_FRAGMENT = `
  uniform sampler2D uHeight; uniform float uTime;
  uniform vec3 uLight; uniform vec3 uWarm; uniform vec3 uShade; uniform vec3 uDeep; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec2 uCenter;
  ${HORIZON_OUT}
  varying vec3 vWorld;
  void main() {
    vec2 a = vWorld.xz / 150.0 + uTime * vec2(0.0011, 0.0005), b = vWorld.zx / 58.0 - uTime * vec2(0.0016, 0.0009), c = vWorld.xz / 23.0 + uTime * vec2(0.002, -0.0012);
    vec3 A = texture2D(uHeight, a).rgb, B = texture2D(uHeight, b).rgb, C = texture2D(uHeight, c).rgb;
    float h = A.r * 0.5 + B.r * 0.3 + C.r * 0.2;
    vec2 slope = (A.gb - 0.5) * 2.2 + (B.bg - 0.5) * 2.0 + (C.gb - 0.5) * 1.3;
    vec3 n = normalize(vec3(-slope.x, 0.95, -slope.y));
    float lit = clamp(dot(n, uSun) * 0.8 + (h - 0.5) * 1.1, 0.0, 1.0);
    vec3 col = mix(uShade, uLight, smoothstep(0.2, 0.95, lit));
    col = mix(uDeep, col, smoothstep(0.1, 0.55, h));
    // luz cálida que atraviesa las crestas, hacia el sol
    vec3 V = normalize(vWorld - cameraPosition);
    float toward = pow(max(dot(normalize(V.xz + 1e-5), normalize(uSun.xz)), 0.0), 3.0);
    col = mix(col, uWarm, (0.35 + 0.45 * toward) * smoothstep(0.55, 0.95, lit));
    float d = distance(vWorld.xz, uCenter);
    gl_FragColor = vec4(col, 1.0);
    ${OUTPUT}
    // el cielo no pasa por la conversión de color: el horizonte se mezcla después, para que sean el mismo tono
    gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonOut(), smoothstep(150.0, 500.0, d));
  }`;

const PUFF_VERTEX = `
  attribute vec4 aAt; attribute vec3 aLook; // centro y ancho; dibujo, espejo y opacidad
  uniform float uTime; uniform vec2 uCenter;
  varying vec2 vUv; varying float vAlpha; varying float vFlip; varying float vDist; varying vec3 vRight;
  void main() {
    float turn = uTime * 0.0009;
    vec2 p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * aAt.xz;
    vec3 at = vec3(p.x + uCenter.x, aAt.y, p.y + uCenter.y);
    vec3 to = cameraPosition - at;
    vec3 f = normalize(to);
    vec3 right = normalize(vec3(f.z, 0.0, -f.x) + vec3(1e-5, 0.0, 0.0));
    vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(f, right), 0.5));
    vec3 w = at + right * position.x * aAt.w + up * (position.y + 0.5) * aAt.w * 0.36;
    vRight = right;
    vFlip = aLook.y;
    vUv = vec2((aLook.x + 0.5 + position.x * aLook.y) / ${TILES}.0, position.y + 0.5);
    vDist = length(p);
    // desde arriba no se ven, y al acercarse mucho se deshacen
    vAlpha = aLook.z * (1.0 - smoothstep(0.42, 0.72, abs(f.y))) * smoothstep(4.0, 16.0, length(to));
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`;

const PUFF_FRAGMENT = `
  uniform sampler2D uPuffs; uniform vec3 uLight; uniform vec3 uWarm; uniform vec3 uShade; uniform vec3 uHorizon; uniform vec3 uSun;
  ${HORIZON_OUT}
  varying vec2 vUv; varying float vAlpha; varying float vFlip; varying float vDist; varying vec3 vRight;
  void main() {
    vec4 t = texture2D(uPuffs, vUv);
    float alpha = t.a * vAlpha;
    if (alpha < 0.01) discard;
    vec2 n = t.rg * 2.0 - 1.0;
    float side = dot(vRight, uSun) * vFlip;
    float lit = clamp(0.3 + 0.55 * n.x * side + 0.38 * n.y * uSun.y + (t.b - 0.5) * 0.8, 0.0, 1.0);
    vec3 col = mix(uShade, uLight, smoothstep(0.15, 0.75, lit));
    col = mix(col, uWarm, 0.6 * smoothstep(0.6, 1.0, lit));
    // la base se pierde en el mar y lo lejano, en el horizonte
    gl_FragColor = vec4(col, alpha);
    ${OUTPUT}
    gl_FragColor.rgb = mix(gl_FragColor.rgb, horizonOut(), 0.5 * smoothstep(120.0, 420.0, vDist));
  }`;

/** Disco con anillos cada vez más anchos hacia fuera. */
function seaGeometry(rings, sides) {
  const pos = [0, 0, 0], idx = [];
  for (let i = 1; i <= rings; i++) {
    const r = CLOUD_SEA_RADIUS * (i / rings) ** 1.9;
    for (let k = 0; k < sides; k++) pos.push(Math.cos((k / sides) * TAU) * r, 0, Math.sin((k / sides) * TAU) * r);
  }
  for (let k = 0; k < sides; k++) idx.push(0, 1 + ((k + 1) % sides), 1 + k);
  for (let i = 1; i < rings; i++) {
    for (let k = 0; k < sides; k++) {
      const a = 1 + (i - 1) * sides + k, b = 1 + (i - 1) * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/**
 * Mar de nubes. opts: rng (del hoyo), level, style (theme.cloudSea: { y, light, warm, shade, deep }), horizon (color del
 * cielo en el horizonte), sunDir [x, y, z] y center [x, z]. Devuelve { group, update(t), dispose() }.
 */
export function makeCloudSea({ rng, level, style, horizon = 0xffffff, sunDir = [0, 1, 0], center = [0, 0] }) {
  const lv = decorLevel(level), r = ownRng(rng), tex = textures();
  const uTime = { value: 0 };
  const color = (hex) => ({ value: new THREE.Color(hex) });
  const common = {
    uTime,
    uLight: color(style.light), uWarm: color(style.warm), uShade: color(style.shade), uDeep: color(style.deep), uHorizon: color(horizon),
    uSun: { value: new THREE.Vector3(...sunDir).normalize() },
    uCenter: { value: new THREE.Vector2(...center) },
  };
  const group = new THREE.Group();
  group.name = 'cloud-sea';
  const sea = new THREE.Mesh(
    seaGeometry(...CLOUD_SEA_GRID[lv]),
    new THREE.ShaderMaterial({ uniforms: { ...common, uHeight: { value: tex.height }, uSwell: { value: 7 } }, vertexShader: SEA_VERTEX, fragmentShader: SEA_FRAGMENT, side: THREE.DoubleSide }),
  );
  sea.position.set(center[0], style.y, center[1]);
  sea.frustumCulled = false; // la malla se levanta en el sombreador

  const [far, low] = CLOUD_SEA_PUFFS[lv];
  const list = [];
  for (let i = 0; i < far; i++) {
    const a = ((i + 0.8 * r()) / far) * TAU, d = 150 + 190 * r(), w = 90 + 110 * r();
    list.push({ d, x: Math.cos(a) * d, z: Math.sin(a) * d, y: style.y - w * 0.07, w, o: 1 });
  }
  for (let i = 0; i < low; i++) {
    const a = ((i + 0.8 * r()) / low) * TAU, d = 34 + 60 * r(), w = 22 + 24 * r();
    list.push({ d, x: Math.cos(a) * d, z: Math.sin(a) * d, y: style.y - 1.5 - r() * 2, w, o: 0.92 });
  }
  list.sort((p, q) => q.d - p.d); // de lejos a cerca: las láminas no se ordenan solas
  const geo = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1));
  geo.instanceCount = list.length;
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [p.x, p.y, p.z, p.w])), 4));
  geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => [Math.floor(r() * TILES), r() < 0.5 ? -1 : 1, p.o])), 3));
  const puffs = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({ uniforms: { ...common, uPuffs: { value: tex.puffs } }, vertexShader: PUFF_VERTEX, fragmentShader: PUFF_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  );
  puffs.frustumCulled = false;
  puffs.renderOrder = -0.5; // antes que lo demás translúcido (cascadas, portal)
  group.add(sea, puffs);
  for (const o of group.children) o.raycast = () => {};
  return {
    group,
    update: (t) => (uTime.value = t),
    dispose: () => disposeDecor(group),
  };
}
