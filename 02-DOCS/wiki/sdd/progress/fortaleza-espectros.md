---
type: progress
title: Relevo — La Fortaleza de los Espectros
description: En qué punto quedó el mapa de la fortaleza el 2026-12-29, qué falta y cómo seguir.
tags: [sdd, progress, mapas]
timestamp: 2026-12-29T16:00:00Z
topic: sdd
slug: fortaleza-espectros
branch: la-chaqueta-bionica-fortaleza
---

# Relevo — La Fortaleza de los Espectros

Pausado el 2026-12-29 a petición de Chakets, para ahorrar tokens. Se pararon a medias los agentes del modelo 3D y de los efectos visuales; el del sonido había terminado.

**Ahora mismo el juego no arranca en esta carpeta:** `src/game/render/course.js` importa `assets/fortaleza.js`, que no existe. Es lo primero que hay que crear.

## Dónde está todo
- Carpeta: `C:\Users\DEV\Desktop\golfito\.worktrees\la-chaqueta-bionica-fortaleza`, rama `la-chaqueta-bionica-fortaleza`. Sin push.
- **El código, los tests y los scripts de Blender están sin commit**, solo en esa carpeta. No borrar el worktree ni descartar cambios.
- [Spec](../specs/fortaleza-espectros.md) (aprobada), [plan](../plans/fortaleza-espectros.md), [encargo e imágenes](../../../attachments/fortaleza/README.md).
- [Contrato modelo-juego](../../../../01-TOOLS/blender/fortaleza/CONTRATO.md): nombres de nodos, alturas y quién pone cada cosa. Leerlo antes de seguir con T2 o T3.

## Estado por tarea del plan
| Tarea | Estado |
|---|---|
| T1 Trazado y hoyo | Hecho y medido. 12 tests pasan |
| T2 Modelo de Blender | A medias. Nunca se ha construido: no hay glb ni fotos |
| T3 Tema, mar, espectros, obstáculos | A medias. Falta el módulo principal |
| T4 Sonido | Hecho. 17 tests pasan. Nadie lo ha oído |
| T5 Integración, T6 Revisión, T7 Ficha | Sin empezar |

### T1 · Trazado
- Fuente única: `01-TOOLS/blender/fortaleza/trazado.py`. Tras cambiarlo: `python 01-TOOLS/blender/fortaleza/trazado.py --courses` y `pnpm run sync:functions`.
- Índice 30, `mapsOnly`, par 15, máximo 26.
- Medido con 200 partidas por ruta (rejilla 1,2, ruido 1, aún con par 14): galería 15,7 de media y 5 % sin terminar; mazmorra 15,3 y 2,5 %. Chakets acepta en torno al 6 %.

### T2 · Modelo de Blender (`01-TOOLS/blender/fortaleza/`)
Escrito, pero sin ejecutar entero ni revisar: `build_fortaleza.py`, `monta.py` (oclusión, exportación y fotos), `comun.py`, `piezas.py`, `texturas.py`, `isla.py` (roca y peñascos), `exterior.py` (murallas, portón, calzada, torre alta, arbotantes) y `vistas.json` (cámaras de las fotos).

Falta. `build_fortaleza.py` ya importa los cuatro módulos:
- `interior.py`, con `construye()`: galería con 8 celdas por lado, mazmorra, gran sala y hueco de la torre con el foso.
- `patio.py`, con `construye()`: arcos enrejados, rejillas, cadenas, torno, cestos.
- `suelos.py`, con `construye()`: capas `nocast_floor_*` a la altura exacta de `groundHeight`, con ribete claro en los bordes.
- `comprueba.py`, con `todo(tmp)`: que cada muro del trazado tenga pieza y que nada visible invada la pista.
- Decidir en qué módulo van la terraza de la cima y el puente roto, y comprobar si `exterior.py` ya cubre algo.
- `README.md` con los comandos y `public/models/fortaleza-blender.glb`.

Reglas: 250.000 triángulos y 5 MB como mucho, sin Draco, texturas WebP, menos de 60 nodos sin contar muros. Suelos más claros que los muros. Nada de cerraduras en las celdas, ni playas, ni vegetación salvo musgo. Comparar las fotos con las imágenes 01-05 y corregir varias rondas.

    python 01-TOOLS/blender/fortaleza/build_fortaleza.py --fotos <carpeta fuera del repo>
    python 01-TOOLS/blender/fortaleza/build_fortaleza.py --solo isla,exterior --sin-ao --fotos <carpeta>

