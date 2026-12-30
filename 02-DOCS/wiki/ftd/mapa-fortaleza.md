---
type: feature
title: La Fortaleza de los Espectros (hoyo 31, índice 30)
description: Mapa de fortaleza prisión gótica en un océano helado, con dos rutas y siete zonas. Aprobado por Chakets; en Mapas y en mesas.
tags: [ftd, mapas, mesas]
timestamp: 2026-12-29T21:00:00Z
topic: ftd
slug: mapa-fortaleza
---

# La Fortaleza de los Espectros (hoyo 31, índice 30)

## Intención
Fortaleza prisión gótica en un océano helado, según 17 imágenes de referencia. Aprobado por Chakets el 2026-12-29 tras tres rondas de arreglos.

- [Spec](../sdd/specs/fortaleza-espectros.md), [plan](../sdd/plans/fortaleza-espectros.md) y [diario con las causas de cada fallo](../sdd/progress/fortaleza-espectros.md).
- [Referencias](../../attachments/fortaleza/README.md) y [contrato modelo-juego](../../../01-TOOLS/blender/fortaleza/CONTRATO.md).

## Zonas
Calzada y rastrillo, patio de armas, galería de celdas o mazmorra (dos rutas), gran sala con péndulos, torre (cuesta o jaula), puente roto (salto o pasarela) y cima con el espectro.

## Decisiones
- Sin cambios de física. Par 15, máximo 26.
- Fuente única del trazado: `01-TOOLS/blender/fortaleza/trazado.py`. Tras tocarlo, `--courses` y `pnpm run sync:functions`.
- Muros de una sola cara: cada uno sabe hacia dónde mira (`f`) y se quita entero si la cámara está detrás.
- El suelo del modelo lleva orden de pintado (`capa`). Sin él, la losa tapa el hielo, la salida y la alcantarilla.
- Hoyo sin aro ni relieve: la misma losa hasta el filo, con las almas que se traga (`assets/almasHoyo.js`).
- El modelo pesa 4,94 MB y el límite es 5: para añadir algo hay que quitar antes.

## Medida
- `difficulty-lab`, 600 partidas: 14,2 golpes de media, 0,8 % sin terminar.
- Rivales, 16 rondas por habilidad (0,5 / 0,75 / 0,9): embocan todas, con 12-13 golpes y 41-44 s de mediana.

## En las mesas (2026-12-29)
Lo pidió Chakets. No cambian trazado, par ni máximo. Las mesas sortean 16 mapas (antes 15). `MATCH_COURSE_COUNT` y `course_count` valen 31 porque cuentan posiciones, incluidas las 15 de mapas retirados, que nunca salen.
- [x] Sin `mapsOnly` en `courses.js`, `trazado.py` y `trazado.json`; copia del servidor `6f3150ee73b8`.
- [x] Migración `20261229210000_fortaleza_espectros_online.sql` (`course_count` 31, máximo 26). Tests en `maps-only` y `tiebreak`.
- [x] Controles (`verify`): tests, 2869 de 2869; `pnpm build` correcto; `pnpm audit --prod` sin avisos y sin claves en el cambio; trazabilidad, petición de Chakets.
- [x] Tres revisores (corrección, seguridad, tests) sobre `880c2051`, sin bloqueos. Huecos que señalaron: AC1 y AC2 solo se miden con `difficulty-lab`, y AC3 se prueba desde 15 puntos, no desde cada celda. AC5 se midió aparte: más de 3 s seguidos de paso en rejas, péndulos y espectro.
- [x] Publicado el 2026-12-29: CI en verde, web y `submit-hole` (versión 25) con `sim_version` `6f3150ee73b8`, y después la migración, sola y anotada con `migration repair`. Leído en la base de datos: `course_count` 31, máximo 26; retirados, límite de 30 s y `play_minutes` sin cambios.
- [ ] Jugar una mesa con este mapa.

Vuelta atrás: `course_count` a 30 y quitar la clave `"30"` de `course_max_strokes`; después, revertir el commit.

## Sin comprobar
- Sonido de oído, partida entera en un móvil y FPS en un equipo lento.
- Con la cámara casi de canto a un muro del patio, puede asomar el fondo negro de una puerta.

## Miniatura (2026-12-30)
Pedido por Chakets: como en los primeros mapas, solo el terreno de juego. El hoyo ya no está en `PREVIEW_SCENERY` (`courseModelRules.js`), así que la captura no carga su modelo y sale la pista del motor.
