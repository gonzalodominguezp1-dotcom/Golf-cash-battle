import * as THREE from 'three';

// Lo que se mueve en La Gran Operación además de la pista: la bilis del estómago hierve (burbujas que crecen, tiemblan y
// revientan, con sus gotas y sus ondas), el corazón y los grandes vasos laten con el pico del monitor, los pulmones respiran, las asas
// se contraen, la línea del monitor barre la pantalla y el suero gotea. Todo sale de t: ni azar ni estado por fotograma, y nada
// toca la física.

export const BEAT = 1; // s entre latidos: el barrido del monitor (2 s) lleva dos picos, a 1/4 y a 3/4
export const BREATH = 4.4; // s por respiración
export const BILE = { low: 8, medium: 15, high: 24, pop: 0.8, drops: 5 }; // burbujas a la vez; momento (0..1 de su vida) en que revientan
const ESCALAS = { nocast_pulmones: 'breath', nocast_corazon: 'beat', vis_arterias: 'beat', vis_asas: 'wave' };
const AMP = { nocast_pulmones: 0.085, nocast_corazon: 0.12, vis_arterias: 0.09, vis_asas: 0.055 };
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const hash = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

/** Latido, 0..1: golpe y contragolpe justo tras el pico del monitor. */
export function heartbeat(t) {
  const p = (((t - BEAT / 2) % BEAT) + BEAT) % BEAT / BEAT;
  return smooth(0, 0.09, p) * (1 - smooth(0.09, 0.32, p)) + 0.45 * smooth(0.3, 0.38, p) * (1 - smooth(0.38, 0.6, p));
}

/** Respiración, 0 (vacíos) a 1 (llenos): entra más deprisa de lo que sale. */
export function breathing(t) {
  const p = ((t / BREATH) % 1 + 1) % 1;
  return p < 0.4 ? smooth(0, 0.4, p) : 1 - smooth(0.45, 1, p);
}

/**
 * La burbuja i en el instante t: { k (qué burbuja de la serie), life 0..1, r (radio, 0 si ha reventado), pop (0..1 tras reventar, o -1), size }.
 */
export function bubbleAt(i, t, out = {}) {
  const period = 0.95 + 1.35 * hash(i, 1), u = t / period + hash(i, 2), k = Math.floor(u), life = u - k, size = 0.07 + 0.17 * hash(i * 3 + 1, k) ** 1.6;
  const grown = smooth(0, BILE.pop, life) ** 0.55, swell = 1 + 0.16 * smooth(BILE.pop - 0.07, BILE.pop, life);
  out.k = k; out.life = life; out.size = size;
  out.r = life < BILE.pop ? size * grown * swell : 0;
  out.pop = life < BILE.pop ? -1 : (life - BILE.pop) / (1 - BILE.pop);
  return out;
}

/** Sitios donde puede salir una burbuja: puntos del foso a más de `margin` de su borde y dentro de la pista. */
export function bileSpots(course, margin = 0.3, step = 0.27) {
  const inside = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) c = !c; } return c; };
  const pit = course.pits[0].poly, xs = pit.map((p) => p[0]), zs = pit.map((p) => p[1]), out = [];
  const ok = (x, z) => inside(pit, x, z) && inside(course.outline, x, z);
  for (let x = Math.min(...xs); x < Math.max(...xs); x += step) for (let z = Math.min(...zs); z < Math.max(...zs); z += step) {
    const px = x + (hash(x * 9, z) - 0.5) * step, pz = z + (hash(z * 7, x) - 0.5) * step;
    let free = true;
    for (let a = 0; a < 8 && free; a++) free = ok(px + Math.cos((a * Math.PI) / 4) * margin, pz + Math.sin((a * Math.PI) / 4) * margin);
    if (free) out.push([px, pz]);
  }
  return out;
}

