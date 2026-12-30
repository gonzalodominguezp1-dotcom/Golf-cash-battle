---
type: spec
title: Spec — La Plaza de Las Ventas
description: Mapa nuevo en la plaza de toros de Las Ventas. Se sale del burladero, se cruza el ruedo y se emboca fuera, tras la Puerta Grande.
tags: [sdd, spec, mapas]
timestamp: 2026-12-30T12:00:00Z
topic: sdd
slug: plaza-de-las-ventas
status: implemented
branch: la-chaqueta-bionica
---

# Spec — La Plaza de Las Ventas

> Slug: `plaza-de-las-ventas` · Status: construido (fases 0-5); falta el visto bueno de la persona jugándolo · Created: 2026-12-30
> Inherits: [constitution](../constitution.md)
> Modelo a seguir: [La Fortaleza](fortaleza-espectros.md) y su [contrato modelo-juego](../../../../01-TOOLS/blender/fortaleza/CONTRATO.md)

Marcas: **[pedido]** lo pidió la persona; **[propuesta]** lo decide esta spec y se puede cambiar; **[comprobar]** no está verificado.

## Qué se pide
- Un mapa de temática única: la plaza de Las Ventas (Madrid), lo más parecida posible por fuera y por dentro, con referencias descargadas de internet y modelo de Blender. **[pedido]**
- Se empieza en el burladero y se sale por la Puerta Grande. El hoyo está fuera del terreno de la plaza. **[pedido]**
- Las cajas de movimiento lateral son toros, todos con una cabeza y una cola (cambiado el 2026-12-30: antes había uno con cuernos a los dos lados). **[pedido]**
- Los molinos anclados al suelo son banderillas, con su textura real en detalle. **[pedido]**
- Hay capotes, el rojo y los rosas, con una función inventada para ellos. **[pedido]**
- Los búnkeres son de barro. **[pedido]**

## Fuera de alcance
- Física nueva. Todo sale de piezas que `physics.js` ya tiene.
- Sangre, heridas o un toro realista: los toros son cajas estilizadas y las banderillas están en el suelo.
- Mesas con dinero. El mapa entra solo en Mapas (`mapsOnly: true`); pasarlo a mesas exige otra aprobación, migración y publicación.
- Marcas, carteles reales y retratos de toreros.

## Referencias (primer paso)
Buscar y descargar 12-16 imágenes en `02-DOCS/attachments/ventas/`, con un `README.md` que diga de cada una: qué muestra, URL, autor y licencia. Preferir Wikimedia Commons. Al repo solo van las de licencia libre; del resto, solo el enlace. Las fotos son guía: no se usan como textura.

| Tema | Qué hay que poder medir o copiar |
|---|---|
| Fachada y Puerta Grande (4) | Proporción del cuerpo central, arcos de herradura, torres, ladrillo, azulejos, escudos, escalinata |
| Vista aérea (2) | Planta circular, anillos, tejado, explanada |
| Ruedo y tendidos (3) | Barrera, callejón, burladeros, color del albero, rayas, gradas y andanadas, palco |
| Puerta Grande desde dentro (1) | Túnel y hojas de la puerta |
| Banderilla (2) | Palo, papel rizado, arpón |
| Capote de brega y muleta (2) | Forma, vuelta, estaquillador |

Datos de partida, de memoria, todos **[comprobar]** con las fotos: estilo neomudéjar de ladrillo visto con azulejos; ruedo de unos 60 m; callejón de unos 2 m; barrera rojiza con estribo blanco; dos rayas blancas concéntricas; tendidos de granito, gradas y andanadas cubiertas con arquillos; posición de toriles y palco respecto a la Puerta Grande.

## Recorrido [propuesta]
Coordenadas del juego: x este, z sur; se avanza hacia -z. Es un borrador: manda lo que salga de medir.

| Zona | Sitio aproximado | Decisión | Piezas del motor |
|---|---|---|---|
| 1 Burladero | Salida (0, 19), en un ensanche del callejón | Salir por la izquierda o por la derecha del burladero | `walls`: la tabla del burladero tapa el tiro recto |
| 2 Ruedo | Círculo de centro (0, 6) y radio 11, contorno de 24 lados | **Los medios**: corto, entre toros y banderillas. **El callejón**: largo y estrecho, sin toros | `movers`, `spinners`, `sand`, `walls` |
| 3 El quite | Dentro del ruedo, ante la Puerta Grande | Tirar con el capote rosa, que lanza la bola, o rodearlo despacio | `boosts` |
| 4 Puerta Grande | Túnel de 3 m de ancho, z de -5 a -11 | Pasar cuando la muleta se levanta, o esperar | `windmills` con `half`, como el rastrillo de la Fortaleza |
| 5 Explanada | z de -11 a -24, unos 20 m de ancho | Bordear el barro o tirar por encima del bordillo corto | `sand`, `bumpers` (bolardos o farolas), un `ramps` pequeño |
| 6 Hoyo | (-8, -14), junto a la fachada | Último tiro de vuelta hacia la plaza | `cup` |

