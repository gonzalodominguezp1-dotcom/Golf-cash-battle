// Búnkeres por tema (rediseño de pista, 2026-12-02). Solo aspecto: la zona de arena de la física es el rectángulo
// s.w × s.d de courses.js y no cambia.
//
// Antes (course.js: bunkerGeometry + bunkerMaterial): un plano subdividido cada 6 cm (2.240-4.508 triángulos por búnker)
// y el lomo, el fundido y los granos en el sombreador. Ahora:
// - Malla en anillos que siguen el contorno redondeado: densa solo en la franja donde sube el lomo y se deshace el
//   borde; dentro, pocos anillos anchos y un abanico al centro. Lo fino (contorno ondulado, granos sueltos) sigue
//   saliendo del sombreador, por píxel, como antes.
// - Cada tema con su arena o su barro (ficha `bunker` del tema): tono, brillo propio, alto del lomo, granulado fino,
//   manchas de humedad (barro) y, como mucho, un adorno: piedrecitas (cualquier tema, pocas), conchas (beach y
//   beachNight), hojas (autumn y jungle) o matas de césped arrancado (turf: calvas de tierra pisada del estadio). En neon y cyber2078, la arena se distorsiona (glitch): bandas que se
//   desplazan con aberración de color y algún bloque que salta, a pasos lentos (update(t)). Sin destellos ni brillos que
//   cambien con la vista (revisión del usuario, 2026-12-02).
// - glacier: nieve polvo, como hoy en el juego. snow (Turbo): arena fría, como hoy en el juego.
// - Un solo programa de sombreador para todos los temas y calidades: lo que cambia va en uniforms.
// - Sin rng: la semilla (el índice del búnker, como antes) solo mueve el ruido del contorno. Sin luces (F2).
import * as THREE from 'three';
import { sandMaps } from '../textures.js';
import { makeBarro } from './ventasPiezas.js';
import { THEMES } from '../../themes.js';
import { THEME_DECOR } from '../../themeDecor.js';

/** Fundido fuera del rectángulo (m): el mismo que el de antes (BUNKER_FADE de course.js). */
export const BUNKER_FADE = 0.35;
/** Clave del programa: la misma para todos los temas y calidades. */
export const BUNKER_PROGRAM = 'bunker-v3';
/** Temas con adornos de cada forma (y con glitch): ninguna ficha puede salirse de aquí (lo comprueba el test). */
export const BUNKER_DECO_THEMES = Object.freeze({ shell: ['beach', 'beachNight'], leaf: ['autumn', 'jungle'], turf: ['stadium'], glitch: ['neon', 'cyber2078'] });
/** Llamadas de dibujo por búnker. */
export const BUNKER_CALLS = 1;

// Espaciado de la malla por calidad (m): `across` entre anillos en la franja del lomo, `along` entre puntos de cada
// anillo, `core` entre anillos dentro del lomo (donde la arena ya es casi llana).
const MESH = {
  low: { across: 0.11, along: 0.2, core: 0.32 },
  medium: { across: 0.085, along: 0.15, core: 0.26 },
  high: { across: 0.065, along: 0.11, core: 0.2 },
};
// franja del lomo en desplazamiento desde el borde del rectángulo (positivo hacia fuera): el lomo sube entre e = -0.12 y
// e = 0.45 (e = distancia hacia dentro) y el ruido del contorno mueve el borde hasta ±0.14
const BAND_OUT = 0.26;
const BAND_IN = -0.6;
// el anillo más interior se queda a esta media anchura (m): luego cierra un abanico desde el centro
const CORE_EPS = 0.03;

const SHAPES = { none: 0, pebble: 1, shell: 2, leaf: 3, turf: 4 };

/** Radio de esquina del contorno de la arena (el mismo que el de antes). */
export const bunkerCorner = (w, d) => Math.min(w, d) * 0.3;

/**
 * Desplazamientos (m, positivo hacia fuera del rectángulo) de los anillos, de fuera a dentro.
 * El primero es el borde exterior del fundido; el último, el anillo que cierra el abanico.
 */
