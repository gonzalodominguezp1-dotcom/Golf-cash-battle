import * as THREE from 'three';
import { BALL_R } from '../../physics.js';

// Rastro de asteroides y meteoritos de la skin «Galaxia».
// Las partículas aditivas (AdditiveParticles) solo suman luz, así que unas rocas hechas con ellas parecerían lámparas: las rocas
// son geometría real, sombreada, en UNA sola InstancedMesh (una draw call). Solo dibuja: nunca toca la física, RNG propio.
//   · Cada roca nace detrás de la bola, deriva despacio, ROTA (tumbling) y se encoge hasta desaparecer (1,5-2 s).
//   · Algunas son METEORITOS: nacen incandescentes (atributo por instancia `aHeat` -> emisión naranja-blanca que se enfría) y
//     avisan por `onHot(x, y, z)` para que SkinFX añada el destello aditivo (brasas + halo).
//   · De vez en cuando sale un METEORO: estría rápida hacia atrás (`onStreak`), que SkinFX dibuja con partículas.
// Sin fugas: dispose() libera geometría, material y la propia malla; el pool no asigna en update().

const TAU = Math.PI * 2;
export const ROCK_POOL = [12, 24, 32]; // baja, media, alta

// Colores base por instancia: gris carbón, basalto, marrón terroso, hierro-níquel, condrita clara
const ROCK_TINTS = ['#6f6a64', '#4b4743', '#8b7e70', '#5d4a3a', '#7e8188', '#3d3d44', '#a09484', '#6a5848'].map((h) => new THREE.Color(h));

const HOT_TINT = new THREE.Color('#2e2a28'); // costra de fusión oscura

// ---- ruido determinista (sin Math.random: la geometría es idéntica en cada arranque)
function hash3(x, y, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), u), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), u), v),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), u), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), u), v),
    w,
  );
}
function fbm3(x, y, z) {
  return 0.5 * noise3(x, y, z) + 0.25 * noise3(x * 2.1 + 5.2, y * 2.1 + 1.3, z * 2.1 + 9.1) + 0.125 * noise3(x * 4.3 + 2.7, y * 4.3 + 8.4, z * 4.3 + 3.3);
}

/** Roca irregular de radio ~1: icosaedro desplazado con ruido, cráteres y colores de vértice (manchas oscuras). */
export function buildRockGeometry(detail = 2) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  // cráteres: direcciones fijas con radio angular y profundidad
  const craters = [];
  for (let i = 0; i < 7; i++) {
    const a = hash3(i, 1, 7) * TAU, z = hash3(i, 2, 7) * 2 - 1, s = Math.sqrt(1 - z * z);
    craters.push({ x: Math.cos(a) * s, y: z, z: Math.sin(a) * s, r: 0.28 + 0.3 * hash3(i, 3, 7), d: 0.1 + 0.12 * hash3(i, 4, 7) });
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    // forma base alargada y achatada + abolladuras de ruido (dos escalas)
    let r = 0.78 + 0.5 * fbm3(v.x * 1.6 + 3.1, v.y * 1.6 + 1.7, v.z * 1.6 + 8.3);
    r += 0.07 * (noise3(v.x * 5 + 11, v.y * 5 + 4, v.z * 5 + 2) - 0.5);
    let dark = 0;
    for (let c = 0; c < craters.length; c++) {
      const cr = craters[c];
      const ang = Math.acos(Math.max(-1, Math.min(1, v.x * cr.x + v.y * cr.y + v.z * cr.z)));
      if (ang < cr.r) {
        const k = ang / cr.r;
        const bowl = 1 - k * k;
        r -= cr.d * bowl * bowl; // cuenco
        r += cr.d * 0.35 * Math.exp(-Math.pow((k - 1) * 6, 2)) * (k > 0.8 ? 1 : 0); // reborde
        dark = Math.max(dark, bowl);
      }
    }
    pos.setXYZ(i, v.x * r, v.y * r, v.z * r);
    // gris moteado + cráteres más oscuros + algún polvo claro
    const m = 0.62 + 0.55 * noise3(v.x * 3.2 + 20, v.y * 3.2 + 6, v.z * 3.2 + 14);
    const shade = Math.max(0.28, m * (1 - 0.55 * dark));
    col[i * 3] = shade; col[i * 3 + 1] = shade * 0.97; col[i * 3 + 2] = shade * 0.94;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals(); // IcosahedronGeometry no es indexada: las normales salen caras (aspecto facetado de roca)
  return geo;
}

function rockMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.08, vertexColors: true, flatShading: true });
  const uTravel = { value: new THREE.Vector3(1, 0, 0) };
  m.userData.uTravel = uTravel;
  // Calor por instancia (aHeat): roca oscura con costra y brasa SOLO en grietas/cráteres (vertex color oscuro + ruido) y en la
  // cara que va por delante (uTravel); mezclado con el albedo y el sombreado, no un emisivo plano. rojo -> naranja -> amarillo solo en el pico.
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTravel = uTravel;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aHeat;\nvarying float vHeat;\nvarying float vFront;\nvarying vec3 vLoc;\nuniform vec3 uTravel;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = aHeat;\nvLoc = position;\nvFront = dot(normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal), uTravel);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHeat;\nvarying float vFront;\nvarying vec3 vLoc;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float h = vHeat;
  float crack = 1.0 - smoothstep(0.28, 0.6, vColor.r);
  float n = 0.5 + 0.5 * sin(vLoc.x * 9.0 + 2.0 * sin(vLoc.y * 7.0 + vLoc.z * 5.0)) * sin(vLoc.z * 8.0 + 2.0 * sin(vLoc.x * 6.0 - vLoc.y * 4.0));
  n = smoothstep(0.55, 0.95, n);
  float vein = crack * (0.25 + 0.75 * n) + 0.25 * n;
  float front = smoothstep(-0.1, 0.9, vFront);
  float g = h * (0.03 + 0.8 * vein + 0.4 * front * (0.3 + 0.7 * n));
  vec3 ember = mix(vec3(0.5, 0.025, 0.0), vec3(1.0, 0.24, 0.02), clamp(g * 1.4, 0.0, 1.0));
  ember = mix(ember, vec3(1.0, 0.62, 0.12), pow(clamp(g, 0.0, 1.0), 4.0) * h);
  totalEmissiveRadiance += ember * g * 1.1;
  diffuseColor.rgb *= 1.0 - 0.3 * h;
}`);
  };
  m.customProgramCacheKey = () => 'rockTrailHeat2';
  return m;
}

export class RockTrail {
  /**
   * @param {THREE.Scene} scene
   * @param {{level?: 0|1|2, rate?: number, hot?: number, onHot?: Function, onStreak?: Function, seed?: number}} opts
   *   rate: rocas/s a velocidad media; hot: probabilidad de meteorito; onHot(x,y,z) y onStreak(x,y,z,dx,dz): ganchos para el FX aditivo.
   */
  constructor(scene, { level = 1, rate = 7, hot = 0.28, onHot = null, onStreak = null, onTail = null, seed = 1 } = {}) {
    this.scene = scene;
    this.level = Math.max(0, Math.min(2, level | 0));
    this.rate = rate;
    this.hot = this.level === 0 ? 0 : hot; // en Baja: ninguna incandescente (ni destello aditivo)
    this.onHot = onHot;
    this.onStreak = onStreak;
    this.onTail = onTail; // onTail(x,y,z,dx,dz,heat): cola de fuego aditiva de un meteorito caliente
    this.rng = (seed >>> 0) || 1;
    const N = (this.N = ROCK_POOL[this.level]);

    this.geo = buildRockGeometry(this.level === 0 ? 1 : 2);
    this.mat = rockMaterial();
    this.heatAttr = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
    this.heatAttr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aHeat', this.heatAttr);
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, N);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.name = 'rockTrail';
    // instanceColor: se crea con el primer setColorAt
    for (let i = 0; i < N; i++) this.mesh.setColorAt(i, ROCK_TINTS[0]);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);

    this.px = new Float32Array(N * 3);
    this.vel = new Float32Array(N * 3);
    this.axis = new Float32Array(N * 3);
    this.spin = new Float32Array(N);
    this.ang = new Float32Array(N);
    this.age = new Float32Array(N);
    this.life = new Float32Array(N); // 0 = libre
    this.size = new Float32Array(N);
    this.stretch = new Float32Array(N * 3);
    this.floorY = new Float32Array(N);
    this.heat = new Float32Array(N);
    this.fdx = new Float32Array(N);
    this.fdz = new Float32Array(N);
    this.tailAcc = new Float32Array(N);
    this.cursor = 0;
    this.acc = 0;
    this.accStreak = 0;
    this.alive = 0;

    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._ax = new THREE.Vector3();
    this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, this._zero);
    this.mesh.count = N;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.disposed = false;
  }

  #rnd() {
    // xorshift32
    let s = this.rng;
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    this.rng = s;
    return s / 4294967296;
  }

  /** Nace una roca detrás de la bola (pos), con dirección de avance unitaria (fx, fz). */
  spawn(px, py, pz, fx, fz, hot) {
    const N = this.N;
    // busca un hueco desde el cursor (anillo): si está todo ocupado, pisa la más vieja del cursor
    let i = this.cursor;
    for (let k = 0; k < N; k++) {
      const j = (this.cursor + k) % N;
      if (this.life[j] <= 0) { i = j; break; }
    }
    this.cursor = (i + 1) % N;
    const i3 = i * 3;
    const lat = (this.#rnd() - 0.5) * BALL_R * 1.4;
    const back = BALL_R * (0.9 + 0.8 * this.#rnd());
    this.px[i3] = px - fx * back + -fz * lat;
    this.px[i3 + 1] = py - BALL_R * (0.15 + 0.5 * this.#rnd());
    this.px[i3 + 2] = pz - fz * back + fx * lat;
    const dr = 0.25 + 0.5 * this.#rnd();
    const a = this.#rnd() * TAU;
    this.vel[i3] = -fx * dr * 0.5 + Math.cos(a) * dr * 0.6;
    this.vel[i3 + 1] = 0.15 + 0.55 * this.#rnd();
    this.vel[i3 + 2] = -fz * dr * 0.5 + Math.sin(a) * dr * 0.6;
    // eje y velocidad de tumbling
    const u = this.#rnd() * 2 - 1, b = this.#rnd() * TAU, s = Math.sqrt(1 - u * u);
    this.axis[i3] = s * Math.cos(b); this.axis[i3 + 1] = u; this.axis[i3 + 2] = s * Math.sin(b);
    this.spin[i] = (1.5 + 4.5 * this.#rnd()) * (this.#rnd() < 0.5 ? -1 : 1);
    this.ang[i] = this.#rnd() * TAU;
    this.age[i] = 0;
    this.life[i] = 1.5 + 0.5 * this.#rnd();
    this.size[i] = BALL_R * (hot ? 0.2 + 0.18 * this.#rnd() : 0.16 + 0.34 * this.#rnd() * this.#rnd() * 2);
    this.stretch[i3] = 0.6 + 0.95 * this.#rnd(); this.stretch[i3 + 1] = 0.45 + 0.9 * this.#rnd(); this.stretch[i3 + 2] = 0.6 + 0.95 * this.#rnd();
    this.floorY[i] = py - BALL_R * 0.95;
    this.heat[i] = hot ? 1 : 0;
    this.fdx[i] = fx; this.fdz[i] = fz; this.tailAcc[i] = 0;
    this.mesh.setColorAt(i, hot ? HOT_TINT : ROCK_TINTS[Math.floor(this.#rnd() * ROCK_TINTS.length) % ROCK_TINTS.length]);
    this.mesh.instanceColor.needsUpdate = true;
    this.mesh.visible = true;
    if (hot && this.onHot) this.onHot(this.px[i3], this.px[i3 + 1], this.px[i3 + 2]);
  }

  /** Choque: `n` rocas saltan del muro en (x, y, z) hacia la bola, en abanico. (nx, nz): normal del muro, unitaria. */
  burst(x, y, z, nx, nz, n) {
    for (let k = 0; k < n; k++) {
      const i = this.cursor * 3, j = this.cursor;
      this.life[j] = 0; // `spawn` usa este hueco
      this.spawn(x, y, z, nx, nz, false);
      const side = (this.#rnd() - 0.5) * 2, out = 0.35 + 0.95 * this.#rnd();
      this.px[i] = x + nx * 0.05 + nz * side * 0.16; this.px[i + 1] = y + (this.#rnd() - 0.3) * 0.2; this.px[i + 2] = z + nz * 0.05 - nx * side * 0.16;
      this.vel[i] = nx * out + nz * side * 1.5; this.vel[i + 1] = 0.35 + 0.95 * this.#rnd(); this.vel[i + 2] = nz * out - nx * side * 1.5;
      this.size[j] = BALL_R * (0.17 + 0.30 * this.#rnd() * this.#rnd() * 2);
    }
  }

  /**
   * Avanza las rocas y, si la bola rueda, emite nuevas. `moving` y `speed` vienen del bucle de SkinFX.
   * @param {number} dt segundos
   * @param {{x:number,y:number,z:number}} pos centro de la bola
   * @param {number} vx velocidad horizontal de la bola (para la dirección de avance)
   */
  update(dt, pos, vx, vz, moving, speed, emitting = true) {
    if (this.disposed) return;
    // ---- emisión
    if (emitting && moving && speed > 0.6) {
      const sp = Math.hypot(vx, vz);
      const fx = sp > 1e-3 ? vx / sp : 0, fz = sp > 1e-3 ? vz / sp : 1;
      this.acc += dt * this.rate * (0.45 + Math.min(1, speed / 10) * 0.9);
      while (this.acc >= 1) {
        this.acc -= 1;
        this.spawn(pos.x, pos.y, pos.z, fx, fz, this.#rnd() < this.hot);
      }
      // meteoro: estría rápida hacia atrás de vez en cuando (en Baja nunca)
      if (this.level > 0 && this.onStreak && speed > 2.5) {
        this.accStreak += dt;
        if (this.accStreak > 0.9 && this.#rnd() < dt * 1.1) {
          this.accStreak = 0;
          this.onStreak(pos.x - fx * BALL_R, pos.y + BALL_R * 0.1, pos.z - fz * BALL_R, fx, fz);
        }
      }
    }
    // ---- simulación
    if (this.alive === 0 && !this.#anyLive()) { this.mesh.visible = false; return; }
    if (emitting && moving) { const sp = Math.hypot(vx, vz); if (sp > 1e-3) this.mat.userData.uTravel.value.set(vx / sp, 0, vz / sp); }
    const m = this._m, q = this._q, p = this._p, s = this._s, ax = this._ax;
    let live = 0;
    for (let i = 0; i < this.N; i++) {
      if (this.life[i] <= 0) continue;
      const i3 = i * 3;
      this.age[i] += dt;
      const k = this.age[i] / this.life[i];
      if (k >= 1) {
        this.life[i] = 0;
        this.heat[i] = 0;
        this.heatAttr.array[i] = 0;
        this.mesh.setMatrixAt(i, this._zero);
        continue;
      }
      live++;
      const drag = Math.max(0, 1 - 1.4 * dt);
      this.vel[i3] *= drag; this.vel[i3 + 1] = this.vel[i3 + 1] * drag - 0.2 * dt; this.vel[i3 + 2] *= drag;
      this.px[i3] += this.vel[i3] * dt; this.px[i3 + 1] += this.vel[i3 + 1] * dt; this.px[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.px[i3 + 1] < this.floorY[i]) { this.px[i3 + 1] = this.floorY[i]; this.vel[i3 + 1] = Math.abs(this.vel[i3 + 1]) * 0.3; }
      this.ang[i] += this.spin[i] * dt;
      // encoge: aparece rápido y se consume en el último 45 %
      const grow = Math.min(1, this.age[i] / 0.1);
      const shrink = k < 0.55 ? 1 : 1 - Math.pow((k - 0.55) / 0.45, 1.6);
      const sc = this.size[i] * grow * shrink;
      ax.set(this.axis[i3], this.axis[i3 + 1], this.axis[i3 + 2]);
      q.setFromAxisAngle(ax, this.ang[i]);
      p.set(this.px[i3], this.px[i3 + 1], this.px[i3 + 2]);
      s.set(sc * this.stretch[i3], sc * this.stretch[i3 + 1], sc * this.stretch[i3 + 2]);
      m.compose(p, q, s);
      this.mesh.setMatrixAt(i, m);
      // el calor se enfría en ~0,9 s
      const hv = this.heat[i] > 0 ? Math.pow(Math.max(0, 1 - this.age[i] / 0.9), 1.4) : 0;
      this.heatAttr.array[i] = hv;
      if (hv > 0.12 && this.onTail) {
        this.tailAcc[i] += dt;
        if (this.tailAcc[i] > 0.035) { this.tailAcc[i] = 0; this.onTail(this.px[i3], this.px[i3 + 1], this.px[i3 + 2], this.fdx[i], this.fdz[i], hv); }
      }
    }
    this.alive = live;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.heatAttr.needsUpdate = true;
    if (live === 0) this.mesh.visible = false;
  }

  #anyLive() {
    for (let i = 0; i < this.N; i++) if (this.life[i] > 0) return true;
    return false;
  }

  /** Vacía el rastro (cambio de hoyo, respawn). */
  clear() {
    for (let i = 0; i < this.N; i++) {
      this.life[i] = 0;
      this.heatAttr.array[i] = 0;
      this.mesh.setMatrixAt(i, this._zero);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.heatAttr.needsUpdate = true;
    this.alive = 0;
    this.acc = 0;
    this.mesh.visible = false;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.removeFromParent();
    this.mesh.dispose(); // libera los buffers de instancias
    this.geo.dispose();
    this.mat.dispose();
  }
}
