Implementa los efectos nuevos de 18 bolas en Golf Cash Battle. Todo está en 02-DOCS/attachments/efectos-bolas/:
- blueprint-miticas.md: reglas del motor, presupuesto y las 5 míticas.
- blueprint-legendarias.md: cambio de categorías, 12 legendarias y Galaxia.
- miticas/ y legendarias/: una ficha visual por bola, con el nombre de su id. Cada una enseña avance, choque y hoyo.

Lee los dos documentos enteros y abre la ficha de cada bola antes de trabajar en ella. Si una imagen contradice al documento, manda el documento.

Antes de tocar nada:
1. Lee CLAUDE.md y sigue sus pasos de rama. Si no sabes quién soy, pregúntame.
2. Lee src/progress/skins.js, src/game/render/skins/skinFx.js, fxRules.js, src/game/render/effects.js, los avisos a skinFx en src/game/GolfGame.js, src/ui/skinInspector.js, tests/skin-fx-rules.test.js y tests/skins-catalog.test.js.
3. Confirma que siguen vigentes los fallos de «Punto de partida» y enséñame un plan corto con lo que hayas encontrado distinto.

Fases. Para donde lo indico y espera mi visto bueno:
1. Categorías y arreglos: cambia el tier de las ocho bolas de la tabla, la altura real de manchas y anillos, y añade el estilo de estela «none».
2. Piezas comunes: GroundTrail, EnvelopeShell, ImpactStamp y HoleProp, con tests de presupuesto y liberación de memoria.
3. Midas y Horizonte. PARA.
4. Dragón Carmesí y Rey del Mes. PARA.
5. Platino, Ánima y Marea. PARA.
6. Supernova, Tormenta, Galaxia, Aro de Oro, Damasco y Diamante. PARA. Después Kintsugi, Esmeralda, Antimateria, Criónova y Cima. PARA.
7. Botones en el inspector de skins, presupuesto medido y ficha en 02-DOCS/wiki/ftd/.

Reglas:
- Cada bola lleva estela O rastro en el suelo, como diga su ficha. Las de suelo no llevan estela en ninguna calidad.
- Capa envolvente: solo Horizonte, Ánima y Marea.
- No toques los efectos de Salón de la Fama (rank_historico) ni El Huevo Mío (huevo_mio): están pendientes de diseño.
- No actives la evolución (state se queda en 0): aún no he decidido la regla.
- No uses las fichas como textura: construye cada efecto en el motor. Solo los dos PNG transparentes de miticas/ sirven de base para textura.
- Solo imagen: no toques la física, la simulación ni el tiempo de juego.
- Respeta «Reglas que no se rompen» y «Cómo leer las imágenes».
- Marcador: quien ya tenga ice, rank_mensual o tormenta_voltaica debe tenerlo activado al cargar, desde 0. Quien ya tenga una de las cuatro que bajan conserva el suyo. Si hace falta una migración de Supabase, prepárala y avísame, pero no la apliques.
- No añadas dependencias. Las bolas que no están en la lista deben verse igual, salvo la altura corregida y lo que cambie por su categoría.
- En los tests existentes, cambia solo los valores de categoría que ya no son ciertos. Si otro test choca con el documento, explícamelo antes.

Comprobaciones:
- Ejecuta pnpm test en cada fase.
- No abras el navegador, no arranques servidores y no hagas build: lo pruebo yo.
- No subas nada a main sin mi permiso.

En cada parada, dime qué archivos cambiaste, las llamadas de dibujo por calidad y qué debo mirar en el juego.
