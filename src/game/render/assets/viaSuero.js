import * as THREE from 'three';
import { BALL_R, tubeTable } from '../../physics.js';

// La vía de suero de La Gran Operación (theme.decor.portal.kind = 'drip'): el tubo de portals dibujado como goma transparente
// con líquido azul, burbujas que corren hacia la salida y dos racores de acero. Sigue el recorrido que hace la bola.

export const DRIP_R = BALL_R + 0.09;
export const DRIP_CALLS = 5;

/** liftA y liftB: altura del suelo en la boca y en la salida (course.liftTracks). */
export function makeDrip(scene, portal, { liftA = 0, liftB = 0, level = 'high', style = {}, still = false } = {}) {
  const table = tubeTable(portal), group = new THREE.Group(), low = level === 'low';
  group.name = 'via-suero';
  const pts = table.pts.map((p) => new THREE.Vector3(p.x, p.y + liftA + (liftB - liftA) * (p.s / table.length), p.z));
  const curve = new THREE.CatmullRomCurve3(pts), seg = low ? 48 : 96;
  const liquid = new THREE.Color(style.in ?? 0x7fd8ff);
  const skin = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, DRIP_R, low ? 8 : 14), new THREE.MeshStandardMaterial({ color: 0xe6fbff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.3, depthWrite: false }));
  const core = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, DRIP_R * 0.82, low ? 6 : 10), new THREE.MeshStandardMaterial({ color: liquid, emissive: liquid, emissiveIntensity: 0.18, roughness: 0.3, transparent: true, opacity: 0.32, depthWrite: false }));
  core.renderOrder = 1; skin.renderOrder = 2;
  const n = low ? 6 : 16, bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }), n);
  bubbles.frustumCulled = false;
  const steel = new THREE.MeshStandardMaterial({ color: 0xc4ced4, roughness: 0.28, metalness: 0.75 });
  // la boca: aro de acero a ras de suelo del tamaño exacto de lo que se traga la bola, y su pozo
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(portal.r, 0.06, 10, 36).rotateX(-Math.PI / 2), steel);
  mouth.position.set(portal.a[0], liftA + 0.03, portal.a[1]);
  const well = new THREE.Mesh(new THREE.CircleGeometry(portal.r, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0c3a52 }));
  well.position.set(portal.a[0], liftA + 0.014, portal.a[1]);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(DRIP_R + 0.07, DRIP_R + 0.04, 0.3, 20, 1, true).rotateX(Math.PI / 2), steel);
  const end = pts.at(-1);
  spout.position.copy(end);
  spout.lookAt(end.x + portal.out[0], end.y, end.z + portal.out[1]);
  group.add(core, skin, bubbles, mouth, well, spout);
  group.traverse((o) => { o.raycast = () => {}; });
  scene.add(group);
  const m = new THREE.Matrix4(), at = new THREE.Vector3();
  const update = (t) => {
    for (let i = 0; i < n; i++) {
      const u = (i / n + (still ? 0 : t * 0.05) + (i % 3) * 0.011) % 1, r = 0.03 + 0.02 * ((i * 7) % 3);
      curve.getPoint(u, at);
      m.makeScale(r, r, r).setPosition(at.x + 0.06 * Math.sin(i * 2.4), at.y + 0.06 * Math.cos(i * 1.7), at.z);
      bubbles.setMatrixAt(i, m);
    }
    bubbles.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { group, update };
}
