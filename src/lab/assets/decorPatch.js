// «Antes» del decorado (farolillos, guirnalda, estrellas, motas y nubes): lo que había en el juego hasta el 2026-12-01,
// copiado de environment.js (makeLantern, makeTorch, festoon, theme.stars, theme.floaters y la rama antigua de
// theme.clouds). Solo desarrollo: no entra en el build.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { softDotTexture } from '../../game/render/textures.js';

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
