// Tentáculos y mar para las fotos de comprobación de build_barco.py: los coloca el mismo código del juego (assets/kraken.js).
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { COURSES } from '../../../src/game/courses.js';
import { THEMES } from '../../../src/game/themes.js';
import { BLADE_HALF } from '../../../src/game/physics.js';
import { darVidaBarco, makeStrikeTentacle } from '../../../src/game/render/assets/kraken.js';

const TAU = Math.PI * 2;
const course = COURSES.find((c) => c.name === 'El Barco del Kraken'), out = [], wm0 = course.windmills[0];
const T = 0.4; // s: babor golpea, estribor en alto
// un golpe de babor entero, en segundos desde que la física cierra el paso (fotos golpe_NN y golpeb_NN)
const GOLPE = [-1.2, -0.7, -0.4, -0.28, -0.2, -0.14, -0.08, -0.03, 0.04, 0.1, 0.5, 1.1, 1.25, 1.4, 1.6];
function dump(mesh, extra = {}) {
  const g = mesh.geometry, p = [], n = [], v = new THREE.Vector3(), w = new THREE.Vector3();
  mesh.skeleton.bones.forEach((b) => b.matrixWorld.copy(b.matrix));
  mesh.skeleton.update();
  mesh.bindMatrixInverse.identity();
  for (let i = 0; i < g.attributes.position.count; i++) {
    v.fromBufferAttribute(g.attributes.position, i);
    w.fromBufferAttribute(g.attributes.normal, i).multiplyScalar(0.001).add(v);
    mesh.applyBoneTransform(i, v);
    mesh.applyBoneTransform(i, w);
    p.push(v.x, v.y, v.z);
    w.sub(v).normalize();
    n.push(w.x, w.y, w.z);
  }
  out.push({ p, n, c: [...g.attributes.color.array], t: [...g.index.array], ...extra });
}
for (const wm of course.windmills) {
  const m = makeStrikeTentacle(wm, { level: 'high' });
  m.update(T, null, null);
  dump(m.group.children[0], { quieto: true });
  const cierre = (TAU / wm0.blades - BLADE_HALF - (wm0.phase ?? 0)) / wm0.speed;
  GOLPE.forEach((d, cuadro) => {
    m.update(cierre + d, null, null);
    dump(m.group.children[0], { cuadro });
  });
}
const root = new THREE.Group();
root.userData.kraken = process.argv[3];
const vida = darVidaBarco(root, course, THEMES.barco, { level: 'high' });
vida.update(T, null, null);
vida.group.traverse((o) => o.isSkinnedMesh && dump(o));
// mar de mentira: las mismas olas, sin el sombreador
const g = new THREE.PlaneGeometry(260, 260, 200, 200).rotateX(-Math.PI / 2), pos = g.attributes.position, c = [];
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i), z = pos.getZ(i);
  const h = 0.2 * Math.sin((x * 0.8 + z * 0.6) * 0.42) + 0.12 * Math.sin((-x * 0.45 + z * 0.89) * 0.67) + 0.07 * Math.sin((x * 0.97 - z * 0.26) * 1.15);
  pos.setY(i, -2.6 + h);
  c.push(0.012 + h * 0.05 + 0.02, 0.12 + h * 0.2, 0.15 + h * 0.2);
}
g.computeVertexNormals();
out.push({ mar: true, p: [...pos.array], n: [...g.attributes.normal.array], c: c.map((q) => Math.max(0.005, q)), t: [...g.index.array] });
writeFileSync(process.argv[2], JSON.stringify(out));
