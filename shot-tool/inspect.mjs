// Diagnostic sheets of the temple for checking fit and clipping.
// Usage (from shot-tool/):  node inspect.mjs <out-dir> '<json: {sheetName: [{position, look, fov, label}]}>'  or  node inspect.mjs <out-dir> figures
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve('..');
const PORT = 8767;
const CELL = { width: 800, height: 450 };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.json': 'application/json', '.wasm': 'application/wasm' };
const HIDE = '.topbar,.dock,.move-pad,.location,.vignette,.directory,.entrance,.intro-poster,#help,#fatal,#detail{display:none!important}';
const [out, spec] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });

const server = http.createServer((request, response) => {
  const file = path.join(ROOT, decodeURIComponent(request.url.split('?')[0]));
  fs.readFile(file, (error, data) => {
    if (error) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(data);
  });
}).listen(PORT);

const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: CELL, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await page.goto(`http://localhost:${PORT}/temple-space.html?lang=en&fx=${process.env.SHOT_FX ?? "full"}${process.env.SHOT_QUERY ?? ""}`, { waitUntil: 'load', timeout: 120000 });
await page.addStyleTag({ content: HIDE });
await page.waitForFunction(() => window.templeShot, null, { timeout: 60000 });
await page.evaluate(() => document.querySelector('.entrance-skip')?.click());
await page.waitForFunction(() => window.templeShot.isSettled, null, { timeout: 240000, polling: 500 });

let sheets;
if (spec === 'figures') {
  const stations = [];
  for (let i = 0; i < 20; i++) stations.push(await page.evaluate((index) => { window.templeShot.select(index); window.templeShot.hideVrCard(); return window.templeShot.station(index); }, i));
  await page.waitForTimeout(8000);
  const view = (make) => stations.map(({ position: [x, , z], name }, i) => ({ ...make(x, z, Math.sign(x)), label: `${i} ${name}` }));
  sheets = {
    feet: view((x, z, s) => ({ position: [s * 6.5, 2.0, z + 2.5], look: [x, 1.5, z], fov: 38 })),
    body: view((x, z, s) => ({ position: [s * 3.5, 3.4, z + 3], look: [x, 3.6, z], fov: 48 })),
    back: view((x, z, s) => ({ position: [s * 13.5, 5.5, z + 5], look: [x, 3.6, z], fov: 55 })),
  };
} else sheets = JSON.parse(spec);

for (const [name, views] of Object.entries(sheets)) {
  const cells = [];
  for (const [i, view] of views.entries()) {
    await page.evaluate((v) => { window.templeShot.outdoors(v.outdoors ?? 0); window.templeShot.view(v); }, view);
    await page.waitForTimeout(500);
    const data = await page.screenshot({ type: 'jpeg', quality: 80 });
    cells.push(`<figure><img src="data:image/jpeg;base64,${data.toString('base64')}"><figcaption>${view.label ?? i}</figcaption></figure>`);
  }
  const columns = Math.min(views.length, 4);
  const sheet = await browser.newPage({ viewport: { width: columns * 640, height: 400 } });
  await sheet.setContent(`<style>body{margin:0;background:#000;color:#fff;font:20px sans-serif;display:grid;grid-template-columns:repeat(${columns},1fr);gap:4px}
    figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:8px;top:6px;text-shadow:0 0 5px #000,0 0 5px #000}</style>${cells.join('')}`);
  await sheet.waitForTimeout(800);
  await sheet.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 82, fullPage: true });
  await sheet.close();
  console.log('SHEET', name, views.length);
}
await browser.close();
server.close();
