---
type: spec
title: Spec — Ruleta del desempate y hoyos retirados
description: WHAT y WHY de sortear el hoyo del desempate con una ruleta de mapas, el telón que lleva al mapa y la retirada de siete hoyos y de la diana.
tags: [sdd, spec, mapas, mesas, desempate, ruleta]
timestamp: 2026-12-22T19:00:00Z
topic: sdd
slug: ruleta-desempate
status: draft
branch: la-chaqueta-bionica-ruleta
---

# Spec — Ruleta del desempate y hoyos retirados

> Slug: `ruleta-desempate` · Status: draft (pendiente de aprobación de la persona) · Created: 2026-12-22
> Riesgo 2: migración de base de datos (`20261221120000_retirar_hoyos.sql`), función `submit-hole` y reglas del sorteo.
> Trabajo ya escrito en la rama `la-chaqueta-bionica-ruleta` (commit `f8b5c64`). Esta spec lo describe para revisarlo.

## Problem & why
El desempate jugaba siempre el mismo hoyo fijo (`TIEBREAK_COURSE`, una diana sin agujero). Eso no encaja con el resto del
juego, que tiene un mapa por hoyo, y deja a los empatados en un mapa sin sorpresa ni historia. Además, siete hoyos del
sorteo ya no se quieren jugar en mesa (loopings, portales, tubos y neón que el motor ya no usa en torneo).

## Cost of not building it
Un desempate que no se parece a ningún otro momento de la partida, y hoyos viejos que siguen saliendo en torneo.

## The cheapest alternative
Dejar el desempate en la diana fija y retirar los hoyos sin ruleta. Se descarta: la persona pide que el desempate sea un
sorteo visible, como el de La Ruleta, y que el mapa elegido sea uno de los del juego.

## Goals
- El desempate juega un hoyo en un mapa sorteado entre los hoyos en juego, el mismo para todos los jugadores de la partida.
- Una ruleta visual de mapas hasta el elegido, con tics que frenan, golpe final y sonido.
- Un telón a pantalla completa con la foto del mapa elegido, que se abre cuando la partida está lista y se quita si se sale.
- Siete hoyos dejan de sortearse (Turbo, El Portal, Molinos, Looping Neón, Doble Looping, Tubos Neón, La Selva Esmeralda)
  y la diana deja de existir como hoyo.

## Non-goals / out of scope
- `La Ruta de las Cascadas`: main la retiró (2033d99) y este cambio sigue a main; no se recupera aquí.
- Cambiar la física, el aspecto o el tema de los hoyos que siguen en juego.
- Borrar los archivos de `public/skins/` y `public/splash/`: los carga el juego o los usan scripts.
- Borrar `audit/` y las carpetas de `02-DOCS/raw/` y `02-DOCS/attachments/`: son borrados pedidos por la persona y van en
  el mismo commit, pero no forman parte de la funcionalidad.
- Una pantalla de Mapas que muestre los hoyos retirados.
- `La Ruleta` (`src/game/roulette/rouletteCourse.js`): es un mapa aparte, fuera de `COURSES`, y se queda tal cual.
- Reordenar los índices de los hoyos: los retirados dejan su posición vacía.

## Users & context
Las personas que juegan una partida de mesa y empatan en el puesto que decide el premio. El equipo, que mantiene el sorteo.

## What the user can do
- Empatar en una partida de mesa y jugar el desempate en un mapa que no sabe de antemano.
- Ver la ruleta de mapas girar y parar en el elegido, y ver el mapa entrar a pantalla completa antes de jugarlo.
- Jugar el desempate en modo local, sin servidor.

## What result they get
- Todos los jugadores de la misma partida juegan el mismo mapa de desempate.
- Los hoyos retirados no salen en torneo ni en el sorteo de las mesas.
- El resultado del desempate se guarda en la columna `tiebreak` de siempre.

## What it must respect
- El mapa de desempate sale del id de la partida (`tiebreakCourseId`): el móvil de cada jugador y el servidor eligen el
  mismo sin hablar entre ellos.
- Los hoyos conservan su posición en `COURSE_SLOTS`; un retirado deja `null` y no se reutiliza. `course_count` no cambia y el
  historial de partidas sigue igual.
- Las partidas ya jugadas no cambian de resultado: la migración solo cambia qué hoyos se sortean a partir de ahora.
- La física que corre en `submit-hole` es la misma que la del cliente (`SIM_VERSION` regenerado con `sync:functions`).
- El telón cuelga de `<body>`: el cambio de pantalla vacía `#app` y no debe llevarse el telón.

