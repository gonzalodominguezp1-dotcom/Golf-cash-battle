# Bolas legendarias y Galaxia: efectos y categorías

Doce legendarias y Galaxia tienen diseño aprobado. Cada una lleva tres efectos propios: avance, choque y hoyo. El avance es estela en el aire **o** rastro en el suelo, nunca los dos. Sin capa envolvente ni rasgo por velocidad: eso queda para las míticas.

**Pendientes:** Salón de la Fama (`rank_historico`) y El Huevo Mío (`huevo_mio`). Siguen siendo legendarias y conservan sus efectos actuales hasta tener una imagen aprobada.

## Cambio de categorías

| Bola | id | Antes | Después |
| --- | --- | --- | --- |
| El Culo del Chileno | `culo_chileno` | Legendaria | Épica |
| Ojo Loco Drogao | `ojo_loco_drogao` | Legendaria | Épica |
| Oro y Diamante | `oro_diamante` | Legendaria | Épica |
| Bola Illuminati | `illuminati` | Legendaria | Épica |
| Cima Mensual | `rank_mensual` | Épica | Legendaria |
| Criónova | `ice` | Épica | Legendaria |
| Tormenta Voltaica | `tormenta_voltaica` | Épica | Legendaria |
| Galaxia | `galaxy` | Rara | Épica |

Las otras once legendarias no cambian de categoría. La forma de desbloquear cada bola tampoco.

### Qué arrastra el cambio

- **Marcador.** Solo legendarias y míticas cuentan hoyos en uno, embocadas y birdies. Quien ya tenga Criónova, Cima o Tormenta la guardó sin marcador: hay que activárselo al cargar.
- **Las cuatro que bajan.** Quien ya las tenga conserva su marcador y sus números. Las nuevas salen sin él.
- **Efectos por defecto.** Las que bajan pierden el aura y la embocada larga de legendaria.
- **Tests.** `tests/skins-catalog.test.js` fija hoy Galaxia como rara, y Criónova y Tormenta como épicas. Esos valores se actualizan porque cambia la regla.

## Efectos de cada bola

### Con estela en el aire

| Bola | id | Estela | Choque | Hoyo |
| --- | --- | --- | --- | --- |
| Dragón Carmesí | `crimson_dragon` | Cuerpo de dragón que serpentea, con escamas rojas, cresta de fuego y dos garras | Cuatro zarpazos incandescentes en el muro y brasas | Cabeza de dragón que sale entre llamas con la boca abierta |
| Supernova Solar | `supernova_solar` | Llamarada naranja de núcleo blanco con dos arcos que se cierran | Fogonazo blanco y anillo de fuego con púas | Sol con arcos solares que flota sobre el hoyo y estalla |
| Tormenta Voltaica | `tormenta_voltaica` | Rayo central blanco y violeta con ramas a los lados | Rayos que salen del punto de choque por muro y suelo | Nube gris con un rayo que cae dentro del hoyo |
| Galaxia (épica) | `galaxy` | Brazo de polvo estelar azul, violeta y ámbar con estrellas fugaces | Nebulosa sobre el muro, estrellas y asteroides | Galaxia espiral inclinada que gira sobre el hoyo |
| Aro de Oro | `prestigio_oro` | Dos cintas de oro trenzadas con volutas y rubíes engarzados | Aro de astrolabio con agujas y destello rojo y dorado | Sol dorado entre aros con rubíes y luz que sube del hoyo |
| Damasco Imperial | `damascus_imperial` | Hoja de acero veteado que ondula, con filos sueltos y chispas | Dos tajos de acero cruzados en X con chispas naranjas | Roseta de hojas de acero con aro de oro y esmeralda central |
| Diamante | `diamond` | Haz de facetas transparentes con destellos de arcoíris | Estrella blanca y esquirlas talladas | Anillo de rombos de cristal que flota sobre un haz de arcoíris |

### Con rastro en el suelo

| Bola | id | Rastro | Choque | Hoyo |
| --- | --- | --- | --- | --- |
| Kintsugi Neón | `kintsugi_neon` | Losas negras con grietas de neón magenta y cian que se ramifican por los bordes | Grietas de neón que se abren por el muro | Losas negras levantadas alrededor del hoyo, unidas con neón |
| Esmeralda Real | `emerald` | Racimos de cristales verdes que brotan a los lados sobre tierra oscura | Racimo de cristales que sale del muro | Anillo de cristales con luz y humo verde desde dentro |
| Rey del Mes | `rank_mensual_oro` | Alfombra roja con ribete de oro que termina en un rollo | Escudo rojo y dorado con un rubí que se estampa en el muro | Corona de oro con rubíes y perlas que baja y encaja |
| Antimateria del Vacío | `antimatter_void` | Suelo hundido de losas de roca con una grieta violeta que lo recorre | Cráter en el muro, bloques que saltan y grietas violeta | El borde se rompe en bloques y sale luz violeta |
| Criónova | `ice` | Placa de hielo agrietada con escarcha y púas en los bordes | Corona de púas de hielo y escarcha en el suelo | Flor de cristales de hielo alrededor del hoyo y ventisca |
| Cima Mensual | `rank_mensual` | Dos filas de picos nevados con una veta violeta entre ellos | Nieve y rocas que saltan con rayos violeta | Anillo de cumbres nevadas con rayos violeta desde el hoyo |

## Construcción

Se reutilizan `GroundTrail` e `ImpactStamp`, las piezas de las míticas, y se añade una para el hoyo.

- **`HoleProp` (nueva).** Un objeto por bola que aparece en el hoyo, se anima y desaparece en 1,8 s o menos. Se crea al embocar y se libera al terminar.
  - Con geometría sencilla: corona, aros, hojas de acero, cristales, púas, losas y cumbres.
  - Con plano y shader: sol, galaxia, nube, llamas y rayos.
  - Cabeza de dragón: modelo de pocos polígonos o plano pintado. Hay que proponerlo antes de hacerlo.
- **Estela (7).** `RibbonTrail` con un dibujo por bola. Las garras del dragón van pegadas a la cinta. Galaxia conserva sus asteroides (`RockTrail`).
- **Suelo continuo (4).** Kintsugi, Rey, Antimateria y Criónova.
- **Suelo por piezas repetidas (2).** Esmeralda y Cima.
- **Sin estela.** Las seis de suelo usan el estilo `none`.
- **Golpe, reposo y aura.** Se quedan como están hoy en cada bola.
- **Tope.** 5 llamadas de dibujo persistentes en Alta, objetivo por medir. En Baja, rastro o estela simple y hoyo sin objeto.
- **Partículas.** Antimateria y Tormenta, hasta 18. Las demás no deben definir `maxParticles` ni `trailRate`: lo impide un test.

### Cómo leer las imágenes

- **No se recortan como textura.** Llevan césped, sombras y muro pintados. El efecto se construye en el motor.
- **El muro del mapa no cambia.** Si en la imagen sale de hielo o de otra piedra, solo se añade la marca del choque.
- **Nada tapa el juego.** Cristales, picos y losas miden como mucho media bola de alto y se hunden al parar la bola.
- **El suelo se recupera.** Tierra, grietas y hielo desaparecen con el rastro.

## Imágenes aprobadas

Cada bola tiene una ficha en `efectos-bolas/legendarias/`, con el nombre de su id: avance, choque y hoyo.

De la tanda de joyas había dos versiones. Las fichas usan la primera, con los hoyos de Diamante, Esmeralda y Rey sustituidos por los corregidos.
