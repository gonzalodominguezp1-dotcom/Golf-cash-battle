import * as THREE from 'three';
import { FOG_AMOUNT_GLSL } from './decorKit.js';

// Fuego de las antorchas y braseros que trae el modelo del hoyo. El glb trae en su nodo raíz la propiedad `fires` (un
// JSON: [[x, y, z, escala]], la base de cada llama, en coordenadas del juego). Las brasas y el cuenco son del modelo.
//
// Color por llama (opcional): un quinto dato, '#rrggbb' o el índice de FIRE_PALETTE (0 = el fuego de siempre). Una llama
// de color lleva el corazón casi blanco, el cuerpo de ese color y el borde más oscuro. Se pueden mezclar en una lista. Sin
// ninguna de color, el sombreador es el de siempre.
//
// - Todas las llamas en una sola llamada: un cartel por llama, instanciado, que mira a la cámara.
// - Mezcla premultiplicada: la llama tapa lo que tiene detrás (con mezcla aditiva no se veía contra las nubes blancas)
//   y el halo y las chispas suman luz.
// - Sin luces. Con movimiento reducido o calidad Baja se queda quieta (no se llama a update).

/** Medida (m) del cartel de una llama de escala 1: la llama ocupa algo menos. */
export const FLAME_W = 1.1;
export const FLAME_H = 1.35;
const TIME_WRAP = 600;