export function bunkerRings(w, d, level = 'medium') {
  const m = MESH[level] ?? MESH.medium;
  const inner = -(Math.min(w, d) / 2 - CORE_EPS);
  const out = [BUNKER_FADE];
  const push = (o) => {
    if (o > inner + 0.01 && o < out[out.length - 1] - 1e-6) out.push(o);
  };
  // franja del lomo: anillos iguales entre BAND_OUT y BAND_IN (o hasta donde llegue el búnker)
  const bandEnd = Math.max(BAND_IN, inner);
  const nb = Math.max(1, Math.ceil((BAND_OUT - bandEnd) / m.across));
  for (let k = 0; k <= nb; k++) push(BAND_OUT - ((BAND_OUT - bandEnd) * k) / nb);
  // dentro: anillos anchos hasta el último
  if (bandEnd > inner) {
    const nc = Math.max(1, Math.ceil((bandEnd - inner) / m.core));
    for (let k = 1; k < nc; k++) push(bandEnd - ((bandEnd - inner) * k) / nc);
  }
  out.push(inner);
  return out;
}

/**
 * Geometría del búnker en el plano XY (z hacia arriba, como PlaneGeometry), con índice. UV en metros.
 * Todos los anillos tienen los mismos puntos, para unirlos con tiras: 4 esquinas de `nc` tramos y lados de `nx` y `nz`.
 */
export function bunkerGeometry(w, d, level = 'medium') {
  const m = MESH[level] ?? MESH.medium;
  const hw = w / 2, hd = d / 2, rc = bunkerCorner(w, d);
  const rings = bunkerRings(w, d, level);
  const nx = Math.max(1, Math.ceil((2 * (hw - rc)) / m.along));
  const nz = Math.max(1, Math.ceil((2 * (hd - rc)) / m.along));
  const nc = Math.max(2, Math.ceil(((Math.PI / 2) * Math.max(rc, 0.15)) / m.along));
  const pos = [];
  // un anillo: rectángulo redondeado de semiejes (hw + o, hd + o) y radio entre 0 y el menor semieje
  const ring = (o) => {
    const ex = hw + o, ez = hd + o;
    const r = Math.min(Math.max(rc + o, 0.02), ex, ez) * 0.999;
    const cx = ex - r, cz = ez - r;
    const pts = [];
    // en sentido antihorario, empezando por la esquina (+x, +y)
    const corner = (sx, sy, a0) => {
      for (let k = 0; k < nc; k++) {
        const a = a0 + ((Math.PI / 2) * k) / nc;
        pts.push([sx * cx + r * Math.cos(a), sy * cz + r * Math.sin(a)]);
      }
    };
    const side = (x0, y0, x1, y1, n) => {
      for (let k = 0; k < n; k++) pts.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
    };
    corner(1, 1, 0);
    side(cx, ez, -cx, ez, nx);
    corner(-1, 1, Math.PI / 2);
    side(-ex, cz, -ex, -cz, nz);
    corner(-1, -1, Math.PI);
    side(-cx, -ez, cx, -ez, nx);
    corner(1, -1, (3 * Math.PI) / 2);
    side(ex, -cz, ex, cz, nz);
    return pts;
  };
  const P = 4 * nc + 2 * nx + 2 * nz;
  for (const o of rings) for (const [x, y] of ring(o)) pos.push(x, y, 0);
  // centro del abanico
  const center = rings.length * P;
  pos.push(0, 0, 0);
  const idx = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const a0 = k * P, b0 = (k + 1) * P;
    for (let i = 0; i < P; i++) {
      const j = (i + 1) % P;
      // a: anillo de fuera; b: el de dentro. Caras hacia +z (antihorario visto desde arriba)
      idx.push(a0 + i, a0 + j, b0 + i, b0 + i, a0 + j, b0 + j);
    }
  }
  const last = (rings.length - 1) * P;
  for (let i = 0; i < P; i++) idx.push(last + i, last + ((i + 1) % P), center);
  const geo = new THREE.BufferGeometry();
  const n = pos.length / 3;
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) (uv[i * 2] = pos[i * 3]), (uv[i * 2 + 1] = pos[i * 3 + 1]);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

