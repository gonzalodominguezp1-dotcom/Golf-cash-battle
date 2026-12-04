// «Antes» del decorado (farolillos, guirnalda, estrellas, motas y nubes): lo que había en el juego hasta el 2026-12-01,
// copiado de environment.js (makeLantern, makeTorch, festoon, theme.stars, theme.floaters y la rama antigua de
// theme.clouds). Solo desarrollo: no entra en el build.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CUP_R, WALL_HALF } from '../../game/physics.js';
import { crateTexture, softDotTexture, stripeTexture } from '../../game/render/textures.js';

export const OLD_LANTERN_COLORS = [0xff4a3d, 0xffb020, 0xff5fb0, 0xffe066, 0x5fd8ff];

function haloSprite(color, size) {
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTexture(), color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(size);
  return halo;
}

/** Farolillo de hoy (sin la PointLight: el laboratorio la pone igual en los dos lados). */
function oldLantern({ x, y, z, i }) {
  const g = new THREE.Group();
  const color = OLD_LANTERN_COLORS[i % OLD_LANTERN_COLORS.length];
  const postMat = new THREE.MeshLambertMaterial({ color: 0x2a2a33 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.5, 8), postMat);
  post.position.y = 0.75;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.04), postMat);
  arm.position.set(0.18, 1.48, 0);
  const paper = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.6, roughness: 0.6 }));
  paper.scale.y = 1.25;
  paper.position.set(0.34, 1.26, 0);
  const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.05, 10), postMat);
  capTop.position.set(0.34, 1.48, 0);
  const halo = haloSprite(color, 1.3);
  halo.position.copy(paper.position);
  g.add(post, arm, paper, capTop, halo);
  g.userData = { halo, phase: i * 1.7 };
  g.position.set(x, y, z);
  return g;
}

/** Farolillos de hoy con su parpadeo. (En el juego los postes y los papeles van juntos por material: bakeStatic.) */
export function oldLanterns(spots) {
  const group = new THREE.Group();
  const lamps = spots.map(oldLantern);
  group.add(...lamps);
  return {
    group,
    update: (t) => {
      for (const l of lamps) {
        const f = 1 + Math.sin(t * 9 + l.userData.phase) * 0.06 + Math.sin(t * 23 + l.userData.phase * 3) * 0.04;
        l.userData.halo.material.opacity = 0.55 * f;
      }
    },
  };
}

/** Antorcha de antes (makeTorch), sin la PointLight: el laboratorio la pone igual en los dos lados. */
function oldTorch({ x, y, z }) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.4, 6), new THREE.MeshLambertMaterial({ color: 0x7a4a24, flatShading: true }));
  pole.position.y = 0.7;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.22, 8), new THREE.MeshLambertMaterial({ color: 0x4a2c14, flatShading: true }));
  cup.position.y = 1.45;
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 8), new THREE.MeshBasicMaterial({ color: 0xffb030 }));
  flame.geometry.translate(0, 0.16, 0);
  flame.position.y = 1.55;
  flame.userData.keep = true; // se anima: no se junta con el resto
  const halo = haloSprite(0xff7a20, 1.4);
  halo.position.y = 1.7;
  g.add(pole, cup, flame, halo);
  g.userData = { halo, flame, phase: x * 3 + z };
  g.position.set(x, y, z);
  return g;
}

/** Antorchas de antes con su parpadeo. (En el juego los palos y los cuencos iban juntos por material: bakeStatic.) */
export function oldTorches(spots) {
  const group = new THREE.Group();
  const torches = spots.map(oldTorch);
  group.add(...torches);
  return {
    group,
    update: (t) => {
      for (const { userData: u } of torches) {
        const f = 1 + Math.sin(t * 9 + u.phase) * 0.06 + Math.sin(t * 23 + u.phase * 3) * 0.04;
        u.halo.material.opacity = 0.55 * f;
        u.flame.scale.set(1, f * 1.1, 1);
      }
    },
  };
}

