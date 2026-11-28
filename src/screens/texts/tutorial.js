import { register } from './index.js';

// Textos del popup de bienvenida y del tutorial (src/ui/tutorial.js).
register('tutorial', {
  welcomeKicker: 'Cuenta verificada',
  welcomeTitle: 'Te damos la bienvenida a Golf Cash Battle',
  welcomeName: '{name}, ya estás dentro.',
  welcomeText: 'Te enseñamos lo básico en un minuto.',
  start: 'Empezar tutorial',
  skip: 'Saltar',
  next: 'Siguiente',
  back: 'Atrás',
  progress: 'Paso {current} de {total}',

  introTitle: 'Minigolf contra rivales',
  introText: 'Todos jugáis los mismos hoyos a la vez. Gana quien emboca con menos golpes.',

  controlsTitleMobile: 'Cómo tirar en móvil',
  controlsTitleDesktop: 'Cómo tirar en ordenador',
  mobileShot: 'Arrastra desde la bola hacia atrás y suelta para tirar.',
  mobileCamera: 'Desliza fuera de la bola para mover la cámara.',
  // lo cambia la tarea del zoom con dos dedos: solo este texto
  mobilePinch: 'Pellizca con dos dedos para acercar o alejar.',
  desktopShot: 'Apunta con el ratón. Mantén el clic izquierdo para cargar y suelta para tirar.',
  desktopCamera: 'Clic derecho: girar la cámara. Rueda: fuerza o zoom (se elige en Ajustes).',
  desktopKeys: 'Espacio: vista del mapa. Esc: ajustes.',
  showMobile: 'Ver controles de móvil',
  showDesktop: 'Ver controles de ordenador',

  timerTitle: 'Tiempo por hoyo',
  timerText: 'Cuando el primero emboca empieza la cuenta atrás: el resto tiene {s} s para embocar.',

  tablesTitle: 'Mesas y bote',
  // settle (src/match/MatchService.js): empate en cabeza -> tiro de desempate; solo se reparte si sigue empatado
  tablesText: 'Las entradas de los jugadores forman el bote. Quien gana se lleva el bote menos un {pct} % de comisión. Si hay empate, se juega un tiro de desempate.',
  tablesNote: 'Son créditos de demostración: no tienen valor real.',

  skinsTitle: 'Skins, marcos y avatar',
  skinsText: 'Las bolas se equipan en Skins. El avatar y el marco, en tu Cuenta.',

  friendsTitle: 'Amigos y grupo',
  friendsText: 'Añade amigos en Amigos e invítalos a tu grupo para entrar juntos en una mesa.',

  finishTitle: '¡A jugar!',
  finishText: 'Practica en Modo Libre sin rivales ni entrada.',
  finishFreeplay: 'Ir a Modo Libre',

  replay: 'Ver tutorial',
  replayHint: 'Vuelve a ver cómo se juega.',
});
