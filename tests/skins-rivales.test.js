import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toPlayer } from '../src/match/playerRules.js';
import { botLook, buildRoster, withBotSkins } from '../src/match/liveRules.js';
import { ghostHandleFor, ghostKey, ghostLooks, rivalLook, skinLook } from '../src/game/rivalSkins.js';
import { SKINS, skinById } from '../src/progress/skins.js';

// ---------- del servidor al cliente ----------

test('toPlayer conserva la skin pública del servidor ({ id, seed })', () => {
  const p = toPlayer({ id: 'e1', seat: 1, name: 'Ana', color: '#f00', skin: { id: 'crimson_dragon', seed: 417 } });
  assert.deepEqual(p.skin, { id: 'crimson_dragon', seed: 417 });
});

test('toPlayer sin skin (servidor antiguo) cae a classic', () => {
  const p = toPlayer({ id: 'e2', seat: 2, name: 'Luis', color: '#0f0' });
  assert.deepEqual(p.skin, { id: 'classic', seed: 0 });
});

test('skin desconocida en el cliente: classic', () => {
  assert.deepEqual(skinLook({ id: 'no_existe_aun', seed: 12 }), { id: 'classic', seed: 0 });
  assert.equal(rivalLook({ id: 'no_existe_aun', seed: 12 }).skin.id, 'classic');
  assert.equal(rivalLook(null).skin.id, 'classic');
  assert.equal(rivalLook('basura').skin.id, 'classic');
});

test('skinLook limpia el seed: entero entre 0 y 999, si no 0', () => {
  assert.equal(skinLook({ id: 'mint', seed: 12.7 }).seed, 12);
  assert.equal(skinLook({ id: 'mint', seed: 5000 }).seed, 999);
  assert.equal(skinLook({ id: 'mint', seed: -3 }).seed, 0);
  assert.equal(skinLook({ id: 'mint', seed: 'x' }).seed, 0);
  assert.equal(skinLook({ id: 'mint' }).seed, 0);
});

test('rivalLook da la skin del catálogo y una instancia con su seed', () => {
  const r = rivalLook({ id: 'galaxy', seed: 33 });
  assert.equal(r.skin, skinById('galaxy'));
  assert.deepEqual(r.instance, { seed: 33 });
});

// ---------- roster ----------

test('buildRoster: cada humano lleva su skin y cada bot una del catálogo', () => {
  const match = {
    id: 'm1',
    seats: 4,
    players: [
      { id: 'me', seat: 0, name: 'Yo', color: '#fff', skin: { id: 'gold', seed: 1 } },
      { id: 'x', seat: 1, name: 'Ana', color: '#f00', skin: { id: 'crimson_dragon', seed: 417 } },
      { id: 'y', seat: 3, name: 'Luis', color: '#0f0' },
    ],
  };
  const roster = buildRoster(match);
  assert.deepEqual(roster[1].skin, { id: 'crimson_dragon', seed: 417 });
  assert.deepEqual(roster[3].skin, { id: 'classic', seed: 0 }); // humano sin skin pública
  const bot = roster[2];
  assert.ok(bot.isBot);
  assert.ok(SKINS.some((s) => s.id === bot.skin.id));
  assert.deepEqual(bot.skin, botLook('m1', bot.id));
});

test('buildRoster: añadir la skin no cambia los nombres ni el nivel de los bots', () => {
  const match = { id: 'm-estable', seats: 8, players: [{ id: 'me', seat: 0, name: 'Yo', color: '#fff' }] };
  const a = buildRoster(match).filter((r) => r.isBot);
  // el nivel sale de la serie roster:<id>: la skin usa otra serie
  assert.equal(a.length, 7);
  for (const r of a) assert.ok(r.skill >= 0.3 && r.skill <= 0.9);
  const b = buildRoster(match).filter((r) => r.isBot);
  assert.deepEqual(a.map((r) => [r.name, r.skill]), b.map((r) => [r.name, r.skill]));
});

// ---------- bots deterministas ----------

test('bot: misma partida y mismo bot, misma skin (en todos los móviles y hoyos)', () => {
  assert.deepEqual(botLook('partida-1', 'bot3'), botLook('partida-1', 'bot3'));
  const l = botLook('partida-1', 'bot3');
  assert.ok(SKINS.some((s) => s.id === l.id));
  assert.ok(Number.isInteger(l.seed) && l.seed >= 0 && l.seed <= 999);
});

