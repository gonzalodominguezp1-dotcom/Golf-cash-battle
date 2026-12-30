// Oclusión ambiental en tiempo real (GTAO de three) para los temas que la piden (theme.ao), solo en calidad Alta: oscurece
// los rincones y el pie de lo que se mueve. La de lo quieto ya va horneada en el modelo, por eso aquí es suave.
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

const RADIUS = 0.45; // m del juego: poco más que una bola
const SCALE = 0.5; // se calcula a media resolución: a esta escala no se nota y cuesta la cuarta parte

/** ¿Cuenta este objeto para la oclusión? Lo translúcido, los sprites y el cielo no: dejarían sombras de algo que no se ve. */
export function castsAo(o) {
  if (o.isPoints || o.isLine || o.isSprite) return false;
  if (o.isInstancedMesh && o.count > 100) return false; // público y árboles: miles de triángulos para nada
  if (!o.isMesh) return true; // grupos: deciden sus hijos
  const mats = Array.isArray(o.material) ? o.material : [o.material];
  return mats.some((m) => m && !m.isShaderMaterial && m.depthWrite !== false && !(m.transparent && m.opacity < 0.95));
}

export class SoftAoPass extends GTAOPass {
  constructor(camera) {
    super(null, camera, 1, 1, undefined, { radius: RADIUS, distanceExponent: 1.4, thickness: 0.6, scale: 1.1, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
    this.blendIntensity = 0.8;
    this.hidden = [];
    this.masks = [];
  }

  setSize(w, h) {
    super.setSize(Math.max(1, Math.round(w * SCALE)), Math.max(1, Math.round(h * SCALE)));
  }

  /** Oculta lo que no cuenta mientras se dibujan las normales (sin crear un mapa por fotograma). */
  overrideVisibility() {
    this.hidden.length = 0;
    this.scene.traverseVisible((o) => { if (!castsAo(o)) this.hidden.push(o); });
    // por capa y no con `visible`: así no se llevan por delante a sus hijos
    this.masks.length = 0;
    for (const o of this.hidden) {
      this.masks.push(o.layers.mask);
      o.layers.mask = 0;
    }
  }

  restoreVisibility() {
    this.hidden.forEach((o, i) => { o.layers.mask = this.masks[i]; });
    this.hidden.length = 0;
  }
}