/** Guirnalda de hoy. */
export function oldFestoon(spots) {
  const g = new THREE.Group();
  const lamps = spots.map((s) => new THREE.Vector3(s.x, s.y, s.z));
  const bulbGeo = new THREE.SphereGeometry(0.045, 6, 4);
  const mats = OLD_LANTERN_COLORS.map((color) => new THREE.MeshBasicMaterial({ color }));
  const wire = [];
  for (let i = 0; i < lamps.length; i++) {
    const a = lamps[i], b = lamps[(i + 1) % lamps.length];
    if (a.distanceTo(b) > 6) continue;
    const n = 7;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const p = new THREE.Vector3().lerpVectors(a, b, t);
      p.y += 1.5 - Math.sin(t * Math.PI) * 0.35;
      wire.push(p);
      if (k > 0 && k < n) {
        const bulb = new THREE.Mesh(bulbGeo, mats[(i + k) % mats.length]);
        bulb.position.copy(p).y -= 0.05;
        g.add(bulb);
      }
    }
  }
  const segs = [];
  for (let i = 0; i + 1 < wire.length; i++) if (wire[i].distanceTo(wire[i + 1]) < 1.2) segs.push(wire[i], wire[i + 1]);
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segs), new THREE.LineBasicMaterial({ color: 0x222222 })));
  return g;
}

/** Estrellas de hoy (500 puntos blancos que parpadean a la vez). `scale` encoge la bóveda y el punto por igual. */
export function oldStars(rng, scale = 1) {
  const n = 500, R = 170 * scale;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, y = 0.12 + rng() * 0.88, r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r * R, y * R, Math.sin(a) * r * R], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.9 * scale, sizeAttenuation: true, fog: false, transparent: true }));
  return { points, update: (t) => (points.material.opacity = 0.75 + Math.sin(t * 2) * 0.2) };
}

/** Motas de hoy (theme.floaters): luciérnagas, motas de neón, brasas u hojas, todas con el mismo punto cuadrado. */
export function oldMotes(rng, fl) {
  const n = fl.count, H = 14;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([(rng() - 0.5) * 40, rng() * H, (rng() - 0.5) * 40], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: fl.color, size: fl.size, transparent: true, opacity: 0.9, depthWrite: false });
  if (fl.glow) mat.blending = THREE.AdditiveBlending;
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  return {
    points,
    update: (t, dt) => {
      const p = g.attributes.position;
      for (let i = 0; i < n; i++) {
        let y = p.getY(i) + dt * fl.speed * (1 + (i % 5) * 0.2);
        if (y < 0) y += H;
        if (y > H) y -= H;
        p.setY(i, y);
        p.setX(i, p.getX(i) + Math.sin(t + i) * dt * 0.25);
        p.setZ(i, p.getZ(i) + Math.cos(t * 0.7 + i) * dt * 0.15);
      }
      p.needsUpdate = true;
      if (fl.glow) mat.opacity = 0.7 + Math.sin(t * 3) * 0.25;
    },
  };
}

/** Nubes de hoy (la rama antigua: todos los temas menos neón y meadowDay). 12 mallas. */
export function oldClouds(rng, theme) {
  const low = !!theme.lowClouds;
  const mat = new THREE.MeshLambertMaterial({ color: theme.clouds, emissive: theme.clouds, emissiveIntensity: low ? 0.45 : 0.3 });
  const group = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const n = 3 + Math.floor(rng() * 4);
    const parts = [];
    for (let k = 0; k < n; k++) {
      const r = (1.5 + rng() * 2) * (low ? 1.5 : 1);
      const geo = new THREE.IcosahedronGeometry(r, 2);
      geo.scale(1, 0.62, 1);
      geo.translate(k * 2 - n, rng() * 1 + (k > 0 && k < n - 1 ? 0.6 : 0), rng() * 1.5);
      parts.push(geo);
    }
    const g = new THREE.Mesh(mergeGeometries(parts), mat);
    const a = rng() * Math.PI * 2, r = low ? 45 + rng() * 55 : 50 + rng() * 60;
    g.position.set(Math.cos(a) * r, low ? 11 + rng() * 14 : 18 + rng() * 22, Math.sin(a) * r);
    g.userData.speed = 0.4 + rng() * 0.6;
    group.add(g);
  }
  return {
    group,
    update: (t, dt) => {
      for (const c of group.children) {
        c.position.x += c.userData.speed * dt;
        if (c.position.x > 120) c.position.x = -120;
      }
    },
  };
}

