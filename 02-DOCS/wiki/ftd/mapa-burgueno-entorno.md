---
author: Chakets
branch: claude/youthful-cori-02x22k
status: in-progress
---

# Circuito Ángel Burgueño: entorno nuevo (modo carrera)

## Intención

El usuario pide el circuito a la altura de [Nürburgring corto](mapa-nurburgring-corto.md) o mejor. Solo cambia el entorno:
trazado, turbos y tiempos quedan igual (`kartTrack.data.js` no se toca, los récords siguen valiendo).

## Decisiones

- Identidad propia: karting español en campo seco (boxes de cal y teja, molinos, pueblo blanco, feria, cortijo, olivar,
  plaza de toros), sin repetir los elementos de Nürburgring. Marcas inventadas.
- `build_burgueno.py` genera el modelo; `build_karting.py` queda como módulo de piezas de pista para los dos circuitos.
- Contenido y medidas de dibujo: `01-TOOLS/blender/karting/README.md`.

## Pendiente

- [x] Visto bueno del usuario; en `main`, fuera de las mesas
- [ ] En calidad Baja las lomas quedan ralas
- [ ] Fps en un móvil de verdad
