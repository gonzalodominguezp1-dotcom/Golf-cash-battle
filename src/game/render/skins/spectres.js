import * as THREE from 'three';
import { BALL_R } from '../../physics.js';
import { FX_GLSL } from './mythicGlsl.js';

// Seres de luz: copias fantasma y almas (Ánima) y medusas (Marea). Cada clase es una malla instanciada, una llamada de
// dibujo. `update` no crea objetos.

const PI2 = 6.283185307179586;

class Swarm {
  constructor(scene, max, geo, vertexShader, fragmentShader) {
    this.max = max;
    this.geo = geo;
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aInfo', this.info);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } }, vertexShader, fragmentShader: `${FX_GLSL}${fragmentShader}`,
      transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
    });
    this.obj = new THREE.InstancedMesh(geo, this.mat, max);
    this.obj.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.renderOrder = 3;
    this.m = new THREE.Matrix4();
    this.tp = new THREE.Vector3();
    this.tq = new THREE.Quaternion();
    this.ts = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.ax = new THREE.Vector3();
    for (let i = 0; i < max; i++) this.hide(i);
    scene.add(this.obj);
  }

  hide(i) {
    this.obj.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    this.info.setW(i, 0);
    this.obj.instanceMatrix.needsUpdate = this.info.needsUpdate = true;
  }

  /** Coloca la instancia i; el eje Y local mira a (dx, dy, dz). `a`: opacidad. */
  place(i, x, y, z, s, a, dx = 0, dy = 1, dz = 0) {
    this.tq.setFromUnitVectors(this.up, this.ax.set(dx, dy, dz).normalize());
    this.obj.setMatrixAt(i, this.m.compose(this.tp.set(x, y, z), this.tq, this.ts.setScalar(s)));
    this.info.setW(i, a);
    this.obj.instanceMatrix.needsUpdate = this.info.needsUpdate = true;
  }

  dispose() {
    this.obj.removeFromParent();
    this.obj.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------- copias fantasma
export const GHOST_TRAIL = 3; // las que siguen a la bola; las demás son sueltas (golpe, pared)
const GHOSTS = 6, STRANDS = 5;

/** Esfera de ópalo (aPart 0) más cinco hilos de seda (aPart 1) que cuelgan por detrás, en -Y. */
function ghostGeometry() {
  const ball = new THREE.SphereGeometry(BALL_R, 28, 20), S = 18;
  const pos = [...ball.attributes.position.array], nor = [...ball.attributes.normal.array], idx = [...ball.index.array], part = new Array(pos.length / 3).fill(0);
  ball.dispose();
  for (let k = 0; k < STRANDS; k++) {
    const o = part.length;
    for (let j = 0; j <= S; j++) for (let e = 0; e < 2; e++) { pos.push((k + 0.5) / STRANDS, j / S, e * 2 - 1); nor.push(0, 1, 0); part.push(1); }
    for (let j = 0; j < S; j++) { const a = o + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  geo.setIndex(idx);
  return geo;
}

export class GhostBalls extends Swarm {
  constructor(scene) {
    super(scene, GHOSTS, ghostGeometry(), `
attribute float aPart;
attribute vec4 aInfo; // tono, tipo (0 bola, 1 fantasma que cruza el muro, 2 fantasma que sube), largo de los hilos, opacidad
uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec4 vI; varying float vPart; varying float vHem;
void main() {
  const float R = ${BALL_R.toFixed(3)};
  vI = aInfo; vPart = aPart; vHem = 0.0;
  vec3 p = position, n = normal;
  if (aPart < 0.5) {
    vO = position / R;
    if (aInfo.y > 0.5) {
      // sábana: cabeza redonda, falda que se abre y bajo ondulado
      vec3 o = vO;
      float az = atan(o.x + 1e-5, o.z), t = max(0.0, (acos(clamp(o.y, -1.0, 1.0)) - 1.5708) / 1.22), h = min(t, 1.0);
      float fold = sin(az * 6.0 + uTime * 2.5 + aInfo.x * 9.0);
      float r = t > 0.0 ? 0.92 + 0.14 * h + 0.09 * fold * h : length(o.xz) * 0.92;
      o = vec3(sin(az) * r, t > 0.0 ? -1.30 * h + 0.24 * fold * h * h : o.y * 1.08, cos(az) * r);
      o.x += sin(uTime * 3.2 + o.y * 1.8 + aInfo.x * 7.0) * 0.13 * h; // ondea al flotar
      vO = o; vHem = t;
      n = t > 0.0 ? normalize(vec3(sin(az), 0.12, cos(az)) + vec3(cos(az), 0.0, -sin(az)) * cos(az * 6.0 + uTime * 2.5 + aInfo.x * 9.0) * 0.75 * h) : normal;
      // la cara mira siempre a la cámara
      vec2 d = normalize(cameraPosition.xz - instanceMatrix[3].xz + vec2(1e-4, 0.0));
      p = vec3(o.x * d.y + o.z * d.x, o.y, o.z * d.y - o.x * d.x) * R * 1.12;
      n = vec3(n.x * d.y + n.z * d.x, n.y, n.z * d.y - n.x * d.x);
    }
  } else {
    float a = position.x * 6.28319 + aInfo.x * 3.0, v = position.y;
    float r = R * (0.98 * pow(1.0 - v, 0.65) + 0.30 * sin(v * 5.0 + a * 2.0 + uTime * 1.5) * v * (1.0 - v) * 2.0 + 0.10);
    vec3 dir = vec3(cos(a + v * 1.3), 0.0, sin(a + v * 1.3));
    p = dir * r + vec3(-dir.z, 0.0, dir.x) * position.z * R * 0.20 * (1.0 - 0.75 * v);
    p.y = -v * aInfo.z;
    n = dir;
    vO = vec3(position.z, v, position.x);
  }
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(modelViewMatrix * instanceMatrix) * n); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  // el que cruza el muro se ve a través de él
  if (aInfo.y > 0.5 && aInfo.y < 1.5) { vec4 q = projectionMatrix * vec4(mv.xy, mv.z + 0.30, 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
}`, `
uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec4 vI; varying float vPart; varying float vHem;
float dotAt(vec2 c, vec2 r) { return 1.0 - smoothstep(0.80, 1.10, length((vO.xy - c) / r)); }
void main() {
  vec3 vi = sc(0.72, 0.56, 1.0), cy = sc(0.42, 0.90, 1.0), pk = sc(0.96, 0.66, 0.92);
  if (vPart > 0.5) {
    // hilo de seda: canto brillante por un lado
    float e = vO.x * 0.5 + 0.5, l = exp(-sq((e - 0.82) / 0.14));
    float al = vI.w * pow(1.0 - vO.y, 1.1) * smoothstep(0.02, 0.12, vI.z) * smoothstep(0.0, 0.10, vO.y);
    if (vI.y > 0.5) al *= vI.y > 1.5 ? 0.7 * smoothstep(1.3, 2.0, vO.y * vI.z / ${BALL_R.toFixed(3)}) : 0.0; // asoman bajo la sábana
    vec3 c = mix(vi, cy, step(0.5, fract(vO.z * 2.5)));
    gl_FragColor = compose(c * 0.7, al * (0.20 * smoothstep(0.0, 0.5, e) + 0.55 * l), c * l * al * 0.6);
    return;
  }
  vec3 N = normalize(vN), V = normalize(vV);
  float f = pow(1.0 - abs(dot(N, V)), 2.2);
  if (vI.y > 0.5) {
    // fantasma clásico: sábana blanca con sombra lavanda y carita
    if (vHem > 1.0 || !gl_FrontFacing) discard;
    float lit = 0.5 + 0.5 * dot(N, normalize(vec3(-0.35, 0.75, 0.55)));
    vec3 cloth = mix(sc(0.72, 0.70, 0.90), sc(0.98, 0.98, 1.0), smoothstep(0.20, 0.75, lit));
    float eyes = max(dotAt(vec2(-0.25, 0.30), vec2(0.095, 0.150)), dotAt(vec2(0.25, 0.30), vec2(0.095, 0.150)));
    float face = max(eyes, dotAt(vec2(0.0, -0.02), vec2(0.075, 0.095))) * step(0.0, vO.z);
    float shine = max(dotAt(vec2(-0.275, 0.36), vec2(0.030, 0.040)), dotAt(vec2(0.225, 0.36), vec2(0.030, 0.040))) * step(0.0, vO.z);
    cloth = mix(mix(cloth, sc(0.13, 0.10, 0.24), face), vec3(1.0), shine);
    float al = vI.w * max(0.96 - 0.16 * smoothstep(0.5, 1.0, vHem), face);
    gl_FragColor = compose(cloth, al, mix(vi, cy, vI.x) * f * 0.22 * al * (1.0 - face));
    return;
  }
  // ópalo: vetas onduladas rosa y cian sobre lavanda
  float w = vn(vec2(vO.x * 2.2 + vO.y * 1.6, vO.z * 2.2 + uTime * 0.35));
  float sw = 0.5 + 0.5 * sin((vO.x * 0.7 + vO.y + w * 1.6) * 6.5);
  vec3 c = mix(vi, pk, sw * 0.55);
  c = mix(c, cy, clamp(vI.x * 0.55 + f * 0.45, 0.0, 1.0));
  float hi = pow(max(0.0, dot(N, normalize(vec3(-0.38, 0.62, 0.68)))), 34.0), soft = pow(max(0.0, dot(N, normalize(vec3(-0.38, 0.62, 0.68)))), 5.0);
  gl_FragColor = compose(c * c * (0.70 + 0.16 * soft), vI.w * clamp(0.20 + 0.16 * sw + 0.56 * f, 0.0, 0.88), (c * c * f * 0.40 + vec3(1.0) * hi * 0.75 + vi * soft * 0.10) * vI.w);
}`);
    this.p = new Float32Array(GHOSTS * 3);
    this.v = new Float32Array(GHOSTS * 3);
    this.t = new Float32Array(GHOSTS).fill(1);
    this.rate = new Float32Array(GHOSTS);
    this.run = new Float32Array(GHOSTS); // camino recorrido: hasta ahí llegan los hilos
    this.at = new THREE.Vector3();
    this.next = GHOST_TRAIL;
    for (let i = 0; i < GHOSTS; i++) this.info.setXYZW(i, (i % 3) * 0.3, 0, 0, 0);
  }

  /** Suelta una copia desde (x, y, z) con velocidad (vx, vy, vz). `kind`: 0 bola, 1 fantasma que cruza el muro, 2 fantasma que sube. */
  release(x, y, z, vx, vy, vz, life, hue, kind = 0) {
    const i = this.next;
    this.next = GHOST_TRAIL + ((i + 1 - GHOST_TRAIL) % (GHOSTS - GHOST_TRAIL));
    const o = i * 3;
    this.p[o] = x; this.p[o + 1] = y; this.p[o + 2] = z;
    this.v[o] = vx; this.v[o + 1] = vy; this.v[o + 2] = vz;
    this.t[i] = this.run[i] = 0;
    this.rate[i] = 1 / life;
    this.info.setX(i, hue);
    this.info.setY(i, kind);
    this.obj.visible = true;
  }

  /** `ribbon`: la estela, de la que cuelgan las copias; `on` 0..1 su opacidad. */
  update(t, dt, ribbon, on) {
    let any = false;
    for (let i = 0; i < GHOST_TRAIL; i++) {
      const a = on * (0.88 - i * 0.24);
      // como en la lámina: la primera casi toca la bola y las demás se pisan
      if (a > 0.01 && ribbon?.at(BALL_R * (2.7 + i * 1.65), this.at)) { this.place(i, this.at.x, this.at.y, this.at.z, 1, a); any = true; } else this.hide(i);
    }
    for (let i = GHOST_TRAIL; i < GHOSTS; i++) {
      if (this.t[i] >= 1) continue;
      this.t[i] = Math.min(1, this.t[i] + dt * this.rate[i]);
      const k = this.t[i], o = i * 3;
      if (k >= 1) { this.hide(i); continue; }
      const dr = Math.exp(-1.9 * dt);
      let sp = 0;
      for (let c = 0; c < 3; c++) { this.v[o + c] *= dr; this.p[o + c] += this.v[o + c] * dt; sp += this.v[o + c] ** 2; }
      this.run[i] += Math.sqrt(sp) * dt;
      this.info.setZ(i, this.run[i] * 1.05);
      const a = Math.min(1, k * 12) * Math.min(1, (1 - k) * (this.info.getY(i) > 0 ? 3 : 1.9)), s = 1 + k * 0.12;
      // los fantasmas van siempre de pie; el doble de la bola se orienta con su marcha
      if (this.info.getY(i) > 0) this.place(i, this.p[o], this.p[o + 1], this.p[o + 2], s, a);
      else this.place(i, this.p[o], this.p[o + 1], this.p[o + 2], s, a, this.v[o], this.v[o + 1] + 1e-3, this.v[o + 2]);
      any = true;
    }
    this.mat.uniforms.uTime.value = t % 200;
    this.obj.visible = any;
  }

  clear() {
    this.t.fill(1);
    for (let i = 0; i < GHOSTS; i++) this.hide(i);
    this.obj.visible = false;
  }
}

// ---------------------------------------------------------------- almas que suben del hoyo
const SOULS = 3, WISPS = 4;
export const SOUL_SECONDS = 1.76;

/** Cuerpo (tubo, aPart 0) y cuatro volutas finas (tiras, aPart 1..4) que lo acompañan desde el hoyo. */
function soulGeometry() {
  const U = 14, V = 44, S = 30, pos = [], part = [], idx = [];
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { pos.push(i / U, j / V, 0); part.push(0); }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  for (let k = 0; k < WISPS; k++) {
    const o = part.length;
    for (let j = 0; j <= S; j++) for (let e = 0; e < 2; e++) { pos.push(0, j / S, e * 2 - 1); part.push(k + 1); }
    for (let j = 0; j < S; j++) { const a = o + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  geo.setIndex(idx);
  return geo;
}
// azimut de cada alma, tono (0 cian, 1 violeta) y tamaño: grande, mediana y pequeña
const SOUL_SET = [[3.3, 0, 1], [0.1, 1, 0.86], [1.9, 0.1, 0.6]];

export class Souls extends Swarm {
  constructor(scene) {
    super(scene, SOULS, soulGeometry(), `
attribute float aPart;
attribute vec4 aInfo; // tono, azimut, avance 0..1, opacidad
uniform float uTime;
varying vec2 vS; varying vec4 vI; varying vec3 vN; varying vec3 vV; varying float vH; varying float vPart;
float sq(float x) { return x * x; }
// S amplia: sale del centro del hoyo, se abre hacia su lado y vuelve
vec3 path(float q) {
  q = max(q, 0.0);
  float a = aInfo.y + 0.9 * sin(q * 2.6), r = 0.27 * sin(min(q, 1.15) * 2.5) + 0.05 * sin(q * 9.0 + aInfo.y);
  return vec3(cos(a) * r, -0.12 + 1.38 * q, sin(a) * r);
}
void main() {
  vI = aInfo; vPart = aPart;
  float s = position.y, a = position.x * 6.28319;      // s: 0 cabeza, 1 punta de la cola
  float q = aInfo.z * 0.95 - s * 0.62;
  vec3 c = path(q), f = normalize(path(q + 0.01) - path(q - 0.01) + vec3(0.0, 1e-4, 0.0));
  vec3 e1 = normalize(cross(f, vec3(0.0, 0.0, 1.0))), e2 = cross(e1, f), n, p;
  if (aPart < 0.5) {
    // cabeza alargada y lisa que se funde con un cuerpo que se afina
    float head = 0.100 * sqrt(max(0.0, 1.0 - sq((s - 0.13) / 0.13)));
    float body = 0.092 * pow(max(0.0, 1.0 - s), 1.5) * smoothstep(0.0, 0.13, s);
    c += (e1 * sin(s * 9.0 - aInfo.z * 11.0) + e2 * cos(s * 7.0 - aInfo.z * 9.0)) * 0.045 * s * s;
    n = e1 * cos(a) + e2 * sin(a);
    p = c + n * max(head, body);
    p.y += 0.0;
  } else {
    // volutas: nacen en el cuello y ondean alrededor de la cola
    float k = aPart - 1.0, b = k * 1.5708 + s * 3.2 + uTime * 0.8;
    float w = 0.05 + 0.10 * sin(s * 3.1416) + 0.04 * sin(s * 12.0 - aInfo.z * 13.0 + k);
    vec3 d = e1 * cos(b) + e2 * sin(b);
    p = c + d * w + cross(f, d) * position.z * 0.016 * sin(min(1.0, s * 6.0) * 1.5708) * (1.0 - s * 0.7);
    n = d;
  }
  vS = vec2(aPart < 0.5 ? position.x : position.z, s); vH = p.y;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(modelViewMatrix * instanceMatrix) * n); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`, `
uniform float uTime;
varying vec2 vS; varying vec4 vI; varying vec3 vN; varying vec3 vV; varying float vH; varying float vPart;
void main() {
  vec3 cy = sc(0.36, 0.95, 0.98), vi = sc(0.74, 0.58, 1.0), c = mix(cy, vi, vI.x), o = mix(vi, cy, vI.x);
  float a = vI.w * smoothstep(-0.08, 0.30, vH), s = vS.y;
  if (vPart > 0.5) {
    float l = 1.0 - abs(vS.x), t = sin(min(1.0, s * 4.0) * 1.5708) * (1.0 - s);
    c = mix(c, o, step(2.5, vPart));
    gl_FragColor = compose(c * 0.75, a * t * l * 0.55, c * a * t * l * 0.45);
    return;
  }
  vec3 N = normalize(vN), V = normalize(vV);
  float f = pow(1.0 - abs(dot(N, V)), 1.5);
  float flow = vn(vec2(vS.x * 8.0 + s * 3.0, s * 6.0 - uTime * 1.2)), head = 1.0 - smoothstep(0.08, 0.36, s);
  float body = mix(pow(1.0 - s, 0.8) * (0.45 + 0.55 * flow), 1.0, head);
  float hi = pow(max(0.0, dot(N, normalize(vec3(-0.35, 0.65, 0.65)))), 14.0) * head;
  c = mix(c, o, 0.30 * (1.0 - head) * flow + 0.22 * f);
  gl_FragColor = compose(mix(c * 0.78, vec3(1.0), 0.06 * head), a * body * (0.42 + 0.42 * f + 0.10 * head), (c * c * (f * 0.42 + 0.10 * head) + vec3(1.0) * hi * 0.30) * body * a);
}`);
    this.t = -1;
  }

  rise(x, y, z) {
    this.t = 0;
    for (let i = 0; i < SOULS; i++) { const [az, tone, s] = SOUL_SET[i]; this.info.setXYZW(i, tone, az, 0, 0); this.place(i, x, y, z, s, 0); }
    this.obj.visible = true;
  }

  update(t, dt) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= SOUL_SECONDS) { this.clear(); return; }
    for (let i = 0; i < SOULS; i++) {
      const k = Math.min(1, Math.max(0, (this.t - i * 0.12) / (SOUL_SECONDS - 0.26)));
      this.info.setZ(i, k * (1.35 - 0.35 * k));
      this.info.setW(i, Math.min(1, k * 8) * Math.min(1, (1 - k) * 3.4));
    }
    this.info.needsUpdate = true;
    this.mat.uniforms.uTime.value = t % 200;
  }

  clear() {
    this.t = -1;
    this.obj.visible = false;
  }
}

// ---------------------------------------------------------------- chorrillos de agua (Marea en reposo)
const JETS = 9, BUBBLES = 8, JET_G = 4.2;

/** Hilos de agua finos que brotan de puntos al azar de la bola, hacen su arco y caen, y burbujas que se sueltan y suben. */
export class WaterJets extends Swarm {
  constructor(scene) {
    const S = 26, pos = [], idx = [];
    for (let j = 0; j <= S; j++) for (let e = 0; e < 2; e++) pos.push(0, j / S, e * 2 - 1);
    for (let j = 0; j < S; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    // cuadrado de la burbuja (x = 1)
    const o = pos.length / 3;
    pos.push(1, -1, -1, 1, 1, -1, 1, -1, 1, 1, 1, 1);
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const vel = new THREE.InstancedBufferAttribute(new Float32Array((JETS + BUBBLES) * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aVel', vel);
    super(scene, JETS + BUBBLES, geo, `
attribute vec4 aInfo; // edad (s), duración del chorro (s; negativa = burbuja), tiempo de vuelo o vida (s), opacidad
attribute vec4 aVel;  // velocidad de salida, grosor
varying vec2 vS; varying float vA; varying float vTau;
void main() {
  bool bubble = aInfo.y < 0.0;
  if (bubble != (position.x > 0.5)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vS = vec2(0.0); vA = 0.0; vTau = 0.0; return; }
  if (bubble) {
    float k = aInfo.x / aInfo.z, t = aInfo.x;
    vec3 p = aVel.xyz * (1.0 - exp(-t * 2.2)) / 2.2 + vec3(sin(t * 7.0 + aVel.w * 900.0) * 0.012, 0.13 * t * t, cos(t * 6.0) * 0.010);
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    float pop = smoothstep(0.92, 1.0, k); // al final revienta
    mv.xy += position.yz * aVel.w * smoothstep(0.0, 0.12, k) * (1.0 + 0.6 * pop) * length(modelMatrix[0].xyz);
    vS = position.yz; vA = 1.0 - pop; vTau = -1.0;
    gl_Position = projectionMatrix * mv;
    return;
  }
  float born = max(0.0, aInfo.x - aInfo.y), lead = min(aInfo.x, aInfo.z), s = position.y;
  float tau = mix(min(born, lead), lead, s);          // tiempo que lleva volando este trozo de agua
  vec3 p = aVel.xyz * tau - vec3(0.0, ${(JET_G / 2).toFixed(2)} * tau * tau, 0.0), t = aVel.xyz - vec3(0.0, ${JET_G.toFixed(2)} * tau, 0.0);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vec3 tv = normalize(mat3(modelViewMatrix) * t), side = normalize(cross(tv, normalize(-mv.xyz)) + vec3(1e-5, 0.0, 0.0));
  // se afina en la punta y al alejarse se parte en cuentas
  float bead = 1.0 + 0.55 * sin(tau * 95.0 - aInfo.x * 30.0) * smoothstep(0.08, 0.35, tau);
  float w = aVel.w * bead * (1.0 - 0.45 * s) * smoothstep(0.0, 0.10, 1.0 - s + 0.02);
  mv.xyz += side * position.z * w * length(modelMatrix[0].xyz);
  vS = vec2(position.z, s); vA = aInfo.w * step(1e-4, lead - born); vTau = tau;
  gl_Position = projectionMatrix * mv;
}`, `
varying vec2 vS; varying float vA; varying float vTau;
void main() {
  if (vTau < 0.0) {
    float r = length(vS), in1 = 1.0 - smoothstep(0.90, 1.0, r), rim = smoothstep(0.62, 0.90, r) * in1;
    float hi = exp(-dot(vS - vec2(-0.36, 0.40), vS - vec2(-0.36, 0.40)) * 26.0), lo = exp(-dot(vS - vec2(0.34, -0.42), vS - vec2(0.34, -0.42)) * 14.0) * 0.5;
    gl_FragColor = compose(sc(0.10, 0.62, 0.74), vA * (in1 * 0.16 + rim * 0.62), (sc(0.55, 1.0, 1.0) * rim * 0.30 + vec3(1.0) * (hi + lo) * in1 * 0.85) * vA);
    return;
  }
  float x = abs(vS.x), core = 1.0 - smoothstep(0.55, 1.0, x), hi = exp(-sq((vS.x + 0.30) / 0.24));
  vec3 c = mix(sc(0.10, 0.66, 0.78), sc(0.80, 1.0, 1.0), 0.35 + 0.65 * hi);
  gl_FragColor = compose(c, vA * core * 0.88, (vec3(0.8, 1.0, 1.0) * hi * 0.45 + sc(0.2, 0.9, 0.9) * 0.10) * vA * core);
}`);
    this.vel = vel;
    this.wait = 0.3;
    this.waitB = 0.1;
    this.next = this.nextB = 0;
    this.n = 0;
  }

  /** `flow` 0..1: cuánta agua mana (0 = no nacen más; los que hay terminan su arco). */
  update(dt, pos, groundY, flow, rnd) {
    this.wait -= dt * flow;
    if (flow > 0 && this.wait <= 0) {
      this.wait = 0.05 + 0.13 * rnd();
      const i = this.next;
      this.next = (i + 1) % JETS;
      // sale por la mitad de arriba, casi perpendicular a la bola
      const a = rnd() * PI2, el = 0.15 + 1.0 * rnd(), ce = Math.cos(el), nx = Math.cos(a) * ce, ny = Math.sin(el), nz = Math.sin(a) * ce;
      const sp = 0.4 + 0.65 * rnd(), vx = nx * sp + (rnd() - 0.5) * 0.5, vy = ny * sp + 0.28, vz = nz * sp + (rnd() - 0.5) * 0.5;
      const h = Math.max(0.01, pos.y + ny * BALL_R * 0.97 - groundY);
      this.info.setXYZW(i, 0, 0.12 + 0.26 * rnd(), (vy + Math.sqrt(vy * vy + 2 * JET_G * h)) / JET_G, 1);
      this.vel.setXYZW(i, vx, vy, vz, 0.0035 + 0.0045 * rnd());
      this.vel.needsUpdate = true;
      this.obj.setMatrixAt(i, this.m.makeTranslation(pos.x + nx * BALL_R * 0.97, pos.y + ny * BALL_R * 0.97, pos.z + nz * BALL_R * 0.97));
      this.obj.instanceMatrix.needsUpdate = true;
      this.obj.visible = true;
    }
    this.waitB -= dt * flow;
    if (flow > 0 && this.waitB <= 0) {
      this.waitB = 0.12 + 0.22 * rnd();
      const i = JETS + this.nextB;
      this.nextB = (this.nextB + 1) % BUBBLES;
      const a = rnd() * PI2, ny = rnd() * 0.95, c = Math.sqrt(1 - ny * ny), nx = Math.cos(a) * c, nz = Math.sin(a) * c, sp = 0.12 + 0.22 * rnd();
      this.info.setXYZW(i, 0, -1, 0.9 + 0.6 * rnd(), 1);
      this.vel.setXYZW(i, nx * sp, ny * sp, nz * sp, 0.009 + 0.015 * rnd() * rnd());
      this.vel.needsUpdate = true;
      this.obj.setMatrixAt(i, this.m.makeTranslation(pos.x + nx * BALL_R, pos.y + ny * BALL_R, pos.z + nz * BALL_R));
      this.obj.instanceMatrix.needsUpdate = true;
      this.obj.visible = true;
    }
    if (!this.obj.visible) return;
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.info.getW(i) <= 0) continue;
      const age = this.info.getX(i) + dt;
      this.info.setX(i, age);
      if (age > Math.max(0, this.info.getY(i)) + this.info.getZ(i)) this.hide(i);
      else n++;
    }
    this.n = n;
    this.info.needsUpdate = true;
    this.obj.visible = n > 0;
  }

  clear() {
    for (let i = 0; i < this.max; i++) this.hide(i);
    this.n = 0;
    this.obj.visible = false;
  }
}

// ---------------------------------------------------------------- medusas de luz
const JELLIES = 4; // 0: la grande del hoyo; el resto nadan en la estela
export const JELLY_SECONDS = 1.72;

function jellyGeometry() {
  // campana (v 0..1 del ápice al borde) y ocho tentáculos (tiras de dos vértices)
  const U = 20, V = 9, T = 8, S = 14, pos = [], part = [], idx = [];
  for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { pos.push(i / U, j / V, 0); part.push(0); }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  for (let k = 0; k < T; k++) {
    const o = part.length;
    for (let j = 0; j <= S; j++) for (let e = 0; e < 2; e++) { pos.push((k + 0.5) / T, j / S, e * 2 - 1); part.push(k % 2 ? 1 : 2); }
    for (let j = 0; j < S; j++) { const a = o + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  geo.setIndex(idx);
  return geo;
}

export class Jellies extends Swarm {
  constructor(scene) {
    super(scene, JELLIES, jellyGeometry(), `
attribute float aPart;
attribute vec4 aInfo; // tono, fase, libre, opacidad
uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec3 vS; varying vec4 vI; varying float vPart;
void main() {
  vI = aInfo; vPart = aPart; vS = position;
  float ph = uTime * 6.0 + aInfo.y, beat = 0.5 + 0.5 * sin(ph);
  float a = position.x * 6.28319, v = position.y;
  vec3 p, n;
  if (aPart < 0.5) {
    float th = v * 1.72, sq2 = 1.0 - 0.20 * beat * v;       // la campana se cierra al latir
    float ruf = 1.0 + 0.05 * sin(a * 8.0) * smoothstep(0.7, 1.0, v);
    p = vec3(cos(a) * sin(th) * sq2 * ruf, cos(th) * (0.82 + 0.14 * beat), sin(a) * sin(th) * sq2 * ruf);
    n = normalize(vec3(cos(a) * sin(th), cos(th) + 0.1, sin(a) * sin(th)));
  } else {
    float L = aPart < 1.5 ? 2.5 : 1.7, r0 = aPart < 1.5 ? 0.74 : 0.34;
    float wob = sin(v * 6.5 - ph * 0.8 + a * 2.0) * 0.20 * v;
    float r = r0 * (1.0 - 0.18 * beat) + 0.12 * v;
    float wide = (aPart < 1.5 ? 0.035 : 0.13 * (1.0 + 0.4 * sin(v * 18.0 + ph))) * (1.0 - v * 0.85);
    vec3 side = vec3(-sin(a), 0.0, cos(a));
    p = vec3(cos(a), 0.0, sin(a)) * (r + wob) + side * (position.z * wide + wob * 0.6);
    p.y = -0.10 - v * L * (0.92 + 0.10 * beat);
    n = vec3(cos(a), 0.0, sin(a));
  }
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(modelViewMatrix * instanceMatrix) * n); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`, `
uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec3 vS; varying vec4 vI; varying float vPart;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
  vec3 cy = sc(0.28, 0.95, 0.92), vi = sc(0.72, 0.56, 1.0), c, g; float a;
  if (vPart < 0.5) {
    float rib = pow(0.5 + 0.5 * cos(vS.x * 6.28319 * 8.0), 6.0) * smoothstep(0.2, 1.0, vS.y);
    c = mix(mix(cy, vi, vI.x), vec3(1.0), rib * 0.35);
    a = 0.34 + 0.45 * f + 0.25 * rib + 0.25 * smoothstep(0.90, 1.0, vS.y);
    g = c * (0.16 + f * 0.45 + rib * 0.22);
  } else {
    c = vPart < 1.5 ? cy : mix(vi, cy, 0.35);
    a = (1.0 - vS.y) * (vPart < 1.5 ? 0.85 : 0.55);
    g = c * a * 0.45;
  }
  gl_FragColor = compose(c * 0.72, clamp(a, 0.0, 0.9) * vI.w, g * vI.w);
}`);
    this.t = -1;
    this.home = new THREE.Vector3();
    this.at = new THREE.Vector3();
    this.at2 = new THREE.Vector3();
    for (let i = 0; i < JELLIES; i++) this.info.setXYZW(i, i % 2 ? 0.75 : 0.25, i * 1.9, 0, 0);
  }

  rise(x, y, z) {
    this.t = 0;
    this.home.set(x, y, z);
    this.obj.visible = true;
  }

  /** `count`: cuántas nadan en la estela; `on` 0..1 su opacidad. */
  update(t, dt, ribbon, on, count) {
    let any = false;
    if (this.t >= 0) {
      this.t += dt;
      const k = this.t / JELLY_SECONDS;
      if (k >= 1) { this.t = -1; this.hide(0); } else {
        // sube a tirones, un empujón por latido
        const q = Math.max(0, k - 0.08) / 0.92, y = 1.15 * q + 0.05 * Math.sin(this.t * 6 - 1.2);
        this.place(0, this.home.x + 0.05 * Math.sin(this.t * 2.2), this.home.y - 0.05 + y, this.home.z, 0.06 + 0.13 * Math.min(1, q * 3.5), Math.min(1, q * 8) * Math.min(1, (1 - k) * 4), 0.08 * Math.sin(this.t * 3), 1, 0);
        any = true;
      }
    }
    for (let i = 1; i < JELLIES; i++) {
      const d = 0.42 + i * 0.46;
      if (on > 0.01 && i <= count && ribbon?.at(d, this.at) && ribbon.at(d - 0.12, this.at2)) {
        const s = i % 2 ? 1 : -1, dx = this.at2.x - this.at.x, dy = this.at2.y - this.at.y, dz = this.at2.z - this.at.z, l = Math.hypot(dx, dy, dz) || 1;
        const off = 0.10 * s + 0.03 * Math.sin(t * 2.5 + i);
        this.place(i, this.at.x - (dz / l) * off, this.at.y + 0.06 + 0.05 * Math.sin(t * 3 + i * 2), this.at.z + (dx / l) * off, 0.115 - i * 0.012, on * (1 - i * 0.12), dx / l, dy / l + 0.12, dz / l);
        any = true;
      } else this.hide(i);
    }
    this.mat.uniforms.uTime.value = t % 200;
    this.obj.visible = any;
  }

  clear() {
    this.t = -1;
    for (let i = 0; i < JELLIES; i++) this.hide(i);
    this.obj.visible = false;
  }
}
