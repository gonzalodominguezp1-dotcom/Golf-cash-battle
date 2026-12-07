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
