// «Antes» de los huecos para el laboratorio: copia exacta de buildPits y pitRect de course.js (2026-12-02), con el
// grupo en lugar de la escena. No se usa en el juego.
import * as THREE from 'three';
import { abyssTexture, stripeTexture } from '../../game/render/textures.js';

export const PLATFORM_DEPTH = 2.4; // = course.js

/** Rectángulo de un agujero, recortado unos centímetros dentro del contorno. */
export function pitRect(course, p) {
  const xs = course.outline.map((q) => q[0]), zs = course.outline.map((q) => q[1]);
  const px = p.poly.map((q) => q[0]), pz = p.poly.map((q) => q[1]);
  return {
    x0: Math.max(Math.min(...px), Math.min(...xs) + 0.06),
    x1: Math.min(Math.max(...px), Math.max(...xs) - 0.06),
    z0: Math.max(Math.min(...pz), Math.min(...zs) + 0.06),
    z1: Math.min(Math.max(...pz), Math.max(...zs) - 0.06),
  };
}

/** Agujeros: oscuridad que se traga la bola y borde de aviso amarillo y negro. */
export function oldPits(scene, course, rects, theme) {
  const xs = course.outline.map((q) => q[0]), zs = course.outline.map((q) => q[1]);
  const dark = new THREE.MeshBasicMaterial({ map: abyssTexture(), transparent: true, side: THREE.BackSide, depthWrite: false });
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  // en el glaciar es una grieta: el borde avisa en azul hielo y blanco
  const hazard = theme.iceWalls ? stripeTexture('#e8f6ff', '#2f7fb3') : stripeTexture('#ffc400', '#1a1a1a');
  const depth = PLATFORM_DEPTH - 0.2;
  for (const r of rects) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    // caja abierta por arriba un poco dentro de las paredes del recorte
    const box = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, depth, d - 0.06), [dark, dark, hidden, hidden, dark, dark]);
    box.position.set(cx, -depth / 2, cz);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(cx, -depth + 0.05, cz);
    scene.add(box, floor);
    for (const [ex, ez, ew, ed] of [[cx, r.z0 - 0.09, w, 0.18], [cx, r.z1 + 0.09, w, 0.18], [r.x0 - 0.09, cz, 0.18, d], [r.x1 + 0.09, cz, 0.18, d]]) {
      if (ex < Math.min(...xs) || ex > Math.max(...xs) || ez < Math.min(...zs) || ez > Math.max(...zs)) continue;
      const tex = hazard.clone();
      tex.repeat.set(Math.max(ew, ed) / 0.5, 0.36);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(ew, ed), Math.min(ew, ed)), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      strip.rotation.set(-Math.PI / 2, 0, ew > ed ? 0 : Math.PI / 2);
      strip.position.set(ex, 0.004, ez);
      strip.receiveShadow = true;
      scene.add(strip);
    }
  }
}
