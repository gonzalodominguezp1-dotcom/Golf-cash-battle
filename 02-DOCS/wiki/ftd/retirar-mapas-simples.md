---
author: Chakets
branch: la-chaqueta-bionica-limpia-mapas
status: done
---

# Retirar los mapas más sencillos

## Intent
Quitar del juego Zigzag, Bloques, La Herradura, Molinos de Noche, Las Tuberías, El Molino del Prado, El Abismo y Cyberpunk2078.

## Scope
Huecos 0, 2, 5, 9, 10, 12, 13 y 14 a `null`, sus miniaturas, migración de `retired_courses` con devolución de las mesas abiertas que los lleven, copia de `submit-hole` y tests. El motor (molinos, loopings, portales, tubos), los temas y el decorado se quedan.

## Checklist
- [x] Hoyos retirados en cliente y en la copia del servidor. Prueba: `sim-sync` y `determinism` en la suite.
- [x] Migración `20261226120000_retirar_hoyos_simples.sql`. Prueba: tests de `tiebreak` (mismos índices y mismo pool).
- [x] Tests: los de física y dibujo usan `ANTES` de `tests/helpers/catalog.js`. Prueba: `pnpm test` → 2546 pass, 0 fail; `pnpm build` correcto.
- [ ] Aplicar la migración y desplegar `submit-hole` junto con el juego (pide permiso).
- [ ] Comprobación en el navegador (la hace el usuario).

## Evidence
- Sorteo de partidas: quedan los huecos 11, 15, 16, 17, 19, 20, 21 y 22.
- El laboratorio ya no tiene maqueta de molino: ningún hoyo en juego usa esa pieza.

## Next
Commit, subida y despliegue, cuando el usuario lo pida.
