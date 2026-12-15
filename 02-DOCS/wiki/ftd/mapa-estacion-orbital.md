---
author: Chakets (compañero, rama la-chaqueta-bionica)
branch: la-chaqueta-bionica-mapas
status: in-progress
---

# La Estación Orbital (hoyo 22, índice 21)

## Intención

Hoyo en una estación espacial de estilo space-opera, flotando en el espacio, con la Tierra, el Sol, un gigante con
anillos, un planeta tipo Neptuno y naves alrededor (todo diseño original, sin franquicias ni marcas). Se sale del
hangar, se cruza el vacío por pasarelas sin barandilla, se pasa el módulo del radar y la cubierta de carga y se acaba
dentro del anillo de atraque de la cubierta de mando. Atajos con riesgo: la pasarela estrecha, la rampa de lanzamiento
y el salto de hiperespacio (portal). Par 10, perfecto 4, rivales 11–14.

## Alcance

- Física con piezas que ya existen (`courses.js`). No se toca `physics.js`.
- Tema nuevo `space` (`themes.js`, `themeDecor.js`); muros de la familia neón con paleta propia (`wallNeon`).
- Modelo de Blender en `01-TOOLS/blender/espacio/` → `public/models/espacio-blender.glb` (otros agentes: plataforma,
  cosmos, naves; motor para `anim_orbit`, `anim_fly`, `anim_bob`, `nofog_` y `model.far`).
- Lo que lleva un hoyo nuevo: espejo del servidor, tests, vista previa `course-22.webp`.
- Fuera: activarlo online (migración `course_count`) y desplegar. Se pide permiso aparte.

## Trazado

Coordenadas del juego (x, z); -z es hacia delante. Pista de 20 x 44,6 m.

```
 z  22.6  +----------+            HANGAR (x -4,6..4,6)   T = salida (0; 21)
          |    T     |
 z  13 +--+   [R]    +--------+   R = rampa de lanzamiento (x 0,6), salta el vacío
 z 10.2|  :##########: ######|    # = vacío (pits). Pasarelas: izquierda x -10..-7,6 (segura)
       |  :##########: ######|                                   derecha x 2,2..3,4 (estrecha)
 z  6.6|  :          :       |
       |    o              o |    o = orbes de energía (bumpers)
       |            >>       |    >> = propulsor hacia la esclusa
 z -4.8|==+     o            |    P = salto de hiperespacio (nicho, se entra por la derecha)
       |P | (radar)          |        radar (aspa) delante del nicho
 z -8  |=====================  D  |  D = droide en la esclusa (x 6,4..10)
       |  ~~   box   o  <<   |    CUBIERTA DE CARGA: caja móvil, placa de gravedad (~), propulsor <<
 z-14.6|        =============|
       |   (grúa)  o  ~~ .-. |    CUBIERTA DE MANDO: brazo de grúa (aspa), anillo de atraque
       | P'          ( H  <  |    H = hoyo (5,8; -18,4), el anillo solo se abre al este
 z -22 +---------------------+    P' = salida del salto (-7,6; -19,6)
      x -10                 x 10
```

## Qué dibuja cada uno

- **Blender (glb)**: la cubierta de chapa (suelo, a altura 0, con los dos huecos del vacío y el del hoyo recortados),
  el hangar, la estructura de la estación, antenas, tuberías y todo el espacio. `model.hide` =
  `['floor', 'terrain', 'decor', 'backdrop', 'banks']`; `model.far` = 2500 m; `model.ceilingY` = 7 (el techo del
  hangar, `nocast_ceil_*`, se oculta en la vista general).
- **Motor**: muros de neón cian y blanco, las paredes y el borde de rayas de peligro de los huecos (sin fondo:
  `pit.floor.open`, por el hueco se ve el espacio del modelo), placas de gravedad
  (búnkeres violetas), propulsores, rampa, orbes, radar y grúa (aspas), droide y caja (bloques), portal y el hoyo.
- **Luz del tema** (coordenadas del juego, hacia la fuente): Sol `sunDir = [-0.6, 0.45, -0.35]` (izquierda, por
  delante y alto; en Blender (-0.6, 0.35, 0.45)), blanco cálido 0xfff3e0, intensidad 3,1. Relleno azul de la Tierra
  desde `[9, 1.5, -4.6]` (el azimut de la Tierra del modelo, (0,882; -0,139; -0,450), un poco por encima del horizonte), 0x6fa8ff, 0,7. Hemisferio 0x5a78b8 / 0x161c2c. Exposición 1,15. Niebla
  0x02040c de 400 a 2200 m. El cielo del motor (esfera de 180 m, sin niebla) queda detrás del modelo.

## Checklist

- [x] Trazado en `courses.js` — prueba: `tests/estacion-orbital.test.js` (límites, vacío, pasarelas, anillo, sin
  carriles muertos).
- [x] `01-TOOLS/blender/espacio/export_layout.mjs` + `layout.json` — prueba: test «layout.json está al día».
- [x] Perfecto = 4 — prueba: `scripts/route-planner.mjs` (rampa → salto de hiperespacio → rodear el anillo → dentro).
  Sin el salto (`--avoid -10,-8,-7,-4.8`): 5.
- [x] Rivales 11–14 — prueba: simulación de bots, 24 partidas por nivel: 14,0 / 12,6 / 11,7 / 11,3 / 11,1
  (habilidad .3/.5/.7/.85/.9); test de rivales (≤ par + 2,5) en verde.
- [x] Tema `space` con muros de neón cian y blanco — prueba: tests de temas, muros, búnkeres, rampas, huecos y
  aceleradores actualizados y en verde.
- [x] `mapsOnly: true` — prueba: `tests/maps-only.test.js` (las partidas siguen en 21 hoyos).
- [x] Espejo del servidor (`pnpm run sync:functions`).
- [x] Modelo glb — `public/models/espacio-blender.glb` (agentes de Blender, 3,68 MB).
- [x] Huecos sin fondo en `space` (`pit.floor.open` en `huecos.js`) — prueba: `tests/huecos.test.js`.
- [x] Vista previa `public/courses/course-22.webp` — prueba: `CHROME_PATH=/usr/bin/google-chrome pnpm previews:capture "La Estación Orbital"` (68 KB; como las demás, solo la pista del motor).
- [ ] Prueba en el juego — la hace el usuario.
- [ ] Activar online (migración `course_count` 22) — pide permiso aparte.

## Evidencia

- Planificador: mínimo 4 golpes; 5 sin el salto de hiperespacio.
- Bots: medias 11,1–14,0; todos terminan (24/24) salvo casos sueltos en el nivel bajo.
- `pnpm test`: ver el informe de cierre de esta tarea.

## Siguiente

Generar el glb, capturar `course-22.webp` y que el usuario lo pruebe en el juego.
