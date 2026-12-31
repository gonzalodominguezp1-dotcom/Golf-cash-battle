# La Tumba del Faraón: contrato entre agentes

Manda la spec (`02-DOCS/wiki/sdd/specs/tumba-faraon.md`). Imágenes en `02-DOCS/attachments/tumba-faraon/` (lee su README). Trazado aprobado y **congelado**: `trazado.json`. Ejes: x a la derecha del plano, z hacia abajo, y arriba, metros.

## Quién escribe qué
| Agente | Ficheros |
|---|---|
| **Salas** | `comun.py`, `salas.py` (y los que parta), `build_tumba.py`, `monta.py`, `trazado.py` solo para `levels`, `model` y `minimap`, `courses.js` y su copia con `--courses` + `pnpm run sync:functions`, `render/courseModelRules.js`, `public/models/tumba-blender.glb`, `tests/tumba-modelo.test.js` |
| **Piezas** | `piezas.py`, `texturas.py`, `ver_piezas.py` |
| **Tema** | `themes.js`, `themeDecor.js`, `render/course.js`, `render/assets/*` (nuevos y altas), `GolfGame.js`, `src/lab/assets/*`, `tests/tumba-tema.test.js` |
| **Altas** | tests que cuentan mapas, `tests/tumba-mapa.test.js`, partir `tests/tumba-trazado.test.js` |

## Modelo o motor
- **Modelo:** césped de la pista con hilo dorado, bordillos, muros, columnas, arena, terreno, pirámide, foso, puente, cobra, tesoro, sarcófago, braseros sin llama.
- **Motor (Tema):** bloques con escarabajo, remolinos animados sobre cada `pit` con `kind: 'quicksand'`, llamas, rayo de sol, efecto del hoyo, banderín. El tubo de la cobra **no se ve**: la bola desaparece en la boca y sale en el tesoro.
- **Llamas:** el modelo lleva los puntos de fuego como los entiende `render/assets/fuegoModelo.js`.
- **Remolinos:** el modelo deja la arena a la altura de la pista y un hueco circular exacto en cada `quicksand`; el motor lo rellena con un embudo.
- **Bloques:** el modelo deja en el muro el nicho de donde sale cada uno (0,8 m de ancho; se esconde del todo) y el hueco de 0,3 m de enfrente.

## `piezas.py`
Cada función devuelve una lista de `dict(tipo, p, n, uv, c, t)`: `p`, `n` (N,3), `uv` (N,2), `c` (N,3) color lineal, `t` (M,3) índices. Local, base en y=0, centrada en x y z, mirando a +z, **cerrada** (sin caras que falten por detrás ni por debajo si se ve).

`chacal()` 2,4 m de largo con pedestal · `cobra()` cabeza alzada ~3 m, boca abierta mirando a +z cuya abertura libre tiene 0,9 m de ancho y nace en y=0 · `sarcofago()` 2,4 x 1,2 con tarima y escalones · `cofre(abierto)` · `monton_oro(r, semilla)` · `vasija()` · `columna(alto, r)` capitel de loto · `brasero()` · `palmera(alto, semilla)` · `escarabajo_alado(ancho)` relieve · `friso(ancho, alto, cual)` cual 0-2 (lámina 11) · `roca(r, semilla)` · `cascote(semilla)`

`tipo`: `sillar`, `losa`, `arena`, `cesped`, `friso` (con textura); `lapis`, `turquesa`, `oro`, `ebano`, `rojo`, `verde`, `oscuro`, `luz` (color liso). `texturas.py` escribe las texturas y exporta `METROS = {tipo: lado en m}`.

## Presupuesto
5 MB y 250.000 triángulos: piezas ya colocadas, 110.000; salas y terreno, 140.000. Texturas: 1,6 MB en total.

## Reglas que ya nos han costado rondas
- Suelos: `02-DOCS/wiki/harness/capas-planas-parpadeo.md`. Un nodo `nocast_floor_*` por capa, 1-2 cm entre capas.
- Muros con grosor y cara por los dos lados, tapas y extremos cerrados. Sin rendijas: las piezas se solapan 2 cm o comparten vértices.
- Salida y hoyo libres: el suelo del modelo no los tapa. Nada de techo sobre la pista; la pirámide se ve **cortada**, como en la maestra. Muros del lado de la cámara bajos (0,5 m o menos) donde taparían la bola.
- Todo muro de la física se ve; ningún muro visible sin física dentro de la pista.
- Nada flota: todo apoya o se hunde 2 cm.
