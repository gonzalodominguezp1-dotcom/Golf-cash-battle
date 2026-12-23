import * as THREE from 'three';
import { moverPos, windStrength } from '../physics.js';

// Lo que se ve de las piezas de física de El Valle de los Molinos Perdidos que no dibuja nadie más: los anillos de piedra
// que giran alrededor del hoyo, la balsa del abismo, el agua que arrastra (espuma que corre con la corriente y gira en
// el remolino), el viento del barranco (rachas que se ven más con las ráfagas), la corriente de aire que sube (hojas en
// espiral), las bocas de los túneles de la montaña, el aspecto de los bloques que se mueven (troncos péndulo, vagoneta
// y puertas de piedra) y la celebración del templo (chispas de oro, cristales que se encienden y fuentes). Solo visual:
// todo sale de los mismos datos y del mismo tiempo que la física (moverPos, windStrength, ángulo de los anillos), así
// lo que se ve es lo que choca.

const STONE = 0xf2eee4;
const GOLD = 0xe8b84a;

/** Ángulo (rad, sistema de la física) de un anillo en t; en three la rotación Y va al revés. */
export const ringAngle = (rg, t) => rg.speed * t + (rg.phase ?? 0);

function ringMesh(rg, y) {
  const group = new THREE.Group();
  group.position.set(rg.x, y, rg.z);
  const n = rg.n;
  const seg = ((2 * Math.PI * rg.r) / n) * 1.02;
  const solid = [];
  for (let k = 0; k < n; k++) {
    const mid = (2 * Math.PI * (k + 0.5)) / n;
    if (!(rg.gaps ?? []).some(([a, b]) => mid >= a && mid <= b)) solid.push(mid);
  }
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(seg, 0.38, 0.24), new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.7 }), solid.length);
  const cap = new THREE.InstancedMesh(new THREE.BoxGeometry(seg * 0.98, 0.05, 0.28), new THREE.MeshStandardMaterial({ color: GOLD, roughness: 0.35, metalness: 0.7, emissive: GOLD, emissiveIntensity: 0.12 }), solid.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  solid.forEach((a, i) => {
    // el tramo k va de pts[k] a pts[k+1]: su centro, a r·cos(medio) en la cuerda
    const rr = rg.r * Math.cos(Math.PI / n);
    q.setFromAxisAngle(up, -a + Math.PI / 2);
    body.setMatrixAt(i, m.compose(new THREE.Vector3(Math.cos(a) * rr, 0.19, Math.sin(a) * rr), q, one));
    cap.setMatrixAt(i, m.compose(new THREE.Vector3(Math.cos(a) * rr, 0.4, Math.sin(a) * rr), q, one));
  });
  body.castShadow = body.receiveShadow = true;
  group.add(body, cap);
  return group;
}

function raft(m) {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xa8713f, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x6e4526, roughness: 0.85 });
  const n = 5;
  for (let i = 0; i < n; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(m.w * 0.98, 0.1, (m.d / n) * 0.92), wood);
    plank.position.set(0, -0.05, -m.d / 2 + (m.d / n) * (i + 0.5));
    plank.castShadow = plank.receiveShadow = true;
    g.add(plank);
  }
  for (const sx of [-1, 1]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, m.d), dark);
    beam.position.set((sx * m.w) / 2.6, -0.14, 0);
    g.add(beam);
  }
  // globos de lona que la sostienen sobre el abismo
  const bag = new THREE.MeshStandardMaterial({ color: 0xfff1d6, roughness: 0.9 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), bag);
    b.position.set((sx * m.w) / 2.2, 1.6, (sz * m.d) / 2.2);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.6, 4), dark);
    rope.position.set((sx * m.w) / 2.2, 0.8, (sz * m.d) / 2.2);
    g.add(b, rope);
  }
  return g;
}

function pointsCloud(count, color, size, opacity = 0.9) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const mat = new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

const frac = (v) => v - Math.floor(v);

/** Centro y lados de una zona (cuadrilátero p o círculo x, z, r). */
function zoneInfo(zn) {
  if (!zn.p) return { cx: zn.x, cz: zn.z, r: zn.r };
  const cx = zn.p.reduce((s, p) => s + p[0], 0) / zn.p.length, cz = zn.p.reduce((s, p) => s + p[1], 0) / zn.p.length;
  const r = Math.max(...zn.p.map((p) => Math.hypot(p[0] - cx, p[1] - cz)));
  return { cx, cz, r };
}

