---
type: progress
title: Relevo — La Fortaleza de los Espectros
description: En qué punto está el mapa de la fortaleza el 2026-12-29 (T1 a T5 hechas): lo juega Chakets; T6 si ve fallos y T7 cuando lo apruebe.
tags: [sdd, progress, mapas]
timestamp: 2026-12-29T19:00:00Z
topic: sdd
slug: fortaleza-espectros
branch: la-chaqueta-bionica-fortaleza
---

# Relevo — La Fortaleza de los Espectros

Hechas T1 a T5: el mapa está completo y se puede jugar. Chakets lo prueba.
- **T6** (revisión y arreglos) solo si Chakets lo pide tras jugarlo.
- **T7** (ficha y decisiones) cuando Chakets lo apruebe.

## Dónde está todo
- Carpeta: `C:\Users\DEV\Desktop\golfito\.worktrees\la-chaqueta-bionica-fortaleza`, rama `la-chaqueta-bionica-fortaleza`. Sin push.
- Código, tests y scripts de Blender, en commits locales de esa rama. No borrar el worktree: no hay copia fuera.
- [Spec](../specs/fortaleza-espectros.md) (aprobada), [plan](../plans/fortaleza-espectros.md), [encargo e imágenes](../../../attachments/fortaleza/README.md).
- [Contrato modelo-juego](../../../../01-TOOLS/blender/fortaleza/CONTRATO.md): nombres de nodos, alturas y quién pone cada cosa. Leerlo antes de seguir con T2 o T3.

## Estado por tarea del plan
| Tarea | Estado |
|---|---|
| T1 Trazado y hoyo | Hecho y medido. 12 tests pasan |
| T2 Modelo de Blender | Hecho. 110.426 triángulos, 4,94 MB, 115 nodos, 57 de ellos muros |
| T3 Tema, mar, espectros, obstáculos | Hecho y visto sobre el modelo |
| T4 Sonido | Hecho. 17 tests pasan. Nadie lo ha oído |
| T5 Integración | Hecho |
| T6 Revisión | Primera ronda hecha; falta que Chakets la juegue |
| T7 Ficha | Cuando Chakets apruebe el mapa |

### T1 · Trazado
- Fuente única: `01-TOOLS/blender/fortaleza/trazado.py`. Tras cambiarlo: `python 01-TOOLS/blender/fortaleza/trazado.py --courses` y `pnpm run sync:functions`.
- Índice 30, `mapsOnly`, par 15, máximo 26.
- Medido con 200 partidas por ruta (rejilla 1,2, ruido 1, aún con par 14): galería 15,7 de media y 5 % sin terminar; mazmorra 15,3 y 2,5 %. Chakets acepta en torno al 6 %.

### T2 · Modelo de Blender (`01-TOOLS/blender/fortaleza/`)
- Órdenes y ficheros en su [README](../../../../01-TOOLS/blender/fortaleza/README.md). El build tarda menos de un minuto y no sustituye el glb si algo falla.
- `comprueba.py`: cada muro de la física tiene pieza, nada invade la pista y las alturas son las del juego (error 0,0 mm). Probado que falla al quitar un muro y al meter un bloque en el patio.
- El tono de la piedra (`TONO`) se eligió con las luces del juego: en las fotos de Blender sale más claro.
- Barandas, pretiles, torno, altar y pilares son `vis_wall_*`: se aclaran si tapan la bola. En ellos no van manchas con transparencia: escriben profundidad y agujerean la pared (hay test).
- Peso cerca del límite de 5 MB: 4,94. Para añadir algo, quitar antes o bajar `export_image_quality` en `monta.py`.

