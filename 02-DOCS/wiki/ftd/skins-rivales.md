---
author: compañero (rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-tarea-05-skins
status: in-progress
---
# Skins de los rivales en partida

## Intent
En partida, cada rival se ve con la skin que lleva equipada (y su instancia, el seed), no con una al azar.
Igual en todos los mapas online. Los bots llevan una skin al azar pero fija por partida: la misma en todos
los dispositivos y en todos los hoyos.

## Scope
- Servidor: migración `supabase/migrations/20261128150000_skins_rivales.sql`.
  - `public._public_skin(progress, uid)`: devuelve `{ id, seed }` de la skin equipada. Qué valida:
    - colección `ranking` (`rank_*`): el premio que pide en `public.ranking_awards` (lo da el servidor);
    - colección `prestigio` (`prestigio_*`): `public._level_of_xp` de la XP guardada (cast seguro) llega al
      nivel del reto (25, 50, 75, 100);
    - un `rank_*`/`prestigio_*` sin regla: `classic` (falla cerrada);
    - el resto (`huevo_mio` incluido): instancia en `progress.inventory`. `classic` es de serie.
    Si no se cumple, no hay nada o no hay uid (bot): `classic`. Seed: entero de 0 a 999, o 0. `stable`, sin
    security definer (la llama `_tournament_json`, que sí lo es). Se borra la firma vieja `(jsonb)`.
  - `public._tournament_json`: la misma de `20261125120000_avatares_publicos.sql` (avatar y marco incluidos)
    más `'skin'` por jugador. `create or replace` con la misma firma, así que se conservan los grants (función
    interna, sin grants a clientes). `_public_skin(jsonb, uuid)` queda revocada a `public, anon, authenticated`.
- Cliente:
  - `src/game/rivalSkins.js` (nuevo, puro): `skinLook` (limpia `{ id, seed }`, desconocida da `classic`),
    `rivalLook`, `ghostKey` (`id:seed`), `ghostLooks` (la lista tal cual, o `[]`), `ghostHandleFor` (caché de
    materiales; limpia la entrada cruda) y `prepareGhostHandles` (preparación: devuelve los materiales nuevos).
  - La skin se limpia solo en la frontera (`toPlayer`, `buildRoster`, `botLook`); después se confía en ella.
  - `toPlayer` (`src/match/playerRules.js`): `skin`.
  - `buildRoster` y `botLook`/`withBotSkins` (`src/match/liveRules.js`): skin de los humanos y skin
    determinista de los bots (`seededRng('skin:<partida>:<bot>')`, una serie propia que no mueve ni nombres ni nivel).
    Los bots no llevan skins secretas por código ni trofeos (`ranking`, `prestigio`). `botSkinsOf` (antes en
    `main.js`) da las skins a preparar, las mismas que `withBotSkins` pone en `game.load`.
  - `GolfGame.js`: fuera `pickRandomSkins` y `ghostSkins`. `#prepareGhosts` y `#nextProbes` comparten
    `#ghostProbes` (sobre `prepareGhostHandles`); `#buildBots` usa la misma caché `ghostHandles` por skin +
    instancia. `#ghostHandle(skin, instance, theme)` pasa la instancia real. `ghosts` por defecto `[]` en
    `prepare`, `prepareNext` y `gamePreloader`. El bloque de entrada no se toca (tarea 7).
  - `main.js`: `game.load` recibe `withBotSkins(match.id, …)`. La preparación (sala y hoyo siguiente) recibe
    la lista real de skins, no un número. El rival del desempate en vivo que no está en el roster lleva `skin`.
- Fuera de alcance: efectos de skin (estela, `SkinFX`) de los rivales. Ver Next.

## Checklist
- [x] Roster con skins (humanos con la suya; sin skin pública, `classic`).
      Evidencia: `tests/skins-rivales.test.js`, «buildRoster: cada humano lleva su skin…».
- [x] Bot con skin determinista: misma partida y bot, misma skin. No se mueven nombres ni nivel, y nunca sale una skin secreta por código.
      Evidencia: tests «bot: …» y «buildRoster: añadir la skin no cambia…» (ahora con foto fija de nombres y niveles
      para `m-estable`). Mutante `rng = Math.random`: 3 fallos. Mutante M8 (un `rng()` de más): 1 fallo.
- [x] Bot sin trofeos (`ranking`, `prestigio`). Evidencia: test «bot: nunca lleva una skin de trofeo». Mutante M3: 1 fallo.
- [x] `classic` si la skin es desconocida o no llega.
      Evidencia: tests «skin desconocida en el cliente…» y «toPlayer sin skin…».
- [x] `ghostHandles` no mezcla dos instancias de la misma skin.
      Evidencia: test «ghostHandles: dos instancias…». Mutante con clave solo `id`: 2 fallos.
- [x] F3: la preparación del hoyo siguiente sigue reutilizando los materiales.
      Evidencia: test «F3: lo preparado…» (0 materiales nuevos al montar los rivales), test «F3: botSkinsOf da las
      mismas skins (ghostKey) que game.load…», «ghostLooks conserva los { id, seed }…» y
      «prepareGhostHandles…», más los tests de fuente de `#prepareGhosts`, `#nextProbes`, `#ghostProbes` y
      `#swapStage`. Mutantes M4 y M5: fallan (ver Evidence).
- [x] Material del rival: calidad `low`, instancia real y opacidad 0.75. Evidencia: test de fuente de `#ghostHandle`.
- [x] Migración escrita, con tests sobre el SQL: amplía la de avatares sin perder claves, solo `{ id, seed }` y
      sin campos privados. **No se ha probado en Postgres.**
- [x] Ranking y prestigio validados en el servidor. Evidencia: tests «migración: las skins de ranking…», «…de
      prestigio…» y «ramas de la validación…» (la tabla del SQL cubre todo el catálogo). Mutantes SQL: fallan.
- [x] `pnpm test`: 1480/1480 pass. `pnpm run build`: verde (solo el aviso de siempre de chunks de más de 500 kB).
- [ ] Migración aplicada (pendiente de permiso).
- [ ] Checklist manual (abajo).

## Evidence
- `node --test tests/skins-rivales.test.js`: 21/21 pass. Antes de implementar fallaba (módulo inexistente;
  luego 4 fallos de fuente y 2 del SQL).
- `pnpm test`: `tests 1474 · pass 1474 · fail 0`.
- `pnpm run build`: `✓ built in 1.98s`.
- Commits: `fc35612` (cliente), `4bb4e38` (migración).

### Ronda 1 de arreglos (revisión de seguridad y corrección sobre eff71d0)
- `node --test tests/skins-rivales.test.js`: `tests 27 · pass 27 · fail 0`. Antes de implementar: el módulo
  no exportaba `botSkinsOf` (rojo).
- `pnpm test`: `tests 1480 · pass 1480 · fail 0` (180 s).
- `pnpm run build`: `✓ built in 2.01s` (solo el aviso de chunks de más de 500 kB).
- Mutantes (se aplican, se corre `tests/skins-rivales.test.js` y se restauran):
  - M3, bots con trofeos (sin el filtro de `ranking`/`prestigio`): fail 1, «bot: nunca lleva una skin de trofeo».
  - M4, otra semilla en `botSkinsOf` (`match.id + ':next'`): fail 1, «F3: botSkinsOf da las mismas skins…».
  - M5, `ghostLooks(ghosts?.length ?? ghosts)` en `prepareGhostHandles`: fail 2, «F3: botSkinsOf…» y
    «prepareGhostHandles…».
  - M5b/M5c, `ghosts?.length ?? ghosts` en la llamada a `#ghostProbes` de `#prepareGhosts` / `#nextProbes`:
    fail 1 cada uno, «GolfGame: prepare y prepareNext precompilan…».
  - M8, un `rng()` de más en `buildRoster`: fail 1, «buildRoster: añadir la skin no cambia…».
  - SQL sin mirar `ranking_awards` (`if false then`): fail 1, «migración: las skins de ranking…».
  - SQL `prestigio_oro` pide 50: fail 1, «migración: las skins de prestigio…».
  - SQL sin la falla cerrada de `rank_*`/`prestigio_*`: fail 1, «migración: ramas de la validación…».
- Commits: `278bfee` (migración), `fe3d08f` (cliente y tests).

## Decisiones
Detalle en `02-DOCS/wiki/sdd/decisions.md` («Skins de los rivales en partida»). Lo nuevo de la ronda 1:
- Ranking validado con `ranking_awards` y prestigio con la XP del servidor (`_level_of_xp`); el resto, con el
  inventario. Un `rank_*`/`prestigio_*` sin regla en el SQL sale `classic`, y un test obliga a que la tabla del
  SQL cubra todo el catálogo.
- `_public_skin` sin security definer: solo la llama `_tournament_json`, que ya lo es.
- Bots sin trofeos: `BOT_SKINS` excluye `ranking` y `prestigio`.
- La skin se limpia solo en la frontera; `ghostHandleFor` sigue aceptando una entrada cruda.
- La clave de la caché sigue siendo `id:seed` (no se mezclan instancias). Ver Next.

## Aplicar la migración
Solo con permiso explícito de la persona. No se ha probado contra Postgres.
1. Revisar `supabase/migrations/20261128150000_skins_rivales.sql`.
2. `pnpm dlx supabase db push --linked --yes`
3. `pnpm dlx supabase migration list --linked`: debe salir `20261128150000` en local y en remoto.
4. Comprobar en el SQL editor (solo lectura): `select public._tournament_json('<partida>', null) -> 'players'`
   de una partida con un jugador que lleva una skin de ranking sin premio: debe salir `classic`.
   `select proname, pg_get_function_identity_arguments(oid) from pg_proc where proname = '_public_skin'`:
   solo `p_progress jsonb, p_uid uuid` (la de `(jsonb)` se ha borrado).
5. Sin la migración aplicada, el cliente funciona: los humanos se ven con `classic` y los bots con su skin determinista.

## Checklist manual (la hace la persona)
- [ ] Dos cuentas con skins distintas (una con seed visible, p. ej. una legendaria) en una mesa en vivo:
      cada una ve a la otra con su skin, en todos los hoyos.
- [ ] Una cuenta que equipa una skin no desbloqueada (forzada en local): los demás la ven `classic`.
- [ ] Una cuenta que equipa una skin de ranking sin el premio, o de prestigio sin el nivel (forzadas en local,
      con instancia en el inventario): los demás la ven `classic`.
- [ ] Partida contra bots: los mismos bots tienen la misma skin en dos dispositivos y en todos los hoyos.
- [ ] Los 3 mapas online.
- [ ] Temas neón (cyberpunk), glaciar y templo: los rivales se ven bien (fantasma 0.75 y etiqueta con nombre y color).
- [ ] El hoyo siguiente (F3) sigue entrando sin tirón con rivales de skins distintas.

## Next
- **Efectos de skin de los rivales (estela, `SkinFX`, `fx`):** fuera de esta tarea por el coste en móvil. Si se
  añaden, solo la estela barata (el gobernador de FX se retiró: [[pantalla-carga-mapas]]).
- **Seed en calidad `low`:** hoy el material `low` es un mapa horneado que no usa el seed. Se pasa igual y la
  clave `id:seed` se mantiene (no mezclar instancias), así que dos rivales con la misma skin y distinto seed
  crean dos materiales duplicados sin cambio visual. Si el seed tiene que verse, el horneado `low` lo tendría
  que usar; si no, se podría compartir el material en `low`.
- **Validación «desbloqueada»:** el cliente manda la XP y el inventario en `save_progress`. El primer guardado
  no tiene tope de XP: una cuenta nueva puede publicar `prestigio_platino` de una vez. El inventario admite hasta
  64 claves nuevas por guardado sin validar el desbloqueo, así que `huevo_mio` u otras skins que no son de estatus
  se pueden lucir sin ganarlas. Ranking sí queda cerrado (premio en `ranking_awards`, que escribe solo el
  servidor). Es cosmético y no toca el saldo. Cerrarlo pediría calcular XP y desbloqueos en el servidor.
- **Tope absoluto de XP en el primer `save_progress`** (trabajo futuro).
- **`_level_of_xp` acotada:** la migración la redefine con la entrada entre 0 y 1e12 (antes, una XP enorme daba
  «integer out of range» y tumbaba `_tournament_json` de la mesa). Misma firma, volatilidad, grants y curva.
  También quedan protegidos todos sus usos: `get_ranking` y `set_frame`
  (20261102120000), amigos (20261103130000), presencia (20261116120000), catálogo de marcos (20261118130000) y
  avatares públicos (20261125120000).