const hash2 = (x, z) => {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Volcán de fondo de antes (volcanoBackdrop), con la base en y = 0 y sin la PointLight. */
export function oldBackVolcano() {
  const H = 15, R = 17, rTop = 3;
  const geo = new THREE.CylinderGeometry(rTop, R, H, 28, 8, true).toNonIndexed();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + (noise2(x * 0.5 + 9, z * 0.5 + y * 0.3) - 0.5) * 0.35;
    if (y < H / 2 - 0.01) pos.setXYZ(i, x * k, y, z * k);
  }
  const flows = [0.6, 2.2, 3.9, 4.75, 5.5];
  const colors = new Float32Array(pos.count * 3);
  const rock = new THREE.Color(0x2a2022), hot = new THREE.Color(0xff5a14), c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const mid = (get) => (get(i) + get(i + 1) + get(i + 2)) / 3;
    const x = mid((k) => pos.getX(k)), y = mid((k) => pos.getY(k)), z = mid((k) => pos.getZ(k));
    const a = Math.atan2(z, x) + Math.PI, h = (y + H / 2) / H;
    const inFlow = flows.some((f) => Math.abs(((a - f + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.05 + (1 - h) * 0.07);
    c.copy(rock).offsetHSL(0, 0, (hash2(i, 7) - 0.5) * 0.06);
    if (inFlow && h > 0.15) c.copy(hot).lerp(new THREE.Color(0xffc040), h * 0.6);
    else if (h > 0.9) c.lerp(hot, (h - 0.9) * 6);
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor * smoothstep(0.35, 0.6, vColor.r - vColor.b) * 2.2;',
    );
  };
  const cone = new THREE.Mesh(geo, mat);
  cone.position.y = H / 2;
  const crater = new THREE.Mesh(new THREE.CircleGeometry(rTop * 0.95, 24), new THREE.MeshBasicMaterial({ color: 0xff6a1a }));
  crater.rotation.x = -Math.PI / 2;
  crater.position.y = H - 0.4;
  const glow = haloSprite(0xff5a14, 12);
  glow.position.y = H + 1.5;
  const group = new THREE.Group();
  group.add(cone, crater, glow);
  return {
    group,
    update: (t) => {
      glow.material.opacity = 0.45 + Math.sin(t * 2.3) * 0.1;
      crater.material.color.setHSL(0.05 + Math.sin(t * 1.3) * 0.015, 1, 0.55);
    },
  };
}

/** Halo del hoyo de antes (lavaCrater, course.js): un cilindro abierto naranja. */
export function oldCupHalo() {
  const glow = new THREE.Mesh(
    new THREE.CylinderGeometry(CUP_R * 0.9, CUP_R, 0.9, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  glow.position.y = 0.45;
  const group = new THREE.Group();
  group.add(glow);
  return { group, update: (t) => (glow.material.opacity = 0.14 + (0.5 + Math.sin(t * 2.4) * 0.5) * 0.14) };
}

/** Cráter del hoyo (lavaCrater) sin el halo ni la luz: no cambia, se ve igual en los dos lados. */
export function cupCrater() {
  const g = new THREE.Group();
  const flat = (geo, material, y) => {
    const m = new THREE.Mesh(geo, material);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    g.add(m);
    return m;
  };
  flat(new THREE.RingGeometry(CUP_R + 0.03, CUP_R + 0.42, 40), new THREE.MeshStandardMaterial({ color: 0x1c1416, roughness: 1 }), 0.0115);
  flat(new THREE.RingGeometry(CUP_R + 0.2, CUP_R + 0.3, 48), new THREE.MeshBasicMaterial({ color: 0xff6a1a }), 0.012);
  flat(new THREE.CircleGeometry(CUP_R, 32), new THREE.MeshBasicMaterial({ color: 0xffa030 }), 0.011);
  flat(new THREE.RingGeometry(CUP_R, CUP_R + 0.035, 40), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.013);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (i % 3) * 0.2, len = 0.35 + (i % 4) * 0.18, r = CUP_R + 0.4 + len / 2;
    const crack = flat(new THREE.PlaneGeometry(0.04, len), new THREE.MeshBasicMaterial({ color: 0xff5a14 }), 0.0125);
    crack.rotation.z = -a;
    crack.position.x = Math.cos(a) * r;
    crack.position.z = Math.sin(a) * r;
  }
  return g;
}

// ---------- obstáculos de antes (course.js), sin la sombra de contacto de la seta: el laboratorio la pone en los dos lados ----------
const OLD_WALL_H = 0.32;
const OLD_BUMPER_COLORS = [0x4b7bec, 0xff6b6b, 0xffc145, 0x9b59b6];
function oldOutline(mesh, grow = 0.03) {
  const o = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: 0x1a1a1a, side: THREE.BackSide, transparent: true }));
  const s = mesh.geometry.boundingSphere ?? (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere);
  o.scale.setScalar(1 + grow / Math.max(0.05, s.radius));
  mesh.add(o);
}
const isNight = (theme) => theme.sunIntensity < 2;