- **Por qué el hoyo vuelve hacia la fachada:** la cámara va detrás de la bola. Si el hoyo quedara recto al salir, la fachada estaría siempre a la espalda y nadie la vería. Sales, giras y el último tiro la tiene de frente. La introducción del mapa también debe enseñarla.
- El hoyo queda por completo fuera del muro exterior, en la acera de la explanada.
- Las dos rutas del ruedo deben quedar a un golpe de diferencia como mucho.
- Par orientativo 11 y máximo 24. Se fijan con la medida, no antes.

### Trazado medido (2026-12-30)
[Plano](../../../attachments/ventas/plano.png) · fuente: `01-TOOLS/blender/ventas/trazado.py`. Manda sobre la tabla de arriba.

| Medida (600 partidas, `difficulty-lab --cell 1.1`) | Resultado |
|---|---|
| Libre | media 9,2; sin terminar 0 % |
| Solo por los medios | media 9,5; sin terminar 0 % |
| Solo por el callejón | media 9,0; sin terminar 0 % |
| Rivales con habilidad 0,5, 0,75, 0,85 y 0,9 | 400 de 400 embocan |

- Par 9 y máximo 22, según la media; el 11 y el 24 eran orientativos.
- Los capotes rosas van uno ante la Puerta Grande y otro en el callejón. Son 3 toros, 3 banderillas y 6 barros.
- El túnel se alargó 7,6 m para respetar la proporción real del edificio (catastro); las cifras son ya con ese cambio.
- El callejón solo se juega por el oeste; el del este va en el modelo.
- El labio de la rampa es el propio bordillo: con un hueco entre los dos, la bola se encajaba.
- Falta jugarlo entero (AC12). Pruebas: [verificación](../verifications/plaza-de-las-ventas-2026-12-30.md).

## Obstáculos [pedido, con diseño propuesto]

**Toros (`movers`), 3 o 4.** Caja negra zaina con lomo algo redondeado, pezuñas y divisa de colores en el morrillo.
- Todos llevan cabeza en un extremo y cola con borlón en el otro. Trotan con patas articuladas y se dan la vuelta al final de cada carrera, para ir siempre de frente.
- La caja de choque es la de las pezuñas (1,6 x 0,7). Durante la media vuelta, menos de un segundo, el cuerpo se sale de ella.
- Cuernos de color hueso con punta oscura. **Cuerpo, cuernos y cola caben en la caja de choque** (`w` × `d`): la bola no atraviesa un cuerno ni rebota en el aire. Lo que pase por encima de la bola puede volar un poco.

**Banderillas (`spinners`), 2 o 3.** Un palo tumbado que gira sobre un perno clavado en el suelo.
- Palo de madera clara, forrado de papel rizado con flecos en bandas: una rojigualda, otra blanca y roja, otra verde y blanca.
- Arpón de acero, con su lengüeta, en una sola punta; en la otra, el remate del palo.
- El papel es geometría de tiras más textura de rizado, para que se lea de cerca. El grueso visible coincide con `half`.

**Muleta roja (`windmills`), 1.** Cuelga de su palo en la Puerta Grande. Baja y cierra el paso; se levanta como en un pase y lo abre. Abierta unos 3 s, cerrada unos 1,2 s. El paño se ondula y el estado se entiende desde lejos.

**Capotes rosas (`boosts`), 2.** Rosa fuerte por fuera y amarillo por la vuelta. Están extendidos en el suelo, con el vuelo en la dirección del impulso, y dan una verónica cuando la bola los pisa. Otros, sin choque, cuelgan de la barrera como decorado.

**Barro (`sand`), 5 o 6.** Mancha irregular, marrón, húmeda y brillante, con huellas de pezuña y salpicadura al entrar. Frena igual que la arena. Tiene que distinguirse del albero a primera vista.

## Aspecto
- **Dentro:** albero, rayas blancas, barrera con estribo, burladeros, callejón, tendidos con público, gradas y andanadas con arquillos, palco, reloj y banderas. El público reutiliza `src/game/render/assets/hinchada.js` si encaja.
- **Fuera:** fachada completa de ladrillo con arcos de herradura, azulejos y torres; Puerta Grande abierta; explanada con adoquín, árboles, farolas y ciudad lejana sencilla.
- El modelo reduce el edificio, pero respeta las proporciones de la fachada. Las gradas no pueden tapar la bola ni la cámara: usar los nodos `vis_*`, `nocast_ceil_*` y `ceilingY` del contrato de la Fortaleza.
- Tema propio `ventas` en `themes.js` y `themeDecor.js`: tarde de sol, con media plaza en sombra, cielo limpio y polvo dorado en el aire.
- Sonido: pasodoble original, sin copiar ninguno conocido; clarín al empezar, murmullo, «¡olé!» al usar un capote y ovación al embocar.

## Ficheros

