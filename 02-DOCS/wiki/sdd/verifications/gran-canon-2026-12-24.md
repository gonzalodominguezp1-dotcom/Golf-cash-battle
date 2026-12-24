---
type: verification
title: Verificación — gran-canon — 2026-12-24
description: Pruebas de El Gran Cañón antes de subirlo a Mapas; falta deno check para poder desplegar.
tags: [sdd, verification]
timestamp: 2026-12-24T20:46:50Z
topic: sdd
slug: gran-canon
source_state: 2e97d52 (dirty; los retoques entran en el commit que trae esta acta)
---

# Verificación — gran-canon — 2026-12-24

## Controles
- `node --test tests/*.test.js` → PASA (2497 de 2497, ninguno saltado)
- `pnpm build` → PASA
- `pnpm audit --prod` → PASA (sin vulnerabilidades conocidas)
- `origin/main` ya está dentro de la rama. No cambian `physics.js`, dependencias ni migraciones.

## Criterios de la ficha
- [x] 1. Igual al plano: test «courses.js, trazado.json y layout.json son la misma pista»; el glb sale de `layout.json`.
- [x] 2. Tres caminos: tests del salto corto, del molino y de la torre; rivales en 12,0 (tope 12,5) en `courses.test.js`.
- [x] 3. Caída: test «el vacío devuelve la bola, parada, al sitio exacto del golpe».
- [x] 4. Aspecto: unas 35 capturas en el navegador más las vistas tras los retoques; coplanares y piezas sin suelo, 0 en `build_canon.py`.
- [x] 5. Solo en Mapas: `MATCH_COURSE_COUNT` = 23 y no lo incluye; `maps-only.test.js`. Abierto desde la pantalla Mapas.
- [x] 6. Tests y build en verde.

## Vuelta atrás
- Revertir los commits de `la-chaqueta-bionica-gran-canon`. Sin migraciones ni despliegue.

## Capas no ejecutadas
- **HERRAMIENTA-AUSENTE** — `deno check`: deno no está instalado en este equipo y nada lo sustituyó. En `supabase/functions` solo cambian las copias de `courses.js` y `version.js`.
- **SUSTITUIDA** — aspecto en movimiento: solo capturas fijas. No detecta parpadeos ni saltos de detalle al mover la cámara.
- **HERRAMIENTA-AUSENTE** — móvil real: solo se miró una ventana de 844x390; rendimiento en teléfono sin medir.

## Hallazgos descartados
- «Vegetación flotante junto al molino»: la cámara estaba bajo el suelo (y = -1,5); desde arriba está apoyada.
- «Roca que corta el muro en el salto corto»: es la pared del cañón bajo la rampa.
- «Botones que solapan en móvil»: «Copiar informe» solo sale con `?perf=1`.

## Veredicto
Apto para probarlo en Mapas. **No apto para desplegar el servidor** hasta pasar `deno check`.
