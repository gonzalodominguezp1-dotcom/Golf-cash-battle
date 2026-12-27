import * as THREE from 'three';
import { fxMaterial } from '../finite.js';
import { BALL_R, CUP_R } from '../../physics.js';
import { GroundTrail, TRAIL_MAX_WIDTH } from './groundTrail.js';
import { FX_GLSL, LIQUID_GLSL } from './mythicGlsl.js';
import { EMERALD_TRAIL } from './esmeralda.js';
import { SUMMIT_TRAIL } from './cima.js';

// Rastro en el suelo con PIEZAS EN 3D repetidas a los lados (Esmeralda y Cima): la cinta de `GroundTrail` y, en la misma
// malla, un corro fijo de piezas. Todo junto es UNA llamada de dibujo. Cada pieza brota al pasar la bola, se queda en su
// sitio con la altura de su suelo y se hunde al envejecer, al quedarse sin hueco o al parar la bola.
// `update` no crea objetos: mueve dos arrays de uniformes. Las mallas de las piezas no se vuelven a subir a la GPU.

/** Aspecto por bola: { variants(rich): MeshKit[], offset (metros al eje), radius, sway (giro al azar, ±rad), head, strip, lit } (ver esmeralda.js y cima.js). */
export const PIECE_TRAILS = { emerald: EMERALD_TRAIL, rank_mensual: SUMMIT_TRAIL };

/** Lo más alto que puede ser una pieza: media bola, también en el rebote de salida (POP). */
export const PIECE_MAX_H = BALL_R;
const POP = 1.09; // la pieza se pasa un poco al salir
const GROW = 0.17, SINK = 0.36; // segundos
const JUMP2 = 1.5 * 1.5;

const VERT = (slots) => `
attribute vec3 aInfo; // cinta: u, v (metros), edad 0..1
attribute vec3 color;
attribute vec4 aLook;
attribute float aSlot; // pieza; -1, la cinta
uniform vec4 uSlot[${slots}]; // x, y, z del pie y cuánto ha salido
uniform vec4 uTurn[${slots}]; // giro, tamaño y pendiente del suelo en x y en z
uniform float uStill;
varying vec3 vInfo;
varying vec3 vP;
varying vec3 vN;
varying vec3 vC;
varying vec4 vL;
varying float vA;
flat varying float vPiece;
void main() {
  vInfo = aInfo; vC = color; vL = aLook; vN = normal; vA = 1.0;
  vPiece = step(-0.5, aSlot);
  vec3 p = position;
  if (vPiece > 0.5) {
    int i = int(aSlot + 0.5);
    vec4 s = uSlot[i], q = uTurn[i];
    float c = cos(q.x), d = sin(q.x), up = mix(s.w, step(0.001, s.w), uStill); // con «reducir movimiento» no crece: se transparenta
    vA = mix(1.0, s.w, uStill);
    p *= q.y * step(0.001, s.w);
    p.xz *= 0.72 + 0.28 * min(up, 1.0);
    p.y = p.y * max(up, 1.0) - (1.0 - min(up, 1.0)) * ${(PIECE_MAX_H * 1.12).toFixed(4)};
    p = vec3(c * p.x + d * p.z, p.y, c * p.z - d * p.x);
    p.y += dot(p.xz, q.zw);
    p += s.xyz;
    vN = vec3(c * normal.x + d * normal.z, normal.y, c * normal.z - d * normal.x);
  }
  vP = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  // la cinta escribe profundidad: donde se cruza consigo misma gana el tramo nuevo
  if (vPiece < 0.5) gl_Position.z += gl_Position.w * 2e-5 * aInfo.z;
}`;

