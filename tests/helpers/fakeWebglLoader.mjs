// Para probar en node el visor de skins: `three` de verdad con un WebGLRenderer que no dibuja y apunta lo que le piden.
const SHIM = `
export * from 'three?real';
import { Vector2 } from 'three?real';
export class WebGLRenderer {
  constructor({ canvas }) { this.domElement = canvas; this.size = new Vector2(); this.views = []; this.compiled = 0; this.info = { memory: {}, programs: [] }; globalThis.lastRenderer = this; }
  setPixelRatio() {}
  setSize(w, h) { this.size.set(w, h); }
  getSize(v) { return v.copy(this.size); }
  setScissorTest() {}
  setScissor() {}
  setViewport(...a) { this.view = a; }
  clear() { this.views = []; }
  compile() { this.compiled++; }
  render(scene, camera) { this.views.push({ view: this.view, scene, camera }); }
  dispose() { this.disposed = true; }
  forceContextLoss() {}
}`;
export async function resolve(spec, ctx, next) {
  if (spec === 'three?real') return next('three', { ...ctx, parentURL: import.meta.url });
  if (spec === 'three' && /\/src\/ui\/skinInspector\.js/.test(ctx.parentURL ?? '')) return { url: `data:text/javascript,${encodeURIComponent(SHIM)}`, shortCircuit: true };
  return next(spec, ctx);
}
