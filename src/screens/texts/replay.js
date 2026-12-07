import { register } from './index.js';

// «Volver a jugar» en sala: votación de todos con plazo del servidor.
register('replay', {
  title: 'Volver a jugar',
  askMine: 'Esperando a que acepte el resto de la sala.',
  askOther: '{name} quiere volver a jugar.',
  askOtherAction: 'Si todos aceptáis, buscáis partida juntos.',
  table: 'Mesa {name} · entrada {fee} monedas',
  feeNote: 'Aceptar es aceptar pagarla.',
  accept: 'Aceptar',
  decline: 'Ahora no',
  accepted: 'Has aceptado',
  acceptedState: 'ha aceptado',
  waitingState: 'esperando',
  secondsLeft: '{n} s',
  countLabel: 'Quedan {n} segundos',
  countDone: 'Se acabó el tiempo',
  progress: '{a} de {b} han aceptado',
  you: 'Tú',
  back: 'Volver a la sala',
  reason_expired: 'No aceptasteis todos a tiempo. Volvéis a la sala.',
  reason_rejected: 'Alguien ha dicho «ahora no». Volvéis a la sala.',
  reason_tier_changed: 'La mesa ha cambiado y no has pagado nada. Volvéis a la sala.',
  reason_failed: 'No se pudo buscar partida. Volvéis a la sala.',
  launching: 'Todos han aceptado. Buscando partida…',
});