// --- fichas por tema: una completa por tema, sin herencia ni objetos compartidos (van a themeDecor.js) ---
// snow: textura de nieve polvo (sandMaps(true)) · tint: color que multiplica la textura · glow / glowColor: brillo propio
// (antes 0,32 en los temas oscuros y neón y 0,12 en el resto) · height: alto del lomo (antes 0,035) · rim: tono en la capa
// fina del borde (antes 0,78) · damp: [cantidad, escala] de manchas de humedad (barro) · grain: [cantidad, granos por
// metro] del granulado fino · deco: adornos sueltos (none, pebble, shell, leaf, turf) · glitch: { amount (0 = sin glitch), band
// (bandas por metro), shift (m que se desplaza una banda), speed (pasos por segundo), a, b (colores de la aberración) }
// las fichas viven en themeDecor.js (theme.decor.bunker): aquí solo se leen, por id de tema
export const BUNKER_FICHAS = Object.fromEntries(Object.entries(THEME_DECOR).filter(([, d]) => d.bunker).map(([id, d]) => [id, d.bunker]));

const themeIdOf = (theme) => Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? null;
/** Ficha de búnker del tema: la de su decorado; si no la tiene, la de esta lista; si tampoco, la de la pradera. */
export const bunkerStyleOf = (theme) => theme?.decor?.bunker ?? BUNKER_FICHAS[themeIdOf(theme)] ?? BUNKER_FICHAS.meadow;

const COMMON = /* glsl */ `
  uniform vec4 uBunker; // semiancho, semifondo, radio de esquina, semilla
  uniform float uHeight; // alto del lomo
  float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float bNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(bHash(i), bHash(i + vec2(1, 0)), f.x), mix(bHash(i + vec2(0, 1)), bHash(i + vec2(1, 1)), f.x), f.y);
  }
  // distancia hacia dentro del borde (positiva dentro), con el contorno ondulado
  float bInside(vec2 p) {
    vec2 q = abs(p) - uBunker.xy + uBunker.z;
    float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uBunker.z;
    vec2 o = p + uBunker.w * 17.0;
    return -sd + (bNoise(o * 2.2) - 0.5) * 0.22 + (bNoise(o * 6.0) - 0.5) * 0.06;
  }
  // lomo: sube rápido desde el borde y se queda casi llano dentro
  float bHeight(vec2 p) {
    float e = bInside(p);
    return uHeight * smoothstep(-0.12, 0.45, e) + 0.008 * (bNoise(p * 3.0 + uBunker.w) - 0.5) * smoothstep(0.0, 0.4, e);
  }
`;

const FRAG_UNIFORMS = /* glsl */ `
  uniform float uRim; // tono de la capa fina del borde
  uniform vec2 uDamp; // manchas de humedad: cantidad, escala
  uniform vec4 uDeco; // forma (0 nada, 1 guijarro, 2 concha, 3 hoja), densidad, radio, celdas por metro
  uniform vec3 uDecoA;
  uniform vec3 uDecoB;
  uniform vec2 uGrain; // granulado: cantidad, granos por metro
  uniform vec4 uGlitch; // cantidad, bandas por metro, desplazamiento (m), paso de tiempo (entero, lo pone update)
  uniform vec3 uGlitchA;
  uniform vec3 uGlitchB;
`;

