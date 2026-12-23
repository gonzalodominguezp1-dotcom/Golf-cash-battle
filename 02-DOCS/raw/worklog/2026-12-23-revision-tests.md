# Worklog 2026-12-23 — Revisión de la suite de tests

- **Qué hicimos:** los tests describen los 17 hoyos en juego; fuera los que se probaban a sí mismos, los duplicados y los de `vfx/` y `portalState`.
- **Resultado:** de 2599 a 2476 tests y de 438 s a 66 s, sin fallos ni saltados.
- **Decisiones de la persona:** no tocar los tests de Islas en las Nubes; quitar los de `vfx/` y `portalState`.
- **Ficheros clave:** tests/, sobre todo `round-tree-env` (determinismo común), `courses`, `rock-env`, `decor-env`.
- **Siguiente:** nada pendiente; la persona confirmó borrar también `src/game/render/vfx/`. Detalle en [la ficha](../../wiki/ftd/revision-tests.md).
