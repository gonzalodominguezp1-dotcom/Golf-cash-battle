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
const GHOSTS = 6;

export class GhostBalls extends Swarm {
  constructor(scene) {
    super(scene, GHOSTS, new THREE.SphereGeometry(BALL_R, 28, 20), `
attribute vec4 aInfo; // tono, estiramiento, libre, opacidad
varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec4 vI;
void main() {
  vI = aInfo; vO = position / ${BALL_R.toFixed(3)};
  vec3 p = position;
  float tail = max(0.0, -vO.y);
  p.y -= tail * tail * aInfo.y * ${BALL_R.toFixed(3)};      // se deshace hacia atrás en un velo
  p.xz *= 1.0 - 0.45 * tail * min(1.0, aInfo.y);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(modelViewMatrix * instanceMatrix) * normal); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`, `
uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec3 vO; varying vec4 vI;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.7);
  float w = vn(vec2(vO.x * 2.4 + vO.y * 3.0, vO.z * 2.4 + uTime * 0.7)), sw = 0.5 + 0.5 * sin((vO.x + w) * 7.0 + vO.y * 4.0);
  vec3 c = mix(sc(0.66, 0.54, 1.0), sc(0.36, 0.90, 1.0), clamp(vI.x + (sw - 0.5) * 0.5, 0.0, 1.0));
  float tail = 1.0 - smoothstep(0.0, 0.9, -vO.y) * clamp(vI.y * 1.8, 0.0, 1.0);
  float hi = pow(max(0.0, dot(normalize(vN), normalize(vec3(-0.35, 0.6, 0.72)))), 26.0);
  float a = vI.w * tail;
  gl_FragColor = compose(c * 0.72, a * (0.12 + 0.72 * f + 0.10 * sw), (c * f * 0.55 + vec3(1.0) * hi * 0.55) * a);
}`);
    this.p = new Float32Array(GHOSTS * 3);
    this.v = new Float32Array(GHOSTS * 3);
    this.t = new Float32Array(GHOSTS).fill(1);
    this.rate = new Float32Array(GHOSTS);
    this.at = new THREE.Vector3();
    this.next = GHOST_TRAIL;
    for (let i = 0; i < GHOSTS; i++) this.info.setXYZW(i, (i % 3) * 0.3, 0, 0, 0);
  }

  /** Fantasma suelto que sale de (x, y, z) con velocidad (vx, vy, vz) y se deshace. */
  release(x, y, z, vx, vy, vz, life, hue) {
    const i = this.next;
    this.next = GHOST_TRAIL + ((i + 1 - GHOST_TRAIL) % (GHOSTS - GHOST_TRAIL));
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.t[i] = 0;
    this.rate[i] = 1 / life;
    this.info.setX(i, hue);
    this.obj.visible = true;
  }

