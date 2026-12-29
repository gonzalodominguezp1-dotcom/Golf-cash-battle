import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LocalWallet } from '../src/wallet/LocalWallet.js';
import { MatchService, settle } from '../src/match/MatchService.js';
import { tiebreakScore } from '../src/game/courses.js';
import { TIERS, STARTING_DEMO_CREDITS, placePrizesCents, settleCents, podiumFor, PLAYERS_PER_MATCH } from '../src/config.js';

const gold = TIERS.find((t) => t.id === 'gold');
const players = (totals) => totals.map((total, i) => ({ id: i ? `p${i}` : 'me', name: `P${i}`, total, scores: [total] }));

test('reparto por puestos: 1.º el resto, 2.º 1,2·E, 3.º 0,9·E', () => {
  const r = settle(players([7, 9, 10, 8, 11, 12, 13, 14]), gold);
  assert.equal(r.pot, 80);
  assert.equal(r.commission, 8);
  assert.equal(r.prize, 72);
  assert.deepEqual(r.ranking.slice(0, 4).map((p) => p.payout), [51, 12, 9, 0]);
  assert.equal(r.ranking.filter((p) => p.payout > 0).length, 3);
});

test('empate en cabeza: se reparten a partes iguales la suma del 1.º y el 2.º', () => {
  const r = settle(players([7, 7, 10, 8, 11, 12, 9, 10]), gold);
  assert.deepEqual(r.ranking.filter((p) => p.payout).map((p) => p.payout), [31.5, 31.5, 9]);
  assert.deepEqual(r.ranking.slice(0, 3).map((p) => p.position), [1, 1, 3]);
});

test('el wallet cobra la entrada y paga el premio', async () => {
  const wallet = new LocalWallet(null);
  const svc = new MatchService(wallet, () => 0.99); // bots fallan mucho
  const match = await svc.join(gold);
  assert.equal(await wallet.getBalance(), STARTING_DEMO_CREDITS - 10);
  for (let i = 0; i < 3; i++) svc.recordHole(match, i, 3, 1);
  const res = await svc.finish(match);
  assert.equal(res.me.payout, 51);
  assert.equal(await wallet.getBalance(), STARTING_DEMO_CREDITS - 10 + 51);
});

test('sin saldo no se puede entrar', async () => {
  const wallet = new LocalWallet(null);
  const svc = new MatchService(wallet);
  const diamond = TIERS.find((t) => t.id === 'diamond');
  for (let i = 0; i < 4; i++) await svc.join(diamond);
  await assert.rejects(svc.join(diamond), /Saldo insuficiente/);
});

test('desempate: con la mesa empatada, cobra el primero quien hizo menos golpes en el mapa sorteado', () => {
  const r = settle(players([7, 7, 10, 8, 11, 12, 9, 10]), gold, {
    me: tiebreakScore({ strokes: 4, sunk: true, sunkTick: 1200 }),
    p1: tiebreakScore({ strokes: 3, sunk: true, sunkTick: 6000 }),
  });
  assert.equal(r.ranking[0].id, 'p1');
  assert.equal(r.ranking[0].payout, 51);
  assert.equal(r.ranking[1].id, 'me');
  assert.equal(r.ranking[1].position, 2);
  assert.equal(r.ranking[1].payout, 12);
});

test('desempate en práctica: a iguales golpes gana quien emboca antes, posición 1 aunque el premio sea 0', () => {
  const practice = TIERS.find((t) => t.id === 'practice');
  const r = settle(players([7, 7, 10, 8, 11, 12, 9, 10]), practice, {
    me: tiebreakScore({ strokes: 3, sunk: true, sunkTick: 1200 }),
    p1: tiebreakScore({ strokes: 3, sunk: true, sunkTick: 2400 }),
  });
  assert.equal(r.ranking[0].id, 'me');
  assert.equal(r.ranking[0].position, 1);
  assert.equal(r.ranking[0].payout, 0);
});

const paying = TIERS.filter((t) => t.entryFee > 0);

test('conservación: premios + plataforma = bote exacto, y 1.º ≥ 2.º ≥ 3.º ≥ 0, en todos los niveles y n=1..8', () => {
  for (const tier of paying) for (let n = 1; n <= 8; n++) {
    const { pot, fee, prizes } = placePrizesCents(tier.entryFee, n);
    const E = tier.entryFee * 100;
    assert.equal(pot, E * n, `${tier.id} n=${n}`);
    assert.equal(fee, Math.round(E * n * 0.1), `${tier.id} n=${n} comisión`);
    assert.equal(prizes.length, n);
    assert.equal(prizes.reduce((a, b) => a + b, 0) + fee, pot, `${tier.id} n=${n} conserva`);
    const [a = 0, b = 0, c = 0] = prizes;
    assert.ok(a >= b && b >= c && c >= 0, `${tier.id} n=${n} orden`);
    assert.ok(prizes.slice(3).every((x) => x === 0));
    // sin empates: positions 1..n
    const s = settleCents(tier.entryFee, Array.from({ length: n }, (_, i) => i + 1));
    assert.equal(s.paid + s.commission, pot);
    assert.equal(s.commission, fee);
    if (n < 4) assert.deepEqual(prizes.slice(1), prizes.slice(1).map(() => 0));
  }
});

test('conservación también con la alternativa (2.º = 30 % del bote neto)', () => {
  for (const tier of paying) for (let n = 4; n <= 8; n++) {
    const { pot, fee, prizes } = placePrizesCents(tier.entryFee, n, 'netPot');
    assert.equal(prizes.reduce((a, b) => a + b, 0) + fee, pot);
    assert.ok(prizes[0] >= prizes[1] && prizes[1] >= prizes[2] && prizes[2] >= 0, `${tier.id} n=${n}`);
  }
});

