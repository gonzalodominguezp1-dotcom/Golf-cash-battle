---
author: Chakets
branch: claude/youthful-cori-02x22k
status: in-progress
---

# Circuito Ángel Burgueño: entorno nuevo (modo carrera)

## Intención

El usuario pide el circuito a la altura de [Nürburgring corto](mapa-nurburgring-corto.md) o mejor. Solo cambia el entorno:
el trazado queda igual.

## Decisiones

- Identidad propia: karting español en campo seco (boxes de cal y teja, molinos, pueblo blanco, feria, cortijo, olivar,
  plaza de toros), sin repetir los elementos de Nürburgring. Publicidad: ver [carreras-publi-propia](carreras-publi-propia.md).
- `build_burgueno.py` genera el modelo; `build_karting.py` queda como módulo de piezas de pista para los dos circuitos.
- Contenido y medidas de dibujo: `01-TOOLS/blender/karting/README.md`.

- **7 turbos** (eran 9): el usuario pidió quitar los dos más juntos. Son los carteles 7 y 8, a 8,9 m en línea recta.
- **Rivales atascados:** un turbo podía llevar al bot más allá de los puntos que mira y se quedaba buscando una curva pasada.
  Con 9 turbos acababan a tiempo 110 de 200; con 7, 7 de 200. `Bot.#followLap` (`bots.js`, solo en carrera) sigue la vuelta
  mientras rueda: acaban 100 de 100 en los dos circuitos, con mediana de 1:21 (Burgueño) y 0:44 (Nürburgring, entonces con 15 turbos).

## Pendiente

- [x] Visto bueno del usuario; en `main`, fuera de las mesas
- [ ] Con los rivales ya sin atascos, comprobar jugando si la dificultad es la buena
- [ ] En calidad Baja las lomas quedan ralas
- [ ] Fps en un móvil de verdad
