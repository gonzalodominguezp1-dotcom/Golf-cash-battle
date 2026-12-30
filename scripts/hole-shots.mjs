// Capturas de un hoyo con el juego real (vista general, intro y cámara de juego en varios puntos), sin cuenta ni
// partida: Vite de este proyecto + Chrome sin ventana (WebGL por SwiftShader) + scripts/estadio-lab.html.
//
// Uso: node scripts/hole-shots.mjs "<hoyo>" <carpeta> [ancho alto]
// Deja en la carpeta: overview.png, intro.png, tee.png y play-<n>.png (la bola en los puntos de paso del hoyo,
// mirando hacia el siguiente). Con NEAR (ver abajo) saca además near-<n>.png con la cámara fija; en overview imprime
// calls y triángulos por fotograma.
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { COURSES } from '../src/game/courses.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [name = 'El Gran Estadio', out = join(tmpdir(), 'hole-shots'), W = '1280', H = '800'] = process.argv.slice(2);
const course = COURSES.find((c) => c.name === name);
if (!course) throw new Error(`no existe el hoyo ${name}`);
const chrome = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = Number(process.env.CHROME_DEBUG_PORT ?? 9334);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

const vite = await createServer({ root, logLevel: 'silent', server: { port: 0, strictPort: false } });
await vite.listen();
const base = vite.resolvedUrls.local[0].replace(/\/$/, '');
const profile = await mkdtemp(join(tmpdir(), 'hole-shots-'));
const browser = spawn(chrome, [
  '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', `--use-angle=${process.env.ANGLE ?? 'swiftshader'}`, '--enable-unsafe-swiftshader', // ANGLE=d3d11: con la gráfica de verdad, mucho más rápido
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });
const debugUrl = `http://127.0.0.1:${port}`;
// En Windows, kill() solo para el lanzador y el navegador oculto sigue gastando procesador: se le pide que se cierre él
const closeBrowser = async () => {
  await fetch(`${debugUrl}/json/version`).then((r) => r.json()).then(({ webSocketDebuggerUrl }) => new Promise((ok) => {
    const all = new WebSocket(webSocketDebuggerUrl);
    all.onopen = () => all.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    all.onclose = all.onerror = ok;
    setTimeout(ok, 5000).unref();
  })).catch(() => {});
  browser.kill();
};

let ws, nextId = 1;
const pending = new Map();
const send = (method, params = {}) => new Promise((ok, fail) => {
  const id = nextId++;
  pending.set(id, { ok, fail });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
};
const shot = async (file) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(out, file), Buffer.from(data, 'base64'));
  console.log(file);
};

try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${debugUrl}/json/version`).then(() => true, () => false)) break;
    await sleep(200);
  }
  await mkdir(out, { recursive: true });
  const url = `${base}/scripts/estadio-lab.html?course=${encodeURIComponent(name)}${process.env.QUALITY ? `&quality=${process.env.QUALITY}` : ''}`; // QUALITY=low|medium|high
  const target = await fetch(`${debugUrl}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' }).then((r) => r.json());
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    // avisos y errores de la página (sombreadores que no compilan, texturas que faltan)
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) console.log(m.params.type, m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1500));
    if (m.method === 'Runtime.exceptionThrown') console.log('excepción', (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 1500));
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.error) p.fail(new Error(JSON.stringify(m.error)));
    else p.ok(m.result);
  };
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: Number(W), height: Number(H), deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 300; i++) {
    const t = await evaluate('document.title').catch(() => '');
    if (t === 'listo') break;
    await sleep(300);
  }
  await sleep(600);
  await shot('intro.png');
  await sleep(9000);
  await shot('tee.png');
  await evaluate('lab.overview(true)');
  await sleep(4000);
  await shot('overview.png');
  console.log('overview', JSON.stringify(await evaluate('lab.stats()')));
  // EVAL='expresión': la evalúa en la página tras la vista general y la imprime (depurar)
  if (process.env.EVAL) console.log('eval', JSON.stringify(await evaluate(process.env.EVAL)));
  // capturas de cerca (NEAR='x,y,z,lx,ly,lz;x,y,z,lx,ly,lz;...' en coordenadas del juego): near-<n>.png
  for (const [i, spec] of (process.env.NEAR ?? '').split(';').filter(Boolean).entries()) {
    const v = spec.split(',').map(Number);
    await evaluate(`lab.cam([${v.slice(0, 3)}], [${v.slice(3, 6)}])`);
    await sleep(1500);
    await shot(`near-${i}.png`);
  }
  await evaluate('lab.cam(null)');
  await evaluate('lab.overview(false)');
  const pts = [...(course.waypoints ?? []), course.cup];
  for (let i = 0; i < pts.length - 1; i++) {
    if (process.env.STOPS && !process.env.STOPS.split(',').includes(String(i))) continue; // STOPS=0,5: solo esas paradas
    const [x, z] = pts[i], [nx, nz] = pts[i + 1];
    await evaluate(`(() => { const g = lab.game; Object.assign(g.ball, { x: ${x}, z: ${z}, vx: 0, vz: 0 }); g.yaw = Math.atan2(${nx - x}, -(${nz - z})); return 1; })()`);
    await sleep(2500);
    await shot(`play-${i}.png`);
  }
} finally {
  ws?.close();
  await closeBrowser();
  await vite.close();
}
