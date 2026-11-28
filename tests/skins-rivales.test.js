import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toPlayer } from '../src/match/playerRules.js';
import { botLook, botSkinsOf, buildRoster, withBotSkins } from '../src/match/liveRules.js';
import { ghostHandleFor, ghostKey, ghostLooks, prepareGhostHandles, rivalLook, skinLook } from '../src/game/rivalSkins.js';
import { CHALLENGES, SKINS, skinById } from '../src/progress/skins.js';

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
  // foto fija: los mismos nombres y niveles que antes de las skins (un rng() de más en buildRoster los mueve)
  assert.deepEqual(a.map((r) => [r.name, Number(r.skill.toFixed(6))]), [
    ['Lucía', 0.720765], ['Nora', 0.647514], ['Vera', 0.379897], ['Valen', 0.590917],
    ['Sofía', 0.77003], ['Alba', 0.422841], ['Diego', 0.768421],
  ]);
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

test('bot: nunca lleva una skin de trofeo (ranking ni prestigio)', () => {
  for (let i = 0; i < 400; i++) {
    for (const b of ['bot1', 'bot4']) {
      const skin = skinById(botLook(`t${i}`, b).id);
      assert.ok(!['ranking', 'prestigio'].includes(skin.collection), `${skin.id} es de ${skin.collection}`);
    }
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

test('ghostLooks conserva los { id, seed } de la lista; sin lista, nada', () => {
  const list = [{ id: 'mint', seed: 4 }, { id: 'galaxy', seed: 77 }];
  assert.deepEqual(ghostLooks(list), list);
  assert.deepEqual(ghostLooks(2), []);
  assert.deepEqual(ghostLooks(undefined), []);
});

test('F3: botSkinsOf da las mismas skins (ghostKey) que game.load pone a los bots', () => {
  const match = { id: 'm-f3' };
  const players = [
    { id: 'me', name: 'Yo' },
    { id: 'bot1', isBot: true }, { id: 'bot2', isBot: true }, { id: 'bot5', isBot: true },
  ];
  const prepared = botSkinsOf(match, players);
  const loaded = withBotSkins(match.id, players.filter((p) => p.isBot)).map((p) => p.skin);
  assert.equal(prepared.length, 3);
  assert.deepEqual(prepared.map(ghostKey), loaded.map(ghostKey));
  // y la preparación, con esa lista, crea justo los materiales que pedirá #buildBots
  const cache = new Map();
  const { calls, make } = fakeMake();
  const created = prepareGhostHandles(cache, prepared, make);
  assert.deepEqual([...cache.keys()].sort(), [...new Set(loaded.map(ghostKey))].sort());
  assert.equal(created.length, calls.length);
  for (const s of loaded) assert.equal(ghostHandleFor(cache, s, make).created, false);
});

test('prepareGhostHandles: un material por skin + instancia y solo devuelve los nuevos', () => {
  const cache = new Map();
  const { calls, make } = fakeMake();
  const looks = [{ id: 'gold', seed: 1 }, { id: 'gold', seed: 1 }, { id: 'galaxy', seed: 3 }];
  const first = prepareGhostHandles(cache, looks, make);
  assert.equal(first.length, 2);
  assert.deepEqual(first.map((h) => h.instance), [{ seed: 1 }, { seed: 3 }]);
  assert.equal(prepareGhostHandles(cache, looks, make).length, 0);
  assert.equal(calls.length, 2);
  assert.deepEqual(prepareGhostHandles(new Map(), 3, make), []);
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
  assert.match(h, /\{ quality: 'low', instance, theme \}/);
  assert.doesNotMatch(h, /instance \?\? \{\}/);
  assert.match(h, /opacity = 0\.75/);
});

test('GolfGame: prepare y prepareNext precompilan las skins reales con la misma caché', () => {
  // las dos pasan la lista tal cual al mismo helper (nada de ghosts.length ni de un número)
  assert.match(block('  #prepareGhosts(', '\n  }\n'), /this\.#ghostProbes\(this\.ghostHandles, ghosts, this\.theme, this\.course\.tee\)/);
  assert.match(block('  #nextProbes(', '\n  }\n'), /this\.#ghostProbes\(n\.ghostHandles, ghosts, n\.theme, n\.course\.tee\)/);
  assert.match(block('  #ghostProbes(', '\n  }\n'), /prepareGhostHandles\(cache, ghosts, /);
  assert.match(game, /async prepareNext\(course, \{ ghosts = \[\], /);
  assert.match(game, /async prepare\(course, \{[^}]*ghosts = \[\], /);
  const pre = readFileSync(new URL('../src/game/gamePreloader.js', import.meta.url), 'utf8');
  assert.match(pre, /ghosts: req\.ghosts \?\? \[\],/);
  // el intercambio pasa la caché preparada a la escena activa
  assert.match(block('  #swapStage(', '\n  }\n'), /this\.ghostHandles = n\.ghostHandles;/);
});

test('main.js: los bots de game.load llevan su skin determinista y se preparan las skins reales', () => {
  assert.match(main, /import \{[^}]*\bbotSkinsOf\b[^}]*\} from '\.\/match\/liveRules\.js'/);
  assert.doesNotMatch(main, /const botSkinsOf =/);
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
  assert.match(fn, /'skin', public\._public_skin\(pr\.progress, pr\.id\)/);
});

test('migración: la skin pública se valida con el inventario y solo publica { id, seed }', () => {
  const sql = readFileSync(new URL(MIG, import.meta.url), 'utf8');
  // solo _tournament_json es security definer; _public_skin lee como ella (y sin ella, RLS: classic)
  assert.equal((sql.match(/security definer set search_path = ''/g) ?? []).length, 1);
  const fn = publicSkinFn(sql);
  assert.match(fn, /returns jsonb language plpgsql stable set search_path = '' as/);
  assert.match(fn, /'inventory'/);
  assert.match(fn, /'classic'/);
  assert.match(fn, /jsonb_build_object\('id', v_id, 'seed',\s/);
  // nada más sale de la función: ni contadores, ni fecha de desbloqueo, ni datos privados
  for (const bad of ['counter', 'unlockedAt', 'email', 'balance', 'kyc', 'wallet', 'phone']) {
    assert.doesNotMatch(sql, new RegExp(`'${bad}'`, 'i'));
  }
  // función interna: nadie la llama desde fuera
  assert.match(sql, /revoke all on function public\._public_skin\(jsonb, uuid\) from public, anon, authenticated;/);
  assert.match(sql, /drop function if exists public\._public_skin\(jsonb\);/);
});

const publicSkinFn = (sql) => sql.slice(sql.indexOf('function public._public_skin(p_progress'), sql.indexOf('end $$;'));
const challengeOf = (skin) => CHALLENGES.find((c) => c.id === skin.unlock?.challenge);
// weeklyTop10 -> weekly_top10, histTop100 -> hist_top100 (kind de ranking_awards)
const kindOf = (stat) => stat.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();

test('migración: las skins de ranking solo se publican con su premio en ranking_awards', () => {
  const fn = publicSkinFn(readFileSync(new URL(MIG, import.meta.url), 'utf8'));
  const ranking = SKINS.filter((s) => s.collection === 'ranking');
  assert.ok(ranking.length >= 5);
  for (const s of ranking) {
    const kind = kindOf(challengeOf(s).stat);
    assert.match(kind, /^(weekly|monthly)_(top10|first)$|^hist_top100$/, `${s.id}: ${kind}`);
    assert.match(fn, new RegExp(`when '${s.id}' then '${kind}'`), `${s.id} sin su premio ${kind}`);
  }
  assert.match(fn, /if not exists \(select 1 from public\.ranking_awards a where a\.user_id = p_uid and a\.kind = v_award\) then\s+v_id := 'classic';/);
});

test('migración: las skins de prestigio solo se publican si la XP del servidor llega a su nivel', () => {
  const fn = publicSkinFn(readFileSync(new URL(MIG, import.meta.url), 'utf8'));
  const prest = SKINS.filter((s) => s.collection === 'prestigio');
  assert.ok(prest.length >= 4);
  for (const s of prest) {
    const c = challengeOf(s);
    assert.equal(c.stat, 'level');
    assert.match(fn, new RegExp(`when '${s.id}' then ${c.goal}\\b`), `${s.id} sin su nivel ${c.goal}`);
  }
  // XP con cast seguro (solo si es un número) y la misma curva que el resto del servidor
  assert.match(fn, /v_xp numeric := case when jsonb_typeof\(p_progress -> 'xp'\) = 'number' then \(p_progress ->> 'xp'\)::numeric else 0 end;/);
  assert.match(fn, /if public\._level_of_xp\(v_xp\) < v_level then v_id := 'classic'; end if;/);
});

test('migración: ramas de la validación (orden, falla cerrada, inventario para el resto)', () => {
  const fn = publicSkinFn(readFileSync(new URL(MIG, import.meta.url), 'utf8'));
  // sin jugador (bot) o sin id válido: classic
  assert.match(fn, /if p_uid is null or v_id is null or length\(v_id\) < 1 or length\(v_id\) > 32 then v_id := 'classic'; end if;/);
  // ranking, luego prestigio, luego ids de esas colecciones sin regla (classic), luego inventario
  const order = [
    'if v_award is not null then',
    'elsif v_level is not null then',
    String.raw`elsif v_id like 'rank\_%' or v_id like 'prestigio\_%' then`,
    "elsif v_id <> 'classic' and jsonb_typeof(v_inv -> v_id) is distinct from 'object' then",
  ];
  let at = -1;
  for (const o of order) {
    const i = fn.indexOf(o);
    assert.ok(i > at, `falta o fuera de orden: ${o}`);
    at = i;
  }
  // cada skin de esas colecciones empieza por su prefijo (si no, se saltaría la falla cerrada)
  for (const s of SKINS.filter((x) => ['ranking', 'prestigio'].includes(x.collection))) {
    assert.match(s.id, s.collection === 'ranking' ? /^rank_/ : /^prestigio_/);
  }
  // huevo_mio no tiene regla propia: sigue con la del inventario
  assert.doesNotMatch(fn, /huevo_mio/);
});

// ---------- _level_of_xp acotada (XP enorme no tumba _tournament_json) ----------

const readSql = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const levelFn = (sql) => {
  const i = sql.indexOf('function public._level_of_xp(');
  return i < 0 ? '' : sql.slice(i, sql.indexOf('$$;', sql.indexOf('as $$', i)) + 3);
};

test('migración: _level_of_xp acota la XP antes del cast a int', () => {
  const fn = levelFn(readSql(MIG));
  assert.ok(fn, 'la migración redefine _level_of_xp');
  assert.match(fn, /least\(greatest\(coalesce\(p_xp, 0\), 0\), 1e12\)/);
  assert.ok(fn.indexOf('1e12') < fn.indexOf('::int'), 'acota antes del cast');
  // y se redefine antes de usarla (antes de _public_skin)
  const sql = readSql(MIG);
  assert.ok(sql.indexOf('function public._level_of_xp(') < sql.indexOf('function public._public_skin('));
});

test('migración: _level_of_xp conserva firma, tipo, volatilidad, search_path y grants de la original', () => {
  const orig = levelFn(readSql('../supabase/migrations/20261103120000_xp_curve.sql'));
  const nueva = levelFn(readSql(MIG));
  const head = (f) => f.slice(0, f.indexOf('as $$')).replace(/\s+/g, ' ').trim();
  assert.equal(head(nueva), head(orig));
  assert.match(readSql(MIG), /revoke all on function public\._level_of_xp\(numeric\) from public, anon, authenticated;/);
});

test('migración: _level_of_xp no cambia la curva', () => {
  const curva = /sqrt\(36100 \+ 40 \* floor\(.*\)\) - 190\) \/ 20\)::int/;
  const orig = levelFn(readSql('../supabase/migrations/20261103120000_xp_curve.sql'));
  assert.match(orig, curva);
  assert.match(levelFn(readSql(MIG)), curva);
});