  /** `ribbon`: la estela, de la que cuelgan las copias; `on` 0..1 su opacidad. */
  update(t, dt, ribbon, on) {
    let any = false;
    for (let i = 0; i < GHOST_TRAIL; i++) {
      const a = on * (0.75 - i * 0.2);
      if (a > 0.01 && ribbon?.at((i + 1) * BALL_R * 2.9, this.at)) { this.place(i, this.at.x, this.at.y, this.at.z, 1 - i * 0.04, a); any = true; } else this.hide(i);
    }
    for (let i = GHOST_TRAIL; i < GHOSTS; i++) {
      if (this.t[i] >= 1) continue;
      this.t[i] = Math.min(1, this.t[i] + dt * this.rate[i]);
      const k = this.t[i], o = i * 3;
      if (k >= 1) { this.hide(i); continue; }
      const dr = Math.exp(-1.6 * dt);
      for (let c = 0; c < 3; c++) { this.v[o + c] *= dr; this.p[o + c] += this.v[o + c] * dt; }
      const sp = Math.hypot(this.v[o], this.v[o + 1], this.v[o + 2]);
      this.info.setY(i, Math.min(1.1, sp * 0.55) + k * 0.35);
      this.place(i, this.p[o], this.p[o + 1], this.p[o + 2], 1 + k * 0.25, (1 - k) * (1 - k * 0.4) * 0.95, this.v[o], this.v[o + 1] + 1e-3, this.v[o + 2]);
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
const SOULS = 3;
export const SOUL_SECONDS = 1.72;

export class Souls extends Swarm {
  constructor(scene) {
    super(scene, SOULS, new THREE.PlaneGeometry(1, 1, 12, 36), `
attribute vec4 aInfo; // tono, fase, avance 0..1, opacidad
varying vec2 vS; varying vec4 vI; varying vec3 vN; varying vec3 vV; varying float vH;
float sq(float x) { return x * x; }
vec3 path(float q) {
  q = max(q, 0.0);
  float a = aInfo.y + q * 5.4;
  float r = 0.07 + 0.17 * sin(min(q, 1.0) * 2.6);
  return vec3(cos(a) * r, -0.10 + 1.25 * q * (1.25 - 0.25 * q), sin(a) * r);
}
void main() {
  vI = aInfo;
  float s = 1.0 - uv.y, a = uv.x * 6.28319;               // s: 0 cabeza, 1 punta de la cola
  float q = aInfo.z * 1.05 - s * 0.40;
  vec3 c = path(q), f = normalize(path(q + 0.01) - path(q - 0.01) + vec3(0.0, 1e-4, 0.0));
  vec3 e1 = normalize(cross(f, vec3(0.0, 0.0, 1.0))), e2 = cross(e1, f);
  // cabeza redonda y cola que se afina y serpentea
  float R = max(0.098 * sqrt(max(0.0, 1.0 - sq((s - 0.10) / 0.10))), 0.056 * pow(1.0 - s, 0.9) * smoothstep(0.0, 0.10, s));
  c += (e1 * sin(s * 13.0 - aInfo.z * 20.0) + e2 * cos(s * 11.0 - aInfo.z * 17.0)) * 0.035 * s;
  vec3 n = e1 * cos(a) + e2 * sin(a);
  vec3 p = c + n * R;
  vS = vec2(uv.x, s); vH = p.y;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  vN = normalize(mat3(modelViewMatrix * instanceMatrix) * n); vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`, `
uniform float uTime;
varying vec2 vS; varying vec4 vI; varying vec3 vN; varying vec3 vV; varying float vH;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.4);
  vec3 c = mix(sc(0.32, 0.93, 0.98), sc(0.68, 0.50, 1.0), vI.x);
  float st = vn(vec2(vS.x * 9.0, vS.y * 7.0 - uTime * 1.6));
  float tail = pow(1.0 - vS.y, 0.7) * (0.6 + 0.4 * st);
  float head = 1.0 - smoothstep(0.0, 0.24, vS.y);
  float a = vI.w * smoothstep(-0.09, 0.02, vH);
  gl_FragColor = compose(c * 0.75, a * tail * (0.34 + 0.4 * f), (c * (f * 0.55 + head * 0.35) + vec3(1.0) * head * f * 0.25) * tail * a);
}`);
    this.t = -1;
  }

  rise(x, y, z) {
    this.t = 0;
    for (let i = 0; i < SOULS; i++) { this.info.setXYZW(i, i === 1 ? 1 : 0, (i / SOULS) * PI2, 0, 0); this.place(i, x, y, z, 1, 0); }
    this.obj.visible = true;
  }

  update(t, dt) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= SOUL_SECONDS) { this.clear(); return; }
    for (let i = 0; i < SOULS; i++) {
      const k = Math.min(1, Math.max(0, (this.t - i * 0.14) / (SOUL_SECONDS - 0.3)));
      this.info.setZ(i, k * (1.2 - 0.2 * k));
      this.info.setW(i, Math.min(1, k * 7) * Math.min(1, (1 - k) * 3.2));
    }
    this.info.needsUpdate = true;
    this.mat.uniforms.uTime.value = t % 200;
  }

  clear() {
    this.t = -1;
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
