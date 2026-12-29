// Recibe los golpes de un hoyo de torneo, los repite con la misma física del
// juego y guarda los golpes que salen. El cliente nunca dice cuántos golpes
// hizo: solo qué tiros soltó y en qué momento.
//
// Si el cliente se quedó sin tiempo (end: el paso en el que acabó el contador
// de 20 s), lo que no entre hasta ese paso queda descalificado con el máximo.
// También se guarda el paso en el que entró la bola: al cerrar el torneo, quien
// emboque más de 20 s después del más rápido queda descalificado en ese hoyo.
//
// Además guarda las señales del antibots (cuánto tarda en tirar, si arrastra
// el dedo) y recalcula la nota de riesgo del jugador antes de apuntar el hoyo.
//
// Cada hoyo tiene su máximo de golpes (course.maxStrokes, hasta 30 en El Gran Estadio); replayHole lo comprueba.
// MAX_SHOTS_PER_HOLE solo limita el tamaño de la petición.
// Todas las respuestas llevan sim_version: el sello de la física con la que se repitió el hoyo (game/version.js).
// Si no coincide con el de src/game/simVersion.js, la función desplegada está desactualizada: redesplegar submit-hole.
//
// Las carpetas game/ y antibot/ son copias de src (pnpm run sync:functions).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { COURSE_SLOTS, tiebreakScore } from './game/courses.js';
import { isPlenary, tableRouletteCourse } from './game/roulette/rouletteCourse.js';
import { replayHole, MAX_SHOTS_PER_HOLE } from './game/replay.js';
import { SIM_VERSION } from './game/version.js';
import { assessRisk, holeSignals } from './antibot/risk.js';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify({ ...body, sim_version: SIM_VERSION }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const body = await req.json().catch(() => null);
  const { tournament, hole, shots, aim, end } = body ?? {};
  if (typeof tournament !== 'string' || !Number.isInteger(hole) || hole < 0 || !Array.isArray(shots) || shots.length > MAX_SHOTS_PER_HOLE ||
      (end != null && !Number.isInteger(end))) {
    return json({ error: 'bad_request' }, 400);
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: auth } = await admin.auth.getUser(token);
  if (!auth?.user) return json({ error: 'not_authenticated' }, 401);

  // solo un jugador de la partida (sin salir) puede disparar el desempate: antes del sorteo
  const { data: member } = await admin.from('tournament_entries').select('id, scores').eq('tournament_id', tournament).eq('user_id', auth.user.id).is('left_at', null).maybeSingle();
  if (!member) return json({ error: 'match_not_found' }, 404);

  const [{ data: t }, { data: cfg }] = await Promise.all([
    admin.from('tournaments').select('id, courses').eq('id', tournament).maybeSingle(),
    admin.from('app_config').select('value').eq('key', 'max_strokes').single(),
  ]);
  if (!t) return json({ error: 'match_not_found' }, 404);
  // tras el último hoyo, el desempate: un hoyo más en el mapa que sortea el id de la partida
  const tiebreak = hole === t.courses.length;
  // el mapa del desempate lo sortea el servidor y lo guarda (migración 20261223120000); no sale de una cuenta del id
  let courseIndex = t.courses[hole];
  if (tiebreak) {
    // solo quien ya terminó sus hoyos normales puede pedir el desempate (el mapa no se ve antes)
    if ((member.scores ?? []).length < t.courses.length) return json({ error: 'not_ready' }, 409);
    const { data: drawn, error: drawError } = await admin.rpc('_tiebreak_draw', { p_t: t.id });
    if (drawError) {
      const waiting = drawError.message.includes('not_ready');
      return json({ error: waiting ? 'not_ready' : 'draw_failed' }, waiting ? 409 : 500);
    }
    courseIndex = drawn;
  }
  // los mapas son JS sin tipos y no todos llevan los mismos campos
  // deno-lint-ignore no-explicit-any
  let course: any = COURSE_SLOTS[courseIndex];
  // La Ruleta: el número de la mesa y la franja del jugador salen de la base, nunca de la petición
  let plenary = false;
  const roulette = !!course?.rouletteTable;
  if (roulette) {
    const { data: play, error: playError } = await admin.rpc('_roulette_play', { p_t: t.id, p_hole: hole, p_user: auth.user.id });
    if (playError) return json({ error: 'db_error' }, 500);
    if (!play) return json({ error: 'roulette_not_ready' }, 409);
    course = tableRouletteCourse(play);
    plenary = isPlenary(play.zone, play.number);
  }
  if (!course) return json({ error: 'wrong_hole' }, 400);

  const clean = shots.map((s: { tick: unknown; yaw: unknown; power: unknown }) => ({ tick: s?.tick, yaw: s?.yaw, power: s?.power }));
  // pleno (el 0 elegido y sale el 0): la bola sale ya en el hoyo. 0 golpes y sin sunkTick: no pone en marcha el contador
  // de los demás
  const r = plenary
    ? { ok: true, strokes: 0, sunk: true, sunkTick: null, timedOut: false, distance: 0, waits: [] }
    : replayHole(course, clean, { maxStrokes: Number(cfg?.value ?? 8), endTick: end ?? null });
  if (!r.ok) return json({ error: 'invalid_shots', reason: 'reason' in r ? r.reason : null }, 422);

  // el antibots no debe impedir apuntar el hoyo si falla
  try {
    // course -1: el hoyo no entra en la media de su mapa. El desempate no es un hoyo del contrato del antibots,
    // y La Ruleta cambia de distancia en cada partida
    await checkRisk(admin, auth.user.id, tournament, hole, tiebreak || roulette ? -1 : courseIndex, r, Array.isArray(aim) ? aim.slice(0, MAX_SHOTS_PER_HOLE) : []);
  } catch (e) {
    console.error('antibot', e);
  }

  const { data, error } = await admin.rpc('_record_timed_hole', {
    p_user: auth.user.id,
    p_t: tournament,
    p_hole: hole,
    p_shots: plenary ? [] : clean,
    p_strokes: r.strokes,
    // en el desempate, la columna guarda el resultado entero en un número (menor gana)
    p_distance: tiebreak ? tiebreakScore(r) : r.distance,
    p_sunk_tick: r.sunkTick ?? null,
    p_dq: !!r.timedOut,
  });
  if (error) return json({ error: /^[a-z_]+$/.test(error.message) ? error.message : 'db_error' }, 409);
  return json({ strokes: r.strokes, distance: r.distance, timed_out: !!r.timedOut, tournament: data });
});

// deno-lint-ignore no-explicit-any
async function checkRisk(admin: any, user: string, tournament: string, hole: number, course: number, replay: any, aim: unknown[]) {
  const sig = holeSignals(replay, aim);
  const rec = await admin.rpc('_record_signals', {
    p_user: user,
    p_t: tournament,
    p_hole: hole,
    p_course: course,
    p_strokes: replay.strokes,
    p_waits: sig.waits,
    p_drags: sig.drags,
    p_turns: sig.turns,
  });
  if (rec.error) throw rec.error;
  const { data: input, error } = await admin.rpc('_risk_inputs', { p_user: user });
  if (error) throw error;
  const holes = input.holes.map((h: { course: number; strokes: number; waits: number[]; drags: (number | null)[] }) => ({
    ...h,
    par: h.course >= 0 ? COURSE_SLOTS[h.course]?.par ?? 3 : 0,
  }));
  const risk = assessRisk(holes, input.baseline, input.rules ?? {});
  const set = await admin.rpc('_set_risk', { p_user: user, p_score: risk.score, p_flags: risk.flags, p_stats: risk.stats });
  if (set.error) throw set.error;
}
