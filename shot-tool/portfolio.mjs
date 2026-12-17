// Portfolio stills of the 3D temple, taken from the local site in headed Chrome.
// Usage (from shot-tool/):  node portfolio.mjs [shot ...]   e.g. node portfolio.mjs shot1 shot2
//   shot3 and shot5 are of one deity: node portfolio.mjs shot5=12 shot3=7 picks which (0-19).
//   node portfolio.mjs figures   makes a numbered sheet of all twenty to choose from.
// Each shot sets the camera through window.templeShot (temple-space.js); nothing is navigated by hand.
import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve('..');
const OUT = path.join(ROOT, 'portfolio_shots');
const PORT = 8766;
const VIEWPORT = { width: 1920, height: 1080 };
const PIXEL_RATIO = 2; // 3840 x 2160
const PREVIEW_WIDTH = 1280;
const EYE = 2.5; // the hall is 1.56x life size: this is a 1.6 m eye height
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.json': 'application/json', '.wasm': 'application/wasm',
  '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };
// Everything laid over the scene except the story card, which shots opt into.
const HUD = '.topbar,.dock,.move-pad,.location,.vignette,.directory,.entrance,.intro-poster,#help,#fatal';
const HIDE_HUD = `${HUD}{display:none!important} *{cursor:none!important}`;

/**
 * name: [file, { card, vr, stereo, leftHand, hideVrCard, select, figure, outdoors, view, aim, settleMs }]
 * figure: this shot is of one deity, chosen on the command line (shot5=12); its view comes from figureViews.
 * view: camera position and look-at in scene metres (x, y up, z toward the gateway), fov vertical degrees.
 * aim: world point the previewed right controller points at.
 */
const CLOSE_HAND = [.15, -.125, -.42]; // the controller held higher, to stay in a narrow frame
const DEFAULT_FIGURE = { shot3: 2, shot3stereo: 2, shot5: 0 };
const FIGURES_IN_BAYS = 20; // the last station is the main altar

/** Views of the figure at a station, framed the same way whichever one it is. `side` is -1 or 1. */
const figureViews = {
  // Standing in the aisle with the card open: the figure left of centre, the card to its right.
  // A long lens from the aisle: the figure fills most of the height, the card is beside it.
  shot3: ([x, , z], side) => ({ position: [side * 2.4, EYE, z], look: [x, 4.0, z + side * 2.5], fov: 50 }),
  shot3stereo: ([x, , z], side) => ({ position: [side * 2.0, EYE, z + side * .6], look: [side * 9, 3.5, z + side * 1.5], fov: 92 }),
  // Medium close-up with the story card at the top right.
  shot5: ([x, , z], side) => ({ position: [side * 5.0, 3.6, z], look: [x, 4.6, z + side * 1.25], fov: 40 }),
};

const SHOTS = {
  shot1: ['shot1_main_aisle.png', { view: { position: [0, EYE, 7], look: [0, EYE, -116], fov: 62 } }],
  shot2: ['shot2_gateway.png', { outdoors: 1, view: { position: [0, -3.72 + 1.9, 104], look: [0, 6.2, 72], fov: 50 } }],
  shot3: ['shot3_vr_statue.png', { vr: true, leftHand: false, rightHand: CLOSE_HAND, figure: 'shot3', aimHeight: 4.8 }],
  // The same view as a headset's screen capture shows it: both eyes side by side.
  shot3stereo: ['shot3_vr_stereo.png', { vr: true, stereo: true, figure: 'shot3stereo', aimHeight: 4.6 }],
  shot4: ['shot4_vr_main_altar.png', { vr: true, leftHand: false, select: 20, rightHand: [.34, -.2, -.42], view: { position: [0, 2.6, -105.2], look: [0, 5.6, -116], fov: 74 }, aim: [0, 4.8, -116] }],
  shot5: ['shot5_statue_card.png', { card: true, hideVrCard: true, figure: 'shot5' }],
};

const server = http.createServer((request, response) => {
  const file = path.join(ROOT, decodeURIComponent(request.url.split('?')[0]));
  fs.readFile(file, (error, data) => {
    if (error) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(data);
  });
}).listen(PORT);

