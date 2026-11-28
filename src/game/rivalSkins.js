// Skins de los rivales en partida: lo que llega del servidor ({ id, seed }) -> skin del catálogo e instancia,
// y la caché de materiales por skin + instancia. Pura (sin three ni DOM): se prueba en Node.
// La skin se limpia en la frontera (toPlayer, buildRoster, botLook) con skinLook; después se confía en ella.
// ghostHandleFor la vuelve a limpiar porque también recibe la del rival del desempate en vivo.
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

/** Rivales a preparar: la lista de skins tal cual ([{ id, seed }]); sin lista, ninguno. */
export function ghostLooks(ghosts) {
  return Array.isArray(ghosts) ? ghosts : [];
}

/**
 * Material del rival desde la caché (Map clave -> handle). Si falta, lo crea con make(skin, instance).
 * Devuelve { handle, created }. Acepta una skin cruda: la limpia aquí.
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

/** Preparación (prepare / prepareNext): crea en la caché un material por skin + instancia; devuelve solo los nuevos. */
export function prepareGhostHandles(cache, ghosts, make) {
  const created = [];
  for (const look of ghostLooks(ghosts)) {
    const r = ghostHandleFor(cache, look, make);
    if (r.created) created.push(r.handle);
  }
  return created;
}
