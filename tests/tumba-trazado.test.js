// La Tumba del Faraón: el recorrido (spec 02-DOCS/wiki/sdd/specs/tumba-faraon.md, AC6 a AC9, y que se pueda jugar).
// Lee trazado.json, que es de donde sale el hoyo de courses.js. Varias pruebas llevan su contraejemplo: el mismo
// examen sobre un trazado estropeado tiene que suspender.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Bot } from '../src/game/bots.js';
import { BALL_R, DT, MIN_SLOPE_ACCEL, WALL_HALF, inPit, inSand, insidePoly, isMoving, moverPos, onSlope, portalAt, quantizeShot, segmentsOf, shotVelocity, step } from '../src/game/physics.js';

const c = JSON.parse(readFileSync(new URL('../01-TOOLS/blender/tumba/trazado.json', import.meta.url), 'utf8'));
const segs = segmentsOf(c);
const TAU = Math.PI * 2;
const EJE = 4.3; // el del corredor (ZC en trazado.py); el puente va en la vertical del hoyo
const [cobra] = c.portals;
const lejos = (x, z, [px, pz]) => Math.hypot(x - px, z - pz);
const azar = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const aMuro = (x, z, lista = segs) => Math.min(...lista.map(([[ax, az], [bx, bz]]) => {
  const dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(ax + dx * u - x, az + dz * u - z);
}));
/** Un sitio donde la bola cabe parada: dentro, sin tocar muros y con suelo. */
const libre = (x, z) => insidePoly(c.outline, x, z) && aMuro(x, z) >= BALL_R + WALL_HALF && !inPit(c, x, z);

/** Rueda hasta pararse (o `max` segundos) y cuenta qué le pasa. */
function rueda(curso, x, z, vx, vz, { t0 = 0, max = 40, s = segmentsOf(curso) } = {}) {
  const b = { x, z, vx, vz }, v = { fosos: [], portal: -1, sunk: false, xMin: x };
  let i = 0;
  for (; i < max * 120 && isMoving(b); i++) {
    const r = step(curso, s, b, t0 + i * DT, DT);
    if (r.pit) v.fosos.push(r.lava);
    if (r.portal >= 0) v.portal = r.portal;
    if (r.sunk) { v.sunk = true; break; }
    v.xMin = Math.min(v.xMin, b.x);
  }
  return { ...v, b, s: i * DT };
}

test('medidas de la spec: par 10, 22 golpes, solo en Mapas, dos columnas, tres bloques y una cobra', () => {
  assert.deepEqual([c.name, c.par, c.maxStrokes, c.mapsOnly, c.theme], ['La Tumba del Faraón', 10, 22, true, 'tumba']);
  assert.equal(c.movers.length, 3);
  assert.equal(c.portals.length, 1);
  assert.ok(!c.ramps && !c.trees && !c.spinners.length && !c.bumpers.length);
  assert.deepEqual([...new Set(c.pits.map((p) => p.kind))].sort(), ['abyss', 'quicksand']);
  for (const p of c.pits) assert.equal(!!p.open, p.kind === 'abyss', 'solo el foso es abierto');
});

