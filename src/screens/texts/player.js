import { register } from './index.js';

// Pantalla «Jugador»: el perfil público de otro jugador (solo nombre, avatar, marco y nivel).
register('player', {
  title: 'Perfil',
  level: 'Nivel {n}',
  frame: 'Marco: {name}',
  loadError: 'No se pudo cargar el perfil. Inténtalo de nuevo.',
  notFound: 'Este jugador no existe.',
  back: 'Volver',
  offline: 'El perfil de otros jugadores necesita conexión.',
});
