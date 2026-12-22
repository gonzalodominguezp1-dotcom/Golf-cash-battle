// Genera public/skins/low/<id>.webp para las skins de BAKE (bake.js). Requiere playwright y Pillow (python3).
//   1) vite build -c scripts/bake-low-skins/vite.config.js && servir dist-bake/  2) node run.cjs <url> <carpeta de salida>
const { chromium } = require('playwright');
const fs = require('node:fs');
(async () => {
  const [url, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage();
  const errs = [];
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 600)));
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url);
  await p.waitForFunction(() => window.bake);
  for (const id of await p.evaluate(() => window.BAKE_IDS)) {
    const data = await p.evaluate((i) => window.bake(i), id);
    fs.writeFileSync(`${out}/${id}.png`, Buffer.from(data.split(',')[1], 'base64'));
    console.log('horneada', id);
  }
  console.log('errores:', JSON.stringify(errs.slice(0, 3)));
  await b.close();
})();
