---
author: Claude
branch: la-chaqueta-bionica
status: in-progress
---

# La Galaxia Arcoíris, de cero (hoyo 24, índice 23)

## Intención

El usuario rechazó por baja calidad los dos últimos mapas (La Galaxia Arcoíris y La Ruta de las Cascadas). Pidió
(2026-12-22) eliminar los dos, rehacer la Galaxia desde cero con Blender y dejar cancelado el del recorrido hasta tener
sus imágenes de referencia.

La Galaxia nueva es **una sola cinta continua** de arcoíris que flota en el espacio y acaba enroscándose como una galaxia,
con el hoyo en el núcleo. Está inspirada en las pistas arcoíris de los juegos de karts, sin nombres ni diseños ajenos. La
versión anterior eran seis plataformas unidas por puentes, sin texturas.

## Alcance

- Dentro: trazado y física, modelo de Blender, tema `galaxia`, tests y vista previa. Solo en Mapas (`mapsOnly: true`).
- Fuera: mesas online (sin migración ni despliegue), y el mapa de recorrido, que está cancelado.

## Zonas

| Zona | Qué se decide |
|---|---|
| Recta de salida | seguir la cinta o jugarse el salto: la rampa vuela por encima de la ola hasta el andén |
| Ola | curva y contracurva con un tramo sin barandilla |
| Andén | looping con acelerador, o el carril de abajo con un cometa que gira |
| Corte | saltar el hueco con la rampa o el paso estrecho de la derecha |
| Espiral | dos cuestas, dos tramos sin barandilla y un meteorito antes del núcleo |

## Cómo está hecho

`01-TOOLS/blender/galaxia/trazado.py` define la línea central una vez. De ella salen el contorno y los huecos que usa la
física (los escribe en `src/game/courses.js`, entre marcas) y `layout.json`, que usa Blender. Un test comprueba que coinciden.
Las alturas solo se ven; frenan las cuestas.

## Lista

- [x] Eliminar La Galaxia Arcoíris anterior y La Ruta de las Cascadas, con su tema, muros, sonido y tests
- [x] Trazado nuevo y dificultad medida
- [x] Modelo de Blender (fichero generado y test de presupuesto en verde; el diseño visual lo revisa Opus)
- [x] Tema, tests y vista previa (tema `galaxia`, `public/courses/course-24.webp` y `tests/galaxia-arcoiris.test.js` 10/10; el diseño lo revisa Opus)
- [x] Suite completa y build
- [ ] Cambios de diseño del mapa (tema, modelo, decorado): los hace Opus
- [ ] Prueba jugando (la hace el usuario)

## Evidencia

- Eliminación: suite completa, 2446 de 2446 en verde, sin restos en `src`, `supabase`, `scripts` ni `tests`.
- Dificultad (`node scripts/difficulty-lab.mjs "La Galaxia Arcoíris" --cell 1.2 --games 300`): media 11,98, mediana 12, mejor
  partida 5, sin embocar en 20 golpes 0,7 %. El salto lo toma el 23 % (media 11,69). Son jugadores simulados, no personas.
- La primera versión daba 17,3 de media y los rivales automáticos no la acababan (test `los rivales pueden terminar cada
  hoyo nuevo`): se ensanchó la cinta de 2,4 a 2,9 m, se acortaron los bordes abiertos, se pusieron aceleradores en las
  horquillas y se apartaron los obstáculos de la trazada.
- Alturas: un test recorre toda la superficie y no hay escalones (había cuatro cuñas en el borde de la espiral).
- Suite completa (`pnpm test`, 2026-12-22): 2573 de 2573 en verde.
- Test del mapa (`node --test tests/galaxia-arcoiris.test.js`): 10 de 10 en verde.
- Build (`pnpm build`): termina bien. Solo avisa de chunks mayores de 500 kB, como antes.

## Ajustes tras jugarlo (2026-12-26)

Pedidos por el usuario:

- [x] Salto más fácil y corto: rampa de 1,5 a 2,4 m, `lift` 0,92 a 0,5, `maxV` 6. Cae en la ola, ya no en el andén. Prueba: test del salto (3 posiciones x 4 fuerzas).
- [x] Aceleradores más fuertes: 7-9 pasan a 10-12 (el de la rampa sigue en 9,5: lo limita el `maxV`).
- [x] Sin inclinación alrededor del hoyo (`mounds`) y sin la arena pegada a él. Modelo regenerado en Blender.
- [x] Looping quitado, con su acelerador: la salida daba contra el chaflán del andén.
- [x] Par de 12 a 13: sin el embudo los rivales automáticos tardan unos 1,25 golpes más (48 partidas: 14,17 frente a 12,92 con embudo).
- [ ] Prueba jugando (la hace el usuario).

La tabla de zonas y la evidencia de arriba describen la versión anterior a estos ajustes.

## Siguiente

Opus: cambios de diseño del mapa. Después, la prueba jugando la hace el usuario.
