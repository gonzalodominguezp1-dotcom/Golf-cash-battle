import * as THREE from 'three';
import { fxMaterial } from '../finite.js';
import { BALL_R, CUP_R } from '../../physics.js';
import { FX_GLSL, LIQUID_GLSL } from './mythicGlsl.js';

// Rastro pegado al suelo (Midas y Platino): una cinta plana, una llamada de dibujo. Cada borde lleva la altura real del
// terreno. Los puntos se quedan quietos donde pasó la bola y envejecen; el shader hace el resto con la edad.
// `update` no crea objetos: arrays fijos que se desplazan.

/** Ancho total: el máximo permitido es 2,2 diámetros. */
export const TRAIL_MAX_WIDTH = BALL_R * 2 * 2.2;
const LIFT = 0.012; // sobre el césped
const JUMP2 = 1.5 * 1.5; // más lejos en un fotograma: portal o vuelta al sitio

const VERT = `
attribute vec3 aInfo; // u (a lo ancho), v (metros), edad 0..1
varying vec3 vInfo;
varying vec3 vP;
void main() {
  vInfo = aInfo;
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const HEAD = `
uniform sampler2D uMap;
uniform float uTime;
uniform float uStill;
uniform float uTile;
uniform float uHead;
uniform vec2 uBall;
uniform vec3 uCup;
varying vec3 vInfo;
varying vec3 vP;
${FX_GLSL}
${LIQUID_GLSL}`;

/** Aspecto por bola: cuerpo de main(). `cup` y `contact` (sombra bajo la bola) ya vienen calculados. */
export const GROUND_LOOKS = {
  midas_touch: `
  float k = vInfo.z;
  vec2 uv = vec2(vInfo.x, vInfo.y / uTile);
  vec4 t = texture2D(uMap, uv);
  // al final se rompe en hilos de polvo
  float grain = vn(vec2(vInfo.x * 15.0, vInfo.y * 5.0)) * 0.65 + vn(vec2(vInfo.x * 40.0, vInfo.y * 34.0)) * 0.35;
  float keep = 1.0 - smoothstep(grain - 0.12, grain + 0.12, smoothstep(0.5, 1.0, k) * 1.25 - 0.12);
  float lum = dot(t.rgb, vec3(0.3, 0.6, 0.1));
  float shine = smoothstep(0.16, 0.55, lum);
  vec3 bronze = sc(0.86, 0.53, 0.22) * (0.45 + shine * 1.0);
  vec3 col = mix(t.rgb * mix(0.62, 1.35, shine), bronze, smoothstep(0.35, 0.85, k));
  float body = smoothstep(0.25, 0.7, t.a);
  float rim = body * (1.0 - smoothstep(0.7, 1.0, t.a));
  float hot = exp(-k * 9.0);
  // base tostada más ancha que el oro: lo separa del césped claro
  float bed = fall(0.26, 0.5, abs(vInfo.x - 0.5)) * 0.42 * (1.0 - smoothstep(0.55, 0.95, k));
  // punta redondeada bajo la bola
  float cap = smoothstep(0.0, 0.03, uHead - vInfo.y - 0.14 * sq((vInfo.x - 0.5) * 3.2));
  cup *= cap;
  float a = max(body * keep, bed) * cup;
  vec3 base = mix(sc(0.24, 0.13, 0.04), col, body * keep) * contact;
  #ifdef SPARKLE
    // oro con volumen: se abomba de lado a lado y refleja el cielo como el de los choques
    vec3 w = vec3(0.3, 0.6, 0.1), px = dFdx(vP), py = dFdy(vP);
    vec2 du = vec2(dFdx(vInfo.x), dFdy(vInfo.x)), dv = vec2(dFdx(vInfo.y), dFdy(vInfo.y));
    float det = sign(du.x * dv.y - du.y * dv.x);
    vec3 T = (px * dv.y - py * dv.x) * det, L = (py * du.x - px * du.y) * det;
    T /= max(length(T), 1e-6); L /= max(length(L), 1e-6);
    vec3 up = cross(T, L); up *= sign(up.y + 1e-5);
    float hx = dot(texture2D(uMap, uv + vec2(0.03, 0.0)).rgb, w) - lum, hy = dot(texture2D(uMap, uv + vec2(0.0, 0.008)).rgb, w) - lum;
    float side = (vInfo.x - 0.5) * 3.4, bulge = side * side * side * 1.5 + side * 0.35;
    vec3 nrm = normalize(up + T * (bulge - hx * 1.6) - L * hy * 1.6);
    vec3 liquid = goldLit(nrm, normalize(cameraPosition - vP), 0.62 + 0.5 * shine);
    col = mix(col, liquid * mix(vec3(1.0), sc(0.86, 0.66, 0.50), smoothstep(0.35, 0.85, k)), 0.62);
  #endif
  // reflejo de metal líquido que recorre el oro
  float sheen = pow(0.5 + 0.5 * sin(vInfo.y * 7.0 + vInfo.x * 5.0 + lum * 9.0 - uTime * 1.6 * (1.0 - uStill)), 6.0);
  vec3 glow = (sc(1.0, 0.90, 0.58) * body * (shine * 0.12 + sheen * shine * 0.45) * (1.0 - 0.6 * k) + sc(1.0, 0.78, 0.30) * rim * (0.35 + hot) + sc(1.0, 0.62, 0.15) * body * hot * 0.35) * keep * cup * contact;
  #ifdef SPARKLE
    vec2 g = vec2(vInfo.x * 9.0, vInfo.y * 17.0), id = floor(g), f = fract(g) - 0.5;
    float tw = pow(max(0.0, sin(uTime * 2.6 + h21(id) * 40.0)), 14.0) * step(0.84, h21(id + 3.1)) * (1.0 - uStill);
    glow += sc(1.0, 0.95, 0.75) * tw * body * keep * cup * (1.0 - k) * fall(0.0, 0.5, abs(f.x) + abs(f.y));
  #endif
  gl_FragColor = compose(base, a, glow);`,
};

GROUND_LOOKS.prestigio_platino = `
  float k = vInfo.z;
  vec4 t = texture2D(uMap, vec2(vInfo.x, vInfo.y / uTile));
  float lum = dot(t.rgb, vec3(0.3, 0.6, 0.1));
  float fresh = exp(-k * 7.0);
  // cada medallón se apaga entero, en orden: del más viejo al más nuevo
  float a = t.a * fall(0.62, 1.0, k);
  // pulso de luz que recorre los raíles
  float run = pow(0.5 + 0.5 * sin(vInfo.y * 4.2 + uTime * 4.0 * (1.0 - uStill)), 10.0);
  float u = abs(vInfo.x - 0.5) * 2.0;
  float bed = fall(0.55, 0.94, u) * 0.40 * fall(0.55, 0.95, k);
  vec3 col = mix(t.rgb * t.rgb * 1.15, t.rgb, 0.35); // más contraste: se lee sobre el césped
  float cover = max(a * 0.96, bed) * cup;
  vec3 glow = (sc(0.45, 0.95, 0.92) * (0.10 + fresh * 0.7 + run * 0.38) * t.a * lum + vec3(1.0) * fresh * fresh * t.a * 0.22) * cup * contact * fall(0.6, 1.0, k);
  gl_FragColor = compose(mix(sc(0.07, 0.20, 0.27), col * contact, clamp(t.a * 1.25, 0.0, 1.0)), cover, glow);`;

export class GroundTrail {
  /**
   * @param {THREE.Object3D} scene
   * @param {{ segments: number, look: string, map?: THREE.Texture, groundAt: (x: number, z: number) => number,
   *   width?: number, length?: number, lifetime?: number, tile?: number, sparkle?: boolean }} o
   * `length`: metros que cubre la cinta entera; `tile`: metros de una repetición de la textura.
   */
  constructor(scene, { segments, look, map = null, groundAt, width = TRAIL_MAX_WIDTH, length = 8, lifetime = 3.2, tile = 1.8, sparkle = false }) {
    const n = (this.n = segments);
    this.groundAt = groundAt;
    this.half = Math.min(width, TRAIL_MAX_WIDTH) / 2;
    this.lifetime = lifetime;
    this.step2 = (length / n) ** 2;
    this.count = 0;
    this.dist = 0;
    this.broken = true; // el siguiente punto empieza un tramo nuevo
    this.C = new Float32Array(n * 3); // centro
    this.E = new Float32Array(n * 6); // bordes izquierdo y derecho
    this.D = new Float32Array(n); // metros recorridos
    this.A = new Float32Array(n); // edad (s)
    this.G = new Uint8Array(n); // 1: no une con el punto siguiente (más viejo)
    this.sx = 1; // último lado válido
    this.sz = 0;
    const geo = (this.geo = new THREE.BufferGeometry());
    this.vp = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.vi = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.idx = new THREE.BufferAttribute(new Uint16Array((n - 1) * 6), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.vp);
    geo.setAttribute('aInfo', this.vi);
    geo.setIndex(this.idx);
    this.mat = fxMaterial({
      defines: sparkle ? { SPARKLE: 1 } : {},
      uniforms: {
        uMap: { value: map }, uTime: { value: 0 }, uStill: { value: 0 }, uTile: { value: tile }, uHead: { value: 0 },
        uBall: { value: new THREE.Vector2() }, uCup: { value: new THREE.Vector3(0, 0, -1) },
      },
      vertexShader: VERT,
      fragmentShader: `${HEAD}
