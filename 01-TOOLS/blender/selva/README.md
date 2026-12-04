# Selva (Blender)

Modelo visual del hoyo **La Selva Esmeralda** (tema `jungle`), hecho con un script bpy reproducible.
Sale en `public/models/selva-blender.glb`, que el hoyo carga con `model: { url, hide }` en `src/game/courses.js`.
Solo es dibujo: la física sigue en `courses.js`.

## Regenerar

```bash
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/selva/export_layout.mjs            # o: ... "La Selva Esmeralda"
# 2. modelo + glb + .blend (bpy 5.x como módulo; ~5 s)
python3 01-TOOLS/blender/selva/build_selva.py
# con imágenes de comprobación (Cycles CPU, ~1 min por vista)
python3 01-TOOLS/blender/selva/build_selva.py --render /tmp/selva --only-render overview,tee,top,back
```

Con Blender instalado: `blender -b -P 01-TOOLS/blender/selva/build_selva.py -- [opciones]`.
`selva.blend` se sobrescribe en cada pasada: no lo edites a mano, cambia el script.

## Qué hay en el glb

| Nodo | Qué es |
|---|---|
| `nocast_floor` | césped a cuadros de 1 m sobre el outline, y = 0, con el agua y la copa (radio 0.24) recortadas |
| `vis_wall_NN` | un muro por segmento (orden de `wallSegmentsOf`): sillares de arenisca, alto 0.36, medio grosor 0.15 |
| `vis_wallcorner_posts` | pilares en los extremos de los muros (la pared de la física tiene extremos redondos) |
| `nocast_wall_ao` | sombra de contacto al pie de los muros |
| `nocast_anim_water_NN` / `nocast_water_basin_NN` | agua del hoyo a y = -0.03 y su cubeta |
| `nocast_sand`, `vis_ramp_NN` | arena (y = 0.004) y rampas de tablas (suben `h` a lo largo de `dir`) |
| `anim_leaves_*` | palmeras y árboles cercanos; origen en la base del tronco (el motor los balancea) |
| `vis_env_ruins`, `vis_env_far_trees`, `nocast_env_flora`, `nocast_ground` | templo, cascada, rocas, selva y suelo alrededor (r ≈ 135 m) |
| `nocast_anim_water_fall`, `nocast_anim_water_pool`, `nocast_anim_water_stream`, `nocast_torch_flames` | cascada que alimenta el río (V a lo largo de la caída), poza, arroyos que entran y salen del campo y llamas |

Reglas: ejes del juego (x, z) = Blender (x, -z); +Y arriba al exportar. Sin Draco ni meshopt (la CSP no deja wasm):
el script cuantiza normales (BYTE, `KHR_mesh_quantization`) y colores (UNSIGNED_BYTE). Presupuesto: ≤ 3 MB y ≤ ~60k
triángulos. El decorado va fuera del outline: a menos de 4.5 m del contorno nada pasa de ~0.6 m (la cámara de
seguimiento va hasta ~4 m por detrás de la bola), lo alto al fondo y detrás del tee nada alto.
