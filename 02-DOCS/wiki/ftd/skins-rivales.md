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
  - `public._public_skin(progress)`: devuelve `{ id, seed }` de la skin equipada. La skin cuenta como
    desbloqueada si tiene instancia en `progress.inventory`. `classic` es de serie. Si no hay nada, o la skin
    no está desbloqueada: `classic`. Seed: entero de 0 a 999, o 0.
  - `public._tournament_json`: la misma de `20261125120000_avatares_publicos.sql` (avatar y marco incluidos)
    más `'skin'` por jugador. `create or replace` con la misma firma, así que se conservan los grants (función
    interna, sin grants a clientes). `_public_skin` queda revocada a `public, anon, authenticated`.
- Cliente:
  - `src/game/rivalSkins.js` (nuevo, puro): `skinLook` (limpia `{ id, seed }`, desconocida da `classic`),
    `rivalLook`, `ghostKey` (`id:seed`), `ghostLooks` y `ghostHandleFor` (caché de materiales).
  - `toPlayer` (`src/match/playerRules.js`): `skin`.
  - `buildRoster` y `botLook`/`withBotSkins` (`src/match/liveRules.js`): skin de los humanos y skin
    determinista de los bots (`seededRng('skin:<partida>:<bot>')`, una serie propia que no mueve ni nombres ni nivel).
  - `GolfGame.js`: fuera `pickRandomSkins` y `ghostSkins`. `#prepareGhosts`, `#nextProbes` y `#buildBots`
    usan la caché `ghostHandles` por skin + instancia. `#ghostHandle(skin, instance, theme)` pasa la instancia real.
  - `main.js`: `game.load` recibe `withBotSkins(match.id, …)`. La preparación (sala y hoyo siguiente) recibe
    la lista real de skins, no un número. El rival del desempate en vivo que no está en el roster lleva `skin`.
- Fuera de alcance: efectos de skin (estela, `SkinFX`) de los rivales. Ver Next.

## Checklist
- [x] Roster con skins (humanos con la suya; sin skin pública, `classic`).
      Evidencia: `tests/skins-rivales.test.js`, «buildRoster: cada humano lleva su skin…».
- [x] Bot con skin determinista: misma partida y bot, misma skin. No se mueven nombres ni nivel, y nunca sale una skin secreta por código.
      Evidencia: tests «bot: …» y «buildRoster: añadir la skin no cambia…». Mutante `rng = Math.random`: 3 fallos.
- [x] `classic` si la skin es desconocida o no llega.
      Evidencia: tests «skin desconocida en el cliente…» y «toPlayer sin skin…».
- [x] `ghostHandles` no mezcla dos instancias de la misma skin.
      Evidencia: test «ghostHandles: dos instancias…». Mutante con clave solo `id`: 2 fallos.
- [x] F3: la preparación del hoyo siguiente sigue reutilizando los materiales.
      Evidencia: test «F3: lo preparado…» (0 materiales nuevos al montar los rivales), más los tests de fuente
      de `#prepareGhosts`, `#nextProbes` y `#swapStage`.
- [x] Material del rival: calidad `low`, instancia real y opacidad 0.75. Evidencia: test de fuente de `#ghostHandle`.
- [x] Migración escrita, con tests sobre el SQL: amplía la de avatares sin perder claves, solo `{ id, seed }` y
      sin campos privados. **No se ha probado en Postgres.**
- [x] `pnpm test`: 1474/1474 pass. `pnpm run build`: verde (solo el aviso de siempre de chunks de más de 500 kB).
- [ ] Migración aplicada (pendiente de permiso).
- [ ] Checklist manual (abajo).

## Evidence
- `node --test tests/skins-rivales.test.js`: 21/21 pass. Antes de implementar fallaba (módulo inexistente;
  luego 4 fallos de fuente y 2 del SQL).
- `pnpm test`: `tests 1474 · pass 1474 · fail 0`.
- `pnpm run build`: `✓ built in 1.98s`.
- Commits: `fc35612` (cliente), `4bb4e38` (migración).

## Aplicar la migración
Solo con permiso explícito de la persona. No se ha probado contra Postgres.
1. Revisar `supabase/migrations/20261128150000_skins_rivales.sql`.
2. `pnpm dlx supabase db push --linked --yes`
3. `pnpm dlx supabase migration list --linked`: debe salir `20261128150000` en local y en remoto.
4. Sin la migración aplicada, el cliente funciona: los humanos se ven con `classic` y los bots con su skin determinista.

## Checklist manual (la hace la persona)
- [ ] Dos cuentas con skins distintas (una con seed visible, p. ej. una legendaria) en una mesa en vivo:
      cada una ve a la otra con su skin, en todos los hoyos.
- [ ] Una cuenta que equipa una skin no desbloqueada (forzada en local): los demás la ven `classic`.
- [ ] Partida contra bots: los mismos bots tienen la misma skin en dos dispositivos y en todos los hoyos.
- [ ] Los 3 mapas online.
- [ ] Temas neón (cyberpunk), glaciar y templo: los rivales se ven bien (fantasma 0.75 y etiqueta con nombre y color).
- [ ] El hoyo siguiente (F3) sigue entrando sin tirón con rivales de skins distintas.

## Next
- **Efectos de skin de los rivales (estela, `SkinFX`, `fx`):** fuera de esta tarea por el coste en móvil. Si se
  añaden, solo la estela barata y bajo el gobernador de FX (`perfGovernor.js`).
- **Seed en calidad `low`:** hoy el material `low` es un mapa horneado que no usa el seed. Se pasa igual (y la
  caché lo separa), pero dos instancias de la misma skin aún se ven iguales en los rivales. Si el seed tiene que
  verse, el horneado `low` lo tendría que usar.
- **Validación «desbloqueada»:** el servidor solo puede mirar si hay instancia en el inventario. `save_progress`
  acepta instancias nuevas que manda el cliente, así que un cliente trucado podría lucir una skin no ganada. Es
  cosmético y no toca el saldo. Cerrarlo del todo pediría calcular los desbloqueos en el servidor.
