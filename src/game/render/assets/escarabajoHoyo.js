import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CUP_R } from '../../physics.js';
import { decorLevel, disposeDecor } from './decorKit.js';
import { SHOULDER, WING_ROWS, featherAngle, featherLength, featherPath } from './emblemaEscarabajo.js';

// El hoyo de La Tumba del Faraón (theme.decor.cupScarab): un rayo de sol cae suave sobre él y, al embocar, el escarabajo
// dorado sale del hoyo, abre las alas y sube por la luz entre motas de oro. Sin luces nuevas ni destellos: el rayo se
// aviva y se apaga una sola vez. Con movimiento reducido el escarabajo aparece quieto, sin aleteo ni motas.

/** Segundos: sale, abre las alas, llega arriba y se pierde en la luz. La pantalla de resultado tarda 2,2. */
export const SCARAB = { open: [0.3, 0.95], rise: 1.9, leave: 2.3, end: 3.1, top: 0.78, size: 0.2, flap: 1.3 };
const COUNT = { low: 30, medium: 70, high: 120 };
const DUST = { low: 0, medium: 16, high: 30 };
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** Postura a los `age` segundos de embocar: y (m sobre el hoyo), scale (0..1), open (0 plegadas, 1 abiertas), glow del rayo (0..1). */
export function scarabPose(age, still = false) {
  if (!(age >= 0) || age >= SCARAB.end) return { y: 0, scale: 0, open: 0, glow: 0 };
  const glow = smooth(0, 0.5, age) * (1 - smooth(SCARAB.leave, SCARAB.end, age));
  if (still) return { y: 0.85, scale: smooth(0, 0.5, age) * (1 - smooth(SCARAB.leave, SCARAB.end, age)), open: 1, glow };
  const up = smooth(0, SCARAB.rise, age), away = smooth(SCARAB.leave, SCARAB.end, age);
  return {
    y: -0.12 + (SCARAB.top + 0.12) * up + 1.1 * away * away,
    scale: (0.35 + 0.65 * smooth(0, 0.5, age)) * (1 - away),
    open: smooth(...SCARAB.open, age),
    glow,
  };
}

const tint = (geo, hex, k = 1) => {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex).multiplyScalar(k), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
};

/** Cuerpo y ala derecha (en su bisagra), de frente a +z, en medios cuerpos. */
function scarabGeometry(s, low) {
  const ball = (x, y, z, rx, ry, rz) => new THREE.SphereGeometry(1, low ? 10 : 18, low ? 7 : 12).scale(rx, ry, rz).translate(x, y, z);
  const legs = [[0.42, 0.3, 0.75], [0.5, -0.1, -0.1], [0.42, -0.55, -0.7]].flatMap(([x, y, a]) => [-1, 1].map((g) => tint(new THREE.CylinderGeometry(0.045, 0.06, 0.62, 6).rotateZ(-g * (Math.PI / 2 - a)).translate(g * (x + 0.2), y + 0.2 * Math.sin(a), 0), s.gold, 0.8)));
  const body = mergeGeometries([
    tint(ball(-0.22, -0.28, 0.02, 0.3, 0.68, 0.3), s.lapis, 1.5), tint(ball(0.22, -0.28, 0.02, 0.3, 0.68, 0.3), s.lapis, 1.5),
    tint(ball(0, -0.28, -0.04, 0.55, 0.74, 0.24), s.gold),
    tint(ball(0, 0.3, 0.06, 0.46, 0.27, 0.27), s.gold), tint(ball(0, 0.62, 0.04, 0.27, 0.2, 0.18), s.gold, 0.9),
    tint(ball(0, 1.14, 0.04, 0.25, 0.25, 0.1), 0xe2572b), tint(new THREE.TorusGeometry(0.27, 0.05, 6, low ? 14 : 24).translate(0, 1.14, 0.04), s.gold),
    ...legs,
  ]);
  const feathers = [];
  WING_ROWS.forEach(([n, len, w], row) => {
    for (let i = 0; i < n; i++) {
      const shape = new THREE.Shape();
      featherPath(shape, len * featherLength(i, n), w);
      feathers.push(tint(new THREE.ShapeGeometry(shape, low ? 3 : 6).rotateZ(-featherAngle(i, n)).translate(0, 0, row * 0.05 + i * 0.006), [s.gold, s.turquoise, s.lapis][row], row === 2 ? 1.5 : 0.85 + 0.3 * (i % 2)));
    }
  });
  return { body, wing: mergeGeometries(feathers) };
}