### T5 · Integración
- Capa nueva `pits` en `courseModelRules.js`: el foso del motor se oculta solo en este hoyo. Cambia `courses.js`, así que `SIM_VERSION` cambió (hoy b045ae783b9b, tras alisar la cima) y las copias de la función están sincronizadas.
- Miniatura `public/courses/course-31.webp`. Colores del paso por la jaula y brillo de su columna.
- Rivales: embocan 120 de 120 partidas, con 12,4 a 13 golpes de media según su habilidad.
- **Controles (también tras la ronda de T6):** suite completa, 2857 pasan, 0 fallan, 0 omitidos; `pnpm build` correcto. Revisión de un agente Haiku, sin bloqueos.
- **Dibujo:** 45-155 llamadas y hasta 170.000 triángulos en Alta, 124.000 en Baja (medido en este PC con el entorno y la pista del juego, sin interfaz).
- **Sin comprobar:** partida entera en el navegador, sonido, FPS y carga en un móvil, y parpadeo en movimiento.

### T6 · Primera ronda, pedida por Chakets el 2026-12-29
- **Parpadeos.** Tres causas: caras dobles en el mismo plano (38 m² a 2), muros que se aclaran pintados mezclados con luces y brumas (ahora van antes, `renderOrder` -1) y la cámara metida en un muro (`g` y `camInWall`).
- **Puerta de la torre.** Con un solo muro, el motor lo aclaraba al ver la bola por la puerta. Ahora son dos lados y un dintel.
- **Huecos al mar o al cielo.** Rellenos bajo las celdas y la mazmorra, costados de las cuestas, tejado oeste y suelo de los vanos con reja.
- **Péndulos.** `balanceo` en `assets/fortaleza.js`: hoja y vara giran juntas desde un eje a 3,4 m, unos 17° en el extremo. La física no cambia.
- **Hoyo.** Cima llana (fuera el `mound`), sin aro (`cupRim.plain`) y hueco oscuro para que se vea.
- **Medido.** 13 zonas por 8 ángulos. Dificultad: 600 partidas, 14,2 de media, 0,8 % sin terminar. Para repetirlo: `node scripts/difficulty-lab.mjs "La Fortaleza de los Espectros"`, unos 2,5 min.
- **Controles (`verify`):** tests, 2857 de 2857; `pnpm build` correcto; seguridad, sin entradas, claves ni llamadas de red nuevas; trazabilidad, las cinco peticiones de Chakets. No ejecutado: partida en navegador y móvil, que las hace Chakets.
- **Ojo:** lo que se ve desde fuera de un muro que se aclara va en el nodo de ese muro. En uno fijo, tapa la bola.

### T6 · Segunda ronda, con capturas de Chakets (2026-12-29)
- **Hielo.** El suelo de los modelos lleva `polygonOffset` (`layerFlatFloors`) y se comía la lámina del motor, que va a 3 mm. Ahora la pone `assets/placaHielo.js` (`decor.ice`), con el suyo, borde de escarcha y poco brillo. Afecta a cualquier mapa con modelo e `ice` que no use `decor.ice`.
- **Puertas.** La piedra tiene una sola cara: con la cámara detrás de un muro solo quedaban rejas, fondos y arcos sueltos. Cada muro de una cara lleva ahora `f` (hacia dónde mira) y el motor lo quita entero (`behindWall`), con sus llamas (`colgadas`). Lo que se ve desde los dos lados (jambas, coronación, cara de fuera) va en su propio nodo.
- **Rendijas.** Esquina del patio con la mazmorra, esquina este de la sala y pretiles. Los tres arcos de la sala tenían la cara de abajo al revés. `comprueba.rendijas()` recorre todos los muros del contorno y el build falla si hay alguna. Probado en los dos sentidos. Solo cuenta si llega al suelo y hay 30 cm de muro a cada lado. No mira los muros interiores ni por encima de 1,7 m.
- **Manchas.** Se ponían al azar, también sobre rejas y arcos. `apoya_manchas` exige pared detrás: 49 recolocadas y 27 quitadas.
- **Ribete.** Salía verdoso por el musgo de los muros: ya no lleva pátina (`limpio`), ni el relleno de debajo del suelo.
- **Queda:** con la cámara más allá del final de un muro, casi de canto, aún asoma el fondo negro de alguna puerta (esquina este del patio, mirando al oeste).
- **Controles (`verify`):** tests, 2858 de 2858; `pnpm build` correcto; seguridad, sin entradas, claves ni red; trazabilidad, las capturas de Chakets. `courses.js` y la física no cambian. No ejecutado: partida en movimiento y móvil.

