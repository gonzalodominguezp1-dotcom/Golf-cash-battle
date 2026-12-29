---
author: Chakets
branch: claude/zealous-mendel-win5jk
status: done
---

# Minimapas en los mapas grandes

## Intención

Poner a los mapas grandes el mismo minimapa que Islas en las Nubes, El Gran Cañón y El Umbral Rúnico.

## Alcance

- Dentro: `minimap: true` en El Templo de la Selva, El Santuario Celestial, El Gran Estadio, La Estación Orbital y
  La Galaxia Arcoíris (criterio: par 9 o más). El sello y las copias del servidor, regenerados.
- Fuera: El Valle de los Molinos Perdidos (solo está en `la-yuinta-mangante`), hoyos de par 6 o menos y desplegar la
  función `submit-hole`.

## Evidencia

- `pnpm test`.
- Captura del minimapa de los cinco hoyos con el juego real (Chromium sin GPU, 1280×800, ampliado): se ven pista,
  ruta, salida y bandera. No se ha probado en un móvil real.
