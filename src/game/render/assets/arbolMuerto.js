// Árbol muerto de La Mansión Encantada (course.trees): el tronco contra el que rebota la bola que salta. Seco, retorcido,
// con una cara tallada que brilla hacia la rampa (+x). A la altura del vuelo el tronco mide t.r, como el choque.
// Una malla de corteza y otra, sin luces, para la cara. Las raíces bajan hasta el fondo de la fosa. Sin rng: siempre igual.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROOT_Y = -1.8; // las raíces llegan al fondo de la fosa

/** Rama: tubo que se afina por una curva; el color va de `from` a `to` de la base a la punta. */
function limb(points, r0, r1, radial, from, to) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const rings = (points.length - 1) * 3;
  const geo = new THREE.TubeGeometry(curve, rings, 1, radial, false);
  const pos = geo.attributes.position;
  const color = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), center = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const k = i / rings;
    curve.getPointAt(k, center);
    const r = r0 + (r1 - r0) * k;
    for (let j = 0; j <= radial; j++) {
      const n = i * (radial + 1) + j;
      // surcos de la corteza: solo hacia dentro, para no salirse del choque
      const groove = j % 2 ? 0.86 : 1;
      v.fromBufferAttribute(pos, n).sub(center).multiplyScalar(r * groove).add(center);
      pos.setXYZ(n, v.x, v.y, v.z);
      c.copy(from).lerp(to, k).multiplyScalar(j % 2 ? 0.6 : 1);
      c.toArray(color, n * 3);
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Trozo plano de la cara: polígono en el plano (z, y), a x del eje del tronco, curvado con él. */
function carve(points, r) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geo = new THREE.ShapeGeometry(shape);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getX(i), y = pos.getY(i);
    pos.setXYZ(i, Math.sqrt(Math.max(0, r * r - z * z)) + 0.02, y, -z);
  }
  return geo;
}

export function makeBounceTree(t, colors) {
  const { r, h } = t;
  const bark = new THREE.Color(colors.bark), dark = new THREE.Color(colors.dark), moss = new THREE.Color(colors.moss);
  const parts = [
    // tronco: recto hasta pasar la altura de los saltos; luego se tuerce
    limb([[0, ROOT_Y, 0], [0, 0, 0], [0, 1, 0], [0, 1.9, 0], [-0.1, h, 0.1], [0.1, h + 0.9, -0.1]], r * 1.03, r * 0.72, 14, moss, bark),
  ];
  // raíces, por debajo del suelo
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3, x = Math.cos(a), z = Math.sin(a);
    parts.push(limb([[x * r * 0.5, -0.2, z * r * 0.5], [x * r * 1.1, -0.8, z * r * 1.1], [x * r * 1.5, ROOT_Y, z * r * 1.5]], r * 0.32, r * 0.1, 6, moss, dark));
  }
  // ramas peladas como garras: [giro, altura de salida, largo, alto de la punta]
  for (const [a, y, len, up] of [[0.5, h - 0.1, 2.3, 1.5], [1.9, h + 0.3, 2, 1.9], [3.2, h - 0.2, 2.5, 1.2], [4.3, h + 0.5, 1.9, 2.1], [5.5, h + 0.1, 2.2, 1.7]]) {
    const x = Math.cos(a), z = Math.sin(a), at = (k, dy, side = 0) => [x * len * k - z * side, y + dy, z * len * k + x * side];
    parts.push(limb([at(0.05, -0.1), at(0.35, up * 0.25, 0.12), at(0.65, up * 0.75, -0.12), at(1, up)], r * 0.34, 0.03, 7, bark, dark));
    parts.push(limb([at(0.55, up * 0.55, -0.08), at(0.85, up * 0.55, 0.4), at(1.1, up * 0.8, 0.6)], r * 0.14, 0.02, 5, bark, dark));
    parts.push(limb([at(0.4, up * 0.32, 0.1), at(0.6, up * 0.95, -0.4), at(0.75, up * 1.35, -0.55)], r * 0.13, 0.02, 5, bark, dark));
  }
  const group = new THREE.Group();
  group.name = 'arbol-muerto';
  const trunk = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a2238 }));
  trunk.castShadow = trunk.receiveShadow = true;
  parts.forEach((g) => g.dispose());
  const eye = (s) => [[s * 0.1, 1.72], [s * 0.4, 1.95], [s * 0.36, 1.62], [s * 0.2, 1.56]];
  const face = [
    carve(eye(1), r), carve(eye(-1), r), carve([[0, 1.55], [0.07, 1.38], [-0.07, 1.38]], r),
    carve([[-0.42, 1.24], [-0.24, 1.14], [-0.16, 1.22], [-0.06, 1.12], [0.06, 1.22], [0.16, 1.12], [0.26, 1.16], [0.42, 1.26], [0.3, 0.96], [0.14, 0.86], [0.06, 0.95], [-0.08, 0.84], [-0.28, 0.94]], r),
  ];
  const glow = new THREE.Mesh(mergeGeometries(face), new THREE.MeshBasicMaterial({ color: new THREE.Color(colors.glow).multiplyScalar(1.4), side: THREE.DoubleSide }));
  face.forEach((g) => g.dispose());
  group.add(trunk, glow);
  return group;
}
