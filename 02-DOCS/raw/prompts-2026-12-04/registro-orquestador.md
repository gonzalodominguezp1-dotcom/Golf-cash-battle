# Registro del orquestador — correcciones R1-R7 (2026-12-04)

Insumo: `00-orquestador-opus55.md`. Persona: **Chakets** (rama base `la-chaqueta-bionica`).

## Rama y base

- Worktree de integración: `.worktrees/correcciones-r1-r7`, rama **`chaqueta-correcciones-r1-r7`** (sin upstream, sin push).
- **Base: `origin/main` (b353544) + el commit del prompt (c6e04a5 cherry-pick).** Motivo: `origin/la-chaqueta-bionica` está 156 commits por detrás de `main` y su build falla (`hubScene.js` borrado en c125499; el arreglo c0776bd solo está en `main` y en la rama local). `.worktrees/la-chaqueta-bionica` tiene 32 cambios sin commitear de otra sesión: no se toca.
- Línea base en la nueva base: `pnpm test` **2144/2144**, `pnpm run build` **verde**.

## Plan y orden

| Lote | Tarea | Ejecutor | Worktree / rama | Revisor |
|---|---|---|---|---|
| 1 | R1 césped tras perder contexto | dev-cesped (sonnet) | `.worktrees/r1-cesped` / `chaqueta-r1-cesped` | sonnet |
| 1 | R2 destacar ganador | dev-ganador (sonnet) | `.worktrees/r2-ganador` / `chaqueta-r2-ganador` | sonnet |
| 1 | R3 iconos con fondo negro | dev-favicon (sonnet) | `.worktrees/r3-favicon` / `chaqueta-r3-favicon` | sonnet |
| 1 | R7 tutorial cuenta nueva | dev-tutorial (sonnet) | `.worktrees/r7-tutorial` / `chaqueta-r7-tutorial` | opus + seguridad opus |
| 2 | R6 recompensas por puesto | dev-economia | `.worktrees/r6-economia` | opus + seguridad opus |
| 3 | R4 «Volver a jugar» con aceptación | dev-revancha | `.worktrees/r4-revancha` | opus + seguridad opus |
| 4 | R5 pantalla de sala en grupo | dev-sala-grupo | `.worktrees/r5-sala-grupo` | sonnet |

R4 y R5 van en serie (mismo flujo de emparejamiento). Máximo 4 ejecutores a la vez.

## Desviación anotada

- Verificación en navegador: por preferencia de la persona, **las comprobaciones visuales y de flujo las hace ella** al cerrar cada tarea. Los revisores hacen revisión de diff + `pnpm test` + `pnpm run build`. Las reproducciones con Playwright headless (R1, R7) son diagnóstico, no verificación.

## Ambigüedades abiertas

- R4: jugador fuera de sala → por defecto mantiene su flujo actual (solo cambia el texto del botón).
- R5: no contradecir «invitaciones solo a amigos conectados» de la spec.
- R6: **decidido por la persona (2026-12-04)**: fórmula por defecto («comisión descontada en cada puesto»: 3.º 0,9E, 2.º 1,2E, 1.º resto; plataforma 10 %) y con menos de 4 jugadores reales todo el bote neto al 1.º. Texto en Mesas y sala: «Gana hasta X monedas».

## Estado

| Tarea | Estado | Commits | Tests / build | Revisor |
|---|---|---|---|---|
| R1 | **hecha**, fusionada | 9890a0f, merge a729535 | verde / build ok | rev-cesped sonnet: APROBADO (solo cubre pérdida de contexto) |
| R2 | **hecha**, fusionada en integración | 9bf9dfb, merge 1615826 | 2147 verde / build ok | rev-ganador sonnet: APROBADO |
| R3 | **hecha**, fusionada | merge en integración | 2147 verde / build ok | rev-favicon sonnet: APROBADO (ojo: el logo de authScreen.js:191 usa el PNG 512, ahora con fondo negro) |
| R7 | **hecha**, fusionada. Bloqueante: revisión humana antes de main (autenticación) | bc32f89, merge b315f0f | 2154 verde / build ok | seg-tutorial opus: sin riesgos; rev-tutorial opus: APROBADO en 2.ª ronda |
| R6 | **hecha**, fusionada. Fórmula confirmada. Migración sin aplicar. Bloqueante: revisión humana antes de main (dinero) | 73b9aec, merge aba8246 | 2180 verde / build ok | rev-economia + seg-economia opus: APROBADO |
| R4 | **hecha**, fusionada. Migración sin aplicar | 1bba485, merge 61a959c | integración 2206 verde / build ok | rev-revancha + seg-revancha opus: APROBADO (2.ª ronda) |
| R5 | en ejecución (dev-sala-grupo sonnet), `.worktrees/r5-sala-grupo`; búsqueda limitada a amigos conectados (pregunta abierta) | — | — | pendiente |

## Mensajes entre agentes

(ninguno aún)

## Retomar (corte por límite de uso, 2026-12-04)