/** Aspecto de un bloque que se mueve con `look`: tronco colgado, vagoneta o puerta de piedra. */
function moverLook(m) {
  const g = new THREE.Group();
  if (m.look === 'pendulum') {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, Math.max(m.w, m.d) + 0.5, 12), new THREE.MeshStandardMaterial({ color: 0x6e4a30, roughness: 0.9 }));
    log.rotation.z = Math.PI / 2;
    if (m.axis === 'x') log.rotation.set(Math.PI / 2, 0, 0);
    log.position.y = 0.3;
    log.castShadow = true;
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 4, 5), new THREE.MeshStandardMaterial({ color: 0xc9a46a }));
    rope.position.y = 2.6;
    g.add(log, rope);
  } else if (m.look === 'cart') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(m.w, 0.45, m.d), new THREE.MeshStandardMaterial({ color: 0x5a4a3e, roughness: 0.7, metalness: 0.3 }));
    body.position.y = 0.36;
    body.castShadow = true;
    const ore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0x8a6cff, emissive: 0x6a4cff, emissiveIntensity: 0.6 }));
    ore.position.y = 0.66;
    g.add(body, ore);
    const wheel = new THREE.MeshStandardMaterial({ color: 0x2e2a28, metalness: 0.5, roughness: 0.5 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10), wheel);
      w.rotation.z = Math.PI / 2;
      w.position.set((sx * m.w) / 2, 0.11, (sz * m.d) / 3);
      g.add(w);
    }
  } else if (m.look === 'gate') {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(m.w, 1.1, m.d), new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.8 }));
    slab.position.y = 0.55;
    slab.castShadow = slab.receiveShadow = true;
    const rune = new THREE.Mesh(new THREE.BoxGeometry(m.w * 1.02, 0.08, m.d * 0.5), new THREE.MeshStandardMaterial({ color: GOLD, emissive: GOLD, emissiveIntensity: 0.4 }));
    rune.position.y = 0.8;
    g.add(slab, rune);
  }
  return g;
}

/**
 * Crea los efectos del valle en la escena. lift(x, z): altura del suelo. moverGroups: los bloques del motor (se
 * ocultan los que tienen `look`, que se dibujan aquí). Devuelve { update(t), celebrate(t), dispose() }.
 */
