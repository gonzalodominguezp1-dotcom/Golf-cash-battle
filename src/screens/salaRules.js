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

/** Plazas libres de la sala: los miembros y los invitados pendientes ocupan sitio. Sin sala, 0. */
export const openSeats = (party) => (party ? Math.max(0, (party.size ?? 0) - members(party).length - (party.invited ?? []).length) : 0);

/** Amigos a los que se puede invitar ahora: solo conectados (latido de presencia, online === true) y que no estén ya dentro ni invitados. */
export function invitableFriends(friends, party) {
  if (!Array.isArray(friends)) return [];
  const taken = new Set([...members(party).map((m) => lower(m.name)), ...(party?.invited ?? []).map(lower)]);
  return friends.filter((f) => f.online === true && !taken.has(lower(f.name)));
}

/** ¿Puedo expulsar a este miembro? Solo el líder, a otro, y solo si el servidor me dio su id (solo se lo da al líder). */
export const canKick = (party, member) => Boolean(party?.leader && member && !member.me && member.user);

/** Aviso de expulsión que aún no se ha enseñado (mismo instante = ya visto), o null. */
export const newKick = (state, seenAt) => (state?.kicked?.at && state.kicked.at !== seenAt ? state.kicked : null);