test('galería: dos columnas dentro de la pista, a tresbolillo, con más de 0,6 m libres a cada lado', () => {
  const [s] = c.slopes, [x0, x1] = [s.x, c.slopes.at(-1).x];
  // polígonos cerrados de `walls` que caen en la galería
  const cadenas = [];
  for (const w of c.walls) {
    const u = cadenas.at(-1);
    if (u && u.at(-1)[1][0] === w[0][0] && u.at(-1)[1][1] === w[0][1]) u.push(w);
    else cadenas.push([w]);
  }
  const columnas = cadenas.filter((k) => k[0][0][0] === k.at(-1)[1][0] && k[0][0][1] === k.at(-1)[1][1]).filter((k) => k[0][0][0] > x0 && k[0][0][0] < x1);
  assert.equal(columnas.length, 2);
  const lados = columnas.map((k) => {
    const xs = k.map((w) => w[0][0]), zs = k.map((w) => w[0][1]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, arriba = Math.min(...zs) - WALL_HALF, abajo = Math.max(...zs) + WALL_HALF;
    const norte = arriba - (s.z - s.d / 2 + WALL_HALF), sur = s.z + s.d / 2 - WALL_HALF - abajo;
    assert.ok(norte > 0.6 && sur > 0.6, `columna en x ${x.toFixed(2)}: ${norte.toFixed(2)} y ${sur.toFixed(2)} m`);
    assert.ok(insidePoly(c.outline, x, arriba) && insidePoly(c.outline, x, abajo));
    return Math.sign(norte - sur);
  });
  assert.equal(lados[0] * lados[1], -1, 'cada una deja el hueco ancho a un lado');
});

test('galería: ninguna bola se queda en la cuesta ni apoyada en una columna', () => {
  for (const s of c.slopes) assert.ok(s.accel >= MIN_SLOPE_ACCEL && s.dir[0] === 1);
  const [a, z] = [c.slopes[0], c.slopes.at(-1)], [x0, x1] = [a.x - a.w / 2, z.x + z.w / 2];
  const atascos = (curso) => {
    let n = 0, males = [];
    for (let x = x0; x < x1; x += 0.3) for (let z = a.z - a.d / 2 + 0.3; z <= a.z + a.d / 2 - 0.3; z += 0.07) for (const v of [0.01, 3]) {
      if (aMuro(x, z) < BALL_R + WALL_HALF) continue;
      const r = rueda(curso, x, z, v, 0);
      n++;
      if (isMoving(r.b)) males.push(`desde (${x.toFixed(2)}, ${z.toFixed(2)}) sigue en (${r.b.x.toFixed(2)}, ${r.b.z.toFixed(2)})`);
    }
    return { n, males };
  };
  const r = atascos(c);
  assert.ok(r.n > 1000);
  assert.deepEqual(r.males, []);
  // contraejemplo: una sola cuesta seguida deja bolas apoyadas en las columnas, empujando sin parar
  const seguida = { ...c, slopes: [{ ...a, x: (x0 + x1) / 2, w: x1 - x0 }] };
  assert.ok(atascos(seguida).males.length > 0);
});

test('AC6: cada remolino y cada foso se traga la bola y la devuelve parada al sitio del golpe, una vez', () => {
  for (const p of c.pits) {
    const cx = p.poly.reduce((a, q) => a + q[0], 0) / p.poly.length, cz = p.poly.reduce((a, q) => a + q[1], 0) / p.poly.length;
    let caidas = 0;
    for (let k = 0; k < 24; k++) for (const lejosDe of [1.6, 2.4, 3.2]) for (const v of [4, 7, 11]) {
      const x = cx + Math.cos((k * TAU) / 24) * lejosDe, z = cz + Math.sin((k * TAU) / 24) * lejosDe;
      if (!libre(x, z)) continue;
      const d = Math.hypot(cx - x, cz - z), r = rueda({ ...c, movers: [] }, x, z, ((cx - x) / d) * v, ((cz - z) / d) * v);
      if (!r.fosos.length || !insidePoly(p.poly, ...r.fosos[0])) continue;
      caidas++;
      assert.equal(r.fosos.length, 1);
      assert.deepEqual([r.b.x, r.b.z, r.b.vx, r.b.vz], [x, z, 0, 0]);
      // y sigue ahí: no vuelve a caer sola
      for (let i = 0; i < 240; i++) assert.ok(!step(c, segs, r.b, 50 + i * DT, DT).pit);
    }
    assert.ok(caidas >= 5, `${p.kind} en (${cx.toFixed(1)}, ${cz.toFixed(1)}): ${caidas} caídas`);
  }
});

test('los remolinos rodean el paso recto y el puente no tiene bordillo', () => {
  assert.equal(c.pits.filter((p) => p.kind === 'quicksand').length, 4);
  for (const p of c.pits.filter((q) => q.kind === 'quicksand')) assert.ok(inSand(c, p.x + (p.x > 9.4 ? p.r + 0.1 : -p.r - 0.1), p.z), 'arena alrededor');
  // desde el centro del puente, a cualquier lado, se cae sin tocar muro
  for (let x = -9.8; x <= -3; x += 0.4) for (const s of [-1, 1]) assert.equal(rueda(c, x, c.cup[1], 0, 3 * s).fosos.length, 1, `x ${x.toFixed(1)}`);
});

// ---------- AC7 y AC8: los bloques ----------
const lado = (m) => Math.sign(EJE - m.z); // hacia dónde sale: +1 hacia +z
/** Hueco entre la cara del bloque y el muro de enfrente (su cara, sin contar la casilla). */
const hueco = (m, t) => {
  const cara = moverPos(m, t).z + (lado(m) * m.d) / 2;
  return 1.25 - WALL_HALF - lado(m) * (cara - EJE);
};
const parado = (m, abierto) => ({ ...m, z: m.z + (abierto ? -1 : 1) * lado(m) * m.range, range: 0 });
/** Con el bloque quieto, ¿cuántos de muchos tiros desde su lado de entrada llegan al otro? */
function cruzan(curso, m) {
  const s = segmentsOf(curso);
  let pasan = 0, n = 0;
  for (let z = EJE - 0.97; z <= EJE + 0.971; z += 0.097) for (const a of [-0.9, -0.5, -0.2, 0, 0.2, 0.5, 0.9]) for (const v of [2, 5, 9, 13]) {
    const r = rueda({ ...curso, movers: [m] }, m.x + m.w / 2 + 0.6, z, -Math.cos(a) * v, Math.sin(a) * v, { s });
    n++;
    if (r.xMin < m.x - m.w / 2 - 0.1) pasan++;
  }
  return { pasan, n };
}

test('AC7: cada bloque cierra del todo y abre del todo, en un ciclo de 6 s o menos, y no cierran a la vez', () => {
  for (const m of c.movers) {
    assert.ok(m.axis === 'z' && TAU / m.speed <= 6, `ciclo ${(TAU / m.speed).toFixed(2)} s`);
    const cerrado = cruzan(c, parado(m, false)), abierto = cruzan(c, parado(m, true));
    assert.equal(cerrado.pasan, 0, `x ${m.x}: cerrado pasan ${cerrado.pasan} de ${cerrado.n}`);
    assert.ok(abierto.pasan > abierto.n * 0.5, `x ${m.x}: abierto pasan ${abierto.pasan} de ${abierto.n}`);
    // en marcha: el mismo tiro recto se para o pasa según el momento
    const veces = Array.from({ length: 48 }, (_, i) => rueda({ ...c, movers: [m] }, m.x + 1.2, EJE, -6, 0, { t0: (i * TAU) / m.speed / 48 }).xMin < m.x - m.w / 2 - 0.1);
    assert.ok(veces.filter(Boolean).length >= 6 && veces.filter((v) => !v).length >= 6, `x ${m.x}: pasa ${veces.filter(Boolean).length} de 48`);
  }
  // contraejemplo: con el bloque más corto se cuela
  const corto = parado(c.movers[0], false);
  assert.ok(cruzan(c, { ...corto, z: corto.z - lado(corto) * 0.35 }).pasan > 0, 'el examen distingue un bloque que no cierra');
  assert.equal(new Set(c.movers.map((m) => m.speed)).size, 1, 'mismo ritmo: el desfase no se pierde');
  let juntos = 0;
  for (let t = 0; t < 60; t += 0.02) juntos = Math.max(juntos, c.movers.filter((m) => hueco(m, t) < 2 * BALL_R).length);
  assert.equal(juntos, 1, 'nunca hay dos cerrados en el mismo instante');
});

test('los bloques no dejan ver su cola: por detrás siguen metidos en el muro', () => {
  for (const m of c.movers) for (let t = 0; t < 6; t += 0.05) {
    const cola = moverPos(m, t).z - (lado(m) * m.d) / 2;
    assert.ok(-lado(m) * (cola - EJE) >= 1.25, `x ${m.x}, t ${t.toFixed(2)}`);
  }
});

/** Bolas paradas por todo el corredor, 30 s: qué va mal (vacío si nada). */
function corredor(curso, instantes) {
  const s = segmentsOf(curso), males = [];
  // los bloques repiten su ciclo: si pasa uno entero sin que toquen la bola, ya no la tocarán
  const ciclo = Math.max(...curso.movers.map((m) => TAU / m.speed)) * 120 + 2;
  let n = 0, empujadas = 0;
  for (let x = 0.5; x <= 10; x += 0.25) for (let z = EJE - 1.6; z <= EJE + 1.6; z += 0.15) {
    if (!libre(x, z)) continue;
    for (const t0 of instantes) {
      if (curso.movers.some((m) => { const p = moverPos(m, t0); return Math.abs(p.x - x) < m.w / 2 + BALL_R && Math.abs(p.z - z) < m.d / 2 + BALL_R; })) continue;
      n++;
      const b = { x, z, vx: 0, vz: 0 }, donde = `(${x.toFixed(2)}, ${z.toFixed(2)}) t0 ${t0.toFixed(2)}`;
      let mal = null, i = 0;
      const paso = () => {
        const r = step(curso, s, b, t0 + i++ * DT, DT);
        if (r.pit) mal ??= `${donde}: cae al foso`;
        if (!insidePoly(curso.outline, b.x, b.z)) mal ??= `${donde}: sale en (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`;
      };
      for (let quieta = 0; i < 30 * 120 && !mal && quieta < ciclo;) {
        paso();
        quieta = isMoving(b) ? 0 : quieta + 1;
      }
      if (Math.hypot(b.x - x, b.z - z) > 0.05) empujadas++;
      // se puede golpear: en menos de un ciclo está quieta, y un golpe la mueve
      for (let k = 0; k < 6 * 120 && isMoving(b) && !mal; k++) paso();
      if (!mal && isMoving(b)) mal = `${donde}: no se queda quieta`;
      if (!mal) {
        // en algún momento del ciclo, un golpe la saca de ahí
        const lejosDe = [0, 1, 2, 3, 4, 5].flatMap((w) => [0, 1, 2, 3].map((q) => {
          const g = { ...b, from: null, ...shotVelocity((q * Math.PI) / 2, 0.4) }, [gx, gz] = [b.x, b.z];
          for (let k = 0; k < 360 && isMoving(g); k++) step(curso, s, g, t0 + (i + k + w * 109) * DT, DT);
          return Math.hypot(g.x - gx, g.z - gz);
        }));
        if (Math.max(...lejosDe) < 0.5) mal = `${donde}: no se puede sacar de ahí`;
      }
      if (mal) males.push(mal);
    }
  }
  return { males, n, empujadas };
}

test('AC8: una bola parada en el corredor sigue dentro a los 30 s, sin caer al foso, y se puede golpear', () => {
  const T = TAU / c.movers[0].speed, r = corredor(c, Array.from({ length: 4 }, (_, i) => (i * T) / 4 + 0.13));
  assert.deepEqual(r.males.slice(0, 5), [], `${r.males.length} de ${r.n}`);
  assert.ok(r.n > 1000 && r.empujadas > 100, `${r.n} bolas, ${r.empujadas} empujadas`);
  // contraejemplo: con un bloque que llega 0,6 m más allá, el examen lo ve
  const largo = { ...c, movers: c.movers.map((m) => ({ ...m, z: m.z + lado(m) * 0.6 })) };
  assert.ok(corredor(largo, [0.13, 2.8]).males.length > 0, 'el examen distingue un bloque que saca la bola');
});

// ---------- AC9: la cobra ----------
test('AC9: entre como entre en la cobra, sale por el tesoro, para dentro de la cámara y no emboca', () => {
  assert.ok(cobra.tube && cobra.out[1] === -1 && cobra.exit > 0);
  assert.equal(portalAt(c, ...cobra.b), -1);
  assert.ok(cobra.a[1] > c.cup[1] + 1, 'a la izquierda del puente según se avanza');
  const finales = new Set();
  let n = 0;
  for (const v of [0.1, 0.2, 0.5, 1, 2, 4, 7, 10, 13]) for (let a = -0.9; a <= 0.91; a += 0.15) for (const dz of [-0.35, -0.2, 0, 0.2, 0.35]) {
    // en el borde de la boca, del lado de la hierba, y ya entrando
    const x = cobra.a[0] + Math.sqrt(cobra.r ** 2 - dz * dz) + 0.0005, z = cobra.a[1] + dz;
    const b = { x, z, vx: -Math.cos(a) * v, vz: Math.sin(a) * v };
    let dentro = false, salida = null, i = 0;
    for (; i < 30 * 120 && isMoving(b); i++) {
      const r = step(c, segs, b, i * DT, DT);
      if (r.portal === 0) dentro = true;
      if (r.trackExit) salida = [b.x, b.z];
      assert.ok(!r.sunk, `v ${v}: emboca sola`);
      assert.ok(!(r.pit && dentro), `v ${v}, dz ${dz}: cae al foso`);
    }
    // sale de través: roza la boca sin entrar. Fuera de ella, donde sea, tiene que quedar quieta y sin tocar la boca
    if (!dentro) {
      assert.ok(!isMoving(b) && lejos(b.x, b.z, cobra.a) >= cobra.r, `v ${v}: atascada en la boca`);
      continue;
    }
    n++;
    assert.ok(salida && lejos(...salida, cobra.b) < 0.05, 'sale por el tesoro');
    assert.ok(!isMoving(b) && lejos(b.x, b.z, c.cup) < 2.1, `v ${v}: para en (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`);
    finales.add(`${b.x.toFixed(3)},${b.z.toFixed(3)}`);
  }
  assert.ok(n > 500, `${n} entradas`);
  assert.equal(finales.size, 1, 'para siempre en el mismo sitio');
});

test('AC9: nada tapa la boca, y quien la falla cae al foso o rebota, sin quedarse atascado', () => {
  assert.ok(aMuro(...cobra.a) >= cobra.r + BALL_R + WALL_HALF - 0.15, `muro a ${aMuro(...cobra.a).toFixed(2)}`);
  const cuenta = { entra: 0, cae: 0, queda: 0 };
  for (let x = -2.1; x <= 0.5; x += 0.4) for (let z = 2.6; z <= 6.6; z += 0.4) for (let d = -0.25; d <= 0.251; d += 0.025) for (const p of [0.3, 0.5, 0.8, 1]) {
    const yaw = Math.atan2(cobra.a[0] - x, -(cobra.a[1] - z)) + d, v = shotVelocity(yaw, p);
    const r = rueda(c, x, z, v.vx, v.vz);
    assert.ok(!isMoving(r.b), 'se para');
    if (r.portal === 0) cuenta.entra++;
    else if (r.fosos.length) cuenta.cae++;
    else {
      cuenta.queda++;
      assert.ok(libre(r.b.x, r.b.z) || aMuro(r.b.x, r.b.z) > BALL_R + WALL_HALF - 1e-6, `queda en (${r.b.x.toFixed(2)}, ${r.b.z.toFixed(2)})`);
    }
  }
  assert.ok(cuenta.entra > 200 && cuenta.cae > 200, JSON.stringify(cuenta));
});

test('AC9: desde cualquier sitio junto a la boca donde quepa la bola, un golpe la mete o la saca a la explanada', () => {
  const [ax, az] = cobra.a, presas = [];
  let n = 0;
  for (let x = ax - 0.9; x <= ax + 1.6; x += 0.05) for (let z = az - 0.9; z <= az + 0.9; z += 0.05) {
    if (!libre(x, z) || portalAt(c, x, z) >= 0) continue;
    n++;
    const sale = Array.from({ length: 24 }, (_, k) => shotVelocity((k * TAU) / 24, 0.4)).some((v) => {
      const r = rueda(c, x, z, v.vx, v.vz, { s: segs });
      return r.portal === 0 || (!r.fosos.length && r.b.x > ax + 1.6);
    });
    if (!sale) presas.push(`(${x.toFixed(2)}, ${z.toFixed(2)})`);
  }
  assert.ok(n > 100, `${n} sitios`);
  assert.deepEqual(presas, []);
});

// ---------- se puede jugar ----------
test('el camino principal: los rivales terminan, y la salida, el hoyo y los puntos de paso están en suelo firme', () => {
  for (const [x, z] of [c.tee, c.cup, cobra.b, ...c.waypoints]) assert.ok(libre(x, z), `(${x}, ${z})`);
  for (const [x, z] of [c.tee, c.cup, cobra.b]) assert.ok(!inSand(c, x, z), `(${x}, ${z}) en la arena`); // un punto de paso del rodeo sí la pisa
  const rng = azar(777);
  let total = 0, dentro = 0;
  for (let i = 0; i < 12; i++) {
    const bot = new Bot({ id: 'b', skill: 0.85 }, c, segs, rng);
    total += bot.finishInstantly(0);
    if (bot.strokes < c.maxStrokes) dentro++;
  }
  assert.ok(total / 12 <= c.par + 2.5, `media ${(total / 12).toFixed(1)}`);
  assert.ok(dentro >= 9, `${dentro}/12 terminan`);
});

test('invariantes de todo mapa (tests/courses.test.js)', () => {
  for (const s of c.slopes) assert.equal(Math.hypot(...s.dir), 1);
  for (const s of c.slopes) for (const q of c.sand) assert.ok(Math.abs(s.x - q.x) >= (s.w + q.w) / 2 || Math.abs(s.z - q.z) >= (s.d + q.d) / 2, 'cuesta sobre arena');
  assert.ok(!onSlope(c, ...c.tee) && !onSlope(c, ...c.cup));
  const rng = azar(12345), b = { x: c.tee[0], z: c.tee[1], vx: 0, vz: 0 };
  let tick = 0;
  for (let golpe = 0; golpe < 1500; golpe++) {
    const q = quantizeShot(rng() * 6.28 - 3.14, 0.05 + rng() * 0.95);
    Object.assign(b, shotVelocity(q.yaw, q.power));
    // de vez en cuando, desde otro sitio, para pisar todo el mapa
    let n = 0;
    do {
      if (step(c, segs, b, ++tick * DT, DT).sunk) Object.assign(b, { x: c.tee[0], z: c.tee[1], vx: 0, vz: 0 });
    } while (isMoving(b) && ++n < 120 * 30);
    assert.ok(n < 120 * 30, `no se para en (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`);
    assert.ok(insidePoly(c.outline, b.x, b.z), `fuera en (${b.x.toFixed(2)}, ${b.z.toFixed(2)})`);
    if (golpe % 5 === 4) {
      let x, z;
      do [x, z] = [-20 + rng() * 37, -8.4 + rng() * 19.5]; while (!libre(x, z) || onSlope(c, x, z));
      Object.assign(b, { x, z, vx: 0, vz: 0, from: null });
    }
  }
});