export function oldBumper(r, theme, i) {
  const g = new THREE.Group(), night = isNight(theme);
  const color = theme.lava ? 0x2e2224 : OLD_BUMPER_COLORS[i % OLD_BUMPER_COLORS.length];
  const stemMat = theme.lava
    ? new THREE.MeshStandardMaterial({ color: 0x1e1618, roughness: 1, flatShading: true, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xfff3dc, roughness: 0.7, transparent: true });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, 0.3, theme.lava ? 7 : 32), stemMat);
  stem.position.y = 0.15;
  const neon = theme.neon?.[i % theme.neon.length];
  const topMat = theme.neon
    ? new THREE.MeshStandardMaterial({ color: neon, emissive: neon, emissiveIntensity: 0.55, roughness: 0.3, transparent: true })
    : theme.lava
      ? new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive: 0xff4a10, emissiveIntensity: 0.35, flatShading: true, transparent: true })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.3, emissive: color, emissiveIntensity: night ? 0.45 : 0.08, transparent: true });
  const top = new THREE.Mesh(new THREE.SphereGeometry(r * 1.25, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), topMat);
  top.scale.y = 0.6;
  top.position.y = 0.3;
  oldOutline(top);
  oldOutline(stem);
  const dotGeos = [];
  for (let k = 0; k < 5; k++) {
    const d = new THREE.SphereGeometry(r * 0.18, 10, 6), a = (k / 5) * Math.PI * 2;
    d.scale(1, 0.5, 1);
    d.translate(Math.cos(a) * r * 0.75, 0.3 + r * 0.42, Math.sin(a) * r * 0.75);
    dotGeos.push(d);
  }
  const dotMat = theme.lava
    ? new THREE.MeshStandardMaterial({ color: 0xff6a1a, emissive: 0xff5a14, emissiveIntensity: 1.6, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: night ? 0.35 : 0.15, transparent: true });
  g.add(stem, top, new THREE.Mesh(mergeGeometries(dotGeos), dotMat));
  return g;
}

export function oldSpinner(len, theme) {
  const g = new THREE.Group(), neon = theme.neon;
  const tex = neon ? stripeTexture('#' + new THREE.Color(neon[1]).getHexString(), '#111122') : stripeTexture('#ff4b3e', '#ffffff');
  tex.repeat.set(len * 2, 1);
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(len, OLD_WALL_H, WALL_HALF * 2),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, transparent: true, ...(neon ? { emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.5 } : {}) }),
  );
  bar.position.y = OLD_WALL_H / 2 + 0.02;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, OLD_WALL_H * 2, 16), new THREE.MeshStandardMaterial({ color: 0x3d3d5c, metalness: 0.4, roughness: 0.4, transparent: true }));
  hub.position.y = OLD_WALL_H;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 8), new THREE.MeshStandardMaterial({ color: 0xffc145, emissive: 0xffa020, emissiveIntensity: isNight(theme) ? 0.35 : 0.2, transparent: true }));
  cap.position.y = OLD_WALL_H * 2;
  oldOutline(hub);
  g.add(bar, hub, cap);
  return g;
}

export function oldMover(w, d) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, d), new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.6, transparent: true }));
  mesh.position.y = 0.21;
  oldOutline(mesh);
  return new THREE.Group().add(mesh);
}

/** Montañas lejanas de antes (distantMountains de environment.js, copia exacta; 96 tiradas de rng). Devuelve un grupo. */
export function oldDistantMountains(color, rng) {
  const parts = [];
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = ((i + rng() * 0.6) / n) * Math.PI * 2, r = 88 + rng() * 22;
    const h = 16 + rng() * 14, w = 16 + rng() * 14;
    const cone = new THREE.ConeGeometry(w, h, 6, 1);
    cone.rotateY(rng() * 3);
    cone.scale(1 + rng() * 0.6, 1, 1);
    cone.translate(Math.cos(a) * r, h / 2 - 3, Math.sin(a) * r);
    parts.push(cone);
  }
  return new THREE.Group().add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ color })));
}

/** Lo que rodea hoy al hoyo: un aro blanco (o neón) y, con lava, roca, anillo y grietas. Con el hoyo en el origen. */
export function oldCupRim(theme) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(CUP_R, CUP_R + 0.035, 40), new THREE.MeshBasicMaterial({ color: theme.neon ? theme.neon[0] : 0xffffff }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.003;
  g.add(ring);
  if (theme.lava) {
    const crater = cupCrater();
    // sin el aro ni el fondo de la maqueta: aquí solo cuenta lo que rodea al hoyo
    for (const m of [...crater.children]) if (m.geometry.type === 'CircleGeometry' || (m.geometry.type === 'RingGeometry' && m.geometry.parameters.innerRadius === CUP_R)) crater.remove(m);
    crater.position.y = -0.0105;
    g.add(crater);
  }
  return g;
}
