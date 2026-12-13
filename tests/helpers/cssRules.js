import assert from 'node:assert/strict';

// Reglas de rendimiento de los CSS nuevos (el CSS ya viene sin comentarios).
export function assertAnimationRules(css) {
  assert.doesNotMatch(css, /backdrop-filter\s*:\s*(?!\s*none)/); // «none» solo anula el desenfoque del .overlay
  for (const kf of css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?\})\s*\}/g)) {
    const props = [...kf[1].matchAll(/([\w-]+)\s*:/g)].map((m) => m[1]);
    for (const p of props) assert.ok(['transform', 'opacity'].includes(p), `keyframe anima ${p}: ${kf[0].slice(0, 60)}`);
  }
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.doc-hidden [^{]*\{[^}]*animation-play-state: paused/);
  assert.doesNotMatch(css, /\.tier--[a-z]+\s*::?(before|after)/);
  assert.doesNotMatch(css, /transition:[^;]*\bwidth\b/);
}
