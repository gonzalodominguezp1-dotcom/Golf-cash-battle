import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOM_SEARCH_SCOPE, canKick, invitableFriends, joinableRooms, newKick, openSeats, roomStatus, tableMode,
} from '../src/screens/salaRules.js';
import * as rules from '../src/screens/salaRules.js';

const party = (over = {}) => ({
  id: 'p1', leader: true, size: 4, tier_id: null,
  members: [{ name: 'yo', me: true, leader: true, ready: false }],
  invited: [], ...over,
});
const two = (over = {}) => party({ members: [{ name: 'yo', me: true, leader: true, ready: false }, { name: 'Ana', ready: false }], ...over });

test('el alcance de la búsqueda de sala es solo amigos conectados (decisión abierta si se amplía)', () => {
  assert.equal(ROOM_SEARCH_SCOPE, 'friends');
});

test('roomStatus: sin sala, solo, esperando o todos listos', () => {
  assert.equal(roomStatus(null), 'none');
  assert.equal(roomStatus(party()), 'alone');
  assert.equal(roomStatus(two()), 'waiting');
  const ready = two({ members: [{ name: 'yo', me: true, ready: true }, { name: 'Ana', ready: true }] });
  assert.equal(roomStatus(ready), 'ready');
  assert.equal(roomStatus({ party: ready }), 'none'); // se espera el grupo, no el estado entero
});

test('joinableRooms: solo salas con amigo conectado y plazas; nunca la mía; otro alcance no devuelve nada', () => {
  const rooms = [
    { party: 'a', friend: 'Ana', free: 2, members: ['Ana'] },
    { party: 'b', friend: 'Bo', free: 0, members: ['Bo'] },
    { party: 'c', friend: null, free: 3, members: ['Zed'] },
    { party: 'd', friend: 'Cy', free: 1, members: ['Cy'] },
  ];
  assert.deepEqual(joinableRooms(rooms, null).map((r) => r.party), ['a', 'd']);
  assert.deepEqual(joinableRooms(rooms, party({ id: 'a' })).map((r) => r.party), ['d']);
  assert.deepEqual(joinableRooms(rooms, null, 'public'), []); // salas públicas: no implementado
  assert.deepEqual(joinableRooms(undefined, null), []);
});

test('tableMode: solo el líder elige mesa; con 2 o más es «Listo» incluido', () => {
  assert.equal(tableMode(null), 'none');
  assert.equal(tableMode(party()), 'set');
  assert.equal(tableMode(two()), 'pick');
  assert.equal(tableMode(two({ leader: false })), 'view');
  assert.equal(tableMode(party({ leader: false })), 'view');
});

test('lo no usado se ha quitado de salaRules', () => {
  for (const k of ['memberOnline', 'roomErrorText', 'keepsPartyWatch', 'freeSeats']) assert.equal(k in rules, false, k);
});

test('canKick: solo el líder, a otro miembro y con su id', () => {
  const p = two({ members: [{ name: 'yo', me: true, leader: true }, { name: 'Ana', user: 'u-ana' }, { name: 'Bo' }] });
  assert.equal(canKick(p, p.members[1]), true);
  assert.equal(canKick(p, p.members[0]), false); // yo mismo
  assert.equal(canKick(p, p.members[2]), false); // sin id (no soy líder o el servidor no lo dio)
  assert.equal(canKick({ ...p, leader: false }, p.members[1]), false);
  assert.equal(canKick(null, p.members[1]), false);
});

test('newKick: avisa una vez por expulsión', () => {
  const st = { kicked: { by: 'Lia', at: '2026-12-07T10:00:00Z' } };
  assert.equal(newKick(st, null).by, 'Lia');
  assert.equal(newKick(st, '2026-12-07T10:00:00Z'), null);
  assert.equal(newKick({ kicked: null }, null), null);
  assert.equal(newKick(null, null), null);
});

