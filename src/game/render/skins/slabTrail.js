import * as THREE from 'three';
import { BALL_R, CUP_R } from '../../physics.js';
import { fxMaterial } from '../finite.js';
import { GroundTrail, TRAIL_MAX_WIDTH } from './groundTrail.js';
import { FX_GLSL } from './mythicGlsl.js';
import { CRACK_GLSL, NUDGE, ROCK_GLSL } from './slabKit.js';

// Rastro de losas o de hielo: la cinta de `GroundTrail` y, en LA MISMA malla (una llamada de dibujo), piezas en 3D a los
// lados. Las piezas son una malla fija; dónde está cada una, cuándo nace y cuándo se hunde va en una textura pequeña que
// solo se sube al nacer una o al parar la bola. `update` no crea objetos.

/** Alto máximo de una pieza: media bola. */
export const PIECE_MAX_H = BALL_R;
const SINK = 0.4; // segundos que tarda en hundirse

const VERT = `
attribute vec3 aInfo; // u (a lo ancho), v (metros), edad 0..1
attribute vec4 aLook;
attribute vec3 aTint;
attribute float aPiece; // -1: cinta
uniform sampler2D uPieces;
uniform float uClock;
uniform float uStill;
varying vec3 vInfo;
varying vec3 vP;
varying vec3 vN;
varying vec4 vLook;
varying vec3 vTint;
flat varying float vPiece;
uniform vec3 uCup;
${NUDGE}
void main() {
  vInfo = aInfo; vP = position; vN = vec3(0.0, 1.0, 0.0); vLook = aLook; vTint = aTint; vPiece = aPiece;
  if (aPiece > -0.5) {
    vec4 a = texelFetch(uPieces, ivec2(int(aPiece + 0.5), 0), 0), b = texelFetch(uPieces, ivec2(int(aPiece + 0.5), 1), 0);
    float t = uClock - a.w, left = b.w - uClock;
    float k = clamp(t / 0.22, 0.0, 1.0) - 1.0, up = 1.0 + 2.4 * k * k * k + 1.4 * k * k; // brota pasándose un poco
    up = mix(up * smoothstep(0.0, ${SINK.toFixed(2)}, left), step(0.0, left), uStill);
    if (t < 0.0 || left <= 0.0) up = 0.0;
    float s = length(b.xy);
    // x: hacia fuera; z: a lo largo
    mat3 M = mat3(b.x, 0.0, b.y, 0.0, s, 0.0, -b.y, 0.0, b.x);
    vec3 q = position;
    vP = a.xyz + M * vec3(q.x, q.y * min(up, 1.12) - 0.05 * (1.0 - min(up, 1.0)), q.z) * step(0.001, up);
    vN = normalize(M * normal);
  }
  // junto al hoyo la cinta se pega al césped: el dibujo del hoyo va encima
  float nearCup = uCup.z > 0.0 && aPiece < -0.5 ? 1.0 - smoothstep(1.0, 1.3, distance(vP.xz, uCup.xy)) : 0.0;
  vec4 mv = modelViewMatrix * vec4(vP - vec3(0.0, 0.006 * nearCup, 0.0), 1.0);
  gl_Position = projectionMatrix * mv;
  // al volver sobre sus pasos, lo nuevo tapa lo viejo; y la cinta, que escribe profundidad, no come el pie de las piezas
  nudge(mv.xyz, aPiece < -0.5 ? 0.008 * (1.0 - aInfo.z) : 0.022);
}`;

const HEAD = `
uniform float uTime;
uniform float uStill;
uniform float uHead;
uniform vec2 uBall;
uniform vec3 uCup;
varying vec3 vInfo;
varying vec3 vP;
varying vec3 vN;
varying vec4 vLook;
varying vec3 vTint;
flat varying float vPiece;
const float HALF_W = ${(TRAIL_MAX_WIDTH / 2).toFixed(4)};
${FX_GLSL}
${CRACK_GLSL}
${ROCK_GLSL}
// ejes de la cinta en el mundo: T a lo ancho, L a lo largo, U hacia arriba
void axes(out vec3 T, out vec3 L, out vec3 U) {
  vec3 px = dFdx(vP), py = dFdy(vP);
  vec2 du = vec2(dFdx(vInfo.x), dFdy(vInfo.x)), dv = vec2(dFdx(vInfo.y), dFdy(vInfo.y));
  float det = sign(du.x * dv.y - du.y * dv.x);
  T = normalize((px * dv.y - py * dv.x) * det); L = normalize((py * du.x - px * du.y) * det);
  U = cross(T, L); U = normalize(U * sign(U.y + 1e-5));
}
`;