/** El material del nodo, con los vértices que se hinchan por su normal. La malla viene escalada (KHR_mesh_quantization): uInv lo deshace. */
function alive(o, mode, amp) {
  const u = { uK: { value: 0 }, uT: { value: 0 }, uInv: { value: 1 / (o.getWorldScale(new THREE.Vector3()).x || 1) } };
  const mat = o.material.clone();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uK, uT, uInv;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${mode === 'wave'
          ? 'vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz; float wv = sin(wp.z * 2.3 + sin(wp.x * 1.7) * 2.0 - uT * 1.9); transformed += normal * uInv * ' + amp.toFixed(4) + ' * wv * abs(wv);'
          : 'transformed += normal * uInv * ' + amp.toFixed(4) + ' * uK * smoothstep(0.1, 0.8, normal.y);'}`);
  };
  mat.customProgramCacheKey = () => `operacion-${mode}-${amp}`;
  o.material = mat;
  return { u, mat, mode };
}

/** La línea del monitor: un punto brillante la recorre y borra lo que tiene delante, como en los de verdad. */
function sweep(o) {
  const { centro = [0, 0, 0], eje = [1, 0, 0], medio = 1 } = o.userData, u = { uU: { value: 0 }, uC: { value: new THREE.Vector3(...centro) }, uE: { value: new THREE.Vector3(...eje) }, uM: { value: medio } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, fog: false, transparent: true,
    vertexShader: 'uniform vec3 uC, uE; uniform float uM; varying float vU; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vU = dot(w.xyz - uC, uE) / uM * 0.5 + 0.5; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uU; varying float vU;
      void main() {
        float age = fract(uU - vU);
        float head = smoothstep(0.06, 0.0, age), a = (1.0 - 0.75 * age) * smoothstep(1.0, 0.9, age);
        gl_FragColor = vec4(mix(vec3(0.1, 1.0, 0.2), vec3(0.85, 1.0, 0.88), head), a);
        #include <colorspace_fragment>
      }`,
  });
  o.material = mat;
  return { mat, update: (t) => { u.uU.value = (t / (BEAT * 2)) % 1; } };
}

const NOISE = `
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { return 0.55 * n2(p) + 0.3 * n2(p * 2.1 + 7.3) + 0.15 * n2(p * 4.3 + 2.9); }`;

