import * as THREE from 'three';
import { BALL_R, CUP_R } from '../../physics.js';

// Trozos sólidos (monedas, gotas de oro, esquirlas) con física de dibujo: gravedad, rebote en el terreno y en el muro
// golpeado, giro que se frena y caída al hoyo. Una malla instanciada por tipo. No toca la simulación. `update` no crea objetos.

const G = 7.5;

function coinGeometry() {
  // perfil con reborde, como una moneda acuñada
  const p = [[0, 0.055], [0.66, 0.055], [0.74, 0.11], [0.95, 0.11], [1, 0.07], [1, -0.07], [0.95, -0.11], [0.74, -0.11], [0.66, -0.055], [0, -0.055]];
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 22);
}
const GEO = {
  coin: coinGeometry,
  drop: () => new THREE.SphereGeometry(1, 12, 9),
  crystal: () => new THREE.OctahedronGeometry(1, 0).scale(0.42, 1, 0.3),
};
const MAT = {
  coin: () => new THREE.MeshStandardMaterial({ color: '#ffc43a', metalness: 0.92, roughness: 0.24, emissive: '#6b3d00', emissiveIntensity: 0.55 }),
  drop: () => new THREE.MeshStandardMaterial({ color: '#ffbf30', metalness: 0.95, roughness: 0.1, emissive: '#7a4600', emissiveIntensity: 0.55 }),
  crystal: () => new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.25, roughness: 0.08, emissive: '#3f8f9a', emissiveIntensity: 0.18, flatShading: true, transparent: true, opacity: 0.9 }),
};
const PRISM = ['#8fe9ff', '#c79bff', '#ff9fd8', '#d8f4ff', '#8ff5cf'].map((c) => new THREE.Color(c));

export class Solids {
  constructor(scene, { kind, max, groundAt }) {
    this.kind = kind;
    this.max = max;
    this.groundAt = groundAt;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.q = new Float32Array(max * 4);
    this.w = new Float32Array(max * 3); // giro (rad/s)
    this.size = new Float32Array(max);
    this.t = new Float32Array(max);
    this.life = new Float32Array(max);
    this.hole = new Uint8Array(max);
    this.wall = null; // { x, z, nx, nz, top }
    this.wallBox = { x: 0, z: 0, nx: 0, nz: 1, top: 0 };
    this.geo = GEO[kind]();
    this.mat = MAT[kind]();
    this.obj = new THREE.InstancedMesh(this.geo, this.mat, max);
    this.obj.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (kind === 'crystal') for (let i = 0; i < max; i++) this.obj.setColorAt(i, PRISM[i % PRISM.length]);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.count = max;
    this.m = new THREE.Matrix4();
    this.tp = new THREE.Vector3();
    this.tq = new THREE.Quaternion();
    this.dq = new THREE.Quaternion();
    this.ts = new THREE.Vector3();
    this.ax = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    scene.add(this.obj);
  }

  /** Muro contra el que rebotan los trozos: cara en (x, z) con normal (nx, nz) y canto a la altura `top`. */
  setWall(x, z, nx, nz, top) {
    this.wall = Object.assign(this.wallBox, { x, z, nx, nz, top });
  }

  spawn(x, y, z, vx, vy, vz, size, lifeSec, rnd) {
    if (this.n >= this.max) return;
    const i = this.n++, i3 = i * 3;
    this.p[i3] = x; this.p[i3 + 1] = y; this.p[i3 + 2] = z;
    this.v[i3] = vx; this.v[i3 + 1] = vy; this.v[i3 + 2] = vz;
    for (let k = 0; k < 3; k++) this.w[i3 + k] = (rnd() - 0.5) * 26;
    this.tq.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().toArray(this.q, i * 4);
    this.size[i] = size;
    this.t[i] = 0;
    this.life[i] = lifeSec;
    this.hole[i] = 0;
    this.obj.visible = true;
  }

