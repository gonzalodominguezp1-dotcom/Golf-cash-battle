// Agua, peces y hierba del decorado. Las pruebas de cada uno están en tests/entorno/; van en un solo proceso porque miran el
// mismo decorado y así se monta una vez, no tres. Para pasar solo una: node --test tests/entorno/agua.js
import './entorno/agua.js';
import './entorno/peces.js';
import './entorno/hierba.js';