| Qué | Dónde |
|---|---|
| Trazado, fuente única | `01-TOOLS/blender/ventas/trazado.py` → bloque generado en `src/game/courses.js` |
| Contrato modelo-juego | `01-TOOLS/blender/ventas/CONTRATO.md` |
| Modelo | `01-TOOLS/blender/ventas/build_ventas.py` → `public/models/ventas-blender.glb` |
| Toros y banderillas | `src/game/render/assets/obstaculos.js` (`makeMover`, `makeSpinner`) y pieza propia |
| Muleta, capotes y barro | `millStyleOf` en `render/course.js`, `aceleradores.js`, `bunkeres.js` |
| Tema y sonido | `themes.js`, `themeDecor.js`, `src/game/audio/` |
| Tests | `tests/ventas-trazado.test.js`, `tests/ventas-tema.test.js` |
| Ficha | `02-DOCS/wiki/ftd/mapa-plaza-ventas.md`, enlazada en `index.md` |

El hoyo se añade **al final** de `COURSE_SLOTS`, después de `ROULETTE_SLOT` (índice 32), porque el servidor guarda el índice. Tras tocar `courses.js`: `pnpm run sync:functions`.

## Reparto

| Fase | Quién | Trabajo | Entrega |
|---|---|---|---|
| 0 | Principal | Rama, `git merge origin/main`, skills, comprobar que Blender arranca | Entorno listo |
| 1a | Haiku, `Explore` | Leer Fortaleza y Cañón: trazado, contrato, obstáculos, tema, sonido y tests | Resumen con `fichero:línea`, sin volcados |
| 1b | Haiku, `general-purpose` | Buscar, descargar y catalogar las referencias | Carpeta `ventas/` y README |
| 2 | **Principal** | Trazado, medida de dificultad, plano y contrato | Plano para aprobar |
| — | **Persona** | **Aprueba el plano antes de modelar** | — |
| 3a | **Principal** | Edificio en Blender: fachada, Puerta Grande y tendidos | glb |
| 3b | Agente | Toros, banderillas, muleta, capotes y barro | Piezas y sus tests |
| 3c | Agente | Tema, luz, sonido y tests del tema | Tema `ventas` |
| 4 | **Principal** | Integrar, jugar, corregir cámara y dificultad | Mapa jugable |
| 5 | Haiku | Capturas, comparación con las referencias y ficha | Lista de diferencias |

- 1a y 1b van a la vez; 3a, 3b y 3c también, y solo después de fijar el contrato. Cada agente toca solo sus ficheros; `courses.js` y `render/course.js` los integra el principal.
- Navegar y leer ficheros, siempre con Haiku. Cada agente devuelve 40 líneas como mucho.
- Commit y push al acabar cada fase: el contenedor es temporal y así se puede retomar.

## Criterios de aceptación
- [x] AC1 La salida está tras el burladero, y la bola pasa por la Puerta Grande para llegar al hoyo: no hay otro camino.
- [x] AC2 El hoyo está fuera del muro exterior de la plaza.
- [x] AC3 Todos los `movers` llevan cuernos, con una cabeza y una cola; mientras corren, nada visible a la altura de la bola sale de su caja de choque.
- [x] AC4 Todos los `spinners` son banderillas con papel rizado y arpón reconocibles en una captura de cerca.
- [x] AC5 Hay una muleta roja y al menos dos capotes rosas, y los tres cambian la jugada.
- [x] AC6 Todos los búnkeres son de barro y se distinguen del albero.
- [ ] AC7 Fachada, Puerta Grande y ruedo se reconocen al ponerlos junto a sus referencias; la persona da el visto bueno.
- [x] AC8 `node scripts/difficulty-lab.mjs "La Plaza de Las Ventas"`: como mucho un 1 % de partidas sin terminar, y rutas a un golpe de diferencia como mucho.
- [x] AC9 Los rivales embocan con habilidad 0,5, 0,75 y 0,9.
- [x] AC10 El glb pesa 5 MB o menos.
- [x] AC11 `pnpm test` y `pnpm build` pasan.
- [ ] AC12 Jugado entero en el navegador, en vertical y horizontal: ni gradas, ni túnel, ni fachada tapan la bola.
- [ ] AC13 Miniatura y minimapa correctos; el mapa sale en Mapas y no en las mesas.

## Riesgos
- ~~Blender no está instalado~~: resuelto. Blender 5.2.2 arranca en el equipo del compañero (2026-12-30).
- **Cámara en el túnel y junto a las gradas.** Probar con cajas grises antes de detallar.
- **Peso del modelo.** La Fortaleza ya gastó 4,94 MB. Repetir módulos: un arco y un tramo de tendido, instanciados.
- **Ruedo demasiado abierto.** Si se cruza de un tiro, sobran los toros. Cerrar líneas con barreras interiores y barro, y medir.

## Preguntas abiertas
1. ~~Rama~~: lo pide el compañero; va en `la-chaqueta-bionica`.
2. ~~Harness~~: ya está construido en su equipo, en la versión declarada (5.1.6).
3. ~~Plano~~: aprobado el 2026-12-30, con referencias nuevas y el encargo de máximo realismo (plaza y barrio).

## Para retomarlo
> Ejecuta la spec `02-DOCS/wiki/sdd/specs/plaza-de-las-ventas.md` (rama `claude/zen-volta-2b7c7y`). Soy [Gonzalo / su compañero]. Harness: [sí / no]. Empieza por las fases 0, 1 y 2, y enséñame el plano antes de modelar.
