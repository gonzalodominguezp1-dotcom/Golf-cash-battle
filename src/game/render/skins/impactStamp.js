import * as THREE from 'three';
import { FX_GLSL } from './mythicGlsl.js';

// Marcas de choque y de hoyo orientadas a la pared o al suelo: una sola malla instanciada (una llamada de dibujo), con
// tantas instancias como permita la calidad. Al llenarse se reutiliza la más antigua. `update` no crea objetos.

export const MAX_STAMPS = 6;
/** Dibujo de cada marca. */
export const STAMP = { wallVortex: 0, wallGold: 1, floorVortex: 2, floorGold: 3, goldJet: 4 };

const VERT = `
attribute vec4 aInfo; // tipo, edad 0..1, semilla, radio del hoyo
varying vec2 vP;
varying vec4 vI;
void main() {
  vP = uv * 2.0 - 1.0;
  vI = aInfo;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const FRAG = `
uniform float uTime;
uniform float uStill;
varying vec2 vP;
varying vec4 vI;
${FX_GLSL}
// remolino que gira hacia dentro: aro claro, brazos violeta y centro negro
vec4 vortex(vec2 p, float k, float floorK) {
  float open = mix(smoothstep(0.0, 0.16, k), 1.0, uStill) * (1.0 - smoothstep(0.62, 1.0, k) * (1.0 - uStill));
  float r = length(p) / max(0.05, 0.25 + 0.75 * open);
  float a = atan(p.y, p.x);
  float lr = log(max(r, 0.04));
  float arms = 0.5 + 0.5 * sin(a * 3.0 + lr * 6.0 + uTime * 9.0);
  float fine = 0.5 + 0.5 * sin(a * 7.0 + lr * 15.0 + uTime * 14.0);
  float ringR = mix(0.52, 0.46, floorK);
  float ring = exp(-sq((r - ringR) / 0.055));
  float halo = smoothstep(ringR - 0.02, ringR + 0.04, r) * (1.0 - smoothstep(0.6, 1.0, r));
  float hole = 1.0 - smoothstep(ringR - 0.16, ringR, r);
  float fade = (1.0 - smoothstep(0.7, 1.0, k)) * (1.0 - smoothstep(0.92, 1.0, length(p)));
  vec3 glow = fireRamp(clamp((r - ringR) * 2.4 + 0.12, 0.0, 1.0)) * (halo * (0.25 + 0.75 * arms * fine) + 0.35 * halo * arms);
  glow += sc(1.0, 0.86, 0.68) * ring * 0.95 + sc(0.40, 0.25, 0.95) * hole * arms * fine * smoothstep(0.05, 0.35, r) * 0.55;
  float cover = max(hole * 0.95, halo * (0.62 + 0.3 * arms));
  return compose(mix(sc(0.17, 0.05, 0.36), vec3(0.0), hole), cover * fade, glow * fade);
}
// unión redondeada: los dedos de oro salen del charco sin pinchos
float uni(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0); return mix(b, a, h) + k * h * (1.0 - h); }
// altura del charco o la salpicadura: >0 dentro
float goldField(vec2 p, float g, float seed, float wall, float inner) {
  float r = length(p);
  float a = atan(p.y, p.x);
  float s = (0.50 + 0.05 * sin(a * 3.0 + seed) + 0.04 * sin(a * 5.0 - seed * 2.0)) * g - r;
  for (int i = 0; i < 7; i++) {
    float f = float(i), h = h21(vec2(f, seed)), an = (f + 0.6 * h) * 0.898;
    vec2 c = vec2(cos(an), sin(an)) * (0.50 + 0.26 * h) * g;
    s = uni(s, 0.07 + 0.07 * fract(h * 7.3) - length(p - c), 0.13);
  }
  if (wall > 0.5) {
    // goterones que resbalan por el muro
    for (int i = 0; i < 4; i++) {
      float f = float(i), h = h21(vec2(f + 9.0, seed)), x = -0.42 + f * 0.28 + 0.1 * h;
      float len = (0.25 + 0.38 * h) * smoothstep(0.02, 0.4, vI.y);
      float y = clamp(p.y, -0.32 - len, -0.2);
      s = uni(s, 0.045 + 0.03 * clamp((-0.2 - y) / (0.12 + len), 0.0, 1.0) - length(p - vec2(x, y)), 0.05);
    }
  }
  if (inner > 0.0) s = min(s, r - inner);
  return s;
}
vec4 goldShade(float s, vec2 grad, float grain, float k) {
  float a = smoothstep(0.0, 0.025, s);
  float bulge = 1.0 - smoothstep(0.0, 0.16, s);
  vec3 nrm = normalize(vec3(-grad * bulge * 1.3 + (grain - 0.5) * 0.35, 1.0));
  float dif = clamp(dot(nrm, normalize(vec3(-0.45, 0.65, 0.6))), 0.0, 1.0);
  vec3 col = mix(sc(0.42, 0.24, 0.05), sc(0.93, 0.68, 0.16), smoothstep(0.1, 0.7, dif));
  col = mix(col, sc(1.0, 0.90, 0.48), smoothstep(0.68, 0.95, dif));
  float spec = pow(dif, 26.0);
  float fade = 1.0 - smoothstep(0.76, 1.0, k);
  // reborde oscuro fuera del oro
  float rim = smoothstep(-0.035, 0.0, s) * 0.45;
  return compose(mix(sc(0.22, 0.12, 0.03), col, a), max(a, rim) * fade, sc(1.0, 0.93, 0.7) * spec * a * fade * 0.8);
}
vec4 gold(vec2 p, float k, float seed, float wall, float inner) {
  float g = mix(1.0 - exp(-k * 13.0), 1.0, uStill);
  float s = goldField(p, g, seed, wall, inner);
  const float e = 0.02;
  vec2 grad = vec2(goldField(p + vec2(e, 0.0), g, seed, wall, inner) - s, goldField(p + vec2(0.0, e), g, seed, wall, inner) - s) / e;
  return goldShade(s, grad, vn(p * 7.0 + seed), k);
}
// chorro de luz y corona de salpicaduras, de pie sobre el hoyo (y: 0 suelo, 1 arriba)
vec4 jet(vec2 p, float k, float seed) {
  float y = p.y * 0.5 + 0.5, x = p.x;
  float up = smoothstep(0.0, 0.14, k) * (1.0 - smoothstep(0.35, 0.8, k));
  float h = max(0.02, up);
  float beam = exp(-sq(x / (0.10 + 0.16 * y))) * (1.0 - smoothstep(0.25 * h, h * 0.92, y)) * (0.65 + 0.5 * vn(vec2(x * 9.0, y * 6.0 - uTime * 5.0)));
  // corona: dedos de oro redondeados que suben y caen
  float cr = 0.21 * smoothstep(0.02, 0.2, k) * (1.0 - smoothstep(0.3, 0.75, k));
  float cx = x * (1.0 - 0.9 * y) * 2.4 + 0.5, spike = abs(fract(cx) - 0.5) * 2.0; // se abren hacia fuera
  float tall = 0.45 + 0.55 * h21(vec2(floor(cx), seed));
  float s = -1.0;
  if (abs(x) < 0.86) {
    float top = cr * (0.3 + 0.7 * tall), q = clamp(y / max(top, 0.02), 0.0, 1.0);
    s = min((mix(1.05, 0.40, sqrt(q)) - spike) * 0.12, top - y); // base ancha que se afina
    s = max(s, 0.044 - length(vec2(spike * 0.21, y - top))); // gota en la punta
  }
  float crown = smoothstep(0.0, 0.012, s) * smoothstep(0.0, 0.06, cr);
  float lit = fall(0.0, 0.5, spike) * 0.7 + 0.3 * y / max(cr, 0.05);
  vec3 col = mix(sc(0.55, 0.32, 0.06), sc(1.0, 0.82, 0.34), clamp(lit, 0.0, 1.0));
  return compose(mix(sc(0.95, 0.62, 0.14), col, crown), max(crown, beam * up * 0.3), sc(1.0, 0.66, 0.20) * beam * up * 0.26 * (1.0 - crown));
}
void main() {
  float kind = vI.x, k = vI.y;
  if (kind < 0.5) gl_FragColor = vortex(vP, k, 0.0);
  else if (kind < 1.5) gl_FragColor = gold(vP, k, vI.z, 1.0, 0.0);
  else if (kind < 2.5) gl_FragColor = vortex(vP, k, 1.0);
  else if (kind < 3.5) gl_FragColor = gold(vP, k, vI.z, 0.0, vI.w);
  else gl_FragColor = jet(vP, k, vI.z);
}`;

export class ImpactStamp {
  constructor(scene, max = MAX_STAMPS) {
    const n = (this.max = Math.min(max, MAX_STAMPS));
    this.next = 0;
    this.alive = 0;
    this.age = new Float32Array(n).fill(1); // 1 = libre
    this.rate = new Float32Array(n);
    this.geo = new THREE.PlaneGeometry(1, 1);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aInfo', this.info);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uStill: { value: 0 } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    });
    this.obj = new THREE.InstancedMesh(this.geo, this.mat, n);
    this.obj.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.obj.frustumCulled = false;
    this.obj.visible = false;
    this.obj.renderOrder = 2;
    this.m = new THREE.Matrix4();
    this.ax = new THREE.Vector3();
    this.ay = new THREE.Vector3();
    this.az = new THREE.Vector3();
    for (let i = 0; i < n; i++) this.#hide(i);
    scene.add(this.obj);
  }

  #hide(i) {
    this.obj.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    this.obj.instanceMatrix.needsUpdate = true;
  }

  /**
   * Marca de tamaño w × h centrada en (x, y, z) y mirando hacia (nx, ny, nz). `inner`: radio libre en el centro, en
   * fracción del semiancho (el hoyo).
   */
  emit(kind, x, y, z, nx, ny, nz, w, h, lifeSec, seed = 0, inner = 0) {
    const i = this.next;
    this.next = (i + 1) % this.max;
    const az = this.az.set(nx, ny, nz).normalize();
    if (Math.abs(az.y) > 0.9) this.ax.set(1, 0, 0);
    else this.ax.set(0, 1, 0).cross(az).normalize();
    this.ay.crossVectors(az, this.ax);
    this.m.makeBasis(this.ax.multiplyScalar(w), this.ay.multiplyScalar(h), az).setPosition(x + nx * 0.012, y + ny * 0.012, z + nz * 0.012);
    this.obj.setMatrixAt(i, this.m);
    this.obj.instanceMatrix.needsUpdate = true;
    this.age[i] = 0;
    this.rate[i] = 1 / lifeSec;
    this.info.setXYZW(i, kind, 0, seed, inner);
    this.info.needsUpdate = true;
    this.obj.visible = true;
  }

  update(t, dt, still) {
    if (!this.obj.visible) return;
    let alive = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.age[i] >= 1) continue;
      this.age[i] = Math.min(1, this.age[i] + dt * this.rate[i]);
      this.info.setY(i, this.age[i]);
      if (this.age[i] >= 1) this.#hide(i);
      else alive++;
    }
    this.alive = alive;
    this.obj.visible = alive > 0;
    this.info.needsUpdate = true;
    this.mat.uniforms.uTime.value = still ? 0 : t;
    this.mat.uniforms.uStill.value = still ? 1 : 0;
  }

  clear() {
    for (let i = 0; i < this.max; i++) if (this.age[i] < 1) {
      this.age[i] = 1;
      this.#hide(i);
    }
    this.alive = 0;
    this.next = 0;
    this.obj.visible = false;
  }

  dispose() {
    this.obj.removeFromParent();
    this.obj.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
