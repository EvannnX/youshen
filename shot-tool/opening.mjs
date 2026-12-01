// Frames of the opening (globe intro, arrival, walk through the doors) on one sheet, to review its timing and framing.
// Usage (from shot-tool/):  node opening.mjs <out.jpg> [seconds=110] [every=4]
import { chromium } from 'playwright';
import http from 'http'; import fs from 'fs'; import path from 'path';
const ROOT = path.resolve('..'), PORT = 8769;
const [out, seconds = 110, every = 4, start = 1] = process.argv.slice(2);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.json': 'application/json', '.wasm': 'application/wasm', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(PORT);
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const problems = [];
page.on('pageerror', (e) => problems.push(String(e).slice(0, 200)));
const began = Date.now();
await page.goto(`http://localhost:${PORT}/temple-space.html`, { waitUntil: 'commit' });
const cells = [];
for (let t = Number(start); t <= Number(seconds); t += Number(every)) {
  await page.waitForTimeout(Math.max(0, began + t * 1000 - Date.now()));
  const state = await page.evaluate(() => window.templeDiagnostics ? { entering: window.templeDiagnostics().entrance } : {}).catch(() => ({}));
  const data = await page.screenshot({ type: 'jpeg', quality: 70 });
  cells.push(`<figure><img src="data:image/jpeg;base64,${data.toString('base64')}"><figcaption>${t}s ${state.entering === false ? 'inside' : ''}</figcaption></figure>`);
}
const sheet = await browser.newPage({ viewport: { width: 2400, height: 400 } });
await sheet.setContent(`<style>body{margin:0;background:#000;color:#fff;font:18px sans-serif;display:grid;grid-template-columns:repeat(5,1fr);gap:3px}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:6px;top:4px;text-shadow:0 0 5px #000,0 0 5px #000}</style>${cells.join('')}`);
await sheet.waitForTimeout(800);
await sheet.screenshot({ path: out, type: 'jpeg', quality: 80, fullPage: true });
console.log(JSON.stringify({ frames: cells.length, problems }));
await browser.close(); server.close();