/** Colores por índice para el quinto dato de una llama: 0 fuego normal, 1 azul rúnico, 2 violeta, 3 magenta, 4 cian. */
export const FIRE_PALETTE = [null, '#4da3ff', '#8f5bff', '#e95bd9', '#4fd8ff'];
const fireColor = (c) => (typeof c === 'string' ? (/^#[0-9a-f]{6}$/i.test(c) ? c : undefined) : Number.isInteger(c) ? FIRE_PALETTE[c] : undefined);

/** Lee `fires` del nodo raíz del modelo: lista de [x, y, z, escala] o [x, y, z, escala, color] (vacía si no trae o está mal formada). */
export function parseFires(raw) {
  try {
    const f = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(f) ? f.filter((p) => Array.isArray(p) && (p.length === 4 || (p.length === 5 && fireColor(p[4]) !== undefined)) && p.slice(0, 4).every(Number.isFinite) && p[3] > 0) : [];
  } catch {
    return [];
  }
}

const VERTEX = `
#include <fog_pars_vertex>
attribute vec4 aFire;
#ifdef TINTED
attribute vec4 aTint;
varying vec4 vTint;
#endif
uniform float uTime;
varying vec2 vP;
varying float vSeed;
varying float vT;
void main() {
  vSeed = fract(sin(dot(aFire.xz, vec2(12.9898, 78.233))) * 437.5453);
  vT = uTime + vSeed * 37.0;
  #ifdef TINTED
  vTint = aTint;
  #endif
  vP = vec2(position.x * 2.0, position.y);
  // de pie y de cara a la cámara; vista desde arriba se tumba hacia ella para no quedar de canto
  vec3 base = (modelMatrix * vec4(aFire.xyz, 1.0)).xyz;
  vec3 to = normalize(cameraPosition - base);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), camUp, smoothstep(0.35, 0.95, abs(to.y))));
  vec3 side = normalize(cross(up, to));
  vec3 p = base + (side * position.x * ${FLAME_W.toFixed(2)} + up * (position.y - 0.2) * ${FLAME_H.toFixed(2)}) * aFire.w;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = `
#include <common>
#include <fog_pars_fragment>
${FOG_AMOUNT_GLSL}
varying vec2 vP;
varying float vSeed;
varying float vT;
#ifdef TINTED
varying vec4 vTint;
#endif
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float ember(vec2 p, float k) {
  float life = fract(vT * (0.42 + 0.13 * k) + k * 0.37 + vSeed);
  vec2 at = vec2(sin(life * 5.0 + k * 2.4 + vSeed * 6.0) * (0.1 + 0.28 * life), 0.3 + 0.66 * life);
  return (1.0 - smoothstep(0.008, 0.028, length((p - at) * vec2(0.8, 1.0)))) * smoothstep(0.0, 0.1, life) * (1.0 - smoothstep(0.55, 1.0, life));
}
void main() {
  // h: 0 en las brasas, 1 en la punta
  float h = (vP.y - 0.2) / 0.66;
  float up = clamp(h, 0.0, 1.0);
  float n = 0.65 * vnoise(vec2(vP.x * 2.2 + vSeed * 9.0, vP.y * 3.4 - vT * 2.1)) + 0.35 * vnoise(vec2(vP.x * 5.0, vP.y * 7.5 - vT * 3.6 + vSeed * 5.0));
  float x = vP.x + (n - 0.5) * 1.15 * up + 0.09 * sin(vT * 2.3 + up * 3.0) * up;
  float wide = 0.5 * pow(1.0 - up, 0.8) * smoothstep(-0.14, 0.2, h);
  float inside = (1.0 - abs(x) / max(wide, 0.001)) * step(h, 1.0);
  float heat = inside - (n - 0.3) * 1.5 * smoothstep(0.05, 0.9, up);
  // el ruido come la silueta pero no la agranda: fuera de ella no hay llama
  float body = smoothstep(0.0, 0.2, heat) * smoothstep(0.0, 0.15, inside);
  vec3 col = mix(vec3(0.78, 0.09, 0.01), vec3(1.0, 0.33, 0.03), smoothstep(0.02, 0.3, heat));
  col = mix(col, vec3(1.0, 0.66, 0.14), smoothstep(0.25, 0.6, heat));
  col = mix(col, vec3(1.0, 0.85, 0.42), smoothstep(0.6, 1.0, heat) * (1.0 - 0.8 * up));
  vec3 warm = vec3(1.0, 0.42, 0.1), sparkle = vec3(1.0, 0.6, 0.2);
  #ifdef TINTED
  // llama rúnica: borde hondo, cuerpo del color y corazón claro, que se apaga hacia la punta
  vec3 pale = mix(vTint.rgb, vec3(1.0), 0.62);
  vec3 rune = mix(vTint.rgb * vec3(0.42, 0.34, 0.62), vTint.rgb, smoothstep(0.02, 0.34, heat));
  rune = mix(rune, mix(vTint.rgb, vec3(1.0), 0.34), smoothstep(0.38, 0.72, heat));
  rune = mix(rune, pale, smoothstep(0.78, 1.15, heat) * (1.0 - 0.9 * up));
  col = mix(col, rune, vTint.a);
  warm = mix(warm, vTint.rgb * 0.9, vTint.a);
  sparkle = mix(sparkle, mix(vTint.rgb, vec3(1.0), 0.4), vTint.a);
  #endif
  float flick = 0.9 + 0.1 * sin(vT * 11.0) * sin(vT * 7.3);
  float r = length(vec2(vP.x, (vP.y - 0.38) * 1.7));
  float halo = pow(max(0.0, 1.0 - r), 2.2) * 0.32 * flick;
  float a = body * 0.94;
  vec3 light = warm * halo * (1.0 - 0.7 * a);
  light += sparkle * (ember(vP, 1.0) + ember(vP, 2.0) + ember(vP, 3.0)) * (1.0 - a);
  if (a + halo < 0.004 && max(light.r, light.b) < 0.004) discard;
  float f = fogAmount();
  gl_FragColor = vec4((col * 1.15 * a + light) * (1.0 - f), a * (1.0 - f));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Llamas en los sitios `fires` ([[x, y, z, escala, color?]]). Devuelve { mesh, update(t), dispose() } o null si no hay. */
export function makeModelFires(fires) {
  if (!fires?.length) return null;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aFire', new THREE.InstancedBufferAttribute(new Float32Array(fires.flatMap((f) => f.slice(0, 4))), 4));
  const tints = fires.map((f) => fireColor(f[4]) ?? null), tinted = tints.some(Boolean);
  // color y si lo lleva (0: fuego de siempre)
  if (tinted) geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(tints.flatMap((c) => (c ? [...new THREE.Color(c).toArray(), 1] : [0, 0, 0, 0]))), 4));
  geo.instanceCount = fires.length;
  const box = new THREE.Box3().setFromPoints(fires.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  geo.boundingBox = box.expandByScalar(FLAME_H * Math.max(...fires.map((f) => f[3])));
  geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const mat = new THREE.ShaderMaterial({
    name: 'model-fire',
    ...(tinted ? { defines: { TINTED: 1 } } : {}),
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'model-fire';
  mesh.raycast = () => {}; // solo es dibujo
  return {
    mesh,
    update: (t) => { mat.uniforms.uTime.value = t % TIME_WRAP; },
    dispose: () => { mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
