# Golf Cash Battle: blueprint de efectos de las bolas míticas

## Punto de partida

El juego ya tiene cinco bolas míticas y un motor de efectos propio (`SkinFX`). No hay que empezar de cero: hay que arreglar cuatro cosas y añadir tres piezas nuevas. Revisado en `main`, commit `6035159`.

| Bola | id | Colores | Efectos propios hoy |
| --- | --- | --- | --- |
| Horizonte de Sucesos | `event_horizon` | `#FFB25C` `#FF4D8D` `#7A5CFF` | Disco de acreción, partículas que caen hacia dentro |
| Toque de Midas | `midas_touch` | `#FFCF4A` `#B8860B` `#5A3A00` | Monedas, manchas de oro, charco al embocar |
| Ánima Errante | `anima_errante` | `#8A7DFF` `#0DE0F8` `#CBBCFF` | Niebla, copias fantasma, almas al embocar |
| Marea Abisal | `abyssal_tide` | `#19E3D0` `#4B6BFF` `#7DFFD8` | Burbujas, ondas, géiser |
| Aro de Platino | `prestigio_platino` | `#7FE3D6` `#FFFFFF` `#D6FFF9` | **Ninguno**: usa los genéricos |

### Qué falla hoy

1. **El modo evolución está apagado.** `SkinFX.setState()` existe, pero nadie lo llama. Midas nunca llega a cubrirse de oro y el disco de Horizonte nunca crece, aunque sus shaders ya lo soportan.
2. **Manchas y anillos se dibujan siempre a altura 0.** En rampas, colinas o mapas elevados pueden quedar bajo el suelo. Deducido del código, sin verlo en partida.
3. **Aro de Platino no tiene firma** en `SIG`. Es el premio del nivel 100 y golpea con chispas genéricas.
4. **Ocho situaciones no avisan a la bola:** cargar el tiro, despegar, aterrizar, acelerador, arena o hielo, agua, lava o agujero, portal y parada.

## Catálogo de efectos por momento

Hay dos grupos de míticas y no comparten los mismos efectos:

| Efecto | Horizonte, Ánima, Marea | Midas, Platino |
| --- | --- | --- |
| Capa envolvente | Sí | No |
| Estela en el aire | Sí | **No** |
| Rastro en el suelo | No | **Sí** |
| Choque | Sí | Sí |
| Hoyo | Sí | Sí |
| Resto de momentos | Sí | No: efecto genérico del juego |

Esta tabla manda sobre la lista completa de momentos que sigue. Los que dicen «nuevo» necesitan un aviso que hoy `GolfGame.js` no envía a `SkinFX`.

| Momento | Qué se ve | Aviso |
| --- | --- | --- |
| Reposo | Respiración lenta y un detalle vivo, sin tapar la línea de tiro | `update` |
| Cargar tiro | La energía se concentra según la potencia, de 0 a 1 | `onCharge` nuevo |
| Golpe | Destello, anillo y ráfaga en la dirección del tiro | `onHit` |
| Avance envolvente | Capa alrededor de la bola que se estira con la velocidad | `update` |
| Estela | Cinta en el aire detrás de la bola | `update` |
| Rastro en el suelo | Huella con textura propia que se apaga sola | `update` |
| Pared | Ráfaga desde el muro y marca breve en el punto de choque | `onWall` |
| Seta | Versión grande del choque, en todas direcciones | `onBumper` |
| Rampa y aterrizaje | La estela se separa del suelo; al caer, onda y marca | `onLaunch`, `onLand` nuevos |
| Acelerador | La capa envolvente sube un nivel durante 0,6 s | `onBoost` nuevo |
| Arena y hielo | El rastro cambia: hundido en arena, reflejado en hielo | `onSurface` nuevo |
| Agua, lava, agujero | Despedida corta con la firma de la bola | `onHazard` nuevo |
| Portal o tubo | La estela se corta en la entrada y renace en la salida | `onPortal` nuevo |
| Labio del hoyo | Tirón visual hacia el hoyo que se rompe | `onLip` |
| Embocada | Secuencia en tres golpes: absorber, estallar, dejar huella | `onSink` |
| Parada | El rastro cae al 20 % y la capa vuelve a reposo | `onRest` nuevo |

### Niveles de velocidad

El tiro máximo sale a 13 u/s. La intensidad crece de forma continua entre estos tramos:

