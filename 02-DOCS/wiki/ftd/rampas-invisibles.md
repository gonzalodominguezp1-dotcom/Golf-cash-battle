---
author: Chakets
branch: claude/zealous-mendel-win5jk
status: done
---

# Rampas de salto invisibles

## Intención

El usuario ve transparentes los saltos, búnkeres y otros elementos.

## Causa

Three.js no escribe las definiciones de sombreador que valen `false`. Desde `9caae90`, `rampas.js` definía
`RAMP_TIMBER: false` en toda rampa que no fuera de tablones: el sombreador no compilaba y la rampa no se pintaba.
No venía de los minimapas: el error salía igual sin ellos.

## Arreglo y evidencia

- [x] `RAMP_TIMBER` vale 1 o 0. Prueba nueva en `tests/rampas.test.js`: falla antes y pasa después.
- [x] Los 19 hoyos cargados con el juego real en calidad Alta (Chromium sin GPU): sin errores de sombreador.
- [x] Rampas visibles en El Templo de la Selva.
- [ ] Búnkeres y otros elementos: en Chromium sin GPU se veían; falta confirmarlo en el dispositivo del usuario.
