---
author: Chakets (la-chaqueta-bionica)
branch: la-chaqueta-bionica
status: done
---

# Sala en escritorio: ancho y fondo completos

## Intent
En escritorio (≥900 px) la sala debe ocupar toda la ventana, como matchmaking: fondo a pantalla completa en horizontal y vertical, y las cajas con el mismo ancho que la pantalla de matchmaking. Móvil no cambia.

## Scope
- `src/screens/sala.css`: regla `@media (min-width: 900px)` para `.screen.sala` y `.sala .sala-body`.
- `tests/layout-desktop-sala.test.js`: fija la regla de escritorio y que no aparezca fuera de su `@media`.

## Checklist
- [x] Sala ocupa todo el ancho en escritorio: prueba `layout-desktop-sala` («ocupa todo el ancho y alto»).
- [x] Fondo cubre el alto completo: `min-height: 100dvh` en la misma regla, misma prueba.
- [x] Cajas con el mismo padding lateral que matchmaking (32 px): misma prueba.
- [x] Móvil sin cambios: prueba «fuera de su @media».
- [ ] Revisión visual en escritorio y móvil: la hace la persona (ver Next).

## Evidence
- `pnpm exec node --test tests/layout-desktop-sala.test.js tests/layout-desktop-lobby.test.js tests/screen-sala.test.js` → 41 pass, 0 fail.

## Next
- Comprobar en escritorio (ventana ancha y alta): el fondo llega a los bordes y las cajas miden lo mismo que la pantalla de matchmaking.
- Comprobar en móvil: nada cambia.
