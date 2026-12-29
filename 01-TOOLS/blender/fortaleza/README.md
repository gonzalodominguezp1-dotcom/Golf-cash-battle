# La Fortaleza de los Espectros en Blender

Python con `numpy scipy shapely pillow` y Blender 5 instalado (variable `BLENDER` si no está en Archivos de programa). Desde la raíz:

```
python 01-TOOLS/blender/fortaleza/trazado.py --courses          # si cambia la pista; después, pnpm run sync:functions
python 01-TOOLS/blender/fortaleza/build_fortaleza.py            # escribe public/models/fortaleza-blender.glb (menos de 1 min)
python 01-TOOLS/blender/fortaleza/build_fortaleza.py --fotos F  # además, fotos en la carpeta F (cámaras en vistas.json)
python 01-TOOLS/blender/fortaleza/build_fortaleza.py --solo isla,exterior --sin-ao --glb F/x.glb --fotos F   # una parte, deprisa
```

- [CONTRATO.md](CONTRATO.md): qué pone el modelo y qué pone el juego. `trazado.py`: la pista y la física.
- `comun.py`: mallas, pátina y nodos. `piezas.py`: lo que se repite. `texturas.py`: texturas calculadas.
- `exterior.py`: murallas, portón, calzada, torre alta y arbotantes. `isla.py`: roca. `patio.py`: patio, cima y puente roto.
  `interior.py`: galería, sala, torre, mazmorra, bóvedas y tejados. `suelos.py`: losas, ribetes y líneas.
- `comprueba.py`: el build falla si un muro de la física no tiene pieza, si algo visible invade la pista o si la altura no
  es la del juego. También falla por encima de 250.000 triángulos o 5 MB.
- `monta.py`: corre dentro de Blender; oclusión, materiales, glb y fotos.
- El tono de la piedra es `TONO` en `comun.py`. Decídelo con las luces del juego: en las fotos de Blender sale más claro.
- Tras cambiar el modelo: `node scripts/capture-course-previews.mjs "La Fortaleza de los Espectros"` rehace la miniatura.