/** Material del búnker: lomo y normal en el vértice; contorno, granos, granulado, humedad, adornos y glitch en el fragmento. */
export function bunkerMaterial(w, d, seed, style) {
  const maps = sandMaps(!!style.snow);
  // textura compartida (caché): la misma escala que le pone course.js hoy
  maps.map.repeat.set(0.5, 0.5);
  const mat = new THREE.MeshStandardMaterial({
    map: maps.map,
    normalMap: maps.normalMap,
    roughnessMap: maps.roughnessMap,
    emissiveMap: maps.map,
    color: style.tint,
    emissive: style.glowColor,
    emissiveIntensity: style.glow,
    roughness: 1,
    normalScale: new THREE.Vector2(0.9, 0.9),
    transparent: true,
    depthWrite: false,
  });
  const u = {
    uBunker: { value: new THREE.Vector4(w / 2, d / 2, bunkerCorner(w, d), seed + 1) },
    uHeight: { value: style.height },
    uRim: { value: style.rim },
    uDamp: { value: new THREE.Vector2(...style.damp) },
    uDeco: { value: new THREE.Vector4(SHAPES[style.deco.shape] ?? 0, style.deco.density, style.deco.size, style.deco.scale) },
    uDecoA: { value: new THREE.Color(style.deco.a) },
    uDecoB: { value: new THREE.Color(style.deco.b) },
    uGrain: { value: new THREE.Vector2(...style.grain) },
    uGlitch: { value: new THREE.Vector4(style.glitch.amount, style.glitch.band, style.glitch.shift, 0) },
    uGlitchA: { value: new THREE.Color(style.glitch.a) },
    uGlitchB: { value: new THREE.Color(style.glitch.b) },
  };
  mat.userData.bunkerUniforms = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vBunker;\n${COMMON}`)
      .replace(
        '#include <beginnormal_vertex>',
        `vec2 bp = position.xy;
        float bh = bHeight(bp);
        float bx = bHeight(bp + vec2(0.03, 0.0)) - bh, by = bHeight(bp + vec2(0.0, 0.03)) - bh;
        vec3 objectNormal = normalize(vec3(-bx / 0.03, -by / 0.03, 1.0));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += bh;\nvBunker = position.xy;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vBunker;\n${COMMON}\n${FRAG_UNIFORMS}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float e = bInside(vBunker);
        // núcleo opaco, fundido suave y granos sueltos que se esparcen por el césped (como antes)
        float body = smoothstep(-0.1, 0.16, e);
        float grains = step(0.82 - 0.5 * smoothstep(-0.35, 0.05, e), bHash(floor(vBunker * 140.0)));
        float scatter = grains * smoothstep(-0.34, -0.05, e) * 0.85;
        diffuseColor.a *= max(body, scatter);
        float thick = smoothstep(-0.05, 0.3, e);
        // glitch (neón): unas pocas bandas se desplazan a lo ancho, con los canales de color separados
        vec3 glitchEmit = vec3(0.0);
        #ifdef USE_MAP
        if (uGlitch.x > 0.0) {
          float row = floor(vBunker.y * uGlitch.y);
          float on = step(1.0 - 0.22 * uGlitch.x, bHash(vec2(row, uGlitch.w) + uBunker.w)) * thick;
          float sh = (bHash(vec2(row + 3.1, uGlitch.w)) - 0.5) * 2.0 * uGlitch.z * on;
          vec2 su = vec2(sh * 0.5, 0.0); // la textura va a repeat 0,5: medio metro por unidad
          float ab = 0.006 * uGlitch.x * (0.4 + on);
          vec3 split = vec3(texture2D(map, vMapUv + su + vec2(ab, 0.0)).r, texture2D(map, vMapUv + su).g, texture2D(map, vMapUv + su - vec2(ab, 0.0)).b);
          diffuseColor.rgb *= split / max(sampledDiffuseColor.rgb, vec3(0.02));
          // algún bloque que salta, con los colores del tema
          vec2 bc = floor(vBunker * vec2(5.0, 12.0));
          float blk = step(1.0 - 0.06 * uGlitch.x, bHash(bc + uGlitch.w * 1.7 + uBunker.w)) * thick;
          vec3 bcol = mix(uGlitchA, uGlitchB, bHash(bc + 2.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, bcol * 0.45, blk * 0.55);
          glitchEmit = bcol * blk * 0.35 * uGlitch.x + mix(uGlitchA, uGlitchB, bHash(vec2(row, 5.0))) * on * 0.06 * uGlitch.x;
        }
        #endif
        diffuseColor.rgb *= mix(uRim, 1.0, thick);
        // granulado fino: se apaga a distancia (cuando el grano es menor que el píxel) para no hacer ruido
        float gk = 1.0 - smoothstep(0.35, 1.0, fwidth(vBunker.x) * uGrain.y);
        diffuseColor.rgb *= 1.0 + uGrain.x * (bHash(floor(vBunker * uGrain.y) + uBunker.w) - 0.5) * gk;
        // manchas de humedad: más oscuras y algo más saturadas
        float wet = uDamp.x * smoothstep(0.45, 0.75, bNoise(vBunker * uDamp.y + uBunker.w * 3.1)) * thick;
        diffuseColor.rgb *= 1.0 - wet * 0.45;
        // adornos sueltos: uno como mucho por celda, dentro de la arena
        float decoMask = 0.0;
        vec3 decoCol = vec3(0.0);
        if (uDeco.x > 0.5) {
          vec2 cp = vBunker * uDeco.w + uBunker.w * 5.3;
          vec2 cell = floor(cp);
          float h = bHash(cell + 7.1);
          if (h < uDeco.y) {
            float rad = uDeco.z * uDeco.w; // radio en celdas
            vec2 c = cell + 0.5 + (vec2(bHash(cell + 1.3), bHash(cell + 2.9)) - 0.5) * (1.0 - 2.0 * rad);
            vec2 q = (cp - c) / rad;
            float ang = bHash(cell + 4.7) * 6.2832;
            q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * q;
            vec3 base = mix(uDecoA, uDecoB, bHash(cell + 9.2));
            float m = 0.0, shade = 1.0;
            if (uDeco.x < 1.5) {
              // guijarro: elipse con luz arriba y sombra abajo
              q.x *= 1.25;
              float r = length(q);
              m = 1.0 - smoothstep(0.85, 1.0, r);
              shade = 0.75 + 0.45 * clamp(0.6 - q.y * 0.5 - r * 0.3, 0.0, 1.0);
            } else if (uDeco.x < 2.5) {
              // concha: abanico con costillas
              float r = length(q);
              float a = atan(q.x, q.y + 0.6);
              m = (1.0 - smoothstep(0.9, 1.0, r)) * step(-0.6, q.y) * (1.0 - smoothstep(0.95, 1.1, abs(a) * 1.3));
              shade = 0.78 + 0.22 * abs(cos(a * 9.0));
            } else if (uDeco.x < 3.5) {
              // hoja: elipse en punta con nervio central
              q.x *= 2.2;
              float r = length(q) + abs(q.y) * 0.25;
              m = 1.0 - smoothstep(0.8, 1.0, r);
              shade = 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.12, abs(q.x)));
            } else {
              // mata de césped arrancado (estadio): borde de briznas en punta y briznas más claras hacia el centro
              float r = length(q);
              float ang = atan(q.y, q.x);
              float blades = 0.62 + 0.3 * abs(sin(ang * 5.5 + h * 40.0)) + 0.08 * sin(ang * 13.0);
              m = 1.0 - smoothstep(blades - 0.12, blades, r);
              shade = 0.7 + 0.45 * (1.0 - r) * (0.75 + 0.25 * sin(ang * 9.0 + h * 17.0));
            }
            decoMask = m * smoothstep(0.12, 0.3, e);
            decoCol = base * shade;
          }
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, decoCol, decoMask);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance *= mix(0.5, 1.0, thick) * (1.0 - wet * 0.5) * (1.0 - decoMask * 0.6);
        totalEmissiveRadiance += glitchEmit;`,
      );
  };
  mat.customProgramCacheKey = () => BUNKER_PROGRAM;
  return mat;
}

/** Musgo en vez de arena (theme.sandMoss): sin las texturas ni las ondas de la arena; almohadillas con su relieve. */
export function asMoss(mat) {
  Object.assign(mat, { map: null, normalMap: null, roughnessMap: null, emissiveMap: null });
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh) => {
    base(sh);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `float mossH(vec2 p) {
        p += (vec2(bNoise(p * 3.1), bNoise(p * 3.1 + 9.0)) - 0.5) * 0.22; // los bordes de cada almohadilla no son rectos
        // almohadillas: cúpulas pegadas unas a otras, con el hueco hondo entre ellas
        vec2 g = p * 8.0, c = floor(g);
        float d1 = 4.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 o = vec2(float(i), float(j));
          vec2 r = o + 0.5 + 0.7 * (vec2(bHash(c + o), bHash(c + o + 31.7)) - 0.5) - fract(g);
          d1 = min(d1, dot(r, r));
        }
        return 0.72 * (1.0 - smoothstep(0.0, 0.62, d1)) + 0.18 * bNoise(p * 24.0 + 4.0) + 0.1 * bNoise(p * 60.0);
      }
      void main() {`)
      // borde de almohadilla, sin los granos sueltos de la arena, y una sombra fina al pie
      .replace('diffuseColor.a *= max(body, scatter);', `float lip = smoothstep(-0.05, -0.02, e + (bNoise(vBunker * 16.0) - 0.5) * 0.07);
        diffuseColor.a *= max(lip, 0.5 * smoothstep(-0.13, -0.04, e));
        diffuseColor.rgb *= mix(0.12, 1.0, lip);`)
      .replace('diffuseColor.rgb *= mix(uRim, 1.0, thick);', '')
      .replace('// manchas de humedad: más', `float mossy = mossH(vBunker + uBunker.w * 2.3);
        diffuseColor.rgb *= mix(0.55, 1.2, smoothstep(0.08, 0.75, mossy));
        diffuseColor.rgb += vec3(0.025, 0.04, 0.014) * smoothstep(0.6, 0.9, mossy); // puntas claras
        diffuseColor.rgb *= mix(vec3(0.72, 0.95, 0.9), vec3(1.12, 1.03, 0.8), bNoise(vBunker * 1.7 + 3.0));
        // manchas de humedad: más`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // relieve en el mundo: el búnker está tumbado (x, -z)
        vec2 mossP = vBunker + uBunker.w * 2.3;
        float mossN = mossH(mossP);
        vec2 mossG = vec2(mossH(mossP + vec2(0.012, 0.0)) - mossN, mossH(mossP + vec2(0.0, 0.012)) - mossN) / 0.012 * 0.06;
        normal = normalize(normal - (viewMatrix * vec4(mossG.x, 0.0, -mossG.y, 0.0)).xyz);`);
  };
  mat.customProgramCacheKey = () => `${BUNKER_PROGRAM}-moss`;
}

/**
 * Búnker de la zona de arena `s` ({ w, d }), centrado en el origen y tumbado en el plano XZ (lomo hacia +y).
 * El llamante pone la posición (x, altura del green + 2 mm, z), como hasta ahora. Una malla, transparente, renderOrder 1.
 * @param {{ w: number, d: number }} s
 * Devuelve { mesh, update(t) }: update solo hace algo con glitch (pone el paso de tiempo; sin glitch no cambia nada).
 * @param {{ level?: 'low'|'medium'|'high', style: object, seed?: number }} opts  seed: el índice del búnker (como antes)
 */
export function makeBunker(s, { level = 'medium', style, seed = 0 } = {}) {
  if (style?.kind === 'barro') return makeBarro(s, { level, style, seed }); // La Plaza de Las Ventas
  const st = style ?? BUNKER_FICHAS.meadow;
  const mat = bunkerMaterial(s.w, s.d, seed, st);
  const mesh = new THREE.Mesh(bunkerGeometry(s.w, s.d, level), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  mesh.name = 'bunker';
  const gl = mat.userData.bunkerUniforms.uGlitch.value;
  const speed = st.glitch.speed;
  // pasos enteros y acotados (sin perder precisión en partidas largas): la distorsión cambia a saltos, no parpadea
  const update = (t) => {
    if (gl.x > 0) gl.w = Math.floor(t * speed) % 997;
  };
  return { mesh, update };
}
