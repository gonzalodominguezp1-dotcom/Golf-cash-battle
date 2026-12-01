// «Antes» de la caldera (Paso V4): lo que hay hoy en el juego, copiado de environment.js sin tocarlo.
// - volcanoShell (environment.js ~1208-1323): pared de dentro (CylinderGeometry 120 x 16, BackSide), ladera de fuera
//   (rejilla 160 x 34 con la terraza del sendero), halo (sprite de 30 m) y 10 bocanadas de humo (icosaedros).
//   SIN la PointLight `under` (la luz del lago que ilumina la cámara desde abajo): el laboratorio no lleva luces
//   propias de los assets, y en el juego esa luz sigue igual (no se toca).
// - El lago de hoy (environment.js ~277-286): CircleGeometry(1.12, 64) escalado por rx/rz con lavaMaterial (lava.js).
// Solo desarrollo: no entra en el build.
import * as THREE from 'three';
import { lavaMaterial } from '../../game/render/lava.js';
import { softDotTexture } from '../../game/render/textures.js';

const RIM = 9;

// ruido de environment.js (copia)
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function pointInPoly(poly, x, z) {
  let ok = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) ok = !ok;
  }
  return ok;
}
function distPoly(poly, x, z) {
  if (pointInPoly(poly, x, z)) return 0;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const vx = bx - ax, vz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
    best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t));
  }
  return best;
}
function haloSprite(color, size) {
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDotTexture(), color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(size);
  return halo;
}

/**
 * La caldera de hoy: volcanoShell + el disco del lago. `v` = { cx, cz, rx, rz, slope } (calderaShapeOf), `lakeY` =
 * theme.waterLevel. Devuelve un Group con userData.wall.update(t) (halo, humo y lava, como el animado del hoyo).
 */
export function oldCaldera(course, v, lakeY, { withLake = true } = {}) {
  const g = new THREE.Group();
  const animated = [];
  const { cx, cz, rx, rz } = v;
  const lumpy = (x, z, y, amp) => 1 + (noise(x * 2.2 + 5, z * 2.2 + y * 0.18) - 0.5) * amp + (noise(x * 7, z * 7 + y * 0.6) - 0.5) * amp * 0.3;
  const emissive = (mat, k) => {
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor * smoothstep(0.35, 0.6, vColor.r - vColor.b) * ${k.toFixed(2)};`,
      );
    };
  };
  const rock = new THREE.Color(0x241b1d), hot = new THREE.Color(0xff5a14), c = new THREE.Color();

  // pared de dentro: de debajo del lago hasta el borde, abriéndose un poco
  const bottom = -5, H = RIM - bottom;
  const inner = new THREE.CylinderGeometry(1.08, 1, H, 120, 16, true).toNonIndexed();
  let pos = inner.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = y > H / 2 - 0.01 ? 1 : lumpy(x, z, y, 0.16);
    pos.setXYZ(i, x * rx * k, y + (y > H / 2 - 0.01 ? 0 : (noise(x * 3, z * 3) - 0.5) * 1.2), z * rz * k);
  }
  const falls = [0.35, 1.3, 2.15, 3.4, 4.2, 5.05, 5.8];
  let colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(z / rz, x / rx) + Math.PI;
    const h = (y + H / 2) / H;
    const fall = falls.some((f, j) => Math.abs(((a - f + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.03 && h < 0.55 + (j % 3) * 0.13);
    c.copy(rock).offsetHSL(0, 0, (noise(x * 0.4, z * 0.4 + y * 0.3) - 0.5) * 0.06 + h * 0.03);
    if (fall) c.copy(hot).lerp(new THREE.Color(0xffc040), 0.2 + noise(y * 0.5, a * 3) * 0.3);
    else if (h < 0.3) c.lerp(hot, (0.3 - h) * 1.6);
    c.toArray(colors, i * 3);
  }
  inner.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  inner.computeVertexNormals();
  const innerMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, side: THREE.BackSide });
  emissive(innerMat, 1.4);
  const wall = new THREE.Mesh(inner, innerMat);
  wall.position.set(cx, bottom + H / 2, cz);

  // ladera de fuera: anillo de rejilla del borde (q = 1.08·1.12) al pie
  const NA = 160, NR = 34, Q0 = 1.08, Q1 = 1.22, Q2 = 3;
  const opos = [], ocol = [], idx = [];
  for (let j = 0; j <= NR; j++) {
    for (let i = 0; i <= NA; i++) {
      const a = (i / NA) * Math.PI * 2;
      const qq = Q0 + (j / NR) * (Q2 - Q0);
      let y = qq < Q1 ? RIM + Math.sin(((qq - Q0) / (Q1 - Q0)) * Math.PI) * 0.6 : v.slope(qq);
      const k = j === 0 ? 1 : lumpy(Math.cos(a) * 3, Math.sin(a) * 3, qq * 4, 0.1);
      let x = cx + Math.cos(a) * rx * qq * k, z = cz + Math.sin(a) * rz * qq * k;
      y += j === 0 ? 0 : (noise(x * 0.35, z * 0.35) - 0.5) * 1.6;
      for (const t of course.tiers ?? []) {
        const near = t.poly.some(([px, pz]) => Math.hypot(px - x, pz - z) < 6) || pointInPoly(t.poly, x, z);
        if (near && qq > 1.3 && distPoly(t.poly, x, z) < 1.4 && y > t.h - 0.3) y = t.h - 0.3 - Math.max(0, distPoly(t.poly, x, z) - 1) * 2;
      }
      opos.push(x, y, z);
      const flow = [0.9, 2.6, 4.1, 5.4].some((f) => Math.abs(((a - f + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.02 + noise(qq * 3, f) * 0.03) && qq < 2.3;
      c.copy(rock).offsetHSL(0, 0, (noise(x * 0.5, z * 0.5) - 0.5) * 0.08);
      if (flow || qq < Q1 - 0.05) c.copy(hot).lerp(new THREE.Color(0xffb040), noise(x, z) * 0.4);
      ocol.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) {
    const a = j * (NA + 1) + i, b = a + NA + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  let outer = new THREE.BufferGeometry();
  outer.setAttribute('position', new THREE.Float32BufferAttribute(opos, 3));
  outer.setAttribute('color', new THREE.Float32BufferAttribute(ocol, 3));
  outer.setIndex(idx);
  outer = outer.toNonIndexed();
  outer.computeVertexNormals();
  const outerMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  emissive(outerMat, 1.2);
  const mountain = new THREE.Mesh(outer, outerMat);
  mountain.receiveShadow = true;
  g.add(wall, mountain);

  // halo del cráter (la PointLight `under` de hoy NO se copia: ver arriba)
  const glow = haloSprite(0xff7a2a, 30);
  glow.position.set(cx, RIM + 4, cz);
  glow.material.opacity = 0.3;
  // humo viejo (10 icosaedros) quitado: lo sustituye la erupción nueva (eruption.js), que va aparte
  g.add(glow);
  animated.push((t) => {
    glow.material.opacity = 0.26 + Math.sin(t * 0.8) * 0.05;
  });

  // lago de hoy: disco 1.12 con la lava de lava.js
  const lake = lavaMaterial({ flow: [0.15, 0.1], scale: 0.35, heat: -0.08 });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.12, 64), lake);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.set(rx, rz, 1);
  disc.position.set(cx, lakeY, cz);
  if (withLake) g.add(disc);
  animated.push((t) => (lake.uniforms.uTime.value = t));

  g.userData.wall = { update: (t) => animated.forEach((f) => f(t)) };
  return g;
}
