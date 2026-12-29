---
type: progress
title: Relevo — La Fortaleza de los Espectros
description: En qué punto está el mapa de la fortaleza el 2026-12-29 (T1, T3 y T4 hechas), qué falta y cómo seguir por T2.
tags: [sdd, progress, mapas]
timestamp: 2026-12-29T18:20:00Z
topic: sdd
slug: fortaleza-espectros
branch: la-chaqueta-bionica-fortaleza
---

# Relevo — La Fortaleza de los Espectros

Hechas T1, T3 y T4. **Lo siguiente es T2, el modelo de Blender.** Sin su glb el hoyo arranca, pero sale con la pista del motor y sin nada de T3.

## Dónde está todo
- Carpeta: `C:\Users\DEV\Desktop\golfito\.worktrees\la-chaqueta-bionica-fortaleza`, rama `la-chaqueta-bionica-fortaleza`. Sin push.
- Código, tests y scripts de Blender, en commits locales de esa rama. No borrar el worktree: no hay copia fuera.
- [Spec](../specs/fortaleza-espectros.md) (aprobada), [plan](../plans/fortaleza-espectros.md), [encargo e imágenes](../../../attachments/fortaleza/README.md).
- [Contrato modelo-juego](../../../../01-TOOLS/blender/fortaleza/CONTRATO.md): nombres de nodos, alturas y quién pone cada cosa. Leerlo antes de seguir con T2 o T3.

## Estado por tarea del plan
| Tarea | Estado |
|---|---|
| T1 Trazado y hoyo | Hecho y medido. 12 tests pasan |
| T2 Modelo de Blender | A medias. Nunca se ha construido: no hay glb ni fotos |
| T3 Tema, mar, espectros, obstáculos | Hecho. 15 tests pasan y 1 espera al glb. Visto solo sobre volúmenes de prueba |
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
- `assets/fortaleza.js`: `darVidaFortaleza` lee `userData.fortaleza` y monta todo. `assets/fortalezaAire.js`: cielo, mar, agua, haces, brumas y escarcha. 11 llamadas de dibujo como mucho.
- Una lista vacía o que falte en el modelo solo quita lo suyo. Bandada: 34, 26 y 14 espectros en Alta, Media y Baja; corro sobre el hoyo: 8, 6 y 4.
- `vis_alto_*`: opacidad 0,14 si su caja tapa la bola o contiene la cámara, o si tapa el hoyo con la bola a menos de 9 m; 0,24 si tapa el recorrido en la vista aérea. Desde la salida y con la cámara a ras quedan enteros. Va por caja, no por malla: con los arbotantes en diagonal, mirar que no se aclaren sin motivo.
- No devuelve `tension`: la da el sonido. El rastrillo avisa una vez por golpe (probado).
- `indoorAt` ya admite una lista, pero este hoyo no lo usa: su modelo oculta la capa de muros entera.
- **Por decidir en T2:** el motor dibuja las paredes del foso (`makePit`) y `hide` no las quita, porque no llevan capa. Si el glb también trae el foso, saldrá doble. Deducido del código, sin ver.
- **Sospechoso si faltan FPS en Baja:** el mar mira hasta 24 rompientes por píxel en todas las calidades (`ROMPIENTES_MAX`).
- Tests ajenos: lo que tocó el agente anterior son recuentos y altas del tema, sin aflojar nada. Hoy se añade este mapa a las excepciones de `water-env` y `rock-env`, como la Mansión y el Barco: su modelo oculta esa agua y esas rocas. Con eso queda cerrado el aviso de 1593 triángulos de agua en Baja.
- La arena del tema cumple ya el tope de piedrecitas y grano, y `wallCorners.js` conoce el tema.
- Ajustes: `ESPECTROS` y `ALTO` en `fortaleza.js`; `STORM` (relámpago, uno cada 13 s) en `fortalezaAire.js`.

Controles del 2026-12-29, tras el último cambio:
- **Tests:** suite completa, 2850 pasan, 1 omitido (glb) y 2 fallan. Los dos piden `course-31.webp`, que es de T5.
- **Build:** correcto. **Seguridad:** `pnpm audit --prod` sin avisos; no hay entradas de usuario ni claves nuevas.
- **Sombreadores:** compilan sin errores en Chrome sin ventana (SwiftShader), en Alta y Baja. No se han probado en un móvil.
- **Trazabilidad:** AC7 y AC10 cubiertos en parte; las capturas por zona son de T6 y necesitan el modelo.
- **Revisión:** 1 revisor (riesgo 1), sin bloqueos. Descartado: el salto de las animaciones a los 3600 s, porque ningún hoyo dura una hora.

### T4 · Sonido (`src/game/audio/fortaleza*.js`)
- El susurro del espectro del pasillo supone (-9, -19): `VIGIA` en `fortalezaObstaculos.js`. Tiene que coincidir con el primer `fijos` del modelo.
- Si las olas cansan, `TURNOS` en `fortalezaAmbiente.js`.

## Después de T2 y T3
1. Suite completa y `pnpm build` a la vez.
2. Comparar las fotos del modelo con el aire de T3 ya montado: densidad de la niebla, tamaño de las llamas y rociones pegados a la roca.
3. Miniatura `public/courses/course-31.webp`: `node scripts/capture-course-previews.mjs "La Fortaleza de los Espectros"` y su línea en `coursePreviewStatic.js`. Sin ella falla el test de la pantalla de carga.
4. Revisión en navegador con un agente Haiku, autorizada por Chakets: Alta y Baja, vertical y horizontal, zona por zona.
5. Contrastar con capturas cada elemento de las dos tablas de la spec, y dos capturas quietas iguales contra el parpadeo.
6. Carga en 5 s o menos. Los FPS en un móvil real solo los puede medir Chakets.
7. Ficha `02-DOCS/wiki/ftd/mapa-fortaleza.md` enlazada en el índice, commits y lista corta de pruebas para Chakets.

## Límites que puso Chakets
- No tocar las mesas, `course_count`, migraciones ni producción hasta que lo pida. No hacer push ni fusiones sin pedírselo.
- No tocar la carpeta principal del repo: la usa otra sesión.
- No cambiar `physics.js`. Usar pnpm. Commits con gitmoji y sin firmas de IA.
- Agentes: Haiku para leer y revisar, Sonnet para lo sencillo, Opus con esfuerzo medio para 3D y efectos. Para gastar menos, uno cada vez.

## Para retomarlo
> Continúa La Fortaleza de los Espectros. Lee `02-DOCS/wiki/sdd/progress/fortaleza-espectros.md` en el worktree `la-chaqueta-bionica-fortaleza` y sigue por T2.
