import { register } from './index.js';

// «Volver a jugar» en sala: botón del resultado final (replayButton) y avisos de por qué se vuelve a la sala.
register('replay', {
  title: 'Volver a jugar',
  reason_expired: 'No aceptasteis todos a tiempo. Volvéis a la sala.',
  reason_rejected: 'Alguien ha dicho «ahora no». Volvéis a la sala.',
  reason_tier_changed: 'La mesa ha cambiado y no has pagado nada. Volvéis a la sala.',
  reason_failed: 'No se pudo buscar partida. Volvéis a la sala.',
  btnSearching: 'Buscando en {n}...',
  btnJoinHint: 'Pulsa para unirte.',
  btnReady: '{a} de {b} listos',
});