test('bot: las skins varían entre partidas y entre bots', () => {
  const ids = new Set();
  for (let i = 0; i < 40; i++) ids.add(botLook(`p${i}`, 'bot1').id);
  assert.ok(ids.size > 5, `solo ${ids.size} skins distintas en 40 partidas`);
  const seats = new Set(Array.from({ length: 7 }, (_, i) => botLook('p0', `bot${i}`).id));
  assert.ok(seats.size > 1);
});

test('bot: nunca lleva una skin secreta por código', () => {
  for (let i = 0; i < 200; i++) {
    const skin = skinById(botLook(`m${i}`, 'bot0').id);
    assert.ok(!skin.unlock?.code, `${skin.id} es por código`);
  }
});

test('withBotSkins: rellena la skin de los bots sin ella y deja la de los demás', () => {
  const players = [
    { id: 'bot1', isBot: true },
    { id: 'bot2', isBot: true, skin: { id: 'mint', seed: 2 } },
    { id: 'x', remote: {}, skin: { id: 'gold', seed: 9 } },
    { id: 'y', remote: {} },
  ];
  const out = withBotSkins('m9', players);
  assert.deepEqual(out[0].skin, botLook('m9', 'bot1'));
  assert.deepEqual(out[1].skin, { id: 'mint', seed: 2 });
  assert.deepEqual(out[2].skin, { id: 'gold', seed: 9 });
  assert.deepEqual(out[3].skin, { id: 'classic', seed: 0 });
  assert.equal(players[0].skin, undefined, 'no muta la entrada');
  assert.deepEqual(withBotSkins('m9', players), out);
});

// ---------- caché de materiales de los rivales ----------

const fakeMake = () => {
  const calls = [];
  const make = (skin, instance) => {
    const h = { skin, instance, disposed: false };
    calls.push(h);
    return h;
  };
  return { calls, make };
};

test('ghostKey separa la misma skin con distinta instancia', () => {
  assert.notEqual(ghostKey({ id: 'galaxy', seed: 1 }), ghostKey({ id: 'galaxy', seed: 2 }));
  assert.equal(ghostKey({ id: 'galaxy', seed: 1 }), ghostKey({ id: 'galaxy', seed: 1 }));
  assert.equal(ghostKey({ id: 'desconocida', seed: 5 }), ghostKey(null)); // ambas son classic
});

test('ghostHandles: dos instancias de la misma skin no se mezclan', () => {
  const cache = new Map();
  const { calls, make } = fakeMake();
  const a = ghostHandleFor(cache, { id: 'galaxy', seed: 10 }, make);
  const b = ghostHandleFor(cache, { id: 'galaxy', seed: 20 }, make);
  assert.equal(calls.length, 2);
  assert.notEqual(a.handle, b.handle);
  assert.deepEqual(a.handle.instance, { seed: 10 });
  assert.deepEqual(b.handle.instance, { seed: 20 });
  assert.equal(a.handle.skin, skinById('galaxy'));
  // la misma skin con la misma instancia sí comparte material
  const c = ghostHandleFor(cache, { id: 'galaxy', seed: 10 }, make);
  assert.equal(c.handle, a.handle);
  assert.equal(c.created, false);
  assert.equal(calls.length, 2);
});

test('F3: lo preparado para el hoyo siguiente se reutiliza al montar los rivales', () => {
  const looks = [{ id: 'gold', seed: 1 }, { id: 'galaxy', seed: 3 }, { id: 'gold', seed: 1 }];
  const cache = new Map();
  const { calls, make } = fakeMake();
  // preparación (prepare / prepareNext): un material por skin+instancia
  for (const l of ghostLooks(looks)) ghostHandleFor(cache, l, make);
  assert.equal(calls.length, 2);
  // arranque del hoyo (#buildBots) con los mismos rivales: ningún material nuevo
  for (const l of looks) assert.equal(ghostHandleFor(cache, l, make).created, false);
  assert.equal(calls.length, 2);
});

test('ghostLooks acepta la lista de skins o, como antes, un número (classic)', () => {
  assert.deepEqual(ghostLooks([{ id: 'mint', seed: 4 }]), [{ id: 'mint', seed: 4 }]);
  assert.deepEqual(ghostLooks(2), [{ id: 'classic', seed: 0 }, { id: 'classic', seed: 0 }]);
  assert.deepEqual(ghostLooks(undefined), []);
});