void main() {
  float cup = smoothstep(uCup.z, uCup.z + 0.03, distance(vP.xz, uCup.xy));
  float contact = 1.0 - 0.5 * fall(${(BALL_R * 0.4).toFixed(3)}, ${(BALL_R * 1.5).toFixed(3)}, distance(vP.xz, uBall));
  ${look}
}`,
      transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    this.obj = new THREE.Mesh(geo, this.mat);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.renderOrder = 1;
    scene.add(this.obj);
  }

  /** Corta el rastro: lo que venga después no se une con lo de antes (pared, salto, portal). */
  cut() {
    this.broken = true;
  }

  #shift() {
    const n = this.n;
    this.C.copyWithin(3, 0, (n - 1) * 3);
    this.E.copyWithin(6, 0, (n - 1) * 6);
    this.D.copyWithin(1, 0, n - 1);
    this.A.copyWithin(1, 0, n - 1);
    this.G.copyWithin(1, 0, n - 1);
    this.count = Math.min(this.count + 1, n);
  }

  #setPoint(i, x, z, dist) {
    const o = i * 3;
    this.C[o] = x; this.C[o + 1] = this.groundAt(x, z); this.C[o + 2] = z;
    this.D[i] = dist;
    this.A[i] = 0;
    this.G[i] = 0;
  }

  /** Bordes del punto i, perpendiculares a la dirección (dx, dz), cada uno con la altura de su sitio. */
  #setEdges(i, dx, dz) {
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l > 1e-4) { this.sx = -dz / l; this.sz = dx / l; }
    const C = this.C, E = this.E, o = i * 3, e = i * 6, cy = C[o + 1];
    for (let s = 0; s < 2; s++) {
      const k = (s ? -1 : 1) * this.half;
      const x = C[o] + this.sx * k, z = C[o + 2] + this.sz * k;
      const y = this.groundAt(x, z);
      E[e + s * 3] = x;
      E[e + s * 3 + 1] = (Math.abs(y - cy) > 0.14 ? cy : y) + LIFT; // un escalón al lado no dobla la cinta
      E[e + s * 3 + 2] = z;
    }
  }

  /** `grounded`: la bola toca el suelo. `cup`: [x, z] o null. */
  update(t, dt, pos, moving, grounded, cup, still) {
    const A = this.A, C = this.C, D = this.D;
    for (let i = 0; i < this.count; i++) A[i] += dt;
    while (this.count > 0 && A[this.count - 1] > this.lifetime) this.count--;
    if (this.count < 2) { this.count = 0; this.broken = true; }
    if (!grounded) this.broken = true;
    else if (moving) {
      const x = pos.x, z = pos.z;
      if (!this.broken && (x - C[0]) ** 2 + (z - C[2]) ** 2 > JUMP2) this.broken = true;
      if (this.broken) {
        // tramo nuevo: un punto fijo donde empieza y la cabeza, que sigue a la bola
        this.broken = false;
        this.#shift();
        this.#shift();
        this.#setPoint(1, x, z, this.dist);
        this.G[1] = 1;
        this.#setPoint(0, x, z, this.dist);
        this.#setEdges(1, 0, 0);
        this.#setEdges(0, 0, 0);
      } else {
        if ((x - C[3]) ** 2 + (z - C[5]) ** 2 > this.step2) {
          this.#shift();
          this.G[0] = 0;
        }
        const dx = x - C[3], dz = z - C[5];
        this.#setPoint(0, x, z, D[1] + Math.sqrt(dx * dx + dz * dz));
        this.dist = D[0] % 1000;
        this.#setEdges(0, dx, dz);
        // el último punto fijado se orienta entre el tramo de antes y el de ahora
        if (this.count > 2 && !this.G[1]) this.#setEdges(1, x - C[6], z - C[8]);
        else this.#setEdges(1, dx, dz);
      }
    }
    const cnt = this.count;
    this.obj.visible = cnt >= 2;
    if (cnt < 2) return;
    const u = this.mat.uniforms;
    u.uTime.value = still ? 0 : t;
    u.uStill.value = still ? 1 : 0;
    u.uHead.value = D[0];
    u.uBall.value.set(pos.x, pos.z);
    if (cup) u.uCup.value.set(cup[0], cup[1], CUP_R + 0.01);
    else u.uCup.value.z = -1;
    this.vp.array.set(this.E);
    const vi = this.vi.array, ix = this.idx.array;
    let q = 0;
    for (let i = 0; i < cnt; i++) {
      const o = i * 6, k = Math.min(1, A[i] / this.lifetime);
      vi[o] = 0; vi[o + 1] = D[i]; vi[o + 2] = k;
      vi[o + 3] = 1; vi[o + 4] = D[i]; vi[o + 5] = k;
      if (i < cnt - 1 && !this.G[i]) {
        const v = i * 2;
        ix[q++] = v; ix[q++] = v + 1; ix[q++] = v + 2; ix[q++] = v + 1; ix[q++] = v + 3; ix[q++] = v + 2;
      }
    }
    this.vp.needsUpdate = this.vi.needsUpdate = this.idx.needsUpdate = true;
    this.geo.setDrawRange(0, q);
  }

  clear() {
    this.count = 0;
    this.broken = true;
    this.obj.visible = false;
  }

  /** La textura es de quien la carga. */
  dispose() {
    this.obj.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