/** La superficie de la bilis, sobre la malla del modelo: corrientes espesas, espuma en la orilla y ondas de cada burbuja. */
function bileSurface(o, n) {
  const u = { uT: { value: 0 }, uB: { value: Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, -1)) }, uC: { value: new THREE.Vector4() } };
  const box = new THREE.Box3().setFromObject(o);
  u.uC.value.set((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2, (box.max.x - box.min.x) / 2, (box.max.z - box.min.z) / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: u, fog: false,
    vertexShader: `uniform float uT; varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.y += 0.03 * sin(w.x * 2.6 + uT * 1.3) * sin(w.z * 2.1 - uT * 1.1);
        vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uT; uniform vec4 uB[${n}]; uniform vec4 uC; varying vec3 vW; ${NOISE}
      float field(vec2 p) {
        vec2 q = p * 0.9 + vec2(0.13, -0.09) * uT;
        q += 0.75 * vec2(fbm(q + vec2(0.0, uT * 0.12)), fbm(q + vec2(5.2, -uT * 0.1)));
        return fbm(q * 1.5);
      }
      float height(vec2 p) {
        float h = 0.4 * field(p);
        for (int i = 0; i < ${n}; i++) {
          vec4 b = uB[i]; float d = distance(p, b.xy);
          if (b.w >= 0.0) h += 0.22 * b.z * (1.0 - b.w) * sin((d - b.w * 0.75) * 26.0) * exp(-abs(d - b.w * 0.75) * 9.0); // onda del reventón
          else h += 0.35 * b.z * exp(-max(d - b.z, 0.0) * 14.0);                                                                // menisco
        }
        return h;
      }
      void main() {
        vec2 p = vW.xz; float e = 0.035, h = height(p), f = field(p);
        vec3 N = normalize(vec3(h - height(p + vec2(e, 0.0)), e * 1.5, h - height(p + vec2(0.0, e))));
        vec3 V = normalize(cameraPosition - vW), L = normalize(vec3(-0.34, 0.86, 0.38));
        vec3 col = mix(vec3(0.055, 0.13, 0.004), vec3(0.32, 0.46, 0.015), smoothstep(0.25, 0.62, f));
        col = mix(col, vec3(0.72, 0.68, 0.06), smoothstep(0.58, 0.78, f));
        col *= 0.62 + 0.5 * max(dot(N, L), 0.0);
        float shore = length((p - uC.xy) / uC.zw), foam = smoothstep(0.8, 1.0, shore + 0.22 * (fbm(p * 3.0 + uT * 0.15) - 0.5));
        col = mix(col, vec3(0.78, 0.8, 0.3), 0.7 * foam * smoothstep(0.3, 0.6, n2(p * 11.0 + uT * 0.3)));
        col += vec3(1.0, 1.0, 0.8) * (0.85 * pow(max(dot(N, normalize(L + V)), 0.0), 90.0) + 0.12 * pow(1.0 - max(dot(N, V), 0.0), 3.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  o.material = mat;
  return { mat, u, y: box.max.y - 0.02 };
}

/** Pone en marcha el paciente sobre su modelo. Devuelve null si el modelo no es el suyo. */
export function darVidaOperacion(root, course, { level = 'high', still = false } = {}) {
  const nodes = {};
  root.traverse((o) => { if (o.isMesh) nodes[o.name] = o; });
  if (!nodes.nocast_luz_acido) return null;
  root.updateMatrixWorld(true);
  const group = new THREE.Group(), own = [];
  group.name = 'vida-operacion';
  const organs = Object.keys(ESCALAS).filter((k) => nodes[k]).map((k) => alive(nodes[k], ESCALAS[k], AMP[k]));
  const trace = nodes.nocast_luz_pulso ? sweep(nodes.nocast_luz_pulso) : null;
  if (nodes.nocast_luz_burbujas) nodes.nocast_luz_burbujas.visible = false; // las quietas, solo para la miniatura

  // ---------- bilis ----------
  const n = BILE[level] ?? BILE.high, low = level === 'low', spots = bileSpots(course), bile = bileSurface(nodes.nocast_luz_acido, n);
  const instanced = (geo, mat, count, order = 0) => {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.frustumCulled = false; m.renderOrder = order; m.raycast = () => {};
    own.push(m); group.add(m);
    return m;
  };
  // película de bilis: transparente de frente, opaca en el canto y con un brillo
  const film = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 vN, vW; void main() { mat4 m = modelMatrix * instanceMatrix; vec4 w = m * vec4(position, 1.0); vN = normalize(mat3(m) * normal); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vN, vW;
      void main() {
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW), L = normalize(vec3(-0.34, 0.86, 0.38));
        float f = pow(1.0 - abs(dot(N, V)), 1.8), s = pow(max(dot(N, normalize(L + V)), 0.0), 60.0) + 0.35 * pow(max(dot(N, normalize(vec3(0.6, 0.5, -0.5) + V)), 0.0), 30.0);
        gl_FragColor = vec4(mix(vec3(0.42, 0.55, 0.03), vec3(0.86, 0.9, 0.36), f) + s, clamp(0.3 + 0.65 * f + s, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const bubbles = instanced(new THREE.SphereGeometry(1, low ? 10 : 18, low ? 6 : 12), film, n, 2);
  bubbles.name = 'bilis-burbujas';
  const drops = instanced(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshStandardMaterial({ color: 0xa9bd2a, roughness: 0.2 }), n * BILE.drops);
  drops.name = 'bilis-gotas';
  // vaho: bocanadas suaves que suben y se deshacen
  const puffs = low ? 0 : 7, fog = puffs ? instanced(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: {},
    vertexShader: 'varying vec2 vUv; varying float vA; void main() { vUv = uv; vA = instanceMatrix[1][1]; vec4 c = viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz, 1.0); c.xy += position.xy * instanceMatrix[0][0]; gl_Position = projectionMatrix * c; }',
    fragmentShader: 'varying vec2 vUv; varying float vA; void main() { float d = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.72, 0.8, 0.36, vA * smoothstep(1.0, 0.0, d)); \n#include <colorspace_fragment>\n }',
  }), puffs, 3) : null;

  // ---------- gotero: una cámara transparente bajo cada bolsa, con su gota ----------
  const drip = instanced(new THREE.SphereGeometry(1, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 }), 2);
  drip.setColorAt(0, new THREE.Color(0x7fd8ff)); drip.setColorAt(1, new THREE.Color(0xd4323a));
  const glass = instanced(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0xe6fbff, roughness: 0.08, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }), 2, 1);
  drip.name = 'gotero-gota'; glass.name = 'gotero-camara'; // la miniatura los oculta por este nombre (courseModelRules.js)
  const M = new THREE.Matrix4(), BAGS = [[-26.2, 7.5, -8], [-21.8, 7.5, -8]];
  BAGS.forEach(([x, y, z], i) => glass.setMatrixAt(i, M.makeTranslation(x, y, z)));

  root.add(group);
  const b = {}, spot = (i, k) => spots[Math.floor(hash(i + 0.5, k) * spots.length)];
  function update(t) {
    for (const o of organs) {
      o.u.uT.value = t;
      o.u.uK.value = o.mode === 'beat' ? heartbeat(t) : o.mode === 'breath' ? breathing(t) : 0;
    }
    trace?.update(t);
    bile.u.uT.value = t;
    for (let i = 0; i < n; i++) {
      bubbleAt(i, t, b);
      const [x, z] = spot(i, b.k), y = bile.y, wob = 0.07 * Math.sin(t * 9 + i * 2.1) * clamp(b.life * 3);
      bile.u.uB.value[i].set(x, z, b.pop < 0 ? b.r : b.size, b.pop);
      // sube a la superficie: al principio asoma y al final es una cúpula entera
      bubbles.setMatrixAt(i, M.makeScale(b.r * (1 + wob) || 1e-5, b.r * (1 - wob) || 1e-5, b.r * (1 + wob) || 1e-5).setPosition(x, y + b.r * 0.35, z));
      const s = b.pop * (1 - BILE.pop) * 2.4; // segundos desde el reventón, más o menos
      for (let j = 0; j < BILE.drops; j++) {
        const a = (j + hash(i, b.k + j)) * ((Math.PI * 2) / BILE.drops), v = 0.35 + 0.45 * hash(j, b.k), up = 1.5 + 0.9 * hash(j + 9, b.k), h = up * s - 4.9 * s * s;
        const r = b.pop < 0 || h < -0.03 ? 1e-5 : (0.1 + 0.12 * hash(j + 4, i)) * b.size;
        drops.setMatrixAt(i * BILE.drops + j, M.makeScale(r, r, r).setPosition(x + Math.cos(a) * v * s, y + b.size * 0.4 + h, z + Math.sin(a) * v * s));
      }
    }
    bubbles.instanceMatrix.needsUpdate = drops.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < puffs; i++) {
      const u = t / 5 + i / puffs, k = Math.floor(u), l = u - k, [x, z] = spot(i + 40, k), size = 0.7 + 1.1 * l;
      M.makeScale(size, 0.09 * Math.sin(Math.PI * l), 1).setPosition(x + 0.25 * Math.sin(t * 0.7 + i), bile.y + 0.15 + 0.6 * l, z);
      fog.setMatrixAt(i, M);
    }
    if (fog) fog.instanceMatrix.needsUpdate = true;
    BAGS.forEach(([x, y, z], i) => {
      const l = (t / 1.3 + i * 0.4) % 1, fall = l < 0.6 ? 0 : ((l - 0.6) / 0.4) ** 2, r = 0.15 * smooth(0, 0.55, l);
      drip.setMatrixAt(i, M.makeScale(r || 1e-5, (r || 1e-5) * (1.25 - 0.2 * fall), r || 1e-5).setPosition(x, y + 0.6 - 1.2 * fall, z));
    });
    drip.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return {
    group, spots, update: still ? () => {} : update,
    dispose() {
      for (const m of own) { m.geometry.dispose(); m.material.dispose(); m.dispose(); }
      for (const o of organs) o.mat.dispose();
      bile.mat.dispose(); trace?.mat.dispose(); group.removeFromParent();
    },
  };
}
