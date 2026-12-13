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
- Bug encontrado en Cyberpunk2078 (`quality()` sin importar en `course.js`, arreglado en `87c26e4`). Nuevo test `tests/course-build.test.js`: construye todos los hoyos y el desempate con su tema; con el bug vuelve a fallar (2 de 3), con el arreglo pasa (3 de 3).
- Previews `public/courses` regeneradas (18 WebP) con el código corregido; Cyberpunk pasa de 2.7 KB en blanco a 11.4 KB.
- `pnpm test` completo: 1841/1841. En una ejecución anterior `tests/ascii-neon.test.js` se cerró con un error nativo; no se ha reproducido en esta ni al correrlo aislado. Queda registrado como fallo intermitente sin causa encontrada.

## Next
- Revisión visual por la persona (no se abre navegador): ondeo del banderín y legibilidad del logo en varios temas, salida circular en `meadowDay` y neón, y un hoyo de Cyberpunk2078 cargando en partida.
