---
type: plan
title: Plan — La Tumba del Faraón
description: Cómo se construye el hoyo 35; piezas del juego que usa cada zona, cómo se miden las rutas, tareas, riesgos y vuelta atrás.
tags: [sdd, plan, mapas]
topic: sdd
slug: tumba-faraon
status: approved
timestamp: 2026-12-31T16:00:00Z
---

# Plan — La Tumba del Faraón

Spec: [tumba-faraon](../specs/tumba-faraon.md). Imágenes: [README](../../../attachments/tumba-faraon/README.md).
Trabajo en `.worktrees/la-chaqueta-bionica-tumba`, rama `la-chaqueta-bionica-tumba`. Commits locales; no se sube nada.

## 0. Límites que respeta toda tarea
- No se toca `src/game/physics.js`, ni Supabase, ni `main`, ni `la-chaqueta-bionica`. No se publica `submit-hole`. No se borran las imágenes.
- Índice 34 de `COURSE_SLOTS`, hoyo 35, `mapsOnly: true`, par 10, `maxStrokes: 22`.
- Modelo: 5 MB y 250.000 triángulos como mucho. Nada parpadea más de 3 veces por segundo. Textos en español. Siempre `pnpm`.
- Commits con gitmoji y Conventional Commits, sin firma de IA.
- **Parada obligatoria tras T3:** no se modela nada hasta que Chakets apruebe el plano medido.

## 1. Lo que dice el código
| Hecho | Consecuencia |
|---|---|
| `trees` solo choca con bolas en vuelo; aquí no hay rampas | Las dos columnas de la galería son **muro** (polígono cerrado en `walls`) |
| `slopes` solo va en los ejes y con `accel` de 1,5 o más; por encima de 1,1 la bola no se para | La cuesta de la galería siempre acaba rodando: hace falta un llano al final, antes de la primera arena movediza |
| Un `mover` va y viene con un seno; `speed` es la frecuencia: ciclo = 2π/`speed` | Ciclo de 6 s o menos exige `speed` de 1,05 o más, con `phase` distinta en cada bloque |
| `step()` resuelve los muros antes que los bloques | Un bloque que cierra del todo podría sacar una bola parada. Se prueba antes de afinar nada |
| El tubo admite cualquier velocidad y sale a `exit` si existe | La cobra lleva `exit` fijo: sale siempre igual y se para siempre en el mismo sitio |
| La boca se comprueba después de los muros y antes que el foso | Ningún muro puede tapar la boca; puede estar pegada al foso |
| Con la bola en un `pit`, `burn()` la devuelve parada al sitio del golpe | Arenas movedizas y foso salen con lo que ya hay |
| Un golpe a tope rueda unos 20 m en llano | De ahí sale la escala, no de las proporciones de las imágenes |

## 2. Arquitectura
```text
trazado.py ──► trazado.json ──► courses.js (índice 34) ──► copia del servidor (sync:functions)
                  │        └──► difficulty-lab --json  y  prueba de bloques  (medidas)
                  ├──► plano.png  ◄── aprueba Chakets
                  └──► build_tumba.py ──► tumba-blender.glb
themes.js · themeDecor.js ──► render/assets/{bloqueEscarabajo, arenaMovediza, bocaCobra, solHoyo}.js
audio/pieces/tumba.js (motor común) · audio/tumbaSfx.js · audio/tumbaAmbiente.js
```
**La decisión que más pesa: una sola fuente del trazado.** `01-TOOLS/blender/tumba/trazado.py` genera la física, el plano y las medidas de Blender. Así lo que se aprueba, lo que se mide y lo que se ve no pueden separarse.

## 3. Piezas de cada zona
| Zona | Piezas |
|---|---|
| A. Patio | `outline` y puerta estrecha con dos trozos de `walls` |
| B. Galería | `slopes` hacia +x; dos columnas de muro; llano al final |
| C. Arenas | Sala ancha; `pits` con aspecto de remolino, `sand` alrededor; el rodeo va por el borde derecho y el paso recto por dentro |
| D. Trampas | Tres `movers` en eje z, con distinta `phase` |
| E. Abismo | Contorno ancho con `pits` a ambos lados del puente; cobra = `portals` con `tube`, `out` y `exit` |
| F. Cámara | Contorno redondo; el tesoro entra por el sur (+z) |

Ejes: x hacia la derecha del plano, z hacia abajo. Al ir por el puente hacia -x, la izquierda es +z: la cobra y el tesoro quedan al sur, como en el plano.

## 4. Cómo se miden las rutas (AC3, AC4 y AC5)
- 400 partidas con semilla 1. Se confirma con semilla 2.
- `difficulty-lab` gana `--tag "nombre:x0,z0,x1,z1"`: anota por qué sitio pasa la bola **sin** prohibirlo. No cambia la partida ni las medidas de otros mapas. Se guarda el orden de paso.
- **Ruta de una partida en una decisión:** la última que completa sin caer. Si una partida toca los dos caminos, cuenta la que la lleva a la salida.
- **AC4:** partidas de cada ruta entre las que superan la decisión.
- **AC5:** media de golpes de las partidas que completan la ruta arriesgada sin caer en ella, frente a la media de las que toman la segura. Se dan los golpes totales, que son los del criterio, y los del tramo, como apoyo.
- **Contraste:** el mapa con una ruta prohibida (`--avoid`, `--no-portal 0`).
- El reparto depende del valor esperado de cada camino, con sus caídas. Se afina el riesgo de caer, no solo la distancia.

