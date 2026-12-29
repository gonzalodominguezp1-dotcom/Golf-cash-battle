import * as THREE from 'three';

// Madera, hierro, roca y césped de El Gran Cañón (tonel, vagoneta, balancín, rocas y raíles). Sin aspecto propio: los
// colores salen de la ficha del tema (themeDecor.js) y van por vértice, como en decorKit.js.
//
// - Un atributo de más, aSurf = (a lo largo de la veta en m, a lo ancho en tablas, tipo, semilla), y el sombreador pone la
//   veta, las juntas, el picado del hierro, los estratos de la roca y la hierba. Sin texturas: una malla y un material.
// - Lambert, como el resto del decorado. En Bajo solo quedan las juntas y el tono de cada tabla.
// - Clave de programa propia: no comparte sombreador con glowLambert ('decor-glow').

/** Tipo de superficie (aSurf.z). plain no lleva dibujo. */
export const SURF = Object.freeze({ plain: 0, wood: 1, iron: 2, rock: 3, turf: 4 });

/** Constructor de triángulos sueltos (como DecorBuilder) que además apunta la superficie de cada vértice. */
export function rusticSurf(b) {
  b.surf ??= [];
  return {
    /**
     * Todo lo que escriba `fn` lleva la superficie `kind`. uv(p) = [a lo largo (m), a lo ancho (en tablas)]; sin él,
     * una sola tabla lisa.
     */
    as(kind, fn, uv = null, seed = 0) {
      this.fill();
      const from = b.pos.length / 3;
      fn();
      for (let i = from; i < b.pos.length / 3; i++) {
        const p = [b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]];
        const [a, c] = uv ? uv(p) : [p[0] + p[1] + p[2], 0.5];
        b.surf.push(a, c, kind, seed);
      }
    },
    /** Lo escrito fuera de `as` no lleva dibujo. */
    fill() {
      while (b.surf.length / 4 < b.pos.length / 3) b.surf.push(0, 0.5, SURF.plain, 0);
    },
  };
}

/** Geometría del constructor con su atributo aSurf. */
export function rusticGeometry(b) {
  rusticSurf(b).fill();
  const g = b.geometry();
  g.setAttribute('aSurf', new THREE.Float32BufferAttribute(b.surf, 4));
  return g;
}

const DETAIL = { low: 0, medium: 1, high: 2 };

const SURF_GLSL = /* glsl */ `
  varying float vGlow;
  varying vec4 vSurf;
  varying vec3 vRust;
  float ruHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ruNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(ruHash(i), ruHash(i + vec2(1.0, 0.0)), f.x), mix(ruHash(i + vec2(0.0, 1.0)), ruHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const PAINT_GLSL = /* glsl */ `
  {
    float kind = floor(vSurf.z + 0.5), seed = floor(vSurf.w + 0.5), k = 1.0; // enteros: la interpolación no llega exacta
    if (kind == 1.0) {
      // madera: tono por tabla, veta a lo largo y junta oscura (se apaga cuando la tabla mide menos de unos píxeles)
      float board = floor(vSurf.y), f = fract(vSurf.y), h = ruHash(vec2(board, seed));
      float px = fwidth(vSurf.y);
      k = 0.8 + 0.34 * h;
      #if RUSTIC_Q >= 1
        k *= 0.84 + 0.3 * ruNoise(vec2(vSurf.x * 2.2 + h * 31.0, vSurf.y * 7.0));
        #if RUSTIC_Q >= 2
          k *= 1.0 + (0.26 * ruNoise(vec2(vSurf.x * 5.0 + h * 17.0, vSurf.y * 26.0)) - 0.13) * (1.0 - smoothstep(0.02, 0.06, px));
        #endif
      #endif
      float joint = 1.0 - smoothstep(0.035, 0.035 + max(px, 0.03), min(f, 1.0 - f));
      k *= 1.0 - 0.62 * joint * (1.0 - smoothstep(0.2, 0.5, px));
    }
    #if RUSTIC_Q >= 1
      else if (kind == 2.0) {
        // hierro forjado: picado y roces claros
        float n = ruNoise(vRust.xy * 21.0 + vRust.z * 17.0);
        k = 0.8 + 0.32 * n + 0.16 * smoothstep(0.62, 0.95, ruNoise(vRust.zy * 9.0 + vRust.x * 11.0));
      } else if (kind == 3.0) {
        // arenisca: estratos algo ondulados y grano
        float y = vRust.y * 15.0 + ruNoise(vRust.xz * 5.0) * 1.6;
        k = 0.88 + 0.16 * ruNoise(vec2(floor(y) * 3.7, 1.0)) + 0.1 * ruNoise(vRust.xz * 26.0 + vRust.y * 31.0);
        k *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.16, fract(y)));
      } else if (kind == 4.0) {
        // césped: motas de hierba más claras y más oscuras
        k = 0.86 + 0.28 * ruNoise(vSurf.xy * 26.0);
        #if RUSTIC_Q >= 2
          k *= 0.92 + 0.16 * ruNoise(vSurf.xy * 85.0);
        #endif
      }
    #endif
    diffuseColor.rgb *= k;
  }
`;

/** Material de la malla: color por vértice, brillo propio (aGlow) y dibujo por tipo de superficie (aSurf). */
export function rusticMaterial(level = 'medium') {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const q = DETAIL[level] ?? 1;
  mat.defines = { RUSTIC_Q: q };
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nattribute vec4 aSurf;\nvarying float vGlow;\nvarying vec4 vSurf;\nvarying vec3 vRust;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;\n  vSurf = aSurf;\n  vRust = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURF_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${PAINT_GLSL}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  mat.customProgramCacheKey = () => `rustico-${q}`;
  return mat;
}
