import { register } from './index.js';

register('mapLoading', {
  dialog: 'Cargando {name}',
  bar: 'Progreso de la carga',
  engine: 'Preparando el motor del juego',
  field: 'Montando el campo',
  ball: 'Sacando tu bola',
  effects: 'Preparando los efectos',
  textures: 'Texturas',
  texturesCount: '{done} de {total}',
  shaders: 'Ajustando luces y shaders',
  enter: 'Listo, entrando',
  fail_engine: 'No se pudo descargar el juego. Revisa tu conexión y pulsa Reintentar.',
});
