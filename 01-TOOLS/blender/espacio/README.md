# Estación Orbital (Blender)

Modelo visual del hoyo 22 **La Estación Orbital** (tema `space`). Lo hace un script bpy reproducible.
Sale en `public/models/espacio-blender.glb`, y el hoyo lo carga con `model: { url, hide, ceilingY }` en `src/game/courses.js`.
Es solo dibujo: la física sigue en `courses.js`.

Hay tres módulos y un ensamblador:

- `station.py` (plataforma): la estación entera y el kit de geometría.
- `cosmos.py`: sol, Tierra con satélites, gigante anillado con cinturón de asteroides, planeta azul y cielo estrellado.
- `ships.py`: las naves, el tráfico (`populate_traffic`) y las naves aparcadas (`make_fighter`, `make_shuttle`).
- `build_espacio.py`: lee `layout.json`, construye las tres partes, exporta y empaqueta el glb, guarda `espacio.blend` y saca los renders.

Si `cosmos.py` o `ships.py` faltan o fallan, sale un aviso y el resto se construye igual. En lugar de las naves de `ships.py`, la bahía y los brazos de atraque llevan una lanzadera sencilla de reserva.

En este hoyo, **Blender dibuja el suelo**: la cubierta de paneles con huecos exactos en la copa (r 0,26) y en los pits.
El motor quita su suelo y sus laterales (`hide: ['floor', 'banks', 'terrain', 'decor', 'backdrop']`).
El motor sigue poniendo los muros de neón, las placas de gravedad, los propulsores, la rampa, los orbes, los brazos de radar, los droides, el portal, el hoyo con su aro y el pozo de cada pit.

## Regenerar

```bash
# 1. trazado del hoyo (courses.js -> layout.json): la física manda
node 01-TOOLS/blender/espacio/export_layout.mjs
# 2. modelo + glb + .blend (~3-4 min con cosmos y naves; ~3 s con --no-cosmos --no-ships)
blender -b -P 01-TOOLS/blender/espacio/build_espacio.py --
# con renders de comprobación (Cycles CPU, pocas muestras + denoise; EEVEE no arranca sin GPU)
blender -b -P 01-TOOLS/blender/espacio/build_espacio.py -- --render <carpeta> --only-render tee,side,overview,cup,pit,below --samples 16
```

Si no existe `layout.json`, se usa un rectángulo provisional de 20 x 45 m.
`espacio.blend` se sobrescribe en cada pasada: no lo edites a mano; cambia el script.
Cada vez que cambian el contorno, la copa o los pits en `courses.js`, hay que regenerar el glb, porque la cubierta lleva esos recortes.

## Qué hay en el glb (parte de la estación)

| Nodo | Qué es |
|---|---|
| `nocast_floor_field` | Cubierta a Z = 0 en paneles de 2 m (tesela del atlas con juntas, remaches y tapas de registro). La calle de juego es de pizarra azulada; el delantal (3,6 m alrededor) es gris claro con rejillas. Lleva huecos exactos en la copa (r 0,26) y en los pits (el `pitRect` del motor). |
| `nocast_floor_roadpaint` | Capa a +1,2 cm: franjas de aviso amarillas y negras por el borde de la cubierta y en el umbral del hangar. |
| `nocast_floor_lines` | Capa a +2,4 cm: plataforma de salida (círculo, corchetes y el número 22), diana de atraque alrededor de la copa, flechas y círculos de aterrizaje en el delantal. No pinta bajo las piezas del motor. |
| `nocast_floor_lights` | Capa a +3,2 cm: luces empotradas (cian) junto al contorno, alrededor de los pits, en el borde de la cubierta y alrededor de la salida. |
| `nocast_station_edge*`, `nocast_station_portholes` | Canto de la plataforma (2,4 m): labio con tira de luz, banda de chapas con ojos de buey encendidos, chaflán y panza con agujeros bajo los pits. Bajo cada pit hay un collarín con un aro de luz. |
| `nocast_station_under*`, `nocast_station_core_glow`, `nocast_station_thrust_glow`, `nocast_station_beacons_low` | Debajo: retícula de vigas, celosías, núcleo del reactor (cono escalonado con aros de luz y antena), tanques con cinchas y tuberías, antenas colgantes con balizas, propulsores de posición en las esquinas y tres motores principales en la popa. Bajo los pits no hay nada (margen de 1,5 m), así que se ve el espacio. |
| `vis_station_rails`, `nocast_station_bollard_glow*` | Barandilla de 0,52 m a 0,25 m del borde, balizas de 0,5 m con luz, y cajas y equipos bajos en el delantal. Todo lo que está a menos de 4,5 m de la pista mide como mucho 0,55 m. |
| `nocast_hangar_*`, `nocast_ceil_hangar*` | Hangar de la salida. Sus paredes están a 5 m del contorno de la bocana (las costillas, a 4,65 m), con costillas, tiras de luz, puertas de servicio y un ventanal de control al fondo. El techo (`nocast_ceil_*`), con focos, grúa puente y equipos, se oculta en la vista aérea (`model.ceilingY: 7`). |
| `nocast_pods*` | Plataformas satélite octogonales y pasarelas de rejilla con barandilla baja. |
| `nocast_tower*` | Torre de control: fuste con tiras de luz, cabina de ventanales encendidos, cúpula de radar, mástil con balizas rojas y ascensor exterior. |
| `nocast_bay*`, `bay_ship` | Bahía de hangar abierta hacia la pista: suelo con marcas, interior iluminado, ventanal de control, grúa pórtico y un caza aparcado de `ships.py` (con tren de aterrizaje). |
| `nocast_habitat*` | Módulos habitables: nudo esférico, tres cilindros con filas de ventanas, una torre con cúpula y una parabólica. |
| `nocast_comms*`, `nocast_radar_mast`, `nocast_anim_orbit_radar` | Gran parabólica en horquilla y un radar que gira (`orbit_speed` 0,9). |
| `nocast_solar_*` | Dos alas de paneles solares (tesela de células del atlas) en celosías orientadas al sol. |
| `nocast_dock_*`, `docked_ship_*` | Dos brazos de atraque por delante del hoyo, con pasillo con ventanas, collarín de luz y lanzadera atracada (`ships.py`, alas abiertas y por debajo de la cubierta: no tapa el fondo). |
| `nocast_anim_orbit_ring` → `nocast_ring_*` | Anillo habitable a lo lejos (radio 26 m) que gira despacio (`orbit_speed` 0,06). |
| `nocast_anim_bob_drone` | Dron de mantenimiento que flota junto a la bahía. |

