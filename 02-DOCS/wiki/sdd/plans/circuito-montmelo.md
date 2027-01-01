---
type: plan
title: Plan — Circuito de Montmeló
description: Cómo se construye el tercer circuito del modo carrera; trazado desde el plano, alta en el juego, escenario de Blender y pruebas.
tags: [sdd, plan, mapas, carrera]
topic: sdd
slug: circuito-montmelo
status: approved
timestamp: 2027-01-01T17:30:00Z
---

# Plan — Circuito de Montmeló

Spec: [circuito-montmelo](../specs/circuito-montmelo.md). Trabajo en `.worktrees/montmelo`, rama `la-chaqueta-bionica-montmelo`. Aprobado en piloto automático, no punto por punto.

## 0. Límites que respeta toda tarea
- No se tocan la física, las reglas de carrera, Supabase, `courses.js` ni los modelos de los otros dos circuitos.
- Pista de 3,2 m, una vuelta, tres minutos, siete rivales.
- Modelo: 5 MB como mucho y un número de triángulos parecido al de Nürburgring. Detalle menor en `lod1_`.
- Solo publicidad de Golf Cash Battle; nada pintado en el asfalto salvo meta, parrilla y líneas de borde. Textos en español.

## 1. Lo que dice el código
- Un circuito son datos generados por un `trace.py`, un modelo GLB, sus zonas sin vegetación y una portada.
- La posición en la vuelta se busca 6 m hacia atrás y 20 m hacia delante sobre el eje: dos tramos a 5 m no se confunden.
- `build_burgueno.py` importa piezas de `build_nurburgring.py`. Montmeló hace lo mismo y no modifica esos ficheros.

## 2. Arquitectura
Plano numerado → `montmelo/trace.py` → `layout.json` (Blender y pruebas) y `montmeloTrack.data.js` (física, rivales y vueltas) → `build_montmelo.py` → `montmelo-blender.glb` y zonas → `raceCourse.js`.

La decisión principal: el eje sale de los píxeles del plano y no de un calco a mano. La única deformación es la función `exagera`, que aparta 23 píxeles (4,1 m) el tramo entre la 15 y la 16.

## 3. Turbos
Once. Los tres de la recta ocupan un carril (1,5 m) y alternan de lado; el de la subida 8-9 va por el interior. Los otros siete cubren la pista. Ninguno queda a menos de 15 m del anterior.

## 4. Pruebas por criterio
| Criterio | Prueba |
|---|---|
| Aparece en Mapas y en la sala | `screen-maps.test.js`, `screen-sala.test.js` |
| Silueta, longitud, separación y chicane | `montmelo.test.js` |
| Turbos, parrilla y rivales | `montmelo.test.js` |
| El progreso no salta de tramo | `montmelo.test.js`, recorriendo los dos muros |
| Sin marcas reales | revisión del atlas y de las capturas |
| Los otros circuitos siguen igual | sus pruebas; solo cambian las listas que enumeran el catálogo |

## 5. Tareas
- [x] T1. `trace.py`, `layout.json` y datos de la pista, con la superposición al plano.
- [x] T2. Alta en catálogo, textos y pruebas (riesgo bajo).
- [x] T3. Escenario de Blender con las seis zonas (riesgo medio).
- [x] T4. Zonas en `raceCourse.js` y portada.
- [x] T5. Revisión de las seis zonas y de la carga en el juego.
- [x] T6. Todas las pruebas, `pnpm build` y verificación.

## 6. Riesgos
1. **El decorado tapa la bola** en los tramos próximos (5-6 y 7-recta). Nada alto a menos de 2,5 m de la pista; `Plano.reserva` para la construcción si pasa.
2. **Rendimiento en móvil.** Gradas con público en tiras de atlas y detalle en `lod1_`.
3. **Salas con versiones distintas.** Una versión antigua no conoce Montmeló y abriría el Burgueño. Ya pasaba al añadir Nürburgring: todos deben recargar.

## 7. Vuelta atrás
Quitar la entrada de `RACE_TRACKS` y la de `TRACKS`. No hay datos persistentes que migrar.
