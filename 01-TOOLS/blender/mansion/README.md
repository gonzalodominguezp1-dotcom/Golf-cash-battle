# La Mansión Encantada en Blender

Con Python 3.13: `pip install bpy numpy scipy shapely pillow`. Desde la raíz:

```
python 01-TOOLS/blender/mansion/trazado.py --courses      # si cambia la pista; después, pnpm run sync:functions
python 01-TOOLS/blender/mansion/build_mansion.py          # escribe public/models/mansion-blender.glb
```

- `trazado.py`: la pista y la física. `comun.py`: mallas, materiales y nodos. `texturas.py`: texturas calculadas.
- `exterior.py`, `exterior_piezas.py`: cementerio, jardín y terreno. `casa.py`, `casa_base.py`, `casa_fachada.py`: la casa.
- `--solo casa` o `--solo exterior` construye una parte.