const FRAG = (def) => `
uniform float uTime;
uniform float uStill;
uniform float uHead;
uniform vec2 uBall;
uniform vec3 uCup;
varying vec3 vInfo;
varying vec3 vP;
varying vec3 vN;
varying vec3 vC;
varying vec4 vL;
varying float vA;
flat varying float vPiece;
const float WIDTH = ${TRAIL_MAX_WIDTH.toFixed(4)};
${FX_GLSL}
${LIQUID_GLSL}
${def.head}
void main() {
  float away = distance(vP.xz, uCup.xy), cup = smoothstep(uCup.z, uCup.z + max(0.005, fwidth(away) * 1.5), away);
  if (cup < 0.01) discard; // nada sobre el hoyo
  vec3 col = vec3(0.0), glow = vec3(0.0);
  if (vPiece > 0.5) {
    if (!gl_FrontFacing) discard;
    vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
    ${def.lit}
    gl_FragColor = compose(col, vA, glow * vA);
    return;
  }
  float contact = 1.0 - 0.5 * fall(${(BALL_R * 0.4).toFixed(3)}, ${(BALL_R * 1.5).toFixed(3)}, distance(vP.xz, uBall));
  float m = (vInfo.x - 0.5) * WIDTH, v = vInfo.y, k = vInfo.z, a = 0.0;
  float cap = smoothstep(0.0, 0.04, uHead - v - 1.1 * m * m); // punta redondeada bajo la bola
  float rim = max(0.004, fwidth(m) * 1.5); // bordes cortos: la cinta escribe profundidad
  ${def.strip}
  a *= cup * cap;
  if (a < 0.02) discard; // transparente del todo: que no tape lo que haya debajo
  gl_FragColor = compose(col * contact, a, glow * cup * cap * contact);
}`;

const smooth = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
/** 0 -> 1 pasándose hasta POP. */
const pop = (x) => { const k = Math.min(1, Math.max(0, x)) - 1; return Math.min(POP, 1 + 2.4 * k * k * k + 1.4 * k * k); };