test('openSeats: plazas libres de la sala (miembros e invitados ocupan sitio); sin sala 0', () => {
  assert.equal(openSeats(party()), 3);
  assert.equal(openSeats(two({ invited: ['Bo'] })), 1);
  assert.equal(openSeats(two({ invited: ['Bo', 'Cy'] })), 0);
  assert.equal(openSeats(null), 0);
});

test('invitableFriends: solo conectados (online === true), sin los que ya están o están invitados, sin mayúsculas', () => {
  const friends = [
    { name: 'Ana', online: true }, { name: 'Bo', online: false }, { name: 'Cy' }, { name: 'Di', online: true }, { name: 'ZED', online: true },
  ];
  assert.deepEqual(invitableFriends(friends, two()).map((f) => f.name), ['Di', 'ZED']);
  assert.deepEqual(invitableFriends(friends, two({ invited: ['di'] })).map((f) => f.name), ['ZED']);
  assert.deepEqual(invitableFriends(friends, null).map((f) => f.name), ['Ana', 'Di', 'ZED']);
  assert.deepEqual(invitableFriends(null, two()), []);
});

// ---------- menú de la tarjeta de un jugador y reportes ----------
test('memberActions: el líder ve Expulsar + Ver perfil + Reportar en otro; un miembro solo perfil y reportar', () => {
  const ana = { name: 'Ana', user: 'u-ana' };
  assert.deepEqual(rules.memberActions(party({ members: [{ name: 'yo', me: true }, ana] }), ana), ['kick', 'profile', 'report']);
  assert.deepEqual(rules.memberActions(party({ leader: false, members: [{ name: 'yo', me: true }, ana] }), { name: 'Ana' }), ['profile', 'report']);
  // sin el id que el servidor solo da al líder, no hay Expulsar
  assert.deepEqual(rules.memberActions(party(), { name: 'Ana' }), ['profile', 'report']);
});

test('memberActions: sin menú para mí, para un invitado pendiente ni sin sala', () => {
  assert.deepEqual(rules.memberActions(party(), { name: 'yo', me: true, user: 'u-yo' }), []);
  assert.deepEqual(rules.memberActions(party(), { name: 'Cy', invited: true }), []);
  assert.deepEqual(rules.memberActions(null, { name: 'Ana' }), []);
  assert.deepEqual(rules.memberActions(party(), null), []);
});

test('validateReport: motivo obligatorio y de la lista; nota opcional, recortada y con tope de 500', () => {
  assert.deepEqual(rules.validateReport({ reason: 'cheating', note: '  mira  ' }), { ok: true, reason: 'cheating', note: 'mira' });
  assert.deepEqual(rules.validateReport({ reason: 'other' }), { ok: true, reason: 'other', note: '' });
  assert.deepEqual(rules.validateReport({ reason: '', note: 'x' }), { ok: false, error: 'reason' });
  assert.deepEqual(rules.validateReport({ reason: 'spam' }), { ok: false, error: 'reason' });
  assert.deepEqual(rules.validateReport(), { ok: false, error: 'reason' });
  assert.equal(rules.validateReport({ reason: 'other', note: 'a'.repeat(500) }).ok, true);
  assert.deepEqual(rules.validateReport({ reason: 'other', note: 'a'.repeat(501) }), { ok: false, error: 'note' });
  assert.deepEqual(rules.REPORT_REASONS, ['harassment', 'cheating', 'inappropriate_name', 'other']);
});

test('reportErrorKey: códigos de la RPC a su texto; el resto, error genérico', () => {
  assert.equal(rules.reportErrorKey({ code: 'already_reported' }), 'room.reportAlready');
  assert.equal(rules.reportErrorKey({ code: 'too_many_reports' }), 'room.reportTooMany');
  assert.equal(rules.reportErrorKey({ code: 'unknown' }), 'room.reportError');
  assert.equal(rules.reportErrorKey(null), 'room.reportError');
});
