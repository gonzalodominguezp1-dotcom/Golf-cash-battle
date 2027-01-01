import { register } from './index.js';

register('maps', {
  title: 'Selector de Mapas',
  practice: 'Practicar hoyo',
  previewAlt: 'Vista previa de {name}',
  raceNew: 'NUEVO',
  // por circuito (ids de src/game/race/raceTracks.js); el título de la tarjeta es el nombre del circuito
  'raceAlt_montmelo': 'Circuito de carreras de Montmeló, con la recta de boxes y el estadio',
  'raceSub_montmelo': 'Modo Carrera · 11 turbos · 1 vuelta contra 7 rivales · gana el mejor tiempo',
  'raceAlt_nurburgring-corto': 'Circuito de carreras Nürburgring corto',
  'raceSub_nurburgring-corto': 'Modo Carrera · 9 turbos · 1 vuelta contra 7 rivales · gana el mejor tiempo',
  'raceAlt_angel-burgueno': 'Circuito de karting Ángel Burgueño',
  'raceSub_angel-burgueno': 'Modo Carrera · 7 turbos · 1 vuelta contra 7 rivales · gana el mejor tiempo',
  racePlay: 'Correr',
  raceFriends: 'Jugar con amigos',
  rouletteNew: 'NUEVO',
  rouletteName: 'La Ruleta',
  rouletteAlt: 'Mesa de ruleta de un casino con los números como hoyos',
  rouletteSub: 'Elige una franja, gira la ruleta y lleva la bola al número que salga',
  roulettePlay: 'Girar',
  loadError: 'No se pudieron cargar los mapas. Inténtalo de nuevo.',
});
