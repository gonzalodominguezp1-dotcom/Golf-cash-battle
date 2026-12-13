---
author: Chakets (compañero, rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-estadio
status: done
---

# El Gran Estadio (hoyo 21, índice 20)

## Intención

Mapa dentro de un estadio de fútbol clásico de cuatro gradas, inspirado en el Bernabéu antiguo (referencias del
usuario, 2026-12-08). Se juega sobre el césped del terreno de juego, con sus rayas y líneas. Grande y complejo:
media de 15 a 20 golpes; perfecto en 7-8 con tiros casi siempre al 100 %.

## Alcance

- Física con piezas que ya existen (`courses.js`). No se toca `physics.js`.
- Tema nuevo `stadium` (noche de partido): `themes.js`, `themeDecor.js`. Niebla lejana nueva (`fogNear`/`fogFar`).
- Muros: los de neón del juego con paleta propia (`wallNeon`, sin el entorno neón).
- Modelo de Blender en `01-TOOLS/blender/estadio/` → `public/models/estadio-blender.glb`. Solo césped y estructuras;
  todo lo demás, assets del juego (petición del usuario).
- Sin escudo ni nombre del club: letras GOLF CASH BATTLE y un emblema propio (marca registrada; juego de pago).
- Mesas: decidido y hecho (ver «Mesas» al final): sale en el sorteo de las partidas locales y online.

## Trazado

Tres calles en serpentina (vallas en x ±6): se sube por la banda izquierda, se baja por el centro y se sube por la
derecha hasta el túnel que entra al círculo central (hoyo en el punto central). Atajos: gol en la portería norte
(portal, con portero móvil) → sale en la sur; rampa sobre la ría de la banda derecha (`maxV` 8: solo a tope).
Obstáculos: 4 aspersores (aspas), 4 calvas (arena), 4 balones (setas), 3 bloques, barrera con gancho ante el túnel.
Par 15, máximo 30 (la cifra de par cambió después: par 10, ver «Quinta vuelta»).

## Checklist

- [x] Trazado en `courses.js` — prueba: `route-planner` mínimo 7 (5 de 7 golpes al 100 %); 9 sin el gol; 7 sin rampa.
- [x] Media 15-20 — prueba: bots 17,8 / 15,3 / 15,4 / 17,1 / 14,8 (habilidad .3/.5/.7/.85/.9), 11-12 de 12 acaban.
- [x] Tema `stadium` y ficha de decorado — prueba: tests de temas en verde.
- [x] La ría se ve — prueba: rayo vertical en (11, 13,6) da agua; sin el embudo del hoyo (el césped con relieve no recorta el agua).
- [x] Modelo glb ≤ 3 MB — prueba: 2 877 064 bytes, ~49k triángulos; red de porterías en MASK.
- [x] El glb en el motor real — prueba: captura sin ventana con el modelo cargado (`02-DOCS/raw/estadio/estadio_motor_vista_general.webp`): caras, texturas y capas ocultas bien.
- [x] Vista previa `public/courses/course-21.webp` con `pnpm previews:capture`.
- [x] Espejo del servidor sincronizado (`pnpm sync:functions`).
- [x] `pnpm test` en verde — prueba: 2339/2339 (2026-12-08).
- [x] Renders de Blender en `02-DOCS/raw/estadio/`.
- [ ] Prueba en el juego — la hace el usuario.
- [ ] Activar online — pide permiso aparte.

## Segunda vuelta (2026-12-09): más pequeño, vista general, letras, público y sonido

Petición del usuario tras probarlo: las gradas se veían raras en juego, la vista general no encuadraba el estadio,
campo y estadio más pequeños, mejores letras, ambiente (gente saltando, sonido de estadio) sin castigar el rendimiento.
Trabajo repartido: capturas en vivo revisadas por agentes Haiku, revisión mía, cambios de código por agentes Sonnet.

- [x] Capturas del juego real sin cuenta: `scripts/estadio-lab.html` + `scripts/hole-shots.mjs "<hoyo>" <carpeta>`
      (Vite + Chrome sin ventana): intro, vista general, salida y la cámara de juego en cada punto de paso.
- [x] Campo a escala 0,4 (26,8 x 41,6 m entre líneas; contorno 28,6 x 45,6): trazado reescalado 0,77 con zigzag
      en la banda izquierda, gancho largo en la barrera y cajón ante la portería sur. Par 18, máximo 30 (par cambiado a 10 en la quinta vuelta).
      Prueba: `route-planner` mínimo 7 (casi todo al 94-100 %), 8 sin el gol; rivales 18,5-20,3, 10-12 de 12 acaban.
- [x] Vista general: `course.view` (nuevo, solo cámara) encuadra el estadio entero y algo de ciudad
      (`GolfGame.#viewBounds`). Prueba: captura `overview.png`.
- [x] Estadio compacto: dos anfiteatros (14 + 16 filas), fachada de 16 m, torres y marcadores a escala.
- [x] Gradas legibles desde la bola: contrahuellas con butaca azul (respaldos), tesela más suave, algo de brillo; sin
      vomitorios (salían como manchas negras flotantes).
- [x] Letras de grada con fuente real rasterizada (`letters.mjs` → `letters.json`, Arial Black, celdas de 0,45 m).
- [x] Público: 850 aficionados (cuerpo + cabeza, 10 triángulos) en 20 nodos `anim_crowd_NN`; el motor los hace saltar
      por turnos (`crowdHop`, ola que recorre el estadio); quietos en calidad baja o con movimiento reducido.
- [x] `pnpm test` en verde (2373/2373, 2026-12-09).
- [x] Sonido: ambiente `stadium` (murmullo de grada con vaivenes y cánticos lejanos) y rugido al embocar (`crowdCheer`).

## Tercera vuelta y cierre (2026-12-09)

- Vista general sin parpadeo: plano cercano de la cámara según la distancia (`cameraNear`, gestureRules.js) y capas del suelo de la ciudad separadas 2-3 cm.
- Dos aceleradores y un salto nuevo en la banda izquierda (`ESTADIO_SALTO`); perfecto sigue en 7.
- Tema `stadium` con assets propios (vallas LED, postes, balones, peto del portero, aspersores, punto de cal, rampa, aceleradores, calvas, confeti, portal, césped): commit d2843b3.
- Hinchada instanciada: hombres y mujeres con brazos y piernas, 4 ropas, ola en el shader (`assets/hinchada.js`, `estadio-crowd.json`); 200/420/1000 personas por calidad.
- Logo del juego (de `public/icon-maskable.svg`) en los dos marcadores y en la fachada este.
- Ría con el agua del juego: el asfalto de la ciudad deja hueco bajo el campo.
- Online: spec [gran-estadio-mesas](../sdd/specs/gran-estadio-mesas.md) aprobada, panel de 3 revisores PASS, `submit-hole` desplegada y migración `20261209200000_gran_estadio_online.sql` aplicada en producción (verificado con `supabase migration list`).

Pendiente conocido: la fachada con el logo queda de canto en la vista general por defecto; el revisor de la hinchada pide más diferencia hombre/mujer y brazos menos rígidos.

## Cuarta vuelta (2026-12-09): futbolistas del Madrid, barras de futbolín y más aceleradores

Petición del usuario sobre el mapa:

- **Cajas móviles = filas de jugadores** con la equipación blanca del Madrid y el escudo del juego (negro y oro del logo,
  no el del club) en el pecho y la espalda. Familia `stadium` de `obstaculos.js` (`footballRow`, `footballer`): 3 o 4 de
  0,33 m en hombro con hombro, sin brazos, como los muñecos de un futbolín. Medias y botas llenan la planta de choque.
  Heatbox nueva: portero 1 x 0,3 (3 jugadores, recorrido ±1 → cubre de palo a palo), centro 1,4 x 0,3 (4 jugadores,
  recorrido 1,6, mismo barrido que antes) y la orilla de la ría 0,3 x 1 (columna de tres que sube y baja por la orilla).
  Altura de la figura 0,5 m (`MOVER_TOP` 0,52).
- **Aspas = barras de futbolín**: el eje (cabezal) queda como estaba; a cada lado, barra a franjas azul y blanco con
  empuñaduras negras y un jugador de pie encima. Heatbox nueva: la barra mide 0,24 de ancho (`half: 0,12` en cada
  aspa; antes 0,3 por el grueso de las paredes). Es un campo opcional de `spinners[i]`: sin él, se usa `WALL_HALF`
  (`physics.js`, `collideSegment`), así que el resto de hoyos no cambian.
- **Porterías**: se quitan los muros de palos y red de fondo de las dos (`goalWalls`); queda el área de la portería sur.
- **Aceleradores**: de 2 a 6, todos a favor del recorrido. Se quita el de (-0,6, -3,2), que estaba a 3 m del hoyo y
  empujaba la bola contra el círculo central.
- Efecto en el equilibrio: `route-planner` baja de 7 a 6 golpes como mínimo (los aceleradores nuevos alargan los tiros
  de las calles izquierda y centro). Par 18 sin tocar; si se quiere volver a 7, bajar `speed` de los nuevos.
- Tests: `obstaculos-borde.test.js` prueba las nuevas medidas (barra con `half` propio y filas de 0,3 de fondo solo para
  la familia `stadium`).
- **Servidor**: `physics.js` y `courses.js` cambian, así que `submit-hole` hay que **desplegarla de nuevo** (el espejo ya
  está sincronizado con `pnpm sync:functions`). Hasta entonces, los hoyos 21 online no validarían con la física nueva.

## Quinta vuelta (2026-12-10): nuevo trazado, del gol al gol

Petición del usuario: el hoyo pasa a estar en una portería (con heatbox), la salida en la otra, media de 10 golpes y
perfecto en 4-5, y todo el terreno (aceleradores, obstáculos, agua) recolocado.

- **Hoyo y salida**: salida en la portería sur (0, 21,2) y hoyo dentro de la portería norte (0, -21,3), detrás del portero
  (fila de 3 jugadores, ±1). Las dos porterías vuelven a llevar palos y red de fondo (`goalWalls`: la heatbox). Sin portal
  (ya no hay atajo por gol) y sin círculo central ni ría de la banda.
- **Trazado**: dos vallas a lo ancho (abertura a la izquierda en z = 9, a la derecha en z = -3): zigzag. Una barra de
  futbolín en cada abertura y otra en el pasillo ante la portería. Dos estanques ante la portería dejan un pasillo central
  de 4,8 m. Atajo: una rampa (`ESTADIO_SALTO`) salta la primera valla.
- **Obstáculos**: 4 balones, 4 calvas, 3 barras de futbolín, 4 filas de jugadores (portero, dos de cuatro y una columna de
  tres), 4 aceleradores siguiendo el zigzag y 2 estanques.
- **Par 10**, máximo 30 (la migración ya aplicada fija 30; no se toca).
- Pruebas: `route-planner` mínimo 4 golpes (con y sin la rampa); rivales de habilidad .3/.5/.7/.85/.9 con media 8,6-10,3
  (el test de `courses.test.js` pide media <= par + 2,5 y 9 de 12 que acaban). Tests ajustados: aceleradores 14, rampas 14.
- Vista previa regenerada (`course-21.webp`). `physics.js`/`courses.js` cambian: **`submit-hole` hay que redesplegarla**
  (espejo ya sincronizado con `pnpm sync:functions`).

Ajuste (2026-12-10): la heatbox de las porterías pasa a ser invisible. Los palos y la red de fondo salen de `walls` y van en
el campo nuevo `hitWalls` de `courses.js` (`goalWalls`); `segmentsOf` (`physics.js`) los incluye al chocar, pero
`wallSegmentsOf` no, así que no se dibujan las vallas LED y solo se ve el marco y la red del modelo. Los demás hoyos no
tienen `hitWalls` y no cambian.

Último cambio (2026-12-10): el hoyo pasa al **punto de penalti** de la portería norte, `cup: [0, -16.4]` (el punto que pinta
el modelo, 11 · 0,396 m de la línea de gol). Las porterías siguen con su heatbox invisible. Con el hoyo ahí el campo salía
demasiado fácil (mínimo 3, rivales 6-7), así que se rebalanceó: tercera valla (abertura a la izquierda, z = -10) con su barra
de futbolín, el portero detrás del hoyo (z = -18,2: lo que pasa de largo rebota), estanques a ±2,4 del centro, quitados el
cuarto jugador del centro y un acelerador. Pruebas: `route-planner` mínimo 5 (con y sin rampa); rivales .3/.5/.7/.85/.9
con media 9,3-11,2; `pnpm test` 2426/2426. Hay que redesplegar `submit-hole`.

Arreglo (2026-12-10): no se veían el agua ni el hueco del hoyo. Causa: el glb estaba generado con el trazado antiguo y el
césped `nocast_floor` llevaba los huecos de la ría de la banda y de la copa del centro, así que tapaba los estanques y el
hoyo nuevos. Se regeneró (`export_layout.mjs` + `build_estadio.py` con el módulo `bpy`): el glb pesa 2 473 136 bytes (≤ 3 MB).
Comprobado con capturas del motor: se ven los dos estanques y el hoyo con su borde. Regla: tras tocar `cup` o `lava` en
`courses.js`, regenerar el glb.

## Mesas (decidido 2026-12-10)

Se decidió que El Gran Estadio entre en las partidas de mesa, locales y online (no solo en Mapas). Lo que lo hace:

- Migración `20261209200000_gran_estadio_online.sql`: `course_count` 20 → 21 y `course_max_strokes` añade `"20": 30`.
- Juego: `MATCH_COURSE_COUNT` = 21 (`src/game/courses.js`); `tests/maps-only.test.js` lo comprueba.
- Máximo de golpes: 30. Es el que usa el juego, la base de datos (`_course_max`) y la réplica del servidor.

### Fallo que se arregló: el servidor cortaba en 20 golpes

`supabase/functions/submit-hole/index.ts` rechazaba cualquier petición con más de 20 golpes (`shots.length > 20`), aunque el
hoyo admite 30. Un jugador que llegara al golpe 21 en el Estadio recibía «El servidor no ha podido validar los golpes de
este hoyo» (o, si el error era `bad_request`, el aviso de conexión con reintento, que no servía de nada).

Arreglo:
- Tope de petición `MAX_SHOTS_PER_HOLE = 40` en `src/game/replay.js` (solo protege el tamaño). El máximo real de cada hoyo
  lo comprueba `replayHole` con `course.maxStrokes`.
- `index.ts` usa ese tope también para el antibots (`aim`).
- `bad_request` se muestra como hoyo no validado, no como corte de red (`src/main.js`).
- Test: `tests/sim-sync.test.js` (el tope no queda por debajo de ningún hoyo; el Estadio acepta más de 20 golpes).

### Fallo recurrente: la función desplegada no está al día

Cada cambio en `courses.js`, `physics.js` o `replay.js` exige sincronizar y **redesplegar** `submit-hole`. Si no se
redespliega, el servidor repite el hoyo con la geometría de antes y el embocado o los golpes no cuadran. Por eso pasó
varias veces con los mapas nuevos.

Arreglo para que se note:
- `pnpm run sync:functions` genera un sello `SIM_VERSION` (hash de los archivos compartidos) en
  `src/game/simVersion.js` y en `supabase/functions/submit-hole/game/version.js`.
- Cada respuesta de `submit-hole` trae `sim_version`. Si no coincide con el del juego, el cliente avisa en consola.
- `tests/sim-sync.test.js` falla si las copias o el sello no están al día antes de subir.
- Antes de dar un mapa por bueno en mesas: que `sim_version` de una partida real sea el de `src/game/simVersion.js`.

### Pendiente

- Desplegar `submit-hole` en Supabase con este cambio (tope de golpes y sello). Hasta entonces, el servidor sigue con el
  tope de 20 golpes. Es una acción en producción: se pide permiso aparte.