// ---------- fuentes (GolfGame necesita WebGL: se mira el código) ----------

const game = readFileSync(new URL('../src/game/GolfGame.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const block = (from, to) => {
  const i = game.indexOf(from);
  assert.ok(i >= 0, `falta ${from}`);
  return game.slice(i, game.indexOf(to, i + from.length));
};

test('GolfGame: los rivales ya no salen al azar', () => {
  assert.doesNotMatch(game, /pickRandomSkins/);
  const bots = block('  #buildBots() {', '\n  }\n');
  assert.doesNotMatch(bots, /Math\.random\(\)\s*\*/);
  assert.match(bots, /ghostHandleFor\(this\.ghostHandles, p\.skin,/);
});

test('GolfGame: el material del rival lleva su instancia, calidad low y la opacidad de siempre', () => {
  const h = block('  #ghostHandle(', '\n  }\n');
  assert.match(h, /quality: 'low'/);
  assert.match(h, /instance: instance \?\? \{\}/);
  assert.doesNotMatch(h, /instance: \{\}/);
  assert.match(h, /opacity = 0\.75/);
});

test('GolfGame: prepare y prepareNext precompilan las skins reales con la misma caché', () => {
  assert.match(block('  #prepareGhosts(', '\n  }\n'), /ghostHandleFor\(this\.ghostHandles,/);
  assert.match(block('  #nextProbes(', '\n  }\n'), /ghostHandleFor\(n\.ghostHandles,/);
  // el intercambio pasa la caché preparada a la escena activa
  assert.match(block('  #swapStage(', '\n  }\n'), /this\.ghostHandles = n\.ghostHandles;/);
});

test('main.js: los bots de game.load llevan su skin determinista y se preparan las skins reales', () => {
  assert.match(main, /bots: freePlay \? \[\] : withBotSkins\(match\.id, rivals \?\? players\.filter\(\(p\) => p\.isBot\)\)/);
  assert.doesNotMatch(main, /warmRequest\(match\.courses\[0\], live\.roster\.length - 1\)/);
  assert.doesNotMatch(main, /prepareNextHole\([^\n]*\.filter\(\(p\) => p\.isBot\)\.length\)/);
});

// ---------- migración (no se prueba en Postgres: se mira el SQL) ----------

const MIG = '../supabase/migrations/20261128150000_skins_rivales.sql';

test('migración: _tournament_json amplía la de avatares (avatar y marco siguen) y añade la skin', () => {
  const sql = readFileSync(new URL(MIG, import.meta.url), 'utf8');
  const prev = readFileSync(new URL('../supabase/migrations/20261125120000_avatares_publicos.sql', import.meta.url), 'utf8');
  assert.match(sql, /create or replace function public\._tournament_json\(p_t uuid, p_uid uuid\)/);
  const fn = sql.slice(sql.indexOf('function public._tournament_json'));
  // todo lo que ya devolvía la versión de avatares sigue ahí
  const old = prev.slice(prev.indexOf('function public._tournament_json'), prev.indexOf('-- 2)'));
  for (const key of old.matchAll(/'([a-z_]+)', /g)) assert.ok(fn.includes(`'${key[1]}', `), `falta '${key[1]}'`);
  assert.match(fn, /'skin', public\._public_skin\(pr\.progress\)/);
});

test('migración: la skin pública se valida con el inventario y solo publica { id, seed }', () => {
  const sql = readFileSync(new URL(MIG, import.meta.url), 'utf8');
  assert.equal((sql.match(/security definer set search_path = ''/g) ?? []).length, 2);
  const fn = sql.slice(sql.indexOf('function public._public_skin'), sql.indexOf('end $$;'));
  assert.match(fn, /'inventory'/);
  assert.match(fn, /'classic'/);
  assert.match(fn, /jsonb_build_object\('id', v_id, 'seed',\s/);
  // nada más sale de la función: ni contadores, ni fecha de desbloqueo, ni datos privados
  for (const bad of ['counter', 'unlockedAt', 'email', 'balance', 'kyc', 'wallet', 'phone']) {
    assert.doesNotMatch(sql, new RegExp(`'${bad}'`, 'i'));
  }
  // función interna: nadie la llama desde fuera
  assert.match(sql, /revoke all on function public\._public_skin\(jsonb\) from public, anon, authenticated;/);
});