/**
 * Centro del hoyo en el origen. drape(x, z): altura del suelo respecto al hoyo.
 * Devuelve { group, update(t, cam), sink(), active, dispose() }; cam en las coordenadas del mundo.
 */
export function makeCupScarab({ level = 'high', style: s, drape = () => 0, still = false } = {}) {
  const q = decorLevel(level), low = q === 'low', group = new THREE.Group();
  group.name = 'cup-scarab';
  const uT = { value: 0 }, uGlow = { value: 0 }, light = { value: new THREE.Color(s.ray) }, power = { value: s.strength };
  const add = (name, geo, extra) => {
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ name, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...extra }));
    m.name = name;
    m.raycast = () => {};
    group.add(m);
    return m;
  };
  // Sin tonemapping_fragment ni colorspace_fragment: en Alto y Medio no hacen nada (se pinta en un búfer lineal) y en Bajo, que
  // pinta directo en pantalla, la suma saldría quemada
  // rayo: cono abierto, más ancho abajo; se difumina en el contorno y en las dos puntas
  add('cup-ray', new THREE.CylinderGeometry(s.rayR * 0.62, s.rayR * 1.25, s.rayH, low ? 20 : 36, 1, true).translate(0, s.rayH / 2, 0), {
    uniforms: { uT, uGlow, uColor: light, uPower: power, uH: { value: s.rayH } },
    vertexShader: `varying vec3 vN, vV; varying vec3 vL;
      void main() { vL = position; vec4 m = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -m.xyz; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `varying vec3 vN, vV, vL; uniform float uT, uGlow, uPower, uH; uniform vec3 uColor;
      void main() {
        float face = max(dot(normalize(vN), normalize(vV)), 0.0), h = vL.y / uH, a = atan(vL.z, vL.x);
        float beams = 0.78 + 0.22 * sin(a * 5.0 + uT * 0.16) * sin(a * 3.0 - uT * 0.11 + 1.7);
        float k = pow(face, 2.2) * beams * smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.45, 1.0, h));
        k *= smoothstep(0.6, 2.2, length(vV)) * uPower * (1.0 + 0.9 * uGlow); // de muy cerca no vela la vista
        gl_FragColor = vec4(uColor * k, 1.0);
      }`,
  });
  // charco de luz en el suelo, sin entrar en el hoyo
  const disc = new THREE.RingGeometry(CUP_R * 1.02, s.rayR * 2.1, low ? 24 : 40, 5).rotateX(-Math.PI / 2), p = disc.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, drape(p.getX(i), p.getZ(i)) + 0.008);
  const pool = add('cup-pool', disc, {
    uniforms: { uGlow, uColor: light, uPower: power, uR: { value: s.rayR * 2.1 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uGlow, uPower, uR; uniform vec3 uColor;
      void main() { float k = 1.0 - smoothstep(0.15, 1.0, length(vP) / uR); gl_FragColor = vec4(uColor * k * uPower * 0.75 * (1.0 + 0.7 * uGlow), 1.0); }`,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24,
  });
  pool.renderOrder = -1; // antes que la sombra y el brillo de la bola

  // motas: polvo quieto en el rayo y, al embocar, oro que sube girando
  const motes = (name, n, burst) => {
    const seed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = Math.sin((i + 1) * (12.9898 + k * 41.3) + burst * 3.1) * 43758.5453; seed[i * 3 + k] = v - Math.floor(v); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    const uAge = { value: 0 };
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
      name, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uT, uAge, uH: { value: s.rayH }, uR: { value: s.rayR }, uA: { value: new THREE.Color(s.gold) }, uB: { value: new THREE.Color(s.pale) } },
      vertexShader: `uniform float uT, uAge, uH, uR; varying float vK, vMix;
        void main() {
          vec3 q = position; vMix = q.z;
          ${burst
            ? `float a = uAge - q.x * 1.1, life = clamp(a / (1.2 + 0.7 * q.y), 0.0, 1.0), g = q.z * 6.2831 + a * (1.1 + q.y);
               float r = (0.12 + 0.6 * q.y) * smoothstep(0.0, 0.5, life), y = 0.05 + (1.0 + 1.3 * q.z) * life;
               vK = smoothstep(0.0, 0.12, life) * (1.0 - smoothstep(0.55, 1.0, life)) * step(0.0, a); float size = 0.03 + 0.035 * q.y;`
            : `float g = q.x * 6.2831 + uT * 0.05 * (q.y - 0.5), r = uR * sqrt(q.y), y = fract(q.z + uT * 0.012 * (0.5 + q.x)) * uH * 0.6;
               vK = 0.4 * smoothstep(0.0, 0.3, y) * (1.0 - smoothstep(uH * 0.35, uH * 0.6, y)); float size = 0.018 + 0.012 * q.x;`}
          vec4 m = modelViewMatrix * vec4(cos(g) * r, y, sin(g) * r, 1.0);
          gl_Position = projectionMatrix * m;
          gl_PointSize = clamp(size * projectionMatrix[1][1] * 420.0 / max(-m.z, 0.3), 1.0, 26.0);
        }`,
      fragmentShader: `varying float vK, vMix; uniform vec3 uA, uB;
        void main() { float d = length(gl_PointCoord - 0.5) * 2.0, a = vK * pow(max(0.0, 1.0 - d), 1.4); if (a < 0.01) discard; gl_FragColor = vec4(mix(uA, uB, vMix * 0.6) * a * 1.4, 1.0); }`,
    }));
    pts.name = name;
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    pts.raycast = () => {};
    group.add(pts);
    return { pts, uAge };
  };
  if (DUST[q]) motes('cup-dust', DUST[q], false);
  const gold = motes('cup-gold', COUNT[q], true);

  const { body, wing } = scarabGeometry(s, low);
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.34, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.4, transparent: true }); // transparente: así se pinta después del rayo, que si no lo vela
  // el brillo propio lleva el color de cada pieza: el oro no tiñe el lapislázuli
  metal.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;'); };
  metal.customProgramCacheKey = () => 'gcb-scarab';
  const bug = new THREE.Group(), wings = [1, -1].map((g) => {
    const hinge = new THREE.Group(), m = new THREE.Mesh(wing, metal);
    m.scale.x = g;
    hinge.position.set(g * SHOULDER[0], -SHOULDER[1], -0.12);
    hinge.add(m);
    bug.add(hinge);
    return { hinge, g };
  });
  bug.add(new THREE.Mesh(body, metal));
  bug.traverse((o) => { o.renderOrder = 4; o.raycast = () => {}; });
  bug.name = 'cup-scarab-bug';
  group.add(bug);

  let start = null, asked = false;
  const hide = () => { bug.visible = gold.pts.visible = false; uGlow.value = 0; };
  hide();
  return {
    group,
    /** La bola ha entrado: empieza en el siguiente update. */
    sink() { asked = true; },
    get active() { return asked || start !== null; },
    update(t, cam) {
      if (!still) uT.value = t % 3600;
      if (asked) { start = t; asked = false; }
      if (start !== null && t < start) start = null; // el hoyo ha vuelto a empezar
      if (start === null) return hide();
      const age = t - start, pose = scarabPose(age, still);
      uGlow.value = pose.glow;
      bug.visible = pose.scale > 0.001;
      gold.pts.visible = !still && age < 3.4;
      gold.uAge.value = age;
      bug.scale.setScalar(Math.max(0.001, pose.scale * SCARAB.size));
      bug.position.y = pose.y;
      if (cam) bug.rotation.y = Math.atan2(cam.x - group.position.x, cam.z - group.position.z); // de cara, para que se lea el emblema
      const beat = still ? 0 : 0.28 * Math.sin(age * SCARAB.flap * Math.PI * 2) * pose.open;
      for (const { hinge, g } of wings) {
        hinge.rotation.set(0, -g * (1 - pose.open) * 1.35 - g * beat, -g * (1 - pose.open) * 0.9);
        hinge.scale.setScalar(0.45 + 0.55 * pose.open);
      }
    },
    dispose: () => disposeDecor(group),
  };
}
