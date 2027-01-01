// Árboles y arbustos del decorado ya colocados en los hoyos. Las pruebas de cada uno están en tests/entorno/; van en un solo
// proceso porque casi todas miran el mismo decorado (el de los `ANTES` del catálogo) y así se monta una vez, no cinco.
// Para pasar solo una: node --test tests/entorno/pine.js
import './entorno/pine.js';
import './entorno/palm.js';
import './entorno/shrub.js';
import './entorno/specials.js';
import './entorno/round-tree.js';
