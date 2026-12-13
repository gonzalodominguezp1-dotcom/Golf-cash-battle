---
type: worklog
title: Obstáculos y bordes del hoyo por tema, integrados en el juego
description: Integración del tercer bloque del decorado, con tests y medidas, y prompt para continuar con las montañas.
timestamp: 2026-12-01T22:00:00Z
topic: ftd
status: processed
sources: []
---

## What we did
- Las setas, aspas y bloques de `obstaculos.js` y el borde de `bordeHoyo.js` se usan en todos los hoyos (el borde, solo en los que tienen copa).
- Retirado de `course.js` el código antiguo que ya no se usaba.
- 9 tests nuevos con los hoyos reales.
- Prompt para seguir con las montañas lejanas en otra sesión.

## Why
- El usuario aprobó los dos elementos: «Acepto todos los cambios, integra en el juego y dame el prompt para continuar el trabajo en una nueva sesión».
- La seta usa su altura real para la transparencia. El borde no sigue el relieve porque el suelo es llano alrededor de los 17 hoyos con copa.

## Files touched
- `src/game/render/course.js`: colocación, transparencia, latido del borde y limpieza.
- `src/game/render/assets/{obstaculos,bordeHoyo}.js` y `src/lab/assets/decorExamples.js`: comentarios.
- `tests/obstaculos-juego.test.js`: nuevo.
- `02-DOCS/wiki/ftd/{assets-entorno-1a1,prompt-continuar-decorado}.md`, `02-DOCS/wiki/index.md` y `02-DOCS/wiki/harness/decisions.md`.

## Outcome
Integrado, sin commit ni push (HEAD `6cf76b9`). `pnpm test`: 2049 de 2050; solo falla la sincronía con el servidor, ya conocida. `vite build`: correcto.
Medias de triángulos: 48.803 → 44.204 / 71.074 → 66.707 / 126.187 → 122.555 (Bajo / Medio / Alto). La Herradura sube como mucho un 0,11 %.
Sin probar en una GPU real. Falta la revisión del usuario en el juego.

## Open questions / next
- Revisión del usuario en el juego.
- Montañas lejanas, en el laboratorio: `02-DOCS/wiki/ftd/prompt-continuar-decorado.md`.

## Commands
- `pnpm test`: 2049 de 2050.
- `pnpm exec vite build --outDir <carpeta temporal> --emptyOutDir`: correcto.
- `node scripts/measure-render.mjs --json <fichero temporal>`: antes y después, 18 hoyos y tres calidades.