| Tramo | Velocidad | Resultado |
| --- | --- | --- |
| Suave | menos de 1,5 u/s | Solo reposo y rastro tenue |
| Rodando | 1,5 a 5 u/s | Estela y rastro |
| Rápido | 5 a 9 u/s | Se enciende la capa envolvente |
| Mítico | más de 9 u/s | Capa estirada al máximo y rasgo exclusivo de la bola |

### Evolución durante la partida

Cinco niveles, `state` de 0 a 5. Propuesta: sube uno por cada hoyo al par o mejor y vuelve a 0 en cada partida. Solo cambia la imagen: nunca la física ni el resultado.

**Sin decidir.** Hasta que se apruebe la regla, `state` se queda en 0 y la evolución no se activa.

## Ficha de cada bola

Cada bola tiene un verbo. Si un efecto no cuenta ese verbo, sobra.

### Horizonte de Sucesos: absorbe

Todo va hacia dentro. Es la única que nunca lanza cosas hacia fuera hasta la embocada.

| Momento | Efecto |
| --- | --- |
| Reposo | Disco de acreción inclinado girando despacio; motas que caen en espiral |
| Cargar | El disco se acelera y se encoge hacia la bola; anillo de fotones blanco a potencia máxima |
| Golpe | Implosión de 0,12 s y después un anillo violeta que sale |
| Envolvente | Anillo de fuego naranja y rosa pegado a la bola, estirado hacia atrás |
| Rasgo mítico | Dos chorros finos violeta en diagonal |
| Estela | Núcleo negro con bordes violeta y dos hilos naranja que se cruzan; estrellas sueltas |
| Pared | El muro se hunde en un remolino ovalado naranja y violeta en el punto de choque |
| Hoyo | Remolino tumbado sobre el hoyo, aro claro y brazos violeta que giran hacia dentro |
| Evolución | El disco crece y gira más rápido (ya soportado) |

### Toque de Midas: transforma

Lo que toca se vuelve oro, y se nota porque el oro se queda un rato.

Solo tiene estos tres efectos. Sin estela, sin capa envolvente y sin aura.

| Momento | Efecto |
| --- | --- |
| Suelo | Río de oro líquido con pan de oro y borde brillante irregular; se enfría a bronce y termina en hilos de polvo. Gotas sueltas a los lados |
| Pared | Salpicadura de oro que se pega al muro y gotea, con monedas que saltan |
| Hoyo | Corona de oro alrededor del hoyo, chorro de luz dorada, monedas hacia arriba y charco |
| Evolución | Solo en la superficie: el oro cubre el bronce hasta el 100 % (ya soportado) |

### Ánima Errante: deja ecos

Es silenciosa y lenta. Sus efectos tardan más en irse que los de las demás.

| Momento | Efecto |
| --- | --- |
| Reposo | Dos volutas orbitando y núcleo que respira |
| Cargar | Las volutas se enroscan; aparece un doble translúcido detrás de la bola |
| Golpe | El doble se queda en el punto de tiro y se deshace en niebla |
| Envolvente | Velo de seda violeta y cian, abierto por detrás |
| Rasgo mítico | Tres copias fantasma alineadas detrás, cada una más tenue |
| Estela | Cintas finas violeta y cian trenzadas que ondulan |
| Pared | Un fantasma atraviesa el muro y otro sale hacia arriba mientras la bola rebota |
| Hoyo | Tres almas con cola, dos cian y una violeta, suben enroscadas desde el hoyo iluminado |
| Evolución | Una voluta más en órbita cada dos niveles |

### Marea Abisal: inunda

Lleva el mar consigo, en el aire y en cada choque.

| Momento | Efecto |
| --- | --- |
| Reposo | Cáusticas de agua en el suelo y burbujas sueltas |
| Cargar | El agua se recoge hacia la bola y la medusa late más rápido |
| Golpe | Corona de agua y dos ondas concéntricas |
| Envolvente | Burbuja de agua que rompe en crestas hacia atrás |
| Rasgo mítico | Medusas de luz que nadan dentro de la estela |
| Estela | Corriente cian con espuma blanca ondulada y burbujas |
| Pared | Ola que trepa por el muro, se riza sobre la bola y cae en gotas |
| Hoyo | Remolino, corona de agua y una medusa de luz que sube |
| Evolución | Más medusas encendidas |

### Aro de Platino: ordena

Precisión de reloj. Geometría limpia, sin humo ni manchas. Necesita firma nueva completa.

Solo tiene estos tres efectos. Sin estela, sin capa envolvente y sin aura.

