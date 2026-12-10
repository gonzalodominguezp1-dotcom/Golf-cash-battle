# Capas planas que parpadean (z-fighting) en los modelos de Blender

Problema que se repite en cada mapa con modelo glTF (estadio, casino…) y que casi siempre se arregla mal al primer intento: **dibujos planos pegados al suelo** (alfombras, filetes de oro, números, líneas del paño) que **parpadean** al mover la cámara, sobre todo en la vista general. Es *z-fighting*: dos superficies casi a la misma altura pelean por el buffer de profundidad.

## Lo que hacemos mal de primeras

- Subir el dibujo «un poco» (1-5 mm) y dar por arreglado. Con la cámara lejos (vista aérea, plano lejano a 500 m) no basta: sigue parpadeando.
- Meter **todas las capas en un mismo nodo/material** (p. ej. cuñas de color, aros de oro y números en `nocast_floor_lines`). El motor da el desplazamiento por **nodo**, así que dentro del nodo las capas siguen peleando entre sí.
- Dejar el suelo base (moqueta, asfalto) como nodo normal: no entra en el reparto de capas y el dibujo que va encima sigue peleando con él.

## Cómo se arregla (receta)

1. **Un nodo por capa y por altura**, con nombre `nocast_floor_<capa>`. `courseModel.js` (`layerFlatFloors`) ordena esos nodos por altura media y, a igual altura, por `FLOOR_ORDER` (`field, asphalt, road, rubber, roadpaint, kerbs, pitlines, lines, finish`; un nombre desconocido va el último) y les da un `polygonOffset` creciente: la de más arriba siempre gana. El motor solo lo aplica si el nombre empieza por `nocast_floor_`.
2. **El suelo base también va como `nocast_floor_field`** (la capa de más abajo, sin desplazamiento): así todo lo que va encima se ordena respecto a él.
3. **Separa además por altura**: 1-2 cm entre capas (no milímetros) y cada color/material propio en su nodo. Ejemplo del casino (`01-TOOLS/blender/casino/build_casino.py`): moqueta `field` (y -0,80) → alfombra roja `rug` (+1,2 cm) → filetes de oro `rugtrim` (+2,4 cm); en el paño, cuñas `roadpaint` (+1,2 cm) → aros y filetes de oro `lines` (+1,3…1,6 cm) → números `digits` (+1,8 cm).
4. El dibujo debe mirar hacia donde se ve (caras con la normal hacia arriba, `oface`) y no debe haber dos capas con la misma altura y el mismo nodo.
5. La vista general ya sube el plano cercano de la cámara con la distancia (`cameraNear`, `gestureRules.js`); no hace falta tocarlo, pero explica por qué un dibujo parpadea solo a veces.

## Cómo comprobarlo

- Captura con la cámara de la vista general (`lab.overview(true)` en `scripts/roulette-lab.html`) y otra rasante; dos capturas seguidas con la cámara quieta deben ser idénticas.
- Si un dibujo nuevo parpadea: ¿tiene su propio nodo `nocast_floor_*`? ¿está a más de 1 cm de lo que tiene debajo? ¿el suelo de debajo es `nocast_floor_field`?

## Historial

- Estadio: capas del suelo de la ciudad separadas 2-3 cm (ver `ftd/mapa-gran-estadio.md`).
- Casino (2026-12-10): la alfombra de entrada (filetes de oro) parpadeaba porque iba en el nodo `lines`, mezclada con las cuñas del paño, a 1 cm de una moqueta que no era capa plana. Arreglo: receta de arriba.
