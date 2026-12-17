---
author: sin identificar (pidió trabajar directamente en main)
branch: main
status: in-progress
---
# CI: sello de versión de la simulación siempre al día

## Intent
La rama de Actions «Pruebas» falla en cada push a main: `tests/sim-sync.test.js` compara el sello
de `src/game/simVersion.js` con el hash de `physics.js`, `replay.js`, `courses.js` y `antibot/risk.js`.
Cuando alguien cambia esos archivos sin regenerar el sello, CI se pone en rojo. Queremos que el sello
se regenere solo al hacer commit y que main quede en verde.

## Scope
- Regenerar el sello actual (`pnpm run sync:functions`).
- Hook `.githooks/pre-commit` que regenera el sello si el commit toca un archivo compartido.
- Script `prepare` en `package.json` que activa `core.hooksPath=.githooks` al instalar dependencias.
- Fuera de alcance: actualizar las acciones a Node 24 y el tiempo de la suite.

## Checklist
- [x] El sello de main coincide con el hash calculado (se regeneró a `2ac07ae66a25`). Prueba: `node --test tests/sim-sync.test.js` → 6 pass, 0 fail.
- [x] El hook está versionado y es ejecutable. Prueba: `git config core.hooksPath` devuelve `.githooks`.
- [x] Un archivo compartido modificado regenera y añade el sello. Prueba: hook `.githooks/pre-commit` ejecutado a mano con un cambio de prueba en `src/game/courses.js`: regeneró el sello y añadió los 4 archivos; el cambio de prueba se revirtió.
- [x] `node --test tests/*.test.js` completo pasa. Prueba: 2526 pass, 0 fail (antes del último cambio de normalización).
- [x] `pnpm run build` y `pnpm audit --prod` pasan en CI (job «Pruebas y build del juego»).
- [x] Ejecución de «Pruebas» en verde en GitHub. Prueba: run 49802848453 sobre `f6d09aa`: success en ambos jobs.

## Evidence
- 2026-12-16: origin/main en `3ad3853` daba `expected 2ac07ae66a25 / actual 1fe9ea8012ec` en `sim-sync`.
- 2026-12-16: el primer push (`b13e805`) seguía en rojo en Actions: CI calcula `1fe9ea8012ec`, pero en Windows el hash sale `2ac07ae66a25` porque los archivos tienen CRLF. Causa: el hash depende de los saltos de línea.
- 2026-12-16: `simVersion()` normaliza CRLF a LF antes de hashear; el sello vuelve a `1fe9ea8012ec` (igual en Windows y en CI). `node --test tests/sim-sync.test.js` → 6 pass, 0 fail.
- 2026-12-16: `node --test tests/*.test.js` → 2526 pass, 0 fail (antes del cambio de normalización).

## Next
Nada pendiente en este cambio. Riesgo residual: un equipo sin `pnpm install` (que activa `core.hooksPath`) puede subir un cambio compartido sin sello; CI lo marcaría en rojo.
