# 2026-12-28 · El Barco del Kraken

- Hecho: hoyo 30 completo (trazado, tema, modelo, tentáculos, mar, miniatura y tests). Ficha: `02-DOCS/wiki/ftd/mapa-barco-kraken.md`.
- Decisión: tentáculos como `windmills` con otro dibujo, en vez de física nueva; `half` opcional en la puerta.
- Aprendido: los rivales necesitan que cada punto de paso vea al siguiente; con los primeros no terminaban. También dibujan la línea del minimapa.
- Aprendido: la miniatura usa el render del juego; ahí se vio que el mar se fundía con el cielo desde lejos y que la madera salía lavada.
- Pendiente: jugarlo en el navegador y en un móvil.

## Ajustes tras probarlo

- Hecho: tentáculos remodelados, golpe en onda, mástiles sólidos en el mapa completo, sonido del golpe y música en dos capas.
- Aprendido: la punta rara venía de repartir los huesos por punto de la curva y no por metros, y de que atravesaba el bordillo y la rejilla.
- Aprendido: si la punta sigue enroscada al caer, toca el suelo antes que el centro; hay que desenroscarla durante la caída.
- Decisión: música en JavaScript puro, sin WebAudio, para medirla en Node y calcularla en un Worker.
- Pendiente: oírla. Se ha medido volumen, costura y espectro, pero nadie la ha escuchado.
- Hecho: las velas se ven también en el mapa completo, translúcidas donde tapan el recorrido, la bola o el hoyo.

## Revisión visual en el navegador

- Hecho: aviso de la vista del mapa en dos líneas si no cabe, foques fuera, pasarela libre del tentáculo gigante, rendija de las escaleras cerrada, mar más limpio desde lejos.
- Aprendido: el tentáculo gigante asomaba 4 cm por encima de las tablas de la pasarela; se mide con los vértices ya deformados, no a ojo.
- Aprendido: con el panel del navegador oculto el juego casi no avanza; hay que comprobar `g.t` o `g.tick` antes de dar por buena una prueba.