## 5. Pruebas por criterio
| AC | Cómo se prueba |
|---|---|
| 1, 2 | Test del mapa: índice 34, `mapsOnly`, sorteo de 32 huecos sin cambios. Navegador para jugarlo |
| 3, 4, 5 | `difficulty-lab` con las reglas de arriba; salida guardada junto al plano |
| 6 | Test: bola a cada `pit`, vuelve parada al origen. El golpe se cuenta en `GolfGame.js`, una vez al tirar |
| 7 | Test: durante un ciclo, un tiro recto se bloquea y otro pasa; ciclo de 6 s o menos; cierres en instantes distintos |
| 8 | Test: malla de bolas paradas en el corredor, 30 s y varios instantes de inicio; siguen dentro, fuera de fosos y se pueden golpear |
| 9 | Test: entradas de 0,1 a 13 m/s por la boca; paran dentro de la cámara y no embocan |
| 10, 11, 12, 18 | Capturas desde la cámara de juego, revisadas por Haiku contra las imágenes |
| 13 | Test que lee el GLB: peso y triángulos |
| 14 | Medida en navegador en este PC. Móvil: «no comprobado» hasta que lo mida Chakets |
| 15 | Captura con `capture-course-previews` |
| 16 | Test: cinco sonidos distintos, unión del bucle con `map-music.test.js`, silencio con el sonido apagado. El oído, Chakets |
| 17 | `pnpm test`, `pnpm run build` y `git diff` vacío en `physics.js` |

## 6. Tareas
| # | Tarea | Modelo | Ficheros | Depende | AC | Riesgo | Hecho cuando |
|---|---|---|---|---|---|---|---|
| T1 | Trazado y pruebas de bloques, fosos y cobra | Opus | `blender/tumba/trazado.py`, `trazado.json`, `tests/tumba-trazado.test.js` | — | 6-9 | 1 | Test en verde |
| T2 | Marcas de ruta en el laboratorio y ajuste | Opus | `scripts/difficulty-lab.mjs`, los de T1 | T1 | 3-5 | 1 | Cumple con las dos semillas |
| T3 | Plano medido. **PARADA** | Opus | `attachments/tumba-faraon/plano-medido.png` | T2 | 3-5 | 0 | Chakets lo aprueba |
| T4 | Alta del mapa y tests que cuentan mapas | Sonnet | `courses.js`, copia del servidor, `simVersion.js`, tests | T3 | 1, 2, 17 | 1 | `pnpm test` |
| T5 | Escenario | Opus | `01-TOOLS/blender/tumba/`, `tumba-blender.glb` | T3 | 10-13 | 1 | Medidas y renders |
| T6 | Tema, obstáculos y efecto del hoyo | Opus | `themes.js`, `themeDecor.js`, `render/` | T3 | 6, 7, 18 | 1 | Tests de sus piezas |
| T7 | Música y sonidos | Opus | `audio/pieces/tumba.js`, `audio/tumba*.js`, `audio.js` | T3 | 16 | 1 | `map-music` y su test |
| T8 | Unión y miniatura | Sonnet | `course-35.webp`, `coursePreviewStatic.js`, `courseModelRules.js` | T4-T7 | 1, 15 | 1 | `pnpm test`, `pnpm run build` |
| T9 | Recorrido en navegador | Haiku | solo lectura | T8 | 10-12, 14, 18 | 0 | Lista de defectos con captura |
| T10 | Corregir y repetir T9 | Opus / Sonnet | los de cada fallo | T9 | 10-12 | 1 | Sin defectos abiertos |
| T11 | Informe de los 18 criterios | principal | `verifications/tumba-faraon-<fecha>.md` | T10 | todos | 0 | Informe escrito |

T4 a T7 van en paralelo sin compartir ficheros. El tema (`themes.js`) es de T6; T7 le pasa el id de su música. Cada tarea de riesgo 1 la revisa un Haiku que no la ha escrito.

La música sigue el sistema de `la-chaqueta-bionica` ([ficha](../../ftd/musica-mapas.md)): partitura en `audio/pieces/`, motor común y `music` en el tema.

## 7. Riesgos
1. **Un bloque saca una bola de la pista** (AC7 contra AC8). Se prueba lo primero. Salida: hueco en el muro de enfrente donde cabe la bola, o cierre que deja menos espacio que la bola.
2. **Una ruta se usa siempre o nunca.** Se iguala el valor esperado ajustando el ancho del paso y la boca. Si no se logra, se enseña con el plano y decide Chakets.
3. **La simulación no es una persona.** El reparto real puede ser otro: lo comprueba Chakets jugando.
4. **Muros y techos que tapan la cámara.** Galería y cámara van sin techo sobre la pista o con cortes; se mira con la cámara del juego, no con renders.
5. **Suelos que parpadean.** Se sigue `capas-planas-parpadeo.md`.

**Vuelta atrás:** el mapa es una entrada final y solo sale en Mapas; se quita revirtiendo sus commits, sin tocar datos.

## 8. Correspondencia con la spec
Los 18 criterios tienen tarea y prueba. No hay tarea sin criterio. Sin dudas abiertas que cambien el resultado: lo que falta por confirmar (la salida de la cobra, par y máximo) se decide con el plano medido.
