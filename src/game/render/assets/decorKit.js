import * as THREE from 'three';

// Piezas comunes del decorado por tema (farolillos, estrellas, motas y nubes). Sin aspecto propio: los colores y
// las formas de cada tema están en src/game/themeDecor.js.

export const DECOR_LEVELS = ['low', 'medium', 'high'];

/** 'low' | 'medium' | 'high' a partir del nombre o del número de quality().lod (0, 1, 2). */
export function decorLevel(level) {
  if (DECOR_LEVELS.includes(level)) return level;
  return DECOR_LEVELS[Math.max(0, Math.min(2, Math.round(Number(level ?? 1)) || 0))];
}

/** rng propio (mulberry32) sembrado con UNA tirada del rng del hoyo. */
export function ownRng(rng) {
  let a = Math.floor(rng() * 4294967296) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Vértices sueltos con normal, color (lineal) y brillo propio (aGlow): todo acaba en una sola malla. */
export class DecorBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.glow = [];
  }

  vertex(p, n, c, g) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(c.r, c.g, c.b);
    this.glow.push(g);
  }

  /**
   * Cuerpo de revolución en torno a un eje vertical que pasa por `at`. profile = [[radio, y], ...] de abajo arriba;
   * rings = un { color, glow } por punto del perfil, o uno solo para todos. Los radios 0 cierran en punta (sin
   * triángulos degenerados).
   */
  revolve(profile, sides, at, rings, spin = 0) {
    const ring = (k) => (Array.isArray(rings) ? rings[k] : rings);
    const point = (r, y, a) => [at[0] + Math.cos(a) * r, at[1] + y, at[2] + Math.sin(a) * r];
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1];
      const len = Math.hypot(r1 - r0, y1 - y0) || 1;
      const out = (y1 - y0) / len, up = (r0 - r1) / len;
      const lo = ring(k), hi = ring(k + 1);
      for (let j = 0; j < sides; j++) {
        const a = spin + (j / sides) * Math.PI * 2, b = spin + ((j + 1) / sides) * Math.PI * 2;
        const na = [Math.cos(a) * out, up, Math.sin(a) * out], nb = [Math.cos(b) * out, up, Math.sin(b) * out];
        if (r0 > 1e-6) {
          this.vertex(point(r0, y0, a), na, lo.color, lo.glow);
          this.vertex(point(r1, y1, a), na, hi.color, hi.glow);
          this.vertex(point(r0, y0, b), nb, lo.color, lo.glow);
        }
        if (r1 > 1e-6) {
          this.vertex(point(r0, y0, b), nb, lo.color, lo.glow);
          this.vertex(point(r1, y1, a), na, hi.color, hi.glow);
          this.vertex(point(r1, y1, b), nb, hi.color, hi.glow);
        }
      }
    }
  }

  /** Varilla de tres caras que sigue los puntos (6 triángulos por tramo, sin tapas). */
  rod(points, radius, paint) {
    for (let i = 0; i + 1 < points.length; i++) {
      const a = new THREE.Vector3(...points[i]), b = new THREE.Vector3(...points[i + 1]);
      const dir = b.clone().sub(a).normalize();
      const side = new THREE.Vector3(0, 1, 0);
      if (Math.abs(dir.y) > 0.9) side.set(1, 0, 0);
      const u = side.cross(dir).normalize(), v = dir.clone().cross(u);
      const around = [0, 1, 2].map((j) => {
        const t = (j / 3) * Math.PI * 2;
        return u.clone().multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t));
      });
      for (let j = 0; j < 3; j++) {
        const n0 = around[j], n1 = around[(j + 1) % 3];
        const corner = (end, n) => [end.x + n.x * radius, end.y + n.y * radius, end.z + n.z * radius];
        const put = (end, n) => this.vertex(corner(end, n), [n.x, n.y, n.z], paint.color, paint.glow);
        put(a, n0);
        put(a, n1);
        put(b, n0);
        put(a, n1);
        put(b, n1);
        put(b, n0);
      }
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Material con luz (Lambert) y color por vértice, más brillo propio: color x aGlow. */
export function glowLambert() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  mat.customProgramCacheKey = () => 'decor-glow';
  return mat;
}

/**
 * GLSL: tamaño en píxeles de un punto de `size` metros (cuenta la escala del objeto, para las maquetas).
 * Necesita uHalfH (mitad del alto del lienzo, la pone trackViewport) y uMaxPt (tope en píxeles: coste de relleno).
 */
export const POINT_SIZE_GLSL = [
  'uniform float uHalfH;',
  'uniform float uMaxPt;',
  'float pointPx(float size, vec4 mv) {',
  '  float px = size * length(modelMatrix[1].xyz) * projectionMatrix[1][1] * uHalfH;',
  '  if (projectionMatrix[2][3] == -1.0) px /= max(-mv.z, 0.1);',
  '  return px;',
  '}',
].join('\n');

/** GLSL: cuánto tapa la niebla (0 nada, 1 todo). Lo aditivo se apaga con ella en vez de teñirse. */
export const FOG_AMOUNT_GLSL = [
  'float fogAmount() {',
  '  #ifdef USE_FOG',
  '    #ifdef FOG_EXP2',
  '      return 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);',
  '    #else',
  '      return smoothstep(fogNear, fogFar, vFogDepth);',
  '    #endif',
  '  #else',
  '    return 0.0;',
  '  #endif',
  '}',
].join('\n');

const tmpView = new THREE.Vector4();
/** Mantiene uHalfH con el alto real de lo que se dibuja (pantalla, resplandor o mitad del laboratorio). */
export function trackViewport(points) {
  points.onBeforeRender = (renderer) => {
    const h = renderer.getCurrentViewport(tmpView).w / 2;
    if (points.material.uniforms.uHalfH.value === h) return;
    points.material.uniforms.uHalfH.value = h;
    points.material.uniformsNeedUpdate = true;
  };
  points.raycast = () => {}; // solo es dibujo
  return points;
}

/** Libera la geometría y el material de todo lo que cuelga de `root` y lo saca de la escena. */
export function disposeDecor(root) {
  root.parent?.remove(root);
  root.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
}
