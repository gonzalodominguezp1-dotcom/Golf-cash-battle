// Reglas puras de la pantalla de sala (R5). Sin DOM ni red: lo que se ve y quién puede hacer qué.

/**
 * Entre quiénes se busca sala. Solo 'friends' (amigos conectados), como manda la spec amigos-mesas-grupo-conectados.
 * Ampliarlo a salas públicas de desconocidos cambia esa spec: decisión abierta, no está implementado.
 */
export const ROOM_SEARCH_SCOPE = 'friends';
export const ROOM_SEARCH_POLL_MS = 10000;

const MAX_ROOMS = 8;
const lower = (s) => String(s ?? '').toLowerCase();
const members = (party) => party?.members ?? [];

/** 'none' (sin sala) | 'alone' (solo yo) | 'waiting' (falta alguien por estar listo) | 'ready' (todos listos). */
export function roomStatus(party) {
  if (!party?.members) return 'none';
  if (party.members.length < 2) return 'alone';
  return party.members.every((m) => m.ready) ? 'ready' : 'waiting';
}

/** Salas a las que puedo unirme: con un amigo conectado dentro y plazas libres, y no la mía. Otro alcance no devuelve nada. */
export function joinableRooms(rooms, party, scope = ROOM_SEARCH_SCOPE) {
  if (scope !== 'friends' || !Array.isArray(rooms)) return [];
  return rooms.filter((r) => r.party !== party?.id && Boolean(r.friend) && r.free > 0).slice(0, MAX_ROOMS);
}

/** Qué hace la fila de mesas: 'none' (sin sala) | 'set' (líder sola: fija la mesa) | 'pick' (líder con gente: fija y queda listo) | 'view' (solo mira). */
export function tableMode(party) {
  if (!party) return 'none';
  if (!party.leader) return 'view';
  return members(party).length >= 2 ? 'pick' : 'set';
}

/** Miembro de la sala con ese nombre (sin mayúsculas), o null. */
export const memberByName = (party, name) => members(party).find((m) => lower(m.name) === lower(name)) ?? null;

/** ¿Puedo expulsar a este miembro? Solo el líder, a otro, y solo si el servidor me dio su id (solo se lo da al líder). */
export const canKick = (party, member) => Boolean(party?.leader && member && !member.me && member.user);

/**
 * Qué pasa al quitar de amigos a este nombre: 'plain' (no está en mi sala), 'kick' (soy líder: puedo expulsarlo también)
 * o 'warn' (no soy líder: seguirá en la sala).
 */
export function removeFriendPlan(party, name) {
  const m = memberByName(party, name);
  if (!m || m.me) return 'plain';
  return party.leader ? 'kick' : 'warn';
}

/** Aviso de expulsión que aún no se ha enseñado (mismo instante = ya visto), o null. */
export const newKick = (state, seenAt) => (state?.kicked?.at && state.kicked.at !== seenAt ? state.kicked : null);
