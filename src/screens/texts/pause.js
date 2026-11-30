import { register } from './index.js';

register('pause', {
  kicker: 'Pausa',
  closeLabel: 'Cerrar y seguir jugando',
  resume: 'Seguir jugando',
  settings: 'Ajustes',
  quit: 'Salir de la partida',
  quitNow: 'Salir',
  quickLabel: 'Accesos rápidos',
  fullscreen: 'Pantalla completa',
  overview: 'Ver el campo',
  sound: 'Sonido',
  soundMuted: 'Silenciado',
  restart: 'Reiniciar hoyo',
  map: 'Cambiar de mapa',
  // título
  titleHole: 'Hoyo {n} de {total}',
  titleTiebreak: 'Desempate',
  titleFree: 'Modo Libre · Hoyo {n}',
  titleFreeTiebreak: 'Modo Libre · Desempate',
  // chips
  chipPar: 'Par {n}',
  chipStroke: '{n} golpe',
  chipStrokes: '{n} golpes',
  // aviso de salida
  quitFree: 'Saldrás al lobby. No pierdes nada.',
  quitPractice: 'La partida de práctica se pierde.',
  quitPracticePaid: 'La partida se pierde y la entrada de {fee} monedas no se devuelve.',
  quitLive: 'Si sales ahora abandonas: este hoyo y los que te faltan cuentan con el máximo de golpes. La entrada de {fee} monedas no se devuelve.',
  quitLiveSent: 'Si sales ahora abandonas: los hoyos que te faltan cuentan con el máximo de golpes. La entrada de {fee} monedas no se devuelve.',
  quitLiveRound: 'Has completado tu ronda y tu resultado cuenta. Si hay empate en cabeza, se juega un desempate: si sales ahora, renuncias a él. La entrada de {fee} monedas no se devuelve.',
  quitLiveDone: 'Ya has terminado. Si sales, el premio te llega igual al saldo, pero no sumas la XP, la victoria ni la racha.',
  quitLiveTiebreak: 'Si sales ahora pierdes el desempate. La entrada de {fee} monedas no se devuelve.',
  // reloj
  clockLive: 'La partida sigue en directo: el reloj del hoyo no se para · quedan {s} s',
  clockPractice: 'Los rivales siguen jugando: el reloj no se para · quedan {s} s',
});