### T6 · Tercera ronda (2026-12-29)
- **Salida y alcantarilla tapadas.** Era la causa del hielo, pero en su origen: `layerFlatFloors` ordenaba las capas del suelo por altura media, y la losa abarca tres pisos, así que pasaba por delante de todo. Los nodos `nocast_floor_*` llevan ahora `capa` (losa 0, ribete 1, alcantarilla 2) y el motor la respeta. Con ello tampoco tapa la sombra de la bola. Los modelos sin `capa` siguen igual.
- **Efecto del hoyo**, a petición de Chakets («similar a la casa encantada, sin copiarlo»): `decor.cupSouls` → `assets/almasHoyo.js`. Almas que dan vueltas sobre la losa y caen al hoyo, bruma oscura y grietas de escarcha. Una lámina, una llamada, sin luces; 4, 5 o 6 almas según calidad y diez veces más lento con movimiento reducido.
- Las cabezas van en azul y no en blanco: en blanco se confundían con la bola.
- **Controles (`verify`):** tests, 2860 de 2860; `pnpm build` correcto; seguridad, sin entradas, claves ni red; trazabilidad, petición de Chakets. Visto en fotos en Alta y Baja. No ejecutado: partida en movimiento, móvil ni coste en un equipo lento.

### T3 · Efectos visuales (`src/game/render/`)
- `assets/fortaleza.js`: `darVidaFortaleza` lee `userData.fortaleza` y monta todo. `assets/fortalezaAire.js`: cielo, mar, agua, haces, brumas y escarcha. 11 llamadas de dibujo como mucho.
- Una lista vacía o que falte en el modelo solo quita lo suyo. Bandada: 34, 26 y 14 espectros en Alta, Media y Baja; corro sobre el hoyo: 8, 6 y 4.
- `vis_alto_*`: opacidad 0,14 si su caja tapa la bola o contiene la cámara, o si tapa el hoyo con la bola a menos de 9 m; 0,24 si tapa el recorrido en la vista aérea. Desde la salida y con la cámara a ras quedan enteros. Va por caja, no por malla: con los arbotantes en diagonal, mirar que no se aclaren sin motivo.
- No devuelve `tension`: la da el sonido. El rastrillo avisa una vez por golpe (probado).
- `indoorAt` ya admite una lista, pero este hoyo no lo usa: su modelo oculta la capa de muros entera.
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

## Si Chakets pide T6
1. Revisión en navegador con un agente Haiku: Alta y Baja, vertical y horizontal, zona por zona.
2. Contrastar con capturas cada elemento de las dos tablas de la spec, y dos capturas quietas iguales contra el parpadeo.
3. Carga en 5 s o menos. Los FPS en un móvil real solo los puede medir Chakets.

## T7, cuando lo apruebe
Ficha `02-DOCS/wiki/ftd/mapa-fortaleza.md` enlazada en el índice, y decisiones.

## Límites que puso Chakets
- No tocar las mesas, `course_count`, migraciones ni producción hasta que lo pida. No hacer push ni fusiones sin pedírselo.
- No tocar la carpeta principal del repo: la usa otra sesión.
- No cambiar `physics.js`. Usar pnpm. Commits con gitmoji y sin firmas de IA.
- Agentes: Haiku para leer y revisar, Sonnet para lo sencillo, Opus con esfuerzo medio para 3D y efectos. Para gastar menos, uno cada vez.

## Para retomarlo
> Continúa La Fortaleza de los Espectros. Lee `02-DOCS/wiki/sdd/progress/fortaleza-espectros.md` en el worktree `la-chaqueta-bionica-fortaleza` y haz lo que Chakets pida tras jugarlo (T6) o la ficha (T7).
