import { ORO_STAMP } from './aroOro.js';
import { DAMASCO_STAMP } from './damasco.js';
import { DIAMANTE_STAMP } from './diamante.js';
import { KINTSUGI_STAMP } from './kintsugi.js';
import { VOID_STAMP } from './antimateria.js';
import { ICE_STAMP } from './crionova.js';
import { EMERALD_STAMP } from './esmeralda.js';
import { SUMMIT_STAMP } from './cima.js';

/** Bolas cuya marca de choque lleva malla propia, con piezas en 3D (`stampLook` de jewelKit.js). */
export const STAMP_LOOKS = {
  prestigio_oro: ORO_STAMP,
  damascus_imperial: DAMASCO_STAMP,
  diamond: DIAMANTE_STAMP,
  emerald: EMERALD_STAMP,
  rank_mensual: SUMMIT_STAMP,
};
Object.assign(STAMP_LOOKS, { kintsugi_neon: KINTSUGI_STAMP, antimatter_void: VOID_STAMP, ice: ICE_STAMP });
