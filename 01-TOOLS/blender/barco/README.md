# El Barco del Kraken en Blender

Python con `numpy scipy shapely pillow` y Blender 5 instalado (variable `BLENDER` si no está en Archivos de programa). Desde la raíz:

```
python 01-TOOLS/blender/barco/trazado.py --courses      # si cambia la pista; después, pnpm run sync:functions
python 01-TOOLS/blender/barco/build_barco.py            # escribe public/models/barco-blender.glb
python 01-TOOLS/blender/barco/build_barco.py --fotos F  # además, fotos de comprobación en la carpeta F
```

- `trazado.py`: la pista y la física. `texturas.py`: texturas calculadas. `comun.py`: mallas y nodos.
- `casco.py`: casco, cubiertas, brecha, pasarela y bordillos. `cosas.py`: palos, velas, timón, carga y cabeza del kraken.
- `monta.py`: corre dentro de Blender; materiales, glb y fotos. Las mallas se hacen fuera porque su Python no trae shapely.
- `fotos.mjs`: coloca en las fotos los tentáculos con el código del juego (`src/game/render/assets/kraken.js`). El golpe
  sale cuadro a cuadro con `--vistas 'golpe_*,golpeb_*'` (de lado y desde la cámara de juego).
- Los tentáculos y el mar no están en el glb: los dibuja `kraken.js`. Tras cambiar el modelo, rehacer la miniatura con
  `node scripts/capture-course-previews.mjs "El Barco del Kraken"`.
