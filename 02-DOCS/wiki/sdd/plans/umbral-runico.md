---
type: plan
title: Plan — El Umbral Rúnico
topic: sdd
slug: umbral-runico
status: approved
timestamp: 2026-12-24T12:00:00Z
---

# Plan — El Umbral Rúnico

Spec: [umbral-runico](../specs/umbral-runico.md).
Trabajo en `.worktrees/runas`, rama `la-chaqueta-bionica-runas`.

## Trazado de partida (x, z en metros; -z = delante). La puerta de dificultad puede moverlo

| Pieza | Sitio | Altura |
|---|---|---|
| Salida con escalinata | (-5, 13), entra en la calle inferior | 0 |
| Calle inferior | z 10, de x -11 a 11; calle de 3 m | 0 |
| Oeste: cuesta, rellano y puente | x -11, de z 10 a -5; puente de z -1 a -5 | 0 → 1 |
| Terraza | cuesta tras el puente, esquina (-11, -12), este hasta la plataforma | 1 → 2,4 |
| Portal inferior (entrada) | (11, 4), mira al sur; la calle se ensancha a 4,2 m para dejar paso al lado | 0 |
| Este: cuesta, dos bloques, borde roto | x 11, de z 2 a -9 | 0 → 1 |
| Cuesta y puente de piedra | esquina (11, -12), puente de x 9 a 5 | 1 → 2,4 |
| Plataforma y portal superior (salida) | centro (1, -12), arco en (1, -15), mira al sur | 2,4 |
| Rampa del hoyo | x 1, de z -9 a -5 | 2,4 → 1 |
| Plaza del hoyo | centro (1, 1), radio 3,2; embudo suave (`mounds` con `accel` negativo) | 1 |

Entre el anillo y la plaza hay arroyo: `pits` con `open: true`. Ninguna calle cruza por encima de otra.

## Decisiones técnicas

1. **Salida del portal.** Hoy la bola conserva velocidad y dirección: entraría hacia el norte y saldría contra el arco.
   Campo opcional nuevo en `portals` (`face`) que conserva la rapidez y orienta la salida. Sin el campo, nada cambia.
   No sirve `out`: es un tubo y la bola vuela a la vista. `b` queda fuera de cualquier boca.
2. **Dibujo del portal.** Variante `arch` por tema en `portal.js`: vórtice vertical y chispas. El arco de piedra y las
   runas son del modelo de Blender. Los demás temas siguen con el portal de suelo.
3. **Tema `runas`.** `sunIntensity` menor de 2 activa el brillo de noche. Luna fría, relleno verde azulado, niebla lejana y
   un manto bajo por debajo de la pista: la niebla cercana ya tapó otros mapas. Muros, bloques, copa y sonido propios.
4. **Llamas de color.** `fuegoModelo.js` pasa a aceptar color por llama; sin color, la de siempre.
5. **Luz.** Runas y braseros son emisivos con halo pintado; luces reales solo en portales y hoyo.
6. **Una sola fuente del trazado:** `trazado.py` genera la física y el `layout.json` de Blender, como en la Galaxia.

## Tareas

| # | Tarea | Modelo | Ficheros | Depende | Comprobación |
|---|---|---|---|---|---|
| T1 | Trazado y prototipo JSON; salida orientada del portal con su test | Opus | `blender/runas/trazado.py`, `physics.js`, test | — | AC1 a AC5 con `difficulty-lab --json`, con y sin `--no-portal 0` |
| T2 | Modelo: ruinas, arcos, puentes, braseros, cascadas, bosque | Opus | `01-TOOLS/blender/runas/`, glb | T1 | AC6, renders |
| T3 | Tema, portal de arco, llamas, niebla baja, muros rúnicos | Opus | `themes.js`, `themeDecor.js`, `render/` | T1 | AC7, AC8 |
| T4 | Alta del mapa, copia del servidor, tests, sonido, ficha | Sonnet | `courses.js`, `audio.js`, `tests/`, wiki | T1 | tests del mapa |
| T5 | Unir T2, T3 y T4; miniatura | Sonnet | `course-25.webp`, `coursePreviewStatic.js` | T2-T4 | `pnpm test`, `pnpm build` |
| T6 | Capturas y lista de fallos contra las referencias | Haiku | solo lectura | T5 | salida, portales, plaza, cenital, Baja, móvil |
| T7 | Corregir, repetir T6; como mucho 3 vueltas | Opus lo visual, Sonnet lo sencillo | los de cada fallo | T6 | sin fallos graves |
| T8 | Prueba jugando | Usuario | — | T7 | visto bueno |

T2, T3 y T4 van en paralelo: no comparten ficheros. Ningún agente toca los de otro.

## Riesgos

- Mapa demasiado difícil: la Galaxia empezó en 17,3 golpes de media. Por eso T1 se mide antes de modelar.
- Choque con El Gran Cañón en índice, miniatura y recuentos de tests: se renumera al integrar.
- Oscuridad ilegible en móvil: AC7 se revisa también en calidad Baja.