`cosmos.py` y `ships.py` describen sus propios nodos en la cabecera de cada fichero.

## Reglas

- **Ejes.** Un punto del juego (x, z) es (x, -z) en Blender. Al exportar, +Y queda arriba.
- **Sin Draco ni meshopt.** La CSP no deja usar wasm. `pack_glb` aligera el glb con `KHR_mesh_quantization`:
  - posiciones a SHORT normalizado, con escala uniforme en un nodo hijo `q`;
  - normales a BYTE;
  - colores a UNSIGNED_BYTE;
  - UV a UNSIGNED_SHORT; si salen de 0 a 1 (naves), con `KHR_texture_transform` (offset y escala por material);
  - fuera las UV de los materiales sin textura;
  - índices a 16 bits;
  - imágenes: JPEG a calidad 80 y PNG con alfa a paleta de 256 colores, solo si así pesan menos (sin WebP: el motor
    no lo carga).
- **Caras.** Cada cara mira hacia donde se ve, con `oface` o con primitivas orientadas.
- **Capas planas.** Cada capa va en su nodo `nocast_floor_*`, separada por 1,2 cm o más (ver `02-DOCS/wiki/harness/capas-planas-parpadeo.md`).
- **Cámara.** A menos de 4,5 m del contorno nada pasa de ~0,55 m. El script comprueba y escribe la distancia libre de cada plataforma satélite.
- **Presupuesto.** El glb entero debe quedar en ≤ 150k triángulos y ≤ 4 MB. El script escribe las cifras en cada pasada y avisa si se pasa.
  A 2026-12-15: 3,88 MB (0,88 MB de imágenes), 135,5k triángulos dibujados (97k únicos); la estación, 34,2k.
- **Ensamblado.** La nave capital de `populate_traffic` se corre 200 m hacia -X: desde el hoyo mirando atrás tapaba Neptuno.
- **Encuadre desde la salida.** La cámara del juego tiene 55 grados verticales y mira ~14,6 grados hacia abajo, así que solo ve el cielo de 0 a ~13 grados de elevación.
  - `build_espacio.py` pasa a `cosmos.build_cosmos` el Sol en acimut -24 y elevación 6. El acimut se mide desde +Y de Blender (el eje de tiro) hacia +X. En coordenadas del juego, `sunDir` es (-0,405; 0,105; -0,909).
    - Más arriba o más a la izquierda, el Sol queda detrás de los botones del HUD.
    - Sol (`sun_disc`): disco opaco a 2200 m, 0,8 grados, blanco amarillento (emisión 12), borde nítido y sin corona,
      con un destello estrecho de 5 grados (`nofog_nocast_sun_glare`, sprite con alfa). Un disco negro a 150 m
      (`nofog_nocast_sun_mask`) tapa la «luna» del motor (sunDir x 160 m). La cúpula y las estrellas se agrandan x1,6
      (r 2400) para que el Sol quede delante; lo más lejano queda a ~2425 m de la salida (far 2500).
    - Cúpula (`cosmos.tex_sky`): 4096 x 2048, ~67 000 estrellas de un píxel, grano y carriles de polvo en la Vía Láctea,
      oscurecida cerca del Sol. Se codifica una sola vez en `pack_glb` a JPEG 52 (`JPEG_Q`). 2600 estrellas de
      geometría más finas y 22 con destellos.
    - El carguero de la salida (~85 m, x1,25) está quieto y se mece (`nofog_nocast_anim_bob_carguero_vista`): a 460 m,
      acimut 29 y 1,6 grados de elevación, a la derecha y por debajo del gigante anillado, entero en el encuadre. Lleva luz
      propia suave en el casco (`lit_hull`). Necesita que el cielo del motor se pinte primero (tema space: `skyFirst`).
  - `frame_cosmos` lleva la Tierra (con su atmósfera y sus satélites) a acimut 26 y elevación 4, a 1280 m y a escala 0,4 (radio 188 m). Su dirección en el juego es (0,437; 0,07; -0,897).
  - El gigante anillado va a acimut -3 y elevación 8.
  - `flypast` añade el carguero de `ships.py` (68 m x 1,25, con estelas) que se mece a la derecha de la salida (`anim_bob`).
  - Lo alto de la estación está a más de ~40 grados de acimut desde la salida. La torre queda a la izquierda, a media pista. La bahía queda a la derecha, hacia atrás. Los módulos habitables y las comunicaciones quedan detrás de la salida. El anillo habitable queda lejos, a la derecha.
- **Diseño.** Todo el diseño es original: no hay naves, logos ni nombres de ninguna franquicia.
