// Skins de los rivales en partida: lo que llega del servidor ({ id, seed }) -> skin del catálogo e instancia,
// y la caché de materiales por skin + instancia. Pura (sin three ni DOM): se prueba en Node.
import { SKINS } from '../progress/skins.js';

const CLASSIC = 'classic';

/** Skin pública de un jugador, limpia: { id, seed }. Skin desconocida (o nada): classic con seed 0. */
export function skinLook(raw) {
  const id = raw && typeof raw === 'object' && typeof raw.id === 'string' ? raw.id : null;
  if (!id || !SKINS.some((s) => s.id === id)) return { id: CLASSIC, seed: 0 };
  const s = raw.seed;
  const seed = typeof s === 'number' && Number.isFinite(s) ? Math.min(999, Math.max(0, Math.floor(s))) : 0;
  return { id, seed };
}

/** Skin del catálogo e instancia con la que se pinta un rival. */
export function rivalLook(raw) {
  const { id, seed } = skinLook(raw);
  return { skin: SKINS.find((s) => s.id === id), instance: { seed } };
}

/** Clave de la caché de materiales: la misma skin con otra instancia es otro material. */
export function ghostKey(raw) {
  const { id, seed } = skinLook(raw);
  return `${id}:${seed}`;
}

/** Rivales a preparar: la lista de skins, o (como antes) un número de rivales, que se preparan con classic. */
export function ghostLooks(ghosts) {
  if (Array.isArray(ghosts)) return ghosts.map(skinLook);
  return Array.from({ length: Math.max(0, ghosts | 0) }, () => skinLook(null));
}

/**
 * Material del rival desde la caché (Map clave -> handle). Si falta, lo crea con make(skin, instance).
 * Devuelve { handle, created }.
 */
export function ghostHandleFor(cache, raw, make) {
  const key = ghostKey(raw);
  const hit = cache.get(key);
  if (hit) return { handle: hit, created: false };
  const { skin, instance } = rivalLook(raw);
  const handle = make(skin, instance);
  cache.set(key, handle);
  return { handle, created: true };
}