- Cada tarea vive sin commitear en su worktree `.worktrees/r1-cesped`, `r3-favicon`, `r7-tutorial`; R2 ya está commiteada y fusionada.
- Siguiente: leer veredictos de rev-cesped, rev-favicon, rev-tutorial (relanzar si se perdieron); corregir nit de R7; commit en cada rama `chaqueta-rN-*` y `git merge --no-ff` en `chaqueta-correcciones-r1-r7`.
- Después: R6 (interpretación literal por defecto: 3.º = 0,9·E; 2.º = 1,3·E − 0,1·E = 1,2·E; 1.º = resto = 7,2·E − 2,1·E = 5,1·E; plataforma 0,8·E; alternativa: 2.º = 30 % del bote neto = 2,16·E, 1.º = 4,14·E. Con menos de 4 jugadores el 1.º cobraría menos que el 2.º → por defecto, todo el bote neto al 1.º; preguntar). El reparto en servidor está en `_settle_tournament` (última definición: `20261105120000_temple_online.sql`) → migración nueva sin aplicar. Luego R4 y R5 en serie.
- La persona aún no ha confirmado el reparto de modelos de los subagentes.

## Tutorial guiado (petición nueva, 2026-12-04)

- La persona rechazó el tutorial por pasos. Spec aprobada: `02-DOCS/wiki/sdd/specs/tutorial-guiado.md` (foco en el hub → Mapas obligatorio → tutorial de juego interactivo hasta embocar; saltar con confirmación).
- Ejecutor `dev-tutorial-guiado` (opus) en `.worktrees/tutorial-guiado`, rama `chaqueta-tutorial-guiado`. Revisor previsto: opus.
- Ojo al fusionar: R6 cambió textos de premios en `src/screens/texts/tutorial.js`/`tutorial-texts.test.js`; el tutorial nuevo reescribe esos ficheros.
- 2026-12-07: tutorial guiado en corrección tras la revisión (panel sobre la pausa, salir → Mapas inmediato, Enter en pausa, cámara con teclado, tests de comportamiento). Rama del tutorial con la integración + R4 fusionadas (121931f).

## RETOMAR AQUÍ (2026-12-07, antes de limpiar el contexto)

Integración: `.worktrees/correcciones-r1-r7`, rama `chaqueta-correcciones-r1-r7`. Fusionadas R1, R2, R3, R4, R6, R7. `pnpm test` 2206/2206, build ok. Sin push. Migraciones escritas SIN aplicar: `20261204120000_premios_por_puesto.sql` (R6), `20261204130000_volver_a_jugar_sala.sql` (R4) — aplicar solo con permiso expreso (`pnpm dlx supabase db push --linked --yes`).

En marcha (subagentes en segundo plano; sus informes llegan a esta sesión):
1. **Tutorial guiado** — ejecutor `dev-tutorial-guiado` (opus) en `.worktrees/tutorial-guiado` (rama `chaqueta-tutorial-guiado`, último commit 121931f con integración+R4). Está aplicando 5 cambios del revisor: panel oculto en pausa; salir → Mapas al momento; Enter en pausa no avanza; «Mirar alrededor» con teclado; tests de comportamiento de guidedTour.js. Al recibir su informe: segunda revisión con un revisor opus (refuter-correctness) sobre esos 5 puntos → commit en su rama (autor Chakets, gitmoji, sin trailers) → `git merge --no-ff chaqueta-tutorial-guiado` en la integración → `pnpm test` + build → checklist manual del FTD `02-DOCS/wiki/ftd/tutorial-guiado.md` a la persona.
2. **R5 sala en grupo** — ejecutor `dev-sala-grupo` (sonnet) en `.worktrees/r5-sala-grupo` (rama `chaqueta-r5-sala-grupo`). Pantalla «Sala» nueva, destino de `goRoom()` de R4, sondea `party_replay_status()`. Búsqueda de sala limitada a amigos conectados (`ROOM_SEARCH_SCOPE='friends'`). Al recibir su informe: revisor sonnet (código) + seguridad opus si añade migración → correcciones → commit → merge en integración → tests → checklist.

Pregunta abierta a la persona: ¿«buscar sala» también con salas públicas de desconocidos? (cambiaría la spec de amigos).

Al terminar todo: informe final en `02-DOCS/raw/prompts-2026-12-04/informe-final.md` con el formato del prompt (bloqueantes; tabla R1-R7 + tutorial; decisiones; pruebas solo humanas; migraciones y orden; problemas ajenos). Bloqueantes de revisión humana antes de main: R6 (dinero), R7 y tutorial (cuentas), R4 (cobro de entradas).

Reglas de trabajo con la persona: verificaciones en navegador las hace ella (no abrir navegador); tras cada tarea cerrada darle su checklist.

## Decisiones de la persona (2026-12-07)
- R5: el líder puede expulsar (veto 10 min); «Buscar sala» solo amigos conectados; acceso directo: con sala activa, el botón JUGAR del hub lleva recuadro y texto «Volver a sala» y lleva a `#/sala`.
- Tutorial: botón «Continuar» tras 15 s en pasos que no se pueden cumplir con solo teclado (no en Tira ni Emboca).
- Estado: R5 ronda 2 con `dev-sala-grupo-2` (sonnet; el primer ejecutor no se pudo reanudar). Tutorial: ejecutor añadiendo «Continuar»; revisor opus haciendo la 2.ª pasada.

