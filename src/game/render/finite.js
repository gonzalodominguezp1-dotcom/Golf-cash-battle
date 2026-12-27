import * as THREE from 'three';

// Un solo píxel NaN o infinito basta para que el resplandor (bloom), al desenfocar, pinte un rectángulo negro enorme.
// Salen con facilidad en GPU reales: `pow` de un negativo mínimo (1.0 - dot() con dot = 1.0000001), valores que con MSAA
// se salen de 0..1 en los bordes, o brillos que desbordan la media precisión (65504).

/** Miran los bits: con «fast math» algunas GPU eliminan isnan() y las comparaciones x != x. */
export const FINITE_GLSL = `
bool fxBad(float x) { return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u; }
vec3 fxFinite(vec3 c) { return fxBad(c.r) || fxBad(c.g) || fxBad(c.b) ? vec3(0.0) : clamp(c, 0.0, 4096.0); }
`;

/** Material de three con salida acotada (en `onBeforeCompile`, sobre el fragment shader). */
export function guardMaterial(fragmentShader) {
  return fragmentShader
    .replace('#include <common>', `#include <common>\n${FINITE_GLSL}`)
    .replace('#include <opaque_fragment>', 'outgoingLight = fxFinite(outgoingLight);\n#include <opaque_fragment>');
}

/** Red de seguridad: el resplandor ignora los píxeles inválidos, vengan del objeto que vengan. */
export function guardBloom(bloom) {
  const mat = bloom.materialHighPassFilter;
  mat.fragmentShader = mat.fragmentShader
    .replace('void main() {', `${FINITE_GLSL}\nvoid main() {`)
    .replace('texture2D( tDiffuse, vUv );', 'texture2D( tDiffuse, vUv );\n texel = vec4( fxFinite( texel.rgb ), fxBad( texel.a ) ? 1.0 : texel.a );');
  mat.needsUpdate = true;
  return bloom;
}

/**
 * smoothstep con los límites al revés, pow de un negativo y normalize(0) no están definidos en GLSL: unas GPU los
 * resuelven bien y otras dan NaN. Estas dan siempre el resultado esperado.
 */
const SAFE_CALLS = `
float skStep(float a, float b, float x) { float d = b - a; float t = clamp((x - a) / (abs(d) < 1e-6 ? 1e-6 : d), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
vec2 skStep(float a, float b, vec2 x) { return vec2(skStep(a, b, x.x), skStep(a, b, x.y)); }
vec3 skStep(float a, float b, vec3 x) { return vec3(skStep(a, b, x.x), skStep(a, b, x.y), skStep(a, b, x.z)); }
vec2 skStep(vec2 a, vec2 b, vec2 x) { return vec2(skStep(a.x, b.x, x.x), skStep(a.y, b.y, x.y)); }
vec3 skStep(vec3 a, vec3 b, vec3 x) { return vec3(skStep(a.x, b.x, x.x), skStep(a.y, b.y, x.y), skStep(a.z, b.z, x.z)); }
float skPow(float a, float b) { return b == 2.0 ? a * a : pow(max(a, 0.0), b); }
vec2 skPow(vec2 a, vec2 b) { return vec2(skPow(a.x, b.x), skPow(a.y, b.y)); }
vec3 skPow(vec3 a, vec3 b) { return vec3(skPow(a.x, b.x), skPow(a.y, b.y), skPow(a.z, b.z)); }
float skAtan(float v) { return atan(v); }
float skAtan(float y, float x) { return abs(x) + abs(y) < 1e-9 ? 0.0 : atan(y, x); }
${['vec2', 'vec3', 'vec4'].map((t) => `${t} skNorm(${t} v) { return v * inversesqrt(max(dot(v, v), 1e-20)); }`).join('\n')}
`;

/** Código GLSL propio con esas llamadas en su versión segura (también atan, que en (0, 0) no está definido). */
export function safeGlsl(code) {
  return SAFE_CALLS + code.replace(/\bsmoothstep\s*\(/g, 'skStep(').replace(/\bpow\s*\(/g, 'skPow(').replace(/\bnormalize\s*\(/g, 'skNorm(').replace(/\batan\s*\(/g, 'skAtan(');
}

/** ShaderMaterial de un efecto de bola: escribe el GLSL normal, la protección se pone sola. Úsalo siempre en `skins/`. */
export function fxMaterial(params) {
  return new THREE.ShaderMaterial({ ...params, vertexShader: safeGlsl(params.vertexShader), fragmentShader: safeGlsl(params.fragmentShader) });
}