  #copy(a, b) {
    for (let k = 0; k < 3; k++) { this.p[b * 3 + k] = this.p[a * 3 + k]; this.v[b * 3 + k] = this.v[a * 3 + k]; this.w[b * 3 + k] = this.w[a * 3 + k]; }
    for (let k = 0; k < 4; k++) this.q[b * 4 + k] = this.q[a * 4 + k];
    this.size[b] = this.size[a]; this.t[b] = this.t[a]; this.life[b] = this.life[a]; this.hole[b] = this.hole[a];
  }

  update(dt, cup) {
    if (!this.obj.visible) return;
    const { p, v, w } = this, wl = this.wall;
    const drop = this.kind === 'drop', coin = this.kind === 'coin';
    for (let i = 0; i < this.n; ) {
      this.t[i] += dt;
      if (this.t[i] >= this.life[i]) { this.#copy(--this.n, i); continue; }
      const o = i * 3, s = this.size[i], rest = coin ? s * 0.12 : drop ? s * 0.4 : s * 0.3;
      v[o + 1] -= G * dt;
      const px = p[o], pz = p[o + 2];
      p[o] += v[o] * dt; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt;
      // cara del muro, solo por debajo de su canto y viniendo desde fuera
      if (wl && p[o + 1] < wl.top) {
        const d = (p[o] - wl.x) * wl.nx + (p[o + 2] - wl.z) * wl.nz, d0 = (px - wl.x) * wl.nx + (pz - wl.z) * wl.nz;
        if (d < s * 0.5 && d0 >= s * 0.5 - 0.02) {
          const vn = v[o] * wl.nx + v[o + 2] * wl.nz;
          if (vn < 0) { v[o] -= 1.4 * vn * wl.nx; v[o + 2] -= 1.4 * vn * wl.nz; }
          p[o] += (s * 0.5 - d) * wl.nx; p[o + 2] += (s * 0.5 - d) * wl.nz;
        }
      }
      // sobre el hoyo no hay suelo
      if (cup && !this.hole[i] && p[o + 1] < this.groundAt(p[o], p[o + 2]) + rest && (p[o] - cup[0]) ** 2 + (p[o + 2] - cup[1]) ** 2 < (CUP_R * 0.92) ** 2) this.hole[i] = 1;
      let onFloor = false;
      if (!this.hole[i] && v[o + 1] < 0) {
        const gy = this.groundAt(p[o], p[o + 2]) + rest;
        if (p[o + 1] <= gy) {
          p[o + 1] = gy;
          onFloor = true;
          const bounce = drop ? 0 : coin ? 0.42 : 0.3;
          v[o + 1] = -v[o + 1] * bounce > 0.35 ? -v[o + 1] * bounce : 0;
          const f = drop ? 0.1 : 0.72;
          v[o] *= f; v[o + 2] *= f;
          w[o] *= 0.6; w[o + 1] *= 0.8; w[o + 2] *= 0.6;
        }
      } else if (this.hole[i] && p[o + 1] < this.groundAt(cup ? cup[0] : p[o], cup ? cup[1] : p[o + 2]) - BALL_R * 2) this.t[i] = this.life[i];
      // giro
      this.tq.fromArray(this.q, i * 4);
      const wx = w[o], wy = w[o + 1], wz = w[o + 2], wl2 = Math.sqrt(wx * wx + wy * wy + wz * wz);
      const sp = Math.sqrt(v[o] * v[o] + v[o + 1] * v[o + 1] + v[o + 2] * v[o + 2]);
      if (drop) {
        // la gota se alarga en el sentido en el que vuela y se aplasta al caer
        if (sp > 0.3) this.tq.setFromUnitVectors(this.up, this.ax.set(v[o] / sp, v[o + 1] / sp, v[o + 2] / sp));
        else this.tq.identity();
      } else {
        if (wl2 > 0.01) this.tq.premultiply(this.dq.setFromAxisAngle(this.ax.set(wx / wl2, wy / wl2, wz / wl2), wl2 * dt));
        if (onFloor && v[o + 1] === 0) {
          // queda tumbada sobre su cara
          this.ax.set(0, 1, 0).applyQuaternion(this.tq);
          if (coin) { if (this.ax.y < 0) this.ax.negate(); this.dq.setFromUnitVectors(this.ax, this.up); this.dq.slerp(IDENTITY, Math.exp(-dt * 16)); this.tq.premultiply(this.dq); }
          w[o] *= 0.7; w[o + 2] *= 0.7;
        }
      }
      this.tq.normalize().toArray(this.q, i * 4);
      const left = this.life[i] - this.t[i], k = Math.min(1, left / 0.22, this.t[i] / 0.05 + 0.3);
      if (drop) { const st = onFloor ? 0.35 : 1 + Math.min(1.6, sp * 0.32); this.ts.set(s * k * (onFloor ? 1.5 : 1 / Math.sqrt(st)), s * k * st, s * k * (onFloor ? 1.5 : 1 / Math.sqrt(st))); } else this.ts.setScalar(s * k);
      this.obj.setMatrixAt(i, this.m.compose(this.tp.set(p[o], p[o + 1], p[o + 2]), this.tq, this.ts));
      i++;
    }
    this.obj.count = this.n;
    this.obj.visible = this.n > 0;
    this.obj.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.n = 0;
    this.wall = null;
    this.obj.visible = false;
  }

  dispose() {
    this.obj.removeFromParent();
    this.obj.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
const IDENTITY = new THREE.Quaternion();