export class PieceTrail extends GroundTrail {
  /** Como `GroundTrail`, con `look` = id en PIECE_TRAILS, `slots` = piezas vivas como mucho y `gap` = metros entre dos seguidas. */
  constructor(scene, { look, slots, gap, sparkle = false, ...o }) {
    super(scene, { ...o, look: '' });
    const def = (this.def = PIECE_TRAILS[look]);
    const S = (this.slots = slots), n2 = this.n * 2;
    this.gap = gap;
    this.next = 0; // hueco que toca
    this.side = 1;
    this.born = 0;
    this.run = 0; // metros desde la última pieza
    this.has = false; // `px`, `pz` valen
    this.px = this.pz = 0;
    this.slotU = new Float32Array(S * 4);
    this.turnU = new Float32Array(S * 4);
    this.age = new Float32Array(S);
    this.end = new Float32Array(S); // edad a la que empieza a hundirse
    this.nth = new Float64Array(S).fill(-1); // orden de nacimiento; -1, libre

    // malla: cinta (dinámica) y después las piezas (fijas), cada una con el número de su hueco
    const kits = def.variants(sparkle).map((x) => x.build());
    let count = 0;
    for (let i = 0; i < S; i++) count += kits[i % kits.length].attributes.position.count;
    const total = n2 + count, Q = (this.stripIndex = (this.n - 1) * 6), geo = this.geo;
    const make = (name, size, src) => {
      const a = new Float32Array(total * size);
      if (src) for (let i = 0, at = n2 * size; i < S; i++) { const b = kits[i % kits.length].attributes[src].array; a.set(b, at); at += b.length; }
      const x = new THREE.BufferAttribute(a, size);
      geo.setAttribute(name, x);
      return x;
    };
    this.vp = make('position', 3, 'position').setUsage(THREE.DynamicDrawUsage);
    this.vi = make('aInfo', 3).setUsage(THREE.DynamicDrawUsage);
    make('normal', 3, 'normal');
    make('color', 3, 'color');
    make('aLook', 4, 'aLook');
    const slot = make('aSlot', 1).array.fill(-1);
    for (let i = 0, at = n2; i < S; i++) { const c = kits[i % kits.length].attributes.position.count; slot.fill(i, at, at + c); at += c; }
    const ix = new (total > 65535 ? Uint32Array : Uint16Array)(Q + count);
    for (let i = 0; i < count; i++) ix[Q + i] = n2 + i;
    this.idx = new THREE.BufferAttribute(ix, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setIndex(this.idx);
    for (const g of kits) g.dispose();
    // solo se sube la parte de la cinta
    this.parts = [[this.vp, { start: 0, count: n2 * 3 }], [this.vi, { start: 0, count: n2 * 3 }], [this.idx, { start: 0, count: Q }]];

    this.mat.dispose();
    this.mat = this.obj.material = fxMaterial({
      defines: sparkle ? { RICH: 1 } : {},
      uniforms: { ...this.mat.uniforms, uSlot: { value: this.slotU }, uTurn: { value: this.turnU } },
      vertexShader: VERT(S), fragmentShader: FRAG(def),
      transparent: true, depthWrite: true, premultipliedAlpha: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
  }

  cut() {
    super.cut();
    this.has = false;
  }

  /** Pieza nueva a un lado de (x, z), con la bola yendo hacia (dx, dz). */
  #sprout(x, z, dx, dz, cup) {
    const def = this.def, side = (this.side = -this.side), k = this.born++;
    const h1 = Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1, h2 = Math.abs(Math.sin(k * 78.233) * 12543.123) % 1;
    const ox = -dz * side, oz = dx * side, px = x + ox * def.offset, pz = z + oz * def.offset;
    const y = this.groundAt(px, pz);
    if (Math.abs(y - this.groundAt(x, z)) > 0.14) return; // al borde de un escalón, nada
    if (cup && Math.hypot(px - cup[0], pz - cup[1]) < CUP_R + def.radius + 0.02) return;
    const i = this.next, o = i * 4, E = 0.07;
    this.next = (i + 1) % this.slots;
    let sx = (this.groundAt(px + E, pz) - this.groundAt(px - E, pz)) / (2 * E), sz = (this.groundAt(px, pz + E) - this.groundAt(px, pz - E)) / (2 * E);
    if (Math.abs(sx) > 0.9) sx = 0;
    if (Math.abs(sz) > 0.9) sz = 0;
    this.slotU[o] = px; this.slotU[o + 1] = y; this.slotU[o + 2] = pz; this.slotU[o + 3] = 0;
    // +x de la pieza: hacia fuera del rastro
    this.turnU[o] = Math.atan2(-oz, ox) + (h1 - 0.5) * 2 * def.sway; this.turnU[o + 1] = 0.80 + 0.20 * h2; this.turnU[o + 2] = sx; this.turnU[o + 3] = sz;
    this.age[i] = 0;
    this.end[i] = this.lifetime - SINK - 0.45 * h1;
    this.nth[i] = k;
  }

  update(t, dt, pos, moving, grounded, cup, still) {
    super.update(t, dt, pos, moving, grounded, cup, still);
    const x = pos.x, z = pos.z, S = this.slots;
    if (moving && grounded) {
      const dx = x - this.px, dz = z - this.pz, l = Math.sqrt(dx * dx + dz * dz);
      if (this.has && l > 1e-4 && l * l < JUMP2) {
        let at = this.gap - this.run;
        for (; at <= l; at += this.gap) this.#sprout(this.px + (dx * at) / l, this.pz + (dz * at) / l, dx / l, dz / l, cup);
        this.run = l - (at - this.gap);
      } else if (!this.has || l > 1e-4) this.run = this.gap * 0.5;
      this.px = x; this.pz = z;
      this.has = true;
    } else this.has = false;
    let alive = 0;
    for (let i = 0; i < S; i++) {
      if (this.nth[i] < 0) continue;
      const a = (this.age[i] += dt), o = i * 4 + 3;
      if (!moving) this.end[i] = Math.min(this.end[i], a + 0.12 + 0.25 * ((i * 0.618) % 1)); // la bola se para: se hunden
      const late = smooth((this.born - this.nth[i] - (S - 5)) / 4); // le van a quitar el hueco
      const out = Math.max(smooth((a - this.end[i]) / SINK), late);
      if (out >= 1) { this.nth[i] = -1; this.slotU[o] = 0; continue; }
      this.slotU[o] = Math.max(0.002, (still ? 1 : pop(a / GROW)) * (1 - out));
      alive++;
    }
    const strip = this.count >= 2, q = strip ? this.geo.drawRange.count : 0;
    this.obj.visible = strip || alive > 0;
    if (!this.obj.visible) return;
    // cada tramo acaba deshilachado, no en un corte recto
    const vi = this.vi.array;
    for (let i = this.count - 1, j = 0; i >= 0; i--, j++) {
      if (this.G[i]) j = 0;
      if (j < 4) vi[i * 6 + 2] = vi[i * 6 + 5] = Math.max(vi[i * 6 + 2], 1 - 0.09 * j);
    }
    this.idx.array.fill(0, q, this.stripIndex); // triángulos vacíos entre la cinta y las piezas
    this.idx.needsUpdate = true;
    for (let i = 0; i < 3; i++) { const p = this.parts[i]; if (!p[0].updateRanges.length) p[0].updateRanges.push(p[1]); }
    this.geo.setDrawRange(0, alive ? this.idx.count : this.stripIndex);
  }

  clear() {
    super.clear();
    this.has = false;
    this.nth.fill(-1);
    this.slotU.fill(0);
  }
}