export function buildValleFx(scene, course, lift, moverGroups = []) {
  const root = new THREE.Group();
  root.name = 'valle-fx';
  scene.add(root);

  const rings = (course.rings ?? []).map((rg) => {
    const g = ringMesh(rg, lift(rg.x, rg.z) + 0.001);
    root.add(g);
    return { rg, g };
  });

  const rafts = (course.platforms ?? []).map((m) => {
    const g = raft(m);
    root.add(g);
    return { m, g, y: lift(m.x, m.z) - 0.02 };
  });

  const looks = [];
  (course.movers ?? []).forEach((m, i) => {
    if (!m.look) return;
    if (moverGroups[i]) moverGroups[i].visible = false;
    const g = moverLook(m);
    root.add(g);
    looks.push({ m, g, y: lift(m.x, m.z) });
  });

  // espuma del agua que arrastra: puntos que corren con la corriente (y giran en el remolino)
  const currents = (course.currents ?? []).filter((c) => c.flow ? Math.hypot(...c.flow) > 0.1 : c.swirl);
  const PER = 5;
  const foam = pointsCloud(currents.length * PER, 0xffffff, 0.09, 0.85);
  root.add(foam);
  const foamInfo = currents.map((c) => ({ c, ...zoneInfo(c), y: lift(zoneInfo(c).cx, zoneInfo(c).cz) + 0.06 }));

  // viento: rachas que cruzan la zona
  const winds = (course.winds ?? []).map((w) => ({ w, ...zoneInfo(w), y: lift(zoneInfo(w).cx, zoneInfo(w).cz) + 0.5 }));
  const STREAKS = 24;
  const streaks = pointsCloud(Math.max(1, winds.length * STREAKS), 0xf4fbff, 0.07, 0.6);
  root.add(streaks);

  // corrientes de aire: hojas que suben en espiral
  const ups = (course.updrafts ?? []).map((u) => ({ u, y: lift(u.x, u.z) }));
  const LEAVES = 40;
  const leaves = pointsCloud(Math.max(1, ups.length * LEAVES), 0x9ad24a, 0.12, 0.95);
  root.add(leaves);

  // bocas de los túneles de la montaña: un pozo oscuro con su aro de piedra (entrada) y un arco (salida)
  const mouthMat = new THREE.MeshBasicMaterial({ color: 0x0b0906 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9a9184, roughness: 0.85 });
  for (const p of course.portals ?? []) {
    if (!p.hidden) continue;
    const ya = lift(...p.a);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(p.r * 1.05, 24), mouthMat);
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(p.a[0], ya + 0.012, p.a[1]);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(p.r * 1.12, 0.06, 6, 24), rimMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(p.a[0], ya + 0.02, p.a[1]);
    const yb = lift(...p.b);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.12, 6, 16, Math.PI), rimMat);
    const [ox, oz] = p.out ?? [1, 0];
    arch.position.set(p.b[0] - ox * 0.5, yb, p.b[1] - oz * 0.5);
    arch.rotation.y = Math.atan2(ox, oz) + Math.PI / 2;
    const dark = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16, 0, Math.PI), mouthMat);
    dark.position.copy(arch.position).add(new THREE.Vector3(-ox * 0.05, 0, -oz * 0.05));
    dark.rotation.y = arch.rotation.y;
    root.add(hole, rim, arch, dark);
  }

  // celebración: chispas de oro que suben del hoyo y fuentes alrededor de la isla
  const SPARKS = 160;
  const sparks = pointsCloud(SPARKS, 0xffd76a, 0.16, 0);
  root.add(sparks);
  const [hx, hz] = course.cup;
  const hy = lift(hx, hz);
  const sparkSeed = Array.from({ length: SPARKS }, (_, i) => [Math.sin(i * 12.9898) * 43758.5453, Math.sin(i * 78.233) * 12345.678].map(frac));
  let celebrateAt = null;
  let crystals = null;

  const pos = (pts) => pts.geometry.attributes.position;

  return {
    update(t) {
      for (const { rg, g } of rings) g.rotation.y = -ringAngle(rg, t);
      for (const { m, g, y } of rafts) {
        const p = moverPos(m, t);
        g.position.set(p.x, y, p.z);
      }
      for (const { m, g, y } of looks) {
        const p = moverPos(m, t);
        g.position.set(p.x, y, p.z);
        // el tronco se balancea: se inclina según la velocidad
        if (m.look === 'pendulum') {
          const tilt = Math.max(-0.5, Math.min(0.5, (m.axis === 'x' ? p.vx : -p.vz) * 0.25));
          if (m.axis === 'x') g.rotation.z = tilt;
          else g.rotation.x = tilt;
        }
      }
      // espuma
      const fp = pos(foam);
      foamInfo.forEach(({ c, cx, cz, r, y }, k) => {
        for (let i = 0; i < PER; i++) {
          const ph = frac(t * 0.35 + i / PER + k * 0.137);
          let x, z;
          if (c.swirl) {
            const a = t * (c.swirl / Math.max(0.3, r)) + (i * Math.PI * 2) / PER;
            const rr = r * (0.3 + 0.6 * ph);
            x = c.x + Math.cos(a) * rr;
            z = c.z + Math.sin(a) * rr;
          } else {
            const [fx, fz] = c.flow, f = Math.hypot(fx, fz);
            const along = (ph - 0.5) * r * 1.6, side = (frac(i * 0.618 + k * 0.31) - 0.5) * r * 0.9;
            x = cx + (fx / f) * along - (fz / f) * side;
            z = cz + (fz / f) * along + (fx / f) * side;
          }
          fp.setXYZ(k * PER + i, x, y, z);
        }
      });
      fp.needsUpdate = true;
      // rachas de viento
      const sp = pos(streaks);
      winds.forEach(({ w, cx, cz, r, y }, k) => {
        const s = windStrength(w, t);
        streaks.material.opacity = Math.min(0.85, 0.15 + s * 0.17);
        for (let i = 0; i < STREAKS; i++) {
          const ph = frac(t * (0.25 + s * 0.12) + i * 0.618);
          const side = (frac(i * 0.377) - 0.5) * r * 1.6;
          const along = (ph - 0.5) * r * 2;
          const [dx, dz] = w.dir;
          sp.setXYZ(k * STREAKS + i, cx + dx * along - dz * side, y + frac(i * 0.21) * 1.4, cz + dz * along + dx * side);
        }
      });
      sp.needsUpdate = true;
      // hojas en la corriente de aire
      const lp = pos(leaves);
      ups.forEach(({ u, y }, k) => {
        for (let i = 0; i < LEAVES; i++) {
          const ph = frac(t * 0.22 + i / LEAVES);
          const a = t * 2.2 + i * 2.39;
          const rr = u.r * (0.35 + 0.5 * frac(i * 0.61));
          lp.setXYZ(k * LEAVES + i, u.x + Math.cos(a) * rr, y + 0.2 + ph * 4.5, u.z + Math.sin(a) * rr);
        }
      });
      lp.needsUpdate = true;
      // celebración
      if (celebrateAt !== null) {
        const e = t - celebrateAt;
        const sp2 = pos(sparks);
        for (let i = 0; i < SPARKS; i++) {
          const [a, b] = sparkSeed[i];
          const life = frac(e * 0.45 + a);
          const ang = b * Math.PI * 2 + e * 0.6;
          const r = 0.3 + life * (2.5 + a * 3);
          sp2.setXYZ(i, hx + Math.cos(ang) * r, hy + 0.2 + life * (4 + b * 3) - life * life * 2, hz + Math.sin(ang) * r);
        }
        sp2.needsUpdate = true;
        sparks.material.opacity = Math.max(0, Math.min(1, e * 2) * (1 - Math.max(0, e - 6) / 2));
        // los cristales se encienden poco a poco
        if (crystals === null) {
          crystals = [];
          scene.traverse((o) => {
            if (o.isMesh && /crystal/.test(o.name) && o.material?.emissive) crystals.push({ m: o.material, base: o.material.emissiveIntensity });
          });
        }
        for (const c of crystals) c.m.emissiveIntensity = c.base * (1 + 2.5 * Math.min(1, e / 2.5) * (0.8 + 0.2 * Math.sin(e * 6)));
        if (e > 8) {
          celebrateAt = null;
          sparks.material.opacity = 0;
          for (const c of crystals) c.m.emissiveIntensity = c.base;
        }
      }
    },
    /** La bola ha entrado: chispas de oro, cristales que se encienden. */
    celebrate(t) {
      celebrateAt = t;
    },
    dispose() {
      root.removeFromParent();
      root.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    },
  };
}
