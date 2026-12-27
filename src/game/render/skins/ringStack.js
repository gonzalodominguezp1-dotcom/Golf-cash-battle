import * as THREE from 'three';

// Aros de platino con gemas (Platino, embocada): bajan girando sobre la columna de luz, se enderezan como una peonza que
// se asienta, encajan uno sobre otro en el hoyo y se hunden con él. Una malla instanciada.

const N = 4;
export const RINGS_SECONDS = 1.72;
const GEMS = ['#e0326e', '#7a3be0', '#19b8a6', '#c9d43a', '#f0862e', '#e0326e', '#7a3be0', '#19b8a6'];

/** Banda plana con cantos y ocho gemas engastadas, todo en una geometría con color por vértice. */
function ringGeometry() {
  const parts = [];
  const add = (g, color) => {
    const f = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = f.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    parts.push({ p: f.attributes.position.array, n: f.attributes.normal.array, c: col });
    if (f !== g) f.dispose();
    g.dispose();
  };
  const prof = [[0.90, -0.15], [1.0, -0.15], [1.035, -0.11], [1.0, -0.08], [0.99, 0.08], [1.035, 0.11], [1.0, 0.15], [0.90, 0.15], [0.90, -0.15]];
  add(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 48), '#e6edf2');
  GEMS.forEach((g, i) => {
    const a = (i / GEMS.length) * Math.PI * 2;
    const at = (geo) => geo.rotateZ(-Math.PI / 2).rotateY(-a).translate(Math.cos(a) * 1.0, 0, Math.sin(a) * 1.0);
    add(at(new THREE.CylinderGeometry(0.115, 0.13, 0.07, 14)), '#c4ced6');
    add(at(new THREE.CylinderGeometry(0.05, 0.092, 0.05, 8).translate(0, 0.055, 0)), g);
  });
  const geo = new THREE.BufferGeometry();
  for (const [name, k] of [['position', 'p'], ['normal', 'n'], ['color', 'c']]) {
    const all = new Float32Array(parts.reduce((s, x) => s + x[k].length, 0));
    let o = 0;
    for (const x of parts) { all.set(x[k], o); o += x[k].length; }
    geo.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  return geo;
}

export class RingStack {
  constructor(scene) {
    this.t = -1;
    this.geo = ringGeometry();
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.2, emissive: '#9fdcd6', emissiveIntensity: 0.1, side: THREE.DoubleSide });
    this.obj = new THREE.InstancedMesh(this.geo, this.mat, N);
    this.obj.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.home = new THREE.Vector3();
    this.m = new THREE.Matrix4();
    this.tp = new THREE.Vector3();
    this.tq = new THREE.Quaternion();
    this.te = new THREE.Euler(0, 0, 0, 'YXZ');
    this.ts = new THREE.Vector3();
    scene.add(this.obj);
  }

  start(x, y, z) {
    this.home.set(x, y, z);
    this.t = 0;
    this.obj.visible = true;
    this.#pose(false);
  }

  #pose(still) {
    const t = this.t;
    for (let i = 0; i < N; i++) {
      const s = 0.31 - i * 0.012, seat = 0.05 + i * s * 0.31;
      const q = still ? 1 : Math.min(1, Math.max(0, (t - i * 0.11) / 0.62));
      // caída con gravedad y dos rebotes pequeños al encajar
      const fall = q < 0.72 ? 1 - (q / 0.72) ** 2 : 0.07 * Math.abs(Math.sin(((q - 0.72) / 0.28) * Math.PI * 2)) * (1 - q) * 3.5;
      const settle = Math.exp(-Math.max(0, t - i * 0.11) * 4.2);
      const tilt = still || q >= 1 ? 0 : 0.75 * settle * (i % 2 ? -1 : 1);
      const out = Math.max(0, t - 1.32) / (RINGS_SECONDS - 1.32); // se hunden todos juntos
      const spin = still ? i : i * 1.3 + (i % 2 ? -1 : 1) * (7 * (1 - Math.exp(-t * 1.6)) + out * out * 5);
      this.te.set(tilt * Math.cos(t * 13 + i), spin, tilt * Math.sin(t * 13 + i));
      const born = still ? 1 : Math.min(1, Math.max(0, (t - i * 0.11) / 0.12)), k = s * born * (1 - 0.55 * out * out);
      this.tp.set(this.home.x, this.home.y + seat + fall * (1.0 + i * 0.12) - out * out * 0.55, this.home.z);
      this.obj.setMatrixAt(i, this.m.compose(this.tp, this.tq.setFromEuler(this.te), this.ts.setScalar(Math.max(1e-4, k))));
    }
    this.obj.instanceMatrix.needsUpdate = true;
  }

  update(dt, still) {
    if (this.t < 0) return;
    this.t += dt;
    if (this.t >= RINGS_SECONDS) this.clear();
    else this.#pose(still);
  }

  clear() {
    this.t = -1;
    this.obj.visible = false;
  }

  dispose() {
    this.obj.removeFromParent();
    this.obj.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