export class SlabTrail extends GroundTrail {
  /** `o.slabs`: { look, funcs?, paint?, piece?(i), variants?, gap, side } — ver kintsugi.js, antimateria.js y crionova.js. */
  constructor(scene, o) {
    super(scene, { ...o, look: '' });
    const S = (this.slabs = o.slabs), n2 = this.n * 2;
    this.low = !o.sparkle;
    this.gap = S.piece ? S.gap * (this.low ? 2 : 1) : 0;
    const reach = (o.length ?? 8) + 2, N = (this.N = S.piece ? Math.ceil(reach / this.gap) * 2 : 0);
    const molds = Array.from({ length: S.piece ? S.variants : 0 }, (_, i) => S.piece(i));
    let count = 0;
    for (let i = 0; i < N; i++) count += molds[i % molds.length].attributes.position.count;
    // la malla de la cinta, con sitio detrás para las piezas
    this.geo.dispose();
    const geo = (this.geo = new THREE.BufferGeometry()), V = n2 + count, strip = (this.n - 1) * 6;
    const put = (name, k) => { const a = new THREE.BufferAttribute(new Float32Array(V * k), k); geo.setAttribute(name, a); return a; };
    this.vp = put('position', 3).setUsage(THREE.DynamicDrawUsage);
    this.vi = put('aInfo', 3).setUsage(THREE.DynamicDrawUsage);
    const normal = put('normal', 3).array, look = put('aLook', 4).array, tint = put('aTint', 3).array, slot = put('aPiece', 1).array;
    slot.fill(-1, 0, n2);
    this.strip = strip;
    this.idx = new THREE.BufferAttribute(new (V > 65535 ? Uint32Array : Uint16Array)(strip + count), 1).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) this.idx.array[strip + i] = n2 + i;
    for (let i = 0, v = n2; i < N; i++) {
      const m = molds[i % molds.length].attributes, c = m.position.count;
      this.vp.array.set(m.position.array, v * 3);
      normal.set(m.normal.array, v * 3);
      look.set(m.aLook.array, v * 4);
      tint.set(m.color.array, v * 3);
      slot.fill(i, v, v + c);
      v += c;
    }
    for (const m of molds) m.dispose();
    geo.setIndex(this.idx);
    // cada fotograma solo se sube la parte de la cinta
    this.parts = [[this.vp, { start: 0, count: n2 * 3 }], [this.vi, { start: 0, count: n2 * 3 }], [this.idx, { start: 0, count: strip }]];
    this.data = new Float32Array(Math.max(1, N) * 8); // fila 0: x, y, z, nacimiento; fila 1: lado (x, z) × escala, libre, muerte
    this.tex = new THREE.DataTexture(this.data, Math.max(1, N), 2, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    this.clock = 0;
    this.next = 0;
    this.at = 0; // metros de la última pareja
    this.px = this.pz = 0;
    this.live = false; // hay punto anterior con el que interpolar
    this.rolling = false;
    const { uniforms } = this.mat;
    this.mat.dispose();
    this.mat = fxMaterial({
      defines: o.sparkle ? { SPARKLE: 1 } : {},
      uniforms: { ...uniforms, uPieces: { value: this.tex }, uClock: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: `${HEAD}${S.funcs ?? ''}
void main() {
  float cup = smoothstep(uCup.z, uCup.z + 0.03, distance(vP.xz, uCup.xy));
  float contact = 1.0 - 0.5 * fall(${(BALL_R * 0.4).toFixed(3)}, ${(BALL_R * 1.5).toFixed(3)}, distance(vP.xz, uBall));
  vec3 V = normalize(cameraPosition - vP);
  if (vPiece > -0.5) {
    if (!gl_FrontFacing || cup < 0.5) discard;
    vec3 N = normalize(vN), col = vec3(0.0), glow = vec3(0.0);
    float mat = floor(vLook.w + 0.5);
    ${S.paint ?? ''}
    gl_FragColor = compose(col * contact, 1.0, glow);
    return;
  }
  float m = (vInfo.x - 0.5) * 2.0 * HALF_W, d = vInfo.y, k = vInfo.z, side = sign(m), am = abs(m);
  float head = uHead - d, wall = fall(0.262, 0.285, am); // nada llega al canto de la cinta
  vec3 T, L, U;
  axes(T, L, U);
  vec3 base = vec3(0.0), glow = vec3(0.0);
  float a = 0.0;
  ${S.look}
  a *= cup * wall; glow *= cup * wall * contact;
  if (a + glow.r + glow.g + glow.b < 0.02) discard; // escribe profundidad: lo vacío no puede tapar nada
  gl_FragColor = compose(base * contact, a, glow);
}`,
      transparent: true, depthWrite: true, premultipliedAlpha: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, // con más, taparía el dibujo del hoyo visto de lado
    });
    this.obj.geometry = geo;
    this.obj.material = this.mat;
  }

  /** Planta una pieza a cada lado del punto (x, z); (sx, sz): lado izquierdo, unitario. */
  #plant(x, z, sx, sz, cup) {
    const w = this.N, D = this.data, S = this.slabs;
    for (let e = 0; e < 2; e++) {
      const i = this.next, o = i * 4, q = (w + i) * 4, f = e ? -1 : 1;
      this.next = (i + 1) % w;
      const h = Math.abs(Math.sin(this.at * 91.7 + e * 37.1 + i * 12.9)) , size = 0.78 + 0.22 * h;
      const along = (h - 0.5) * this.gap * 0.5, px = x + sx * f * S.side - sz * along, pz = z + sz * f * S.side + sx * along;
      if (cup && (px - cup[0]) ** 2 + (pz - cup[1]) ** 2 < (CUP_R + 0.09) ** 2) { D[q + 3] = -1; continue; }
      const y0 = this.groundAt(x, z), y1 = this.groundAt(px, pz);
      D[o] = px; D[o + 1] = Math.abs(y1 - y0) > 0.14 ? y0 : y1; D[o + 2] = pz; D[o + 3] = this.clock;
      D[q] = sx * f * size; D[q + 1] = sz * f * size; D[q + 3] = this.clock + this.lifetime * (0.72 + 0.24 * h);
    }
    this.tex.needsUpdate = true;
  }