test('Oro n=8: 1.º 51, 2.º 12, 3.º 9, plataforma 8; Bronce: 5,10 / 1,20 / 0,90', () => {
  assert.deepEqual(placePrizesCents(10, 8).prizes.slice(0, 4), [5100, 1200, 900, 0]);
  assert.deepEqual(podiumFor(TIERS.find((t) => t.id === 'bronze')), [5.1, 1.2, 0.9]);
  assert.equal(placePrizesCents(10, 8).fee, 800);
});

test('menos de 4 entradas: todo el bote neto al 1.º (sistema anterior)', () => {
  assert.deepEqual(placePrizesCents(10, 3).prizes, [2700, 0, 0]);
  assert.deepEqual(placePrizesCents(10, 2).prizes, [1800, 0]);
});

const eur = (c) => c.map((x) => x / 100);

test('empates: doble y triple en 1.º', () => {
  // 1,1,3,4,5,6,7,8 -> (51+12)/2 = 31,5 cada uno; 3.º 9
  assert.deepEqual(eur(settleCents(10, [1, 1, 3, 4, 5, 6, 7, 8]).payouts), [31.5, 31.5, 9, 0, 0, 0, 0, 0]);
  // 1,1,1,4,... -> (51+12+9)/3 = 24
  assert.deepEqual(eur(settleCents(10, [1, 1, 1, 4, 5, 6, 7, 8]).payouts), [24, 24, 24, 0, 0, 0, 0, 0]);
});

test('empate en 2.º y empate en 3.º que se extiende al 4.º', () => {
  assert.deepEqual(eur(settleCents(10, [1, 2, 2, 4, 5, 6, 7, 8]).payouts), [51, 10.5, 10.5, 0, 0, 0, 0, 0]);
  // 3.º empatado con el 4.º: (9 + 0)/2 = 4,5
  assert.deepEqual(eur(settleCents(10, [1, 2, 3, 3, 5, 6, 7, 8]).payouts), [51, 12, 4.5, 4.5, 0, 0, 0, 0]);
  // 3.º, 4.º y 5.º
  assert.deepEqual(eur(settleCents(10, [1, 2, 3, 3, 3, 6, 7, 8]).payouts), [51, 12, 3, 3, 3, 0, 0, 0]);
});

test('los 8 empatados: se reparten 51+12+9 = 72 a 9 cada uno', () => {
  const s = settleCents(10, [1, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(eur(s.payouts), Array(8).fill(9));
  assert.equal(s.commission, 800);
});

test('céntimos sobrantes de un empate van a la plataforma y nada se pierde', () => {
  // Bronce: (510+120)/2 = 315 exacto; triple (510+120+90)/3 = 240; Plata 5: 2550+600 = 3150/... caso con resto:
  const s = settleCents(1, [1, 1, 1, 4, 5, 6, 7, 8]);
  assert.equal(s.payouts[0], 240);
  const odd = settleCents(1, [1, 2, 2, 2, 5, 6, 7, 8]); // 2.º..4.º: (120+90+0)/3 = 70
  assert.deepEqual(odd.payouts.slice(0, 4), [510, 70, 70, 70]);
  for (const tier of paying) for (let k = 1; k <= 8; k++) {
    const pos = Array.from({ length: 8 }, (_, i) => (i < k ? 1 : i + 1));
    const r = settleCents(tier.entryFee, pos);
    assert.equal(r.paid + r.commission, r.pot);
    assert.ok(r.commission >= placePrizesCents(tier.entryFee, 8).fee);
    assert.ok(r.payouts.every((x) => Number.isInteger(x)));
  }
});

test('un resto de céntimos real: 1 céntimo no divisible se queda la plataforma', () => {
  // entrada 0,05: 1.º y 2.º empatados reparten un total impar de céntimos
  const r = settleCents(0.05, [1, 1, 3, 4, 5, 6, 7, 8]);
  assert.equal(r.paid + r.commission, 40);
  assert.ok(r.payouts.every(Number.isInteger));
});

test('el reparto no depende del orden de entrada ni de quién ocupe el puesto 2', () => {
  // con 1,1,3 nadie tiene position=2 y el 3.º cobra su premio de 3.º
  const r = settleCents(10, [3, 1, 1, 4, 5, 6, 7, 8]);
  assert.equal(r.payouts[0], 900);
  assert.equal(r.payouts[1], 3150);
});

test('mesa local de 8: solo cuenta PLAYERS_PER_MATCH entradas y la comisión base es el 10 %', () => {
  assert.equal(PLAYERS_PER_MATCH, 8);
  for (const tier of paying) {
    const r = settle(players([3, 4, 5, 6, 7, 8, 9, 10]), tier);
    assert.equal(r.commission, tier.entryFee * 0.8);
    assert.equal(Math.round((r.prize + r.commission) * 100), tier.entryFee * 800);
  }
});

test('textos de Mesas y sala: «Gana hasta X monedas» con el premio del 1.º a mesa llena', async () => {
  const { t } = await import('../src/screens/texts/index.js');
  await import('../src/screens/texts/tables.js');
  await import('../src/screens/texts/matchmaking.js');
  assert.equal(t('tables.upTo', { n: 51 }), 'Gana hasta 51 monedas');
  assert.equal(t('matchmaking.upTo', { n: 5.1.toFixed(2) }), 'Gana hasta 5.10 monedas');
  assert.match(t('tables.places', { second: 12, third: 9 }), /2\.º hasta 12 · 3\.º hasta 9/);
});