async function capture(browser, name, figure) {
  const [baseFile, shot] = SHOTS[name].map((part) => (typeof part === 'object' ? { ...part } : part));
  const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: PIXEL_RATIO, reducedMotion: 'reduce' });
  const problems = [];
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text().slice(0, 300)); });
  page.on('pageerror', (error) => problems.push(String(error).slice(0, 300)));
  await page.goto(`http://localhost:${PORT}/temple-space.html?fx=full&lang=en${shot.vr ? '&vr=preview' : ''}`, { waitUntil: 'load', timeout: 120000 });
  await page.addStyleTag({ content: HIDE_HUD + (shot.card ? '' : ' #detail{display:none!important}') });
  await page.waitForFunction(() => window.templeShot, null, { timeout: 60000 });
  await page.evaluate(() => document.querySelector('.entrance-skip')?.click());
  await page.waitForFunction(() => window.templeShot.isSettled, null, { timeout: 240000, polling: 500 });
  let file = baseFile;
  if (shot.figure) {
    shot.select = figure ?? DEFAULT_FIGURE[name];
    // A deity asked for by number is kept beside the others: shot5_statue_card_02.png.
    if (figure !== undefined) file = baseFile.replace('.png', `_${String(figure).padStart(2, '0')}.png`);
    const { position } = await page.evaluate((index) => window.templeShot.station(index), shot.select);
    shot.view = figureViews[shot.figure](position, Math.sign(position[0]));
    if (shot.aimHeight) shot.aim = [position[0], shot.aimHeight, position[2]];
  }
  if (shot.select !== undefined) {
    await page.evaluate((index) => window.templeShot.select(index), shot.select);
    await page.waitForTimeout(1500);
  }
  await page.evaluate(({ view, outdoors, stereo, leftHand, rightHand, hideVrCard }) => {
    if (leftHand === false) window.templeShot.leftHand(false);
    if (rightHand) window.templeShot.rightHandAt(rightHand);
    if (hideVrCard) window.templeShot.hideVrCard();
    window.templeShot.outdoors(outdoors ?? 0);
    window.templeShot.view(view);
    window.templeShot.stereo(Boolean(stereo));
  }, shot);
  if (shot.aim) {
    await page.waitForTimeout(300);
    const [x, y] = await page.evaluate((point) => window.templeShot.project(point), shot.aim);
    // In a stereo still the mouse aims in the full-width view the two eyes are derived from.
    await page.mouse.move(x * VIEWPORT.width, y * VIEWPORT.height);
  }
  await page.waitForTimeout(shot.settleMs ?? 2500);
  const target = path.join(OUT, file);
  await page.screenshot({ path: target, type: 'png' });
  const preview = await browser.newPage({ viewport: { width: PREVIEW_WIDTH, height: PREVIEW_WIDTH * 9 / 16 } });
  await preview.setContent(`<body style="margin:0;background:#000"><img src="http://localhost:${PORT}/portfolio_shots/${file}" style="width:100%"></body>`);
  await preview.waitForTimeout(600);
  await preview.screenshot({ path: path.join(OUT, 'previews', file.replace('.png', '.jpg')), type: 'jpeg', quality: 88 });
  await preview.close();
  console.log(JSON.stringify({ shot: name, file, figure: shot.select, view: shot.view, problems: [...new Set(problems)].slice(0, 8) }));
  await page.close();
}

/** Every figure in its bay, framed as shot 5 without the card, on one numbered sheet to choose from. */
async function contactSheet(browser) {
  const size = { width: 960, height: 540 };
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await page.goto(`http://localhost:${PORT}/temple-space.html?fx=full&lang=en`, { waitUntil: 'load', timeout: 120000 });
  await page.addStyleTag({ content: `${HIDE_HUD} #detail{display:none!important}` });
  await page.waitForFunction(() => window.templeShot, null, { timeout: 60000 });
  await page.evaluate(() => document.querySelector('.entrance-skip')?.click());
  await page.waitForFunction(() => window.templeShot.isSettled, null, { timeout: 240000, polling: 500 });
  const folder = path.join(OUT, 'previews', 'figures');
  fs.mkdirSync(folder, { recursive: true });
  const cells = [];
  for (let index = 0; index < FIGURES_IN_BAYS; index++) {
    const { position, name } = await page.evaluate((i) => { window.templeShot.select(i); window.templeShot.hideVrCard(); return window.templeShot.station(i); }, index);
    await page.evaluate((view) => { window.templeShot.outdoors(0); window.templeShot.view(view); }, figureViews.shot5(position, Math.sign(position[0])));
    await page.waitForTimeout(700);
    const file = `${String(index).padStart(2, '0')}.jpg`;
    await page.screenshot({ path: path.join(folder, file), type: 'jpeg', quality: 85 });
    cells.push(`<figure><img src="http://localhost:${PORT}/portfolio_shots/previews/figures/${file}"><figcaption>${index} · ${name}</figcaption></figure>`);
  }
  await page.setViewportSize({ width: 2000, height: 1000 });
  await page.setContent(`<style>body{margin:0;background:#0b0302;color:#f3e9da;font:22px "Songti SC",serif;display:grid;grid-template-columns:repeat(5,1fr);gap:6px;padding:6px}
    figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:10px;bottom:8px;text-shadow:0 0 6px #000,0 0 6px #000}</style>${cells.join('')}`);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'previews', 'figures_contact_sheet.jpg'), type: 'jpeg', quality: 88, fullPage: true });
  console.log(JSON.stringify({ sheet: 'figures_contact_sheet.jpg', figures: FIGURES_IN_BAYS }));
  await page.close();
}

fs.mkdirSync(path.join(OUT, 'previews'), { recursive: true });
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SHOTS);
const isContactSheet = wanted[0] === 'figures';
const browser = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', `--window-size=${VIEWPORT.width},${VIEWPORT.height + 90}`] });
for (const request of isContactSheet ? [] : wanted) {
  const [name, figure] = request.split('='); // shot5=12 takes shot 5 of figure 12
  try { await capture(browser, name, figure === undefined ? undefined : Number(figure)); } catch (error) { console.log(JSON.stringify({ shot: request, failed: String(error).slice(0, 400) })); }
}
if (isContactSheet) await contactSheet(browser);
await browser.close();
server.close();