| Momento | Efecto |
| --- | --- |
| Suelo | Banda de medallones con un cristal central y cuatro gemas de color, unidos por raíles grabados turquesa y violeta. Se encienden al pasar y se apagan en orden |
| Pared | Escudo de hexágonos prismáticos que se agrieta y lanza esquirlas de cristal |
| Hoyo | Aros de platino con gemas que bajan girando sobre una columna de luz y encajan en el hoyo |

## Motor y presupuesto

El espectáculo sale de tres piezas con shader, no de más partículas. Así se ve grande y sigue fluido en móvil.

### Piezas nuevas

| Pieza | La usan | Qué hace | Coste |
| --- | --- | --- | --- |
| `GroundTrail` | Midas, Platino | Cinta plana pegada al suelo. Midas: textura continua que se enfría. Platino: un medallón repetido a distancia fija | 1 llamada de dibujo |
| `EnvelopeShell` | Horizonte, Ánima, Marea | Capa que se estira hacia atrás; sustituye al `shell` actual | 1 llamada |
| `ImpactStamp` | Las cinco | Marcas orientadas a la pared o al suelo en una sola malla instanciada, máximo 6 | 1 llamada |

`SkinFX` siempre dibuja una estela, aunque el estilo sea `default`. Hace falta un estilo nuevo, `none`, para que Midas y Platino no lleven ninguna en ninguna calidad.

Los rastros sueltos de Midas y Platino tienen fondo transparente y sirven de base para las texturas. Antes hay que quitarles la bola y enderezarlos.

La cuarta pieza, `HoleProp`, es el objeto que aparece en el hoyo (medusa, aros, almas). La comparten las legendarias y se explica en su pestaña.

Van en `src/game/render/skins/`. Los aros y copias fantasma usan una malla instanciada compartida, creada solo si la bola la necesita.

### Presupuesto por calidad

Las partículas son las de hoy; los topes de llamadas son objetivos de diseño por medir.

| Recurso | Baja | Media | Alta |
| --- | --- | --- | --- |
| Partículas | 40 | 120 | 300 |
| Segmentos de estela (Horizonte, Ánima, Marea) | puntos | 32 | 48 |
| Segmentos de rastro (Midas, Platino) | 24, textura fija | 48 | 96 |
| Capa envolvente (Horizonte, Ánima, Marea) | no | simple | completa |
| Marcas de impacto | 0 | 3 | 6 |
| Llamadas persistentes, máximo | 2 | 5 | 7 |

El rastro existe también en Baja: sin él, Midas y Platino no mostrarían nada al rodar.

### Reglas que no se rompen

- **Solo imagen.** Nada toca `physics.js`, el azar de la simulación ni el tiempo de juego.
- **Se ve de día.** El brillo aditivo se pierde sobre césped claro. Cada estela y rastro lleva una base oscura o de color opaco debajo del brillo.
- **La bola y el hoyo mandan.** La capa no supera el 35 % de opacidad delante de la bola. El rastro mide como mucho 2,2 diámetros y no pinta sobre el hoyo.
- **Altura real del suelo.** Rastro, anillos y marcas reciben la altura del terreno, nunca 0 fijo.
- **Topes con test.** Ánima y Marea tienen máximo 20 partículas. Horizonte, Midas y Platino no deben definir `maxParticles` ni `trailRate`: hay un test que lo impide.
- **Embocada en 1,8 s o menos.** El juego pasa al resultado a los 2,2 s.
- **Reducir movimiento.** Sin destellos, ondas ni ecos; queda un rastro quieto. En modo normal, máximo tres destellos por segundo.
- **Sin basura en memoria.** `update` no crea objetos, y todo se libera en `dispose` y se vacía en `reset`.
- **Rivales fuera.** Hoy no llevan `SkinFX` por coste en móvil y así se queda.

## Comprobación

El orden de trabajo y el prompt están en la pestaña Ejecución.

### Qué comprobar en el juego

- [ ] Midas y Platino dejan rastro en el suelo y no llevan estela en ninguna calidad
- [ ] El rastro sigue el suelo en rampas y mapas elevados
- [ ] De día y de noche se distinguen estela, bola y hoyo
- [ ] La línea de tiro se lee con la bola en reposo y cargando
- [ ] Al volver al tee o caer al agua no queda ningún efecto colgado
- [ ] La embocada termina antes de la pantalla de resultado
- [ ] En un móvil medio, calidad Media, no hay tirones al chocar
- [ ] Con reducir movimiento no hay destellos ni ondas

## Imágenes aprobadas

Cada mítica tiene una ficha en `efectos-bolas/miticas/`, con el nombre de su id: avance, choque y hoyo. Los rastros de Midas y Platino van además sueltos, en PNG con fondo transparente.
