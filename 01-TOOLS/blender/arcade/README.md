# Salón Arcade: escenario de Blender

Genera `public/models/arcade-blender.glb` a partir de `trazado.json`: el suelo y la plataforma del campo, y la ciudad de máquinas recreativas. Todo sale de código con semilla fija.

Hace falta Blender 5.2, Node y un Python del sistema con `numpy`, `scipy`, `Pillow` y `shapely`. Desde la raíz del repo, en Git Bash:

```bash
BL="/c/Program Files/Blender Foundation/Blender 5.2/blender.exe"
D=01-TOOLS/blender/arcade
TMP_ARCADE=/c/ruta/temporal        # fuera del repo

"$BL" -t 4 -b -P $D/build_arcade.py -- --tmp $TMP_ARCADE                 # escribe public/models/arcade-blender.glb
"$BL" -t 4 -b -P $D/comprobar.py -- --glb public/models/arcade-blender.glb --tmp $TMP_ARCADE
"$BL" -t 4 -b -P $D/ver_arcade.py -- --glb public/models/arcade-blender.glb --tmp $TMP_ARCADE --out $TMP_ARCADE/ver
```

El mapa de luz se hornea con Cycles, en la tarjeta gráfica si hay OptiX. Para probar rápido: `--muestras 64 --sin-texturas`.

| Archivo | Qué hace |
|---|---|
| `trazado.py`, `trazado.json` | El trazado del hoyo: la única fuente de medidas |
| `malla.py` | Suelo, chevrones y borde de la plataforma, con las alturas del motor (`altura_motor.mjs`) |
| `texturas.py` | El atlas de la ciudad, las fichas, el sol, el cielo y el suelo del campo |
| `tono.py` | El tono del motor (ACES) y su inversa, y los números de la bruma |
| `piezas.py` | Cajas, tubos, bolas, botones, mandos y muebles recreativos |
| `ciudad.py` | La ciudad entera: máquinas, torres, calles, río, raíles y rutas de los coches |
| `build_arcade.py` | Monta el campo, hornea la luz, exporta y comprime |
| `camaras.py`, `comprobar.py` | Triángulos, peso, nodos, altura del suelo, aire de las cámaras y río a la vista. `--contra` compara dos exportaciones |
| `ver_arcade.py` | Renders con bultos en lugar de lo que dibuja el motor. `--vistas`, `--escala`, `--webp` |

## Cómo se pinta en el juego

La ciudad no recibe las luces del motor. Lleva un atlas (`arcade_ciudad`; el alfa dice qué brilla) y un mapa de luz en el segundo juego de UV, que en el glb viaja como textura de oclusión. `src/game/render/assets/ciudadArcade.js` los junta, añade la bruma y mueve las bolas y las fichas sueltas. Sin ese módulo la ciudad se ve casi negra.

Los datos que necesita van en la propiedad `ciudad` del nodo raíz: recorridos de los raíles, río, cascada y colores de la bruma.

## Cuidado con

- El suelo se llama `nocast_suelo_*`, no `nocast_floor_*`. Con ese prefijo el motor adelanta las capas según su altura media, y como el campo sube a 1,2 m taparía la placa, la salida y la arena.
- El dorado es solo del río y la cascada. Las pantallas llevan dibujos de píxeles propios: sin texto, logos ni personajes.
- Si cambia `trazado.json`, el campo se rehace solo, pero las máquinas y los raíles tienen sitio fijo en `ciudad.py`. `comprobar.py` avisa si algo queda en medio.
- El puente no lleva muros: `malla.py` saca su sitio del hueco entre los dos `pits`, corta la losa justo donde el motor deja caer la bola y pone una línea ámbar a ras de suelo (nada por encima de y = 0).
- El mapa de luz horneado en la tarjeta gráfica cambia en el ruido de una vez a otra. La geometría y las demás texturas salen idénticas (`--contra` lo comprueba).
