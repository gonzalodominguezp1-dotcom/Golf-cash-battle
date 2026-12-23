# El Valle de los Molinos Perdidos: trazado y modelo de Blender

Un hoyo largo (unos 190 m, par 15), del mirador de la cima al templo del lago, en diez zonas. La física lee `src/game/courses.js`;
el modelo es solo visual.

## Cómo se genera

Hace falta un Python 3.13 con `bpy` 5.3.1 (módulo de Blender), `numpy`, `shapely` y `matplotlib`. En el contenedor de
Claude: `python3.13 -m venv /tmp/bpyenv && /tmp/bpyenv/bin/pip install bpy==5.3.1 numpy shapely matplotlib`.

```bash
/tmp/bpyenv/bin/python 01-TOOLS/blender/valle/trazado.py       # layout.json + bloque <valle> de courses.js (segundos)
/tmp/bpyenv/bin/python 01-TOOLS/blender/valle/build_valle.py   # public/models/valle-blender.glb y valle.blend (~1 min)
pnpm run sync:functions                                        # si cambió physics.js o bots.js
```

| Fichero | Qué hace |
|---|---|
| `pluma.py` | La pluma: dibuja líneas centrales con rectas y arcos, con altura, peralte y ancho por tramo, y las alisa. |
| `trazado.py` | Las diez zonas: líneas (`course.path`), muros, huecos, río y estanques, hielo, viento de costado, anillos, túnel, puntos de paso de los rivales y el sobrevuelo. Escribe `layout.json` y el bloque de `courses.js` entre `// <valle` y `// </valle>`. |
| `build_valle.py` | Pista con sus materiales (césped, madera, piedra, grava), bordes, valle, río, cascada, lago, molinos, casas, mina, torre, dragones, templo, montañas y vegetación. Reutiliza `islas/kit.py`. |

Si cambia `trazado.py`, basta con ejecutarlo y volver a construir. `tests/valle-molinos.test.js` comprueba que la física
y `layout.json` son la misma pista.

## Reglas que conviene no romper

- Las alturas son de verdad (`course.path`: la cuesta empuja la bola), pero la física es plana (x, z): un tramo no puede
  pasar por encima de otro. Los cruces van por túneles escondidos (`portals` con `hidden`).
- Un hueco entre pasillos sale como hueco abierto: si la bola cae dentro, vuelve a su último sitio.
- Las rampas hacia ±x llevan `d` de ancho y `w` de largo (como `ramp()` de `courses.js`).
- Los puntos de paso siguen `ROUTE`: el canal y el vado van después de la aldea, así los rivales que cruzan por el
  puente no vuelven atrás.
- El agua lleva `level` (su altura de dibujo) y el río `flow`. El hielo son rectángulos en ejes (`course.ice`), en llano.
- La pista del modelo (`nocast_floor_track*`) toma el césped del motor (`turf: true`); los muros los pone el motor.
- Tras cada cambio: `node scripts/playtest-hole.mjs "El Valle de los Molinos Perdidos"` (banco de pruebas: sale con
  código 1 si encuentra fallos), `node --test tests/valle-molinos.test.js` y el test de los rivales de
  `tests/courses.test.js`.
