---
author: Chakets
branch: la-chaqueta-bionica
status: in-progress
---

# Circuitos de carrera: solo publicidad de Golf Cash Battle y sin pintadas en el suelo

## Intención

En Nürburgring corto y Ángel Burgueño, los carteles publicitarios solo anuncian Golf Cash Battle y se quitan los textos de
colores pintados en el asfalto.

## Alcance

- Vallas, rótulos de los portones de garaje y laterales de los tráileres: Golf Cash Battle (`01-TOOLS/blender/nurburgring/publi.py`).
- Nodo `nocast_floor_graffiti` fuera de los dos modelos y de sus generadores.
- Se quedan los rótulos que no son publicidad: nombre del circuito, TURBO, números de curva, puestos, pancartas de
  aficionados y pantallas.
- Los `.glb` se han editado directamente (atlas y nodo), sin regenerar el escenario. Los `.blend` son los de antes: se
  actualizan al volver a ejecutar los generadores.

## Comprobación

- [x] Atlas de los dos modelos revisados a ojo.
- [x] `pnpm test`: 2546 de 2546.
- [x] `pnpm build` correcto y los dos modelos cargan con GLTFLoader, sin nodo de graffiti.
- [ ] Verlo en el juego (lo hace el usuario).