## Retoma 2026-12-08
- Tutorial guiado: los 5 cambios del revisor y «Continuar» están aplicados sin commitear en `.worktrees/tutorial-guiado`. Comprobado por el orquestador: `pnpm test` 2267/2267, build ok. En revisión: refuter-correctness opus (contexto limpio, todo el diff).
- R5: trabajo de `dev-sala-grupo-2` sin commitear en `.worktrees/r5-sala-grupo`, con migración nueva `20261204140000_sala_grupo.sql` (sin aplicar). Comprobado: `pnpm test` 2248/2248, build ok; las 3 decisiones del 07-12 están en el código. En revisión: revisor sonnet (código) + refuter-security opus (migración).
- Orden de fusión previsto: tutorial → integración (tests+build) → integración → rama R5 (tests) → R5 → integración. Solapan en `src/main.js` y `decisions.md`.
- Migraciones sin aplicar ahora son cinco: welcome_tutorial, skins_rivales, premios_por_puesto, volver_a_jugar_sala, sala_grupo (en ese orden).
- Decisión de la persona (08-12): revisores y verificadores pasan a **haiku** para gastar menos tokens (sustituye Opus/Sonnet en revisión). Los tres revisores de hoy se pararon y se relanzaron con haiku.
- R5 seguridad (haiku): APROBADO. R5 código (haiku): CAMBIOS — JUGAR no iba a #/sala (botón aparte), input/foco perdidos al repintar, estado vacío falso, listeners acumulados. Ejecutor sonnet corrigiendo.
- Decisión de la persona (08-12): «Buscar sala» con **opción B** de privacidad: solo nombres de amigos + «+N jugadores». Pasado al ejecutor de R5.
- Tutorial: revisor haiku APROBADO; commit d8bc3d0 en su rama. Decisión de la persona (08-12): el reloj de «Continuar» se pone a cero al reanudar tras la pausa → ejecutor sonnet aplicándolo (más test de inert por WAIT_MS). Fusión en integración tras ese cambio.
- R5: correcciones de ronda 1 + privacidad B aplicadas (2254/2254, build ok, comprobado). Revisión haiku ronda 2 en curso.
- index.lock huérfano de la sesión anterior retirado con permiso de la persona.
- R5: revisor haiku ronda 2 APROBADO. Commit eb62fbf, merge d4d5b7b en integración (2254/2254, build ok). Menor anotado: sala.js usa `watch.subscribe` sin `?.` (protegido en la práctica por `locked`).
- Tutorial: reloj de «Continuar» commit 094ae75 (diff leído por el orquestador). Merge e82155b en integración; conflicto solo en decisions.md (se conservan ambas entradas). Integración: `pnpm test` 2317/2317, build ok.
- En curso: revisor haiku del cruce tutorial × sala.
- Cruce tutorial × sala (haiku): ruta 'room' en fase ui/maps no suspendía el tutorial → arreglado (isForeignRoute), commit 5af4c4d.
- Producción: auditoría auth ok (solo _legacy_free_only, función trigger no invocable, y log_client_error de telemetría). Tres migraciones de Gonzalo aplicadas en remoto sin estar en el repo → traídas con su versión (f173031), sin solapes con las nuestras. Respaldo de 7 funciones en supabase/audit/respaldo-funciones-2026-12-08.sql.
- origin/main fusionado (a235e99): 2330/2330, build ok.
- **Migraciones APLICADAS en producción (08-12, permiso de la persona)**: welcome_tutorial, skins_rivales, premios_por_puesto, volver_a_jugar_sala, sala_grupo. migration list alineada (39), db lint sin errores, auditoría igual.
- Push a origin/main BLOQUEADO por el gate ASDD de rsc (rama tier 2 sin spec enlazada). Pendiente de decisión de la persona.
- Spec paraguas `02-DOCS/wiki/sdd/specs/correcciones-r1-r7.md` aprobada por la persona en el chat (08-12); panel de cierre haiku (corrección, seguridad, tests) APROBADO y registrado en bb4055e.
- **Subido a origin/main** (cdfd64c..bb4055e, fast-forward, credencial de gh sin ventana). Verificado con ls-remote.
- Pendientes (no bloquean): tests de valor para MIN_PLAYERS_FOR_PLACES=4, party_kick_minutes=10 y party_replay_seconds=15; log_client_error de Gonzalo cuenta por X-Forwarded-For (flood anónimo posible); party_invite distingue user_not_found de not_friends (sondeo de nombres). Avisar a Gonzalo de sus 3 migraciones traídas al repo.
- 2026-12-08/09: ajustes de sala 2 (pestaña Sala, sala con «+», «Volver a jugar» por pasos, fallo de «Listo», 15 s) subidos a main 50f298c y validados por la persona; spec `02-DOCS/wiki/sdd/specs/ajustes-sala-2.md`. Retirado el VFX lab (solo documentos) en 808e3a1; el VFX del juego se conserva.
