// «Antes» del lago de lava (Paso V3): lo que hay hoy en el juego, copiado de environment.js.
// - Caldera (`caldera`): el disco del cráter (environment.js ~277-284): CircleGeometry(1.12) escalado por volcano.rx/rz,
//   con lavaMaterial (lava.js). En la maqueta el radio lo pasa el laboratorio (no hay volcanoShape aquí).
// - Lava (`volcano`): el plano de la lava (environment.js ~314-327): PlaneGeometry con MeshPhong emisivo y las olas
//   de waterShader (la rama de lava). Solo desarrollo: no entra en el build.
import * as THREE from 'three';
import { lavaMaterial } from '../../game/render/lava.js';

/** Disco del cráter de hoy (caldera). El tiempo lo mueve el hoyo (uniform uTime del material de lava.js). */
export function oldLavaDisc(rx) {
  const lake = lavaMaterial({ flow: [0.15, 0.1], scale: 0.35, heat: -0.08 });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.12, 64), lake);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.set(rx, rx, 1);
  const g = new THREE.Group();
  g.add(disc);
  g.userData.wall = { update: (t) => (lake.uniforms.uTime.value = t) };
  return g;
}

/** Plano de lava de hoy (lava, sin caldera): MeshPhong emisivo + olas y crestas de waterShader (rama lava). */
export function oldLavaPlane(size, color = 0x7a1a0a) {
  const geo = new THREE.PlaneGeometry(size, size, 90, 90);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshPhongMaterial({ color, emissive: 0xff3a0a, emissiveIntensity: 0.9, shininess: 30, flatShading: true });
  const uT = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uT;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vWave;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float w1 = sin(position.x * 0.35 + uTime * 1.3) * 0.08;
        float w2 = cos(position.z * 0.4 + uTime * 1.1) * 0.08;
        float w3 = sin((position.x + position.z) * 0.9 + uTime * 2.1) * 0.025;
        transformed.y += w1 + w2 + w3;
        vWave = (w1 + w2 + w3) * 5.0;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWave;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        gl_FragColor.rgb += vec3(0.25, 0.08, 0.0) * smoothstep(0.35, 0.8, vWave);`);
  };
  mat.customProgramCacheKey = () => 'waterlava';
  const mesh = new THREE.Mesh(geo, mat);
  const g = new THREE.Group();
  g.add(mesh);
  g.userData.wall = { update: (t) => (uT.value = t) };
  return g;
}
