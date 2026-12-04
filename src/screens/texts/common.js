import { register } from './index.js';

register('common', {
  back: 'Volver',
  retry: 'Reintentar',
  loading: 'Cargando…',
  news: '{n} novedades',
  empty: 'Todavía no hay nada aquí.',
  error: 'No se pudo cargar. Inténtalo de nuevo.',
  lobby: 'Lobby',
  lobbyLabel: 'Volver al lobby',
});

register('common', {
  screenError: 'No se pudo abrir la pantalla. Volvemos al inicio.',
  underConstruction: 'En construcción',
  underConstructionText: 'Esta pantalla llegará pronto.',
});

register('common', {
  rootError: 'No se pudo abrir el juego. Inténtalo de nuevo.',
});

// HUD de la partida (GolfGame): tiro táctil con el dedo vuelto a la bola.
register('common', {
  aimCancel: 'Suelta para cancelar',
});