La segunda orden sirve para ver ya lo escrito, sin los módulos que faltan. Está sin probar.

### T3 · Efectos visuales (`src/game/render/`)
Escrito; la sintaxis de los módulos nuevos es correcta, pero no se ha visto en pantalla ni tiene tests propios:
- Tema `fortaleza` en `themes.js` y `themeDecor.js`, y enganches en `course.js`.
- Familia de obstáculos `prison` en `assets/obstaculos.js`: reja, péndulo, espectro, bola con cadena y basa de pilar.
- `assets/rastrillo.js`, `assets/portalJaula.js`, `assets/kitHierro.js`, `assets/espectro.js` (`makeWraiths`, todos en una llamada).
- Capas ocultas en la miniatura, en `courseModelRules.js`.

Falta:
- **`assets/fortaleza.js`**, con `darVidaFortaleza(root, course, theme, { level, still })`. Lee `userData.fortaleza` y devuelve null si no está. Modelo: `darVidaBarco` en `assets/kraken.js`. Tiene que poner:
  - mar gris violento a y -13, espuma y rociones; agua de la mazmorra; niebla en la base y en lo alto;
  - haces de luz en las rendijas, llamas pálidas y goteras;
  - 24 espectros o más alrededor de las almenas, un corro junto al hoyo y los fijos que levitan con escarcha y vaho;
  - varas de los péndulos y fundido de `vis_alto_*` cuando tapan la bola o el hoyo;
  - nunca más de 3 destellos por segundo, menos efectos en Baja, y `dispose` completo.
- `indoorAt` con lista de rectángulos, o comprobar que ya no hace falta. La Mansión debe seguir igual.
- `tests/fortaleza-tema.test.js`: tema completo, rastrillo cerrado solo cuando cierra `windmillBlocks`, obstáculos del tamaño de la física, número de espectros por calidad, `dispose`.
- Revisar los tests ajenos que tocó el agente: huecos, molinos-loopings, motas, obstaculos-borde, rampas, theme-decor y walls-course.

### T4 · Sonido (`src/game/audio/fortaleza*.js`)
- Confirmar que `rastrillo.js` llama a `onHit({ x, z })` una vez por golpe: sin eso el rastrillo es mudo.
- El susurro del espectro del pasillo supone (-9, -19): `VIGIA` en `fortalezaObstaculos.js`. Tiene que coincidir con el primer `fijos` del modelo.
- Si las olas cansan, `TURNOS` en `fortalezaAmbiente.js`.

## Después de T2 y T3
1. Suite completa por partes en paralelo, y `pnpm build`. La última suite completa que lanzó el agente de sonido dio 28 fallos, antes de los últimos cambios. Repetirla antes de sacar conclusiones.
2. Fallo conocido, sin investigar: triángulos de agua en calidad Baja, 1593 con tope de 1500.
3. Miniatura `public/courses/course-31.webp`: `node scripts/capture-course-previews.mjs "La Fortaleza de los Espectros"` y su línea en `coursePreviewStatic.js`. Sin ella falla el test de la pantalla de carga.
4. Revisión en navegador con un agente Haiku, autorizada por Chakets: Alta y Baja, vertical y horizontal, zona por zona.
5. Contrastar con capturas cada elemento de las dos tablas de la spec, y dos capturas quietas iguales contra el parpadeo.
6. Carga en 5 s o menos. Los FPS en un móvil real solo los puede medir Chakets.
7. Ficha `02-DOCS/wiki/ftd/mapa-fortaleza.md` enlazada en el índice, commits y lista corta de pruebas para Chakets.

## Límites que puso Chakets
- No tocar las mesas, `course_count`, migraciones ni producción hasta que lo pida. No hacer push ni fusiones sin pedírselo.
- No tocar la carpeta principal del repo: la usa otra sesión.
- No cambiar `physics.js`. Usar pnpm. Commits con gitmoji y sin firmas de IA.
- Agentes: Haiku para leer y revisar, Sonnet para lo sencillo, Opus con esfuerzo medio para 3D y efectos. Para gastar menos, uno cada vez: primero T3 (desbloquea el arranque), luego T2.

## Para retomarlo
> Continúa La Fortaleza de los Espectros. Lee `02-DOCS/wiki/sdd/progress/fortaleza-espectros.md` en el worktree `la-chaqueta-bionica-fortaleza` y sigue por T3.
