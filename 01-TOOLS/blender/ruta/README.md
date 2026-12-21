# Ruta de las Cascadas (Blender)

Decorado del hoyo **La Ruta de las Cascadas** (tema `meadowDay`), hecho con un script bpy reproducible.
Sale en `public/models/ruta-blender.glb`, que el hoyo carga con `model: { url, hide: [] }` en `src/game/courses.js`.
Solo es dibujo: la física sigue en `courses.js`.

El motor lo pone casi todo: el césped con sus terrazas (`levels` y cuestas locales), los muros (de contención: suben
con las terrazas), el agua del campo (a la altura de su terraza), rampas, setas, el molino, el tronco y el roble.
Blender pone **solo lo de alrededor**, sin ocultar nada del motor.

## Regenerar

```bash
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/ruta/export_layout.mjs "La Ruta de las Cascadas"
# 2. modelo + glb + .blend (bpy 5.x como módulo; ~3 s)
python3 01-TOOLS/blender/ruta/build_ruta.py
```

Sin Blender instalado vale `pip install bpy==5.3.1` en un entorno de Python 3.13.
Con Blender: `blender -b -P 01-TOOLS/blender/ruta/build_ruta.py --`.
`ruta.blend` se sobrescribe en cada pasada: no lo edites a mano, cambia el script.
Para ver el resultado en el juego: `node scripts/hole-shots.mjs "La Ruta de las Cascadas" <carpeta>`.

## Qué hay en el glb

| Nodo | Qué es |
|---|---|
| `vis_rocks` | rocas al pie de los muros de contención altos, en los huecos entre tramos y el cantil de la cascada grande |
| `vis_pines`, `vis_trunks` | pinos bajos en los huecos (nunca más altos que el tramo de arriba) y el pinar de alrededor (a más de 4,8 m) |
| `nocast_plants` | helechos y flores de los huecos |
| `nocast_anim_water_fall_cascadas` | la cascada del río del segundo tramo (cae al vacío) y la del cantil del fondo |
| `nocast_anim_water_arroyos` | pozas y arroyos: el del hueco entre el segundo y el tercer tramo y el que baja junto a la cabaña |
| `nocast_anim_water_espuma` | espuma al pie de las cascadas |
| `vis_cabin`, `vis_roof` | la cabaña de troncos junto al arroyo |
| `vis_anim_spin_wheel` | la rueda de agua (el motor la gira; su eje es el Z local del glTF) |

Reglas: ejes del juego (x, z) = Blender (x, -z); +Y arriba al exportar. Sin Draco ni meshopt: el script cuantiza
normales y colores (`KHR_mesh_quantization`). Terreno del motor dentro de la maqueta a y = -0,4 (`GROUND`).
Presupuesto: ≤ 3 MB y ≤ ~60k triángulos (hoy ~18k y ~1 MB).
