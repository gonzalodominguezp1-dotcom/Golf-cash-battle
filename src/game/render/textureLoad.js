import * as THREE from 'three';

// Texturas por URL que se pueden esperar: three las devuelve vacías y las llena al llegar la imagen, y subir a la gráfica
// una vacía no hace nada. La carga del campo las espera (GolfGame, #warmGpu) para que no se suban a mitad de un golpe.
const pending = new WeakMap();

/** Como TextureLoader.load(). */
export function loadTexture(url) {
  let done;
  const ready = new Promise((r) => { done = r; });
  const tex = new THREE.TextureLoader().load(url, () => done(true), undefined, () => done(false));
  pending.set(tex, ready);
  ready.then(() => pending.delete(tex));
  return tex;
}

/** Se cumple cuando la imagen ha llegado (o ha fallado); al momento si no hay nada que esperar. */
export const textureReady = (tex) => pending.get(tex) ?? Promise.resolve(true);
