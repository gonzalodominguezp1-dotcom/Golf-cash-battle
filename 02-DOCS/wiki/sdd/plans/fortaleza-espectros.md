---
type: plan
title: Plan — La Fortaleza de los Espectros
description: Cómo se construye el mapa de la fortaleza; trazado único, modelo de Blender, tema y espectros, sonido e integración.
tags: [sdd, plan, mapas]
timestamp: 2026-12-29T14:00:00Z
topic: sdd
slug: fortaleza-espectros
branch: la-chaqueta-bionica-fortaleza
---

# Plan — La Fortaleza de los Espectros

Spec: [fortaleza-espectros](../specs/fortaleza-espectros.md).

## Enfoque
- `01-TOOLS/blender/fortaleza/trazado.py` es la única fuente: de ahí salen el hoyo de `courses.js` y las medidas del modelo.
- El [contrato](../../../../01-TOOLS/blender/fortaleza/CONTRATO.md) dice qué pone el modelo y qué pone el juego. Permite trabajar en paralelo.
- La física no cambia. Rastrillo = `windmills`; rejas, péndulos y espectro = `movers`; jaula = `portals`.
- El hoyo va en el índice 30 con `mapsOnly`.

## Tareas
| # | Tarea | Criterio | Riesgo previsto | Comprobación | Depende |
|---|---|---|---|---|---|
| T1 | Trazado, hoyo y sello de versión | AC1-AC5, AC8 | 1 | `difficulty-lab` y `tests/fortaleza-trazado.test.js` | — |
| T2 | Modelo de Blender | AC6, AC7, AC11 | 1 | assert de peso en el build y fotos | T1 |
| T3 | Tema, mar, espectros y obstáculos | AC7, AC10 | 1 | `tests/fortaleza-tema.test.js` | contrato |
| T4 | Música, ambiente y efectos | AC7 | 1 | `tests/fortaleza-audio.test.js` | — |
| T5 | Integración, minimapa, miniatura y rivales | AC8, AC9 | 1 | suite completa y `pnpm build` | T1-T4 |
| T6 | Revisión en navegador y arreglos | AC7, AC10, AC11 | 1 | capturas por zona, en Alta y Baja | T5 |
| T7 | Ficha, índice y decisiones | — | 0 | enlaces | T6 |

T2, T3 y T4 van en paralelo: no comparten ficheros.

## Riesgos
- Oscuridad: los suelos van más claros que los muros y los bordes llevan ribete; se mira en capturas con brillo reducido.
- Coste de dibujo: espectros instanciados, pocos nodos y menos efectos en calidad Baja.
- FPS en móvil real: no se puede medir aquí; queda para Chakets.
