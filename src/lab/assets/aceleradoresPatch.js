// «Antes» de los aceleradores para el laboratorio: copia exacta del bucle `boosts` de course.js (2026-12-02),
// con pulseAlong del hoyo 15. La altura es relativa al green (el llamante pone el acelerador en su sitio).
import * as THREE from 'three';
import { chevronTexture } from '../../game/render/textures.js';

// pulso que recorre un acelerador hacia +v (la dirección del impulso, ver chevronTexture)
function pulseAlong(material) {
  const u = { uPulse: { value: 0 } };
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform float uPulse;\nvoid main() {')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  diffuseColor.rgb *= 0.7 + 0.5 * pow(0.5 + 0.5 * sin(vMapUv.y * 7.0 - uPulse), 3.0);`
      );
  };
  material.customProgramCacheKey = () => 'boost-pulse';
  return u;
}

/** Acelerador de hoy (pad con flechas y marco blanco), con el centro en el origen. Devuelve { group, update(t) }. */
export function oldBoost(b, cyber = false) {
  const tex = cyber ? chevronTexture('#1a1400', '#ffd23f') : chevronTexture();
  // en el juego la textura es compartida por color: aquí se clona para que cada maqueta mueva la suya
  const own = tex.clone();
  own.repeat.set(1, b.d / b.w);
  // el pad (+5 mm) y el marco (+4 mm) son planos casi iguales que se solapan: en el hoyo 15 el pad
  // gana por polygonOffset (1 mm de separación no basta a 30-40 m con la profundidad de 24 bits)
  const padMat = new THREE.MeshBasicMaterial({ map: own, ...(cyber ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 } : {}) });
  const pulse = cyber ? pulseAlong(padMat) : null;
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.d), padMat);
  pad.rotation.x = -Math.PI / 2;
  pad.rotation.z = Math.atan2(b.dir[0], -b.dir[1]) * -1;
  pad.position.set(0, 0.005, 0);
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(b.w + 0.12, b.d + 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  frame.rotation.copy(pad.rotation);
  frame.position.set(0, 0.004, 0);
  const group = new THREE.Group();
  group.add(frame, pad);
  return {
    group,
    update(t) {
      own.offset.y = -t * 1.5;
      if (pulse) pulse.uPulse.value = t * 9;
    },
  };
}
