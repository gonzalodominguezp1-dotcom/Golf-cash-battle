import * as THREE from 'three';

// El atajo de la cobra (theme.decor.portal.kind = 'cobra', La Tumba del Faraón). El tubo de `portals` no se dibuja: la bola
// desaparece en la boca y sale en el tesoro. En cada extremo, un resplandor de oro tenue y, al pasar la bola, un destello corto.

/** Segundos que dura un destello: uno por extremo y paso, así que nunca hay más de tres por segundo. */
export const FLASH_S = 0.8;
export const isCobra = (theme) => theme?.decor?.portal?.kind === 'cobra';

export function makeCobraPortal(portal, { liftA = 0, liftB = 0, style, still = false } = {}) {
  const group = new THREE.Group(), geo = new THREE.PlaneGeometry(2, 2);
  group.name = 'cobra-portal';
  const ends = [[portal.a, liftA, style.in], [portal.b, liftB, style.out]].map(([[x, z], y, color], i) => {
    const u = { uK: { value: 1 }, uIdle: { value: 0.3 }, uColor: { value: new THREE.Color(color) }, uSize: { value: i ? 0.6 : 0.75 } };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'cobra-flash', uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vP; uniform float uSize;
        void main() { vP = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy * uSize; gl_Position = projectionMatrix * c; }`,
      // uK: 0 al pasar la bola, 1 apagado. Halo, cruz de brillo y un anillo que se abre
      fragmentShader: `varying vec2 vP; uniform float uK, uIdle; uniform vec3 uColor;
        void main() {
          float r = length(vP), on = pow(1.0 - uK, 1.6), halo = pow(max(0.0, 1.0 - r), 2.5);
          float star = pow(max(0.0, 1.0 - abs(vP.x)), 5.0) * exp(-abs(vP.y) * 26.0) + pow(max(0.0, 1.0 - abs(vP.y)), 5.0) * exp(-abs(vP.x) * 26.0);
          float ring = exp(-pow((r - 0.15 - 0.75 * uK) * 14.0, 2.0)) * (1.0 - smoothstep(0.85, 1.0, r));
          float a = halo * (0.28 * uIdle + 0.75 * on) + on * (0.7 * star + 0.45 * ring);
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.97, 0.85), 0.5 * on * halo) * a, 1.0); // sin conversión de color: en Bajo, que pinta directo en pantalla, la suma saldría quemada
        }`,
    }));
    mesh.name = 'cobra-flash';
    mesh.position.set(x, y + 0.3, z);
    mesh.raycast = () => {};
    group.add(mesh);
    return { u, at: -Infinity };
  });
  let inside = false;
  return {
    group,
    /** ball: la bola de la física; con ball.track 'tube' va por dentro. */
    update(t, ball) {
      const now = ball?.track?.kind === 'tube';
      if (now !== inside) ends[now ? 0 : 1].at = t;
      inside = now;
      for (const e of ends) {
        if (t < e.at) e.at = -Infinity; // el hoyo ha vuelto a empezar
        e.u.uK.value = Math.min(1, (t - e.at) / FLASH_S);
        e.u.uIdle.value = still ? 0.8 : 0.8 + 0.2 * Math.sin(t * 1.3);
      }
    },
  };
}