## How it proves it
- `node --test tests/*.test.js`: 2601 pruebas en verde en la rama.
- `tests/tiebreak.test.js`: el desempate, el bot que juega el hoyo, y el mapa elegido por el id de la partida.
- `tests/tiebreak-roulette.test.js`: los tics, el golpe, el telón (abre, se quita al salir, tope de espera) y los sonidos.
- `tests/maps-only.test.js`, `tests/freeplay.test.js`, `tests/estacion-orbital.test.js`: el catálogo en juego (17 hoyos) y el
  catálogo completo (24 huecos) con sus índices.
- `tests/sim-sync.test.js`: las copias de la física en `submit-hole` y el sello de versión están al día.
- `vite build` sin errores.
- Revisión humana: jugar un desempate en el navegador (ruleta, telón, mapa) antes de subir a `main`.

## Behaviour
- Main path: al empatar, la ruleta gira sobre los mapas en juego, para en el elegido, el telón llena la pantalla con su foto
  y se abre cuando el motor avisa `ready`. Se juega el hoyo y el resultado va a `tiebreak`.
- Edge cases: si la persona sale mientras gira, la ruleta y el telón se quitan sin dejar nada tapando. Si el motor tarda, el
  telón se abre a los 8 s. Con movimiento reducido no hay giro ni tics, pero sí el golpe final.
- Error paths: si el motor no llega a avisar y nadie abre el telón, se quita solo a los 8 s. Si el audio está silenciado o la
  partida es la del final, no suena nada de la ruleta.

## Acceptance criteria
- Given dos jugadores empatados en una partida, When se sortea el desempate, Then ambos reciben el mismo id de mapa.
- Given el catálogo en juego, Then `COURSES.length` es 17 y `MATCH_COURSE_COUNT` es 23 (Islas en las Nubes es el último de mesa; La Galaxia Arcoíris solo sale en Mapas).
- Given los índices retirados `[1, 3, 4, 6, 7, 8, 18]`, Then `COURSE_SLOTS` tiene `null` ahí y la migración los excluye.
- Given la ruleta, When se para, Then el mapa mostrado es el de `tiebreakCourseId`.
- Given el telón, When la partida no llega a estar lista o se sale, Then se quita sin quedarse puesto.
- Given `submit-hole/game/version.js`, Then coincide con `src/game/simVersion.js`.

## Points to clarify
- **decidido (2026-12-22)** — Los siete hoyos retirados dejan de salir en todos los sorteos: partidas de mesa, torneo y
  desempate. No solo en la ruleta.
- **decidido (2026-12-22)** — `public/skins/` y `public/splash/` se quedan: no se borran.
- **por decidir** — `scripts/make-banderin.mjs` y `scripts/make-fireball.mjs` escriben sus bocetos de previsualización en
  `02-DOCS/attachments/ui-pantallas`, que este commit borra. ¿Se cambia el script para que escriba en otro sitio, o se
  restaura la carpeta?

## Notas de la revisión (2026-12-22)
- El desempate en partidas de mesa en vivo usa el mapa del servidor; en la ruta local (sin dinero) sigue el cálculo local por id, y la spec lo acepta.
- Filas anteriores guardaban la distancia en metros: se muestran como metros (`legacy`, valor menor de 1000). Los torneos que estaban en curso al desplegar mezclan formatos en el ranking; no se corrige aquí.
- El desempate respeta el tiempo límite del cliente (`end`), igual que los hoyos normales; antes no tenía límite en el servidor.
- Antibots: el desempate se registra como course -1, no como un mapa del contrato.

## Preguntas abiertas (2026-12-22)
- **decidido (2026-12-22)** — El mapa del desempate lo sortea el servidor (`tiebreak_draws`, migración 20261223120000) y se revela con `tiebreak_course` cuando nadie *conectado* sigue jugando sus hoyos normales. Un jugador sin señal (`last_seen` más viejo de 90 s) no bloquea, y tampoco espera a su plazo. El cliente manda latido cada 4 s durante la partida en vivo (1,5 s en modo rápido), así que 90 s solo se pierden con una pestaña congelada o en segundo plano; el riesgo de un hoyo largo sin señal queda aceptado. Quien llega tarde solo recibe el mapa cuando ha terminado sus hoyos normales.
- **por decidir** — ¿Confirmar que la migración anula los torneos abiertos con hoyos retirados y devuelve la entrada? Está
  escrito así en el código y lo aprobó la persona, pero no figuraba en la spec original.
- **comprobar** — `public._cfg` no está en el repositorio: las migraciones asumen que devuelve jsonb.
- **pendiente de aplicar** — Las migraciones 20261221120000 y 20261223120000 y el redespliegue de `submit-hole` no se hacen con el push: hay que aplicarlos en la base y en la función.

## Estado (2026-12-22)
Código y tests en `la-chaqueta-bionica-ruleta`. Sin subir a `origin/main`: falta la aprobación de esta spec y la revisión
en el navegador.
