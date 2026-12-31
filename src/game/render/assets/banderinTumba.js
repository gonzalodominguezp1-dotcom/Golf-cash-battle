import * as THREE from 'three';
import { drawScarab } from './emblemaEscarabajo.js';

// Banderín de La Tumba del Faraón (theme.decor.flag): rojo y lapislázuli con cola de golondrina y el escarabajo alado de oro.

let cached = null;

/** { front, back } o null sin `document`. Las dos caras enseñan el emblema derecho (es simétrico): la cola, siempre fuera. */
export function scarabFlagTextures(style) {
  if (cached || typeof document === 'undefined') return cached;
  const W = 512, H = 312, face = () => {
    const el = Object.assign(document.createElement('canvas'), { width: W, height: H }), c = el.getContext('2d');
    if (!c) return null;
    const hex = (v, k = 1) => new THREE.Color(v).multiplyScalar(k).getStyle();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(W, 0); c.lineTo(W * 0.86, H / 2); c.lineTo(W, H); c.lineTo(0, H); c.closePath(); c.clip();
    c.fillStyle = hex(style.cloth); c.fillRect(0, 0, W, H);
    c.fillStyle = hex(style.lapis); c.fillRect(0, H * 0.68, W, H);
    c.strokeStyle = hex(style.gold); c.lineWidth = 16; c.stroke();
    c.lineWidth = 7; c.beginPath(); c.moveTo(0, H * 0.68); c.lineTo(W, H * 0.68); c.stroke();
    c.translate(W * 0.45, H * 0.56); c.scale(84, 84); c.lineJoin = c.lineCap = 'round';
    const fill = { pluma0: style.gold, pluma1: style.turquoise, pluma2: style.lapis, cuerpo: style.gold, peto: style.turquoise, cabeza: style.gold, sol: 0xe2572b };
    drawScarab(c, (kind) => {
      c.strokeStyle = kind === 'pata' ? hex(style.gold) : hex(0x3a2410);
      c.lineWidth = kind === 'pata' ? 0.11 : 0.045;
      if (fill[kind] !== undefined) { c.fillStyle = hex(fill[kind]); c.fill(); }
      c.stroke();
    });
    const t = new THREE.CanvasTexture(el);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.userData.gcbShared = true;
    return t;
  };
  const front = face();
  return front ? (cached = { front, back: front }) : null;
}
