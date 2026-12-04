// «Antes» de las rampas para el laboratorio: copia exacta de buildRamp de src/game/render/course.js (2026-12-02).
// Única diferencia: no añade el grupo a la escena; lo devuelve junto a la textura de flechas que anima el juego
// (offset.y = -t * 0.9).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { chevronTexture, stripeTexture } from '../../game/render/textures.js';

/** Rampa: cuña de hierro oscuro, cubierta con flechas y franjas de peligro en el labio. */
export function oldRamp(r, y = 0) {
  const along = r.dir[0] !== 0;
  const L = along ? r.w : r.d, W = along ? r.d : r.w, h = r.h;
  // en local la rampa sube hacia -z (el labio queda en z = -L/2)
  const FL = [-W / 2, 0, L / 2], FR = [W / 2, 0, L / 2];
  const LLb = [-W / 2, 0, -L / 2], LRb = [W / 2, 0, -L / 2], LLt = [-W / 2, h, -L / 2], LRt = [W / 2, h, -L / 2];
  const tris = [FL, FR, LRt, FL, LRt, LLt, FL, LLt, LLb, FR, LRb, LRt];
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  body.computeVertexNormals();
  const g = new THREE.Group();
  const bodyMesh = new THREE.Mesh(body, new THREE.MeshStandardMaterial({ color: 0x2a2428, roughness: 0.55, metalness: 0.6 }));
  bodyMesh.castShadow = bodyMesh.receiveShadow = true;
  // labio: franjas amarillas y negras de aviso
  const stripes = stripeTexture('#ffb020', '#1a1414');
  stripes.repeat.set(W * 2, 1);
  const lip = new THREE.Mesh(new THREE.PlaneGeometry(W, h), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.5, emissive: 0xff8a20, emissiveIntensity: 0.25, emissiveMap: stripes }));
  lip.rotation.y = Math.PI;
  lip.position.set(0, h / 2, -L / 2 - 0.002);
  // cubierta con flechas que corren hacia el labio
  const tex = chevronTexture('#2a1a14', '#ffb020');
  const slope = Math.hypot(L, h);
  tex.repeat.set(1, slope / (W - 0.3));
  const deckGeo = new THREE.PlaneGeometry(W - 0.3, slope);
  deckGeo.rotateX(-Math.PI / 2);
  deckGeo.rotateX(Math.atan2(h, L));
  deckGeo.translate(0, h / 2 + 0.004, 0);
  const deck = new THREE.Mesh(deckGeo, new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.5 }));
  deck.receiveShadow = true;
  // remaches a lo largo de los bordes
  const rivets = [];
  for (let k = 0; k <= 4; k++) {
    for (const s of [-1, 1]) {
      const z = L / 2 - (k / 4) * L;
      const rv = new THREE.SphereGeometry(0.03, 6, 4);
      rv.translate(s * (W / 2 - 0.08), (h * k) / 4 + 0.012, z);
      rivets.push(rv);
    }
  }
  const rivetMesh = new THREE.Mesh(mergeGeometries(rivets), new THREE.MeshStandardMaterial({ color: 0x9a8a80, metalness: 0.8, roughness: 0.3 }));
  g.add(bodyMesh, lip, deck, rivetMesh);
  g.rotation.y = Math.atan2(-r.dir[0], -r.dir[1]);
  g.position.set(r.x, y, r.z);
  return { group: g, tex };
}