  update(t, dt, pos, moving, grounded, cup, still) {
    super.update(t, dt, pos, moving, grounded, cup, still);
    const u = this.mat.uniforms, { N, data } = this;
    this.clock += dt;
    if (this.count < 2) {
      if (this.live || this.next) this.#wipe();
      return;
    }
    if (N) {
      const run = moving && grounded, x = pos.x, z = pos.z, h = this.D[0];
      if (run && this.live && !this.broken && !this.G[0] && h > this.last) {
        // una pareja cada `gap` metros, también a mucha velocidad
        while (h - this.at >= this.gap) {
          this.at += this.gap;
          const f = (this.at - this.last) / (h - this.last), e = f > 0 && f < 1 ? f : 1;
          this.#plant(this.px + (x - this.px) * e, this.pz + (z - this.pz) * e, this.sx, this.sz, cup);
        }
      } else this.at = h - this.gap * 0.5;
      this.live = run;
      this.last = h; this.px = x; this.pz = z;
      if (this.rolling && !moving) {
        // la bola se para: todas se hunden, las más viejas antes
        for (let i = 0; i < N; i++) { const q = (N + i) * 4 + 3; data[q] = Math.min(data[q], this.clock + SINK + 0.25 * ((i * 0.618) % 1)); }
        this.tex.needsUpdate = true;
      }
      this.rolling = moving;
    }
    u.uClock.value = this.clock;
    // de lo más viejo a lo más nuevo: al volver sobre sus pasos se mezcla bien. Lo que sobra de la cinta queda sin área:
    // detrás van siempre las piezas
    const ix = this.idx.array, q = this.geo.drawRange.count;
    for (let i = 0, j = q - 1; i < j; i++, j--) { const v = ix[i]; ix[i] = ix[j]; ix[j] = v; }
    ix.fill(0, q, this.strip);
    this.geo.setDrawRange(0, this.idx.count);
    for (let i = 0; i < 3; i++) {
      const attr = this.parts[i][0], range = this.parts[i][1];
      if (attr.updateRanges.length) continue;
      range.count = i < 2 ? this.n * 6 : this.strip;
      attr.updateRanges.push(range);
    }
  }

  #wipe() {
    this.live = this.rolling = false;
    this.next = 0;
    this.clock = 0;
    this.data.fill(-1);
    this.tex.needsUpdate = true;
  }

  clear() {
    super.clear();
    if (this.data) this.#wipe();
  }

  dispose() {
    super.dispose();
    this.tex.dispose();
  }
}
