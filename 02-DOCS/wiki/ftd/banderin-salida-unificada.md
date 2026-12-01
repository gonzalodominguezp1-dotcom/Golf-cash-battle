---
author: Claude (sesión de Gonzalo)
branch: banderin-salida-unificada (desde origin/main)
status: in-progress
---

# Banderín y salida unificados en todos los hoyos

## Intent
Todos los hoyos usan el banderín del hub (logo bordado, ambas caras, ondeo con viento) y la misma salida circular, en lugar de una tela roja lisa y de salidas que cambiaban de forma según el tema.

## Scope
- `src/game/render/course.js`: banderín (pivote en el mástil, tela del hub, ondeo con `flagWaveOffset`), salida única, eliminación de `teePadMesh`/`roundedRect`.
- `src/game/themes.js`: se quita `teePad` de `meadowDay`; se documenta `flagTint` opcional.
- Fuera de alcance: `coursePreviewStatic` (imágenes pre-renderizadas en `public/courses`, hay que regenerarlas aparte), física, HUD.

## Checklist
- [x] Banderín del hub en todos los hoyos (texturas `public/hub/banderin*.webp`) — prueba: `pnpm run build` OK; código revisado.
- [x] Viento igual que el hub (mismo spec `flagWindSpec` por calidad; sin ondeo en calidad baja o reduced-motion) — prueba: `node --test` de hub-flag y tests de cursos pasan.
- [x] Color de fondo ajustable por tema (`flagTint`, opcional) — sin temas que lo usen todavía.
- [x] Una sola salida circular en todos los temas; `teePad` retirado — prueba: `grep teePad` vacío en src y tests.
- [ ] Visual en navegador (ondeo, logo legible, salida) — la hace la persona.

## Evidence
- `pnpm run build`: OK.
- `node --test` sobre course-preview, courses, cyberpunk-rain, hub-flag, hub-flag-rules, neon-city, hub-ambient: 72/72.
- `pnpm test` completo: 1804/1807. Los 3 fallos son el archivo `tests/ascii-neon.test.js`, que se cierra con un error nativo del proceso dentro de la suite completa; aislado pasa y no importa los módulos cambiados.

## Next
- Revisión visual por la persona en varios temas (incluido `meadowDay` y neón).
- Decidir si se sube a `origin/main`.
