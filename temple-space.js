import * as THREE from 'three';
import { columnRows, deityRows, hall } from './temple-layout.js?v=20261219-warm';
import { buildTempleArchitecture } from './temple-architecture.js?v=20261219-warm';
import { createEntrance, EXTERIOR_FOG } from './temple-entrance.js?v=20261219-warm';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { deities } from './temple-space-data.js?v=20261219-warm';
import { deityText } from './temple-deity-text.js?v=20261219-warm';
import { templeProps } from './temple-props.js?v=20261219-warm';
import { applyRelaxedPose } from './temple-pose.js?v=20260923-clearance-3';
import { agedTempleMaterial } from './temple-materials.js?v=20261219-warm';
import { TEMPLE_COLORS, lightHall } from './temple-lighting.js?v=20261219-warm';
import { chatAddressFor, DEITIES } from './src/chat/deities.js?v=20261217-ask';
import { applyNightEnvironment } from './temple-environment.js?v=20261219-warm';
import { createGlobeIntro } from './temple-intro.js?v=20261219-warm';
import { createVR } from './temple-vr.js?v=20261219-warm';
import { createSoundscape } from './temple-sound.js?v=20261219-warm';
import { loadBuiltTemple } from './temple-built.js?v=20261219-warm';
import { createWarmup } from './temple-warmup.js?v=20261219-warm';
import { createResolution } from './temple-resolution.js?v=20261219-warm';
import { createNames } from './temple-names.js?v=20261219-warm';
import { stoneMaterial } from './temple-materials.js?v=20261219-warm';

const $ = id => document.getElementById(id);
const USE_BUILT_TEMPLE = new URLSearchParams(location.search).get('temple') !== 'legacy';
const isEnglish = new URLSearchParams(location.search).get('lang') === 'en';
const templeAudio = $('templeAudio');
const audioToggle = $('audioToggle');
templeAudio.volume = 0.32;

const sound = createSoundscape(templeAudio);

function syncAudioControl() {
  const playing = !sound.muted;
  audioToggle.setAttribute('aria-pressed', String(playing));
  audioToggle.textContent = isEnglish ? (playing ? 'Sound on' : 'Sound off') : (playing ? '音乐开' : '音乐关');
  audioToggle.setAttribute('aria-label', isEnglish
    ? (playing ? 'Turn sound off' : 'Turn sound on')
    : (playing ? '关闭神殿声音' : '开启神殿声音'));
}

// One switch for everything the visitor hears: opening score, effects, hall music.
audioToggle.addEventListener('click', () => { sound.setMuted(!sound.muted); syncAudioControl(); });
syncAudioControl();
const englishNames = {
  '保长公': 'Procession Leader', '马夫': 'Horse Handler', '赵世子': 'Prince Zhao',
  '张大世子': 'Elder Prince Zhang', '张二世子': 'Second Prince Zhang', '华光大世子': 'Prince Huaguang',
  '金龙太子': 'Golden Dragon Prince', '长郡主': 'Princess Zhang', '孩儿弟': 'Child Deity',
  '哪吒': 'Nezha', '小太子': 'Little Prince', '文状元': 'Civil Scholar', '七爷': 'Seventh Lord',
  '八爷': 'Eighth Lord', '马元帅': 'Marshal Ma', '温元帅': 'Marshal Wen', '康元帅': 'Marshal Kang',
  '关帝': 'Guan Di', '白马尊王': 'White Horse King', '福州城隍': 'Fuzhou City God', '五福大帝': 'Five Emperors'
};
const englishStages = {
  '开道与仪仗': 'Procession Lead', '世子与陪祀': 'Princes and Attendants',
  '神将与部属': 'Guardians and Retinue', '主祀与地方信仰': 'Main Deities'
};
const deityName = deity => isEnglish ? englishNames[deity.name] || deity.name : deity.name;
const stageName = stage => isEnglish ? englishStages[stage] || stage : stage;
const textOf = deity => deityText[deity.name][isEnglish ? 'en' : 'zh'];
const ui = (zh, en) => isEnglish ? en : zh;

function localizeStaticInterface() {
  if (!isEnglish) return;
  document.documentElement.lang = 'en';
  document.title = 'Immersive Temple — Youshen';
  $('scene').setAttribute('aria-label', 'Interactive Youshen immersive temple');
  renderer.domElement.setAttribute('aria-label', 'Immersive temple. Drag to look around and use arrow keys to walk.');
  const brand = document.querySelector('.brand');
  brand.href = 'en/index.html'; brand.setAttribute('aria-label', 'Youshen home');
  document.querySelector('.topbar nav a').href = 'en/gallery.html';
  document.querySelector('.topbar nav a').textContent = 'Statue Gallery';
  $('helpOpen').setAttribute('aria-label', 'Visitor guide');
  $('detail').setAttribute('aria-label', 'Selected deity details');
  $('detailClose').setAttribute('aria-label', 'Close details');
  $('rotate').textContent = 'Rotate figure'; $('retry').textContent = 'Retry loading';
  document.querySelector('.drawer-title h2').textContent = 'Deity index';
  $('directoryClose').setAttribute('aria-label', 'Close deity index');
  document.querySelector('.location .eyebrow').textContent = 'You are here';
  $('zone').textContent = 'Entrance Hall';
  $('directoryOpen').innerHTML = 'Deity index <span id="count">21</span>';
  $('previous').setAttribute('aria-label', 'Previous figure'); $('next').setAttribute('aria-label', 'Next figure');
  $('home').textContent = 'Entrance'; $('altar').textContent = 'Main Altar';
  document.querySelector('.move-pad').setAttribute('aria-label', 'Touch controls');
  document.querySelector('[data-move="forward"]').setAttribute('aria-label', 'Forward');
  document.querySelector('[data-move="left"]').setAttribute('aria-label', 'Move left');
  document.querySelector('[data-move="back"]').setAttribute('aria-label', 'Back');
  document.querySelector('[data-move="right"]').setAttribute('aria-label', 'Move right');
  document.querySelector('#help .eyebrow').textContent = 'Visitor guide';
  document.querySelector('#help h2').textContent = 'Let the lantern light introduce the deities';
  const help = document.querySelectorAll('#help p');
  help[0].textContent = 'Drag to look around. Use W A S D or the arrow keys to walk. On mobile, use the direction controls at bottom right.';
  help[1].textContent = 'Select a figure, nameplate or index entry to travel to its station. The bottom arrows step to the previous or next figure. Main Altar takes you directly to the Five Emperors.';
  help[2].textContent = 'After selecting a figure, you can rotate it.';
  $('helpDone').textContent = 'Begin visiting'; $('helpClose').setAttribute('aria-label', 'Close visitor guide');
  document.querySelector('#fatal h2').textContent = 'The immersive temple cannot open right now';
  $('fatalMessage').textContent = 'Please use a browser that supports WebGL.';
  document.querySelector('#fatal a').href = 'en/gallery.html';
  document.querySelector('#fatal a').textContent = 'Open the statue gallery';
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const scene = new THREE.Scene();
scene.background = new THREE.Color(TEMPLE_COLORS.background);
scene.fog = new THREE.FogExp2(TEMPLE_COLORS.fog, TEMPLE_COLORS.fogDensity);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.08, 900); // far enough for the hills and sky outside
camera.position.set(0, 2.5, 10);
camera.rotation.order = 'YXZ';
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// Phones have dense screens and small graphics cards: they start from a lighter picture.
const HIGHEST_PIXEL_RATIO = matchMedia('(pointer: coarse)').matches ? 1.5 : 2;
const resolution = createResolution(renderer, Math.min(devicePixelRatio, HIGHEST_PIXEL_RATIO));
// Reading each shader's log back stalls the page; ask for it with ?debug.
renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug');
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = TEMPLE_COLORS.exposure;
$('scene').appendChild(renderer.domElement);
applyNightEnvironment(renderer, scene);
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', '三维神殿，拖动环顾，方向键行走');
localizeStaticInterface();
lightHall(scene);

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .65, ...extra });
const wood = agedTempleMaterial('timber');
const red = agedTempleMaterial('vermilion');
const gold = agedTempleMaterial('gold');
// Cylinders need the wrap-around mapping of the same surfaces.
const woodRound = agedTempleMaterial('timber', 'column');
const redRound = agedTempleMaterial('vermilion', 'column');
const goldRound = agedTempleMaterial('gold', 'column');
const black = mat('#100d0b');
const marker = new THREE.MeshBasicMaterial({ color: TEMPLE_COLORS.vermilion });
const cube = new THREE.BoxGeometry(1, 1, 1);
const roundGeometries = new Map();
function box(parent, x, y, z, w, h, d, material) {
  const m = new THREE.Mesh(cube, material);
  m.position.set(x, y, z); m.scale.set(w, h, d); parent.add(m); return m;
}
// Unit cylinders scaled to size, so metre-mapped materials can read the radius.
function cylinder(parent, x, y, z, radius, height, material, sides = 16) {
  if (!roundGeometries.has(sides)) roundGeometries.set(sides, new THREE.CylinderGeometry(1, 1, 1, sides));
  const m = new THREE.Mesh(roundGeometries.get(sides), material);
  m.position.set(x, y, z); m.scale.set(radius, height, radius); parent.add(m); return m;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const loader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('assets/vendor/three/draco/');
loader.setDRACOLoader(draco);
// The temple modelled in Blender replaces the one assembled here from boxes;
// ?temple=legacy brings the old one back for comparison.
const built = USE_BUILT_TEMPLE ? loadBuiltTemple({ scene, loader }) : null;
const { surfaces } = built ? { surfaces: { stone: stoneMaterial({ metres: 1.8, grime: .35 }) } } : buildTempleArchitecture(scene);
const stone = surfaces.stone;
const propInstances = new Map();
function prop(type, x, y, z, yaw = 0) {
  const root = new THREE.Group(); root.position.set(x, y, z); root.rotation.y = yaw;
  scene.add(root);
  const placeholder = new THREE.Group(); root.add(placeholder);
  if (!propInstances.has(type)) propInstances.set(type, []);
  propInstances.get(type).push({ root, placeholder });
  if (type === 'lantern') {
    cylinder(placeholder, 0, .68, 0, .34, .76, mat('#ba4020', { emissive: '#e84a17', emissiveIntensity: .8 }), 6);
    for (const y of [.27, 1.08]) cylinder(placeholder, 0, y, 0, .42, .09, woodRound, 6);
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      box(placeholder, Math.sin(a) * .345, .68, Math.cos(a) * .345, .035, .82, .035, gold);
    }
    cylinder(placeholder, 0, .12, 0, .024, .25, goldRound);
    cylinder(placeholder, 0, 1.23, 0, .018, .26, goldRound);
  } else if (type === 'banner') {
    const bannerTexture = canvasTexture(256, 768, (c, w, h) => {
      c.fillStyle = '#60160e'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#c99a4d'; c.lineWidth = 8; c.strokeRect(18, 15, w - 36, h - 30);
      c.lineWidth = 3;
      for (let j = 0; j < 7; j++) {
        c.beginPath(); c.ellipse(128, 88 + j * 97, 58, 34, j % 2 ? .45 : -.45, 0, Math.PI * 2); c.stroke();
      }
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(.95, 3, 10, 25), mat('#ffffff', { map: bannerTexture, side: THREE.DoubleSide }));
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 19) * .045);
    mesh.geometry.computeVertexNormals(); mesh.position.y = 1.6; placeholder.add(mesh);
    box(placeholder, 0, 3.13, 0, 1.1, .07, .07, gold);
    for (let i = 0; i < 12; i++) box(placeholder, -.45 + i * .082, .05, 0, .02, .2, .02, gold);
  } else if (type === 'curtain') {
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 3.3, 24, 16), mat('#84221b', { side: THREE.DoubleSide }));
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        p.setZ(i, .12 * Math.sin(p.getX(i) * 16));
        p.setX(i, p.getX(i) + side * .35 * Math.sin((p.getY(i) / 3.3 + .5) * Math.PI));
      }
      m.geometry.computeVertexNormals(); m.position.set(side * 4.4, 1.65, 0); placeholder.add(m);
      box(placeholder, side * 4.5, 1.5, .12, 1.05, .1, .12, gold);
    }
    box(placeholder, 0, 3.25, 0, 8.7, .32, .13, red);
  } else if (type === 'plinth') {
    box(placeholder, 0, .08, 0, 2.8, .16, 2.1, stone);
    box(placeholder, 0, .35, 0, 2.6, .4, 1.9, wood);
    box(placeholder, 0, .64, 0, 2.85, .13, 2.15, black);
    for (const y of [.2, .52]) box(placeholder, 0, y, 1, 2.65, .035, .025, gold);
    for (let x = -1; x <= 1; x += .4) {
      const ornament = box(placeholder, x, .37, 1, .17, .17, .035, gold); ornament.rotation.z = Math.PI / 4;
    }
  } else if (type === 'lattice') {
    box(placeholder, 0, 1.9, -.08, 2.65, 3.8, .12, black);
    for (let x = -1.25; x <= 1.3; x += .42) box(placeholder, x, 1.9, 0, .045, 3.8, .06, gold);
    for (let y = 0; y < 3.9; y += .42) box(placeholder, 0, y, 0, 2.65, .045, .06, wood);
    for (const x of [-1.4, 1.4]) box(placeholder, x, 1.9, 0, .12, 4, .16, red);
  }
  return root;
}
// In the modelled hall the curtain stands between the statues' backs and the shrine's screen,
// and each banner hangs under the tie beam that meets the wall at a column row.
const BUILT_SHRINE = { curtainZ: hall.altar - 2.1, floor: 1.2, width: 11.6, height: 6.9 };
const BUILT_BANNER = { top: 10.06, scale: 2.7, unitHeight: 3.25 }; // beam soffit; height of the banner at scale 1
const curtainFit = built ? BUILT_SHRINE : { width: 15.45, height: 5.1 };
if (built) prop('curtain', 0, BUILT_SHRINE.floor, BUILT_SHRINE.curtainZ);
for (const z of deityRows) {
  for (const side of [-1, 1]) {
    if (built) {
      const row = columnRows[deityRows.indexOf(z) + 1];
      prop('banner', side * (hall.wallX - .7), BUILT_BANNER.top - BUILT_BANNER.unitHeight * BUILT_BANNER.scale, row, Math.PI / 2).scale.setScalar(BUILT_BANNER.scale);
      continue;
    }
    prop('lantern', side * (hall.wallX - 1.4), 7.3, z).scale.setScalar(2);
    // Ceiling cross rail and suspension rod connect the lantern to the frame.
    box(scene, side * (hall.wallX - 1.4), 10.7, z, .14, .18, 5.4, wood);
    cylinder(scene, side * (hall.wallX - 1.4), 10.25, z, .035, .7, goldRound);
    prop('banner', side * (hall.wallX - .7), 1.05, z - 4.8, Math.PI / 2).scale.setScalar(3);
    // Two short drops suspend the embroidered banner's top rod.
    box(scene, side * (hall.wallX - .7), 10.7, z - 4.8, 1.35, .16, .16, wood);
    for(const dx of [-.36,.36])cylinder(scene, side * (hall.wallX - .7)+dx, 10.65, z - 4.8, .016, .15, goldRound);
  }
}

const raycaster = new THREE.Raycaster();
const clickTargets = [];
const stations = [];
const textureLoader = new THREE.TextureLoader();
/** A figure's photograph stands in for it only when its model cannot be loaded. */
function showPicture({ picture, isAltar, data }) {
  textureLoader.load(data.image, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    picture.material.map = texture; picture.material.color.set('#ffffff'); picture.material.needsUpdate = true;
    const aspect = texture.image.width / texture.image.height;
    picture.scale.x = Math.min(1, (isAltar ? 3.7 : 3.4) * aspect / (isAltar ? 7 : 2.35));
    picture.visible = true;
  }, undefined, (error) => console.error('Deity picture failed:', data.name, error));
}
function label(text, width = 2.4, height = .42) {
  let textWidth = width;
  const texture = canvasTexture(768, 128, (c, w, h) => {
    c.font = '500 56px "Noto Serif SC", "Songti SC", serif'; c.fillStyle = TEMPLE_COLORS.label; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2);
    textWidth = c.measureText(text).width / w * width;
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, transparent:true, depthWrite:false, fog:false, toneMapped:false }));
  mesh.userData.textWidth = textWidth;
  return mesh;
}
const NAME = { width: 4.2, height: .7 };
deities.forEach((d, index) => {
  const isAltar = index === deities.length - 1;
  const side = index % 2 === 0 ? -1 : 1;
  const z = isAltar ? hall.altar : deityRows[Math.floor(index / 2)];
  const x = isAltar ? 0 : side * hall.statueX;
  const root = new THREE.Group(); root.position.set(x, 0, z);
  root.rotation.y = isAltar ? 0 : -side * Math.PI / 2;
  scene.add(root);
  if (built) {
    // Pedestals, offering tables and the altar's shrine are part of the model.
  } else if (isAltar) {
    // Broad, shallow treads project into the hall rather than hiding under the platform.
    for (let step = 0; step < 4; step++) {
      const height = .2 * (step + 1);
      box(scene, 0, height / 2, hall.altar + 2.9 + (3-step)*.65, 20-step*.5, height, .85, stone);
    }
    box(scene, 0, .16, hall.altar, 22, .32, 7, stone);
    box(scene, 0, .48, hall.altar - .4, 19.6, .32, 6.3, stone);
    box(scene, 0, .89, hall.altar - .7, 17.6, .5, 5.6, wood);
    box(scene, 0, 1.16, hall.altar - .7, 18, .08, 5.75, gold);
    for (const sx of [-7.35, 7.35]) cylinder(scene, sx, 5.25, hall.altar, .2, 9.8, redRound);
    for (let j = 0; j < 5; j++) box(scene, 0, 8.8 + j * .2, hall.altar - .5, 18 - j * .7, .2, 4 - j * .4, j === 0 ? gold : wood);
    prop('plaque', 0, 9.5, hall.altar + 1.8);
    for (const x of [-2.9, 2.9]) box(scene, x, 12.5, hall.altar + 1.8, .055, 1.2, .055, gold);
    prop('curtain', 0, 3.7, hall.altar - 1.6);
    // Curtain rail carried by two posts and tied into the altar canopy.
    box(scene, 0, 8.9, hall.altar - 1.6, 16, .16, .18, wood);
    for(const sx of [-7.8,7.8]) {
      cylinder(scene, sx, 4.47, hall.altar - 1.6, .09, 8.94, woodRound);
      box(scene, sx, 8.94, hall.altar - 1, .14, .18, 1.4, gold);
    }
  } else {
    const plinth = prop('plinth', x, 0, z, root.rotation.y);
    plinth.scale.set(2, 1.5, 2);
    const screen = prop('lattice', x + side * 2.15, 1.05, z, root.rotation.y);
    screen.scale.set(1.8, 1.5, 1);
  }
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(isAltar ? 7 : 2.35, isAltar ? 3.7 : 3.4), new THREE.MeshBasicMaterial({ color: '#56412d', side: THREE.DoubleSide }));
  picture.position.set(0, isAltar ? 4.2 : 3.6, .12); root.add(picture);
  picture.visible = false;
  const plaque = label(deityName(d), NAME.width, NAME.height);
  plaque.position.set(0, isAltar ? 8 : 7.3, isAltar ? 2.3 : 0); root.add(plaque);
  picture.userData.index = plaque.userData.index = index;
  clickTargets.push(picture, plaque);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.2, .23, 40), marker);
  ring.rotation.x = -Math.PI / 2; ring.position.set(isAltar ? 0 : side * 3.5, .025, isAltar ? hall.altar + 10 : z);
  ring.userData.index = index; scene.add(ring); clickTargets.push(ring);
  stations.push({ root, picture, plaque, textWidth: plaque.userData.textWidth, index, data: d, isAltar, state: 'idle', model: null, lastUsed: 0, target: new THREE.Vector3(isAltar ? 0 : side * (hall.statueX - 8.5), isAltar ? 2.7 : 2.5, isAltar ? hall.altar + 13 : z) });
});
const names = createNames(stations);
function fit(root, maxHeight, maxWidth, maxDepth, ground) {
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  const scale = Math.min(maxHeight / Math.max(size.y, .001), maxWidth / Math.max(size.x, .001), maxDepth / Math.max(size.z, .001));
  root.scale.multiplyScalar(scale);
  const fitted = new THREE.Box3().setFromObject(root), center = fitted.getCenter(new THREE.Vector3());
  root.position.sub(new THREE.Vector3(center.x, fitted.min.y - ground, center.z));
}
function disposeModel(root) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  root.traverse(o => {
    if (o.geometry) geometries.add(o.geometry);
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]).filter(Boolean)) {
      materials.add(m); Object.values(m).forEach(v => { if (v?.isTexture) textures.add(v); });
    }
  });
  geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
  textures.forEach(t => { t.dispose(); t.source?.data?.close?.(); });
}
let propsReady = false;
let selected = -1, loading = 0, rotationEnabled = false, active = false;
let desired = null, yaw = 0, pitch = -.04;
const keys = new Set();
const queue = new Set();
// The deity models are tens of megabytes each; they wait until the opening
// shot's map has loaded so they do not starve it on a slow connection.
let isHoldingModels = true;
const warmup = createWarmup({ renderer, scene, camera });
function updateStatus() {
  const s = stations[selected];
  if (!s) return;
  const states = isEnglish
    ? { idle: 'Waiting to load', loading: 'Loading figure…', ready: '', error: 'The figure could not load' }
    : { idle: '等待载入', loading: '正在载入神像…', ready: '', error: '神像未能载入' };
  $('modelStatus').textContent = states[s.state];
  $('retry').hidden = s.state !== 'error';
  $('rotate').disabled = s.state !== 'ready';
}
function requestModel(index) {
  const s = stations[index]; if (!s) return;
  s.lastUsed = performance.now();
  if (s.state === 'idle') { queue.add(index); pump(); }
}
async function pump() {
  if (isHoldingModels || loading >= 2 || !queue.size) return;
  const index = queue.has(selected) ? selected : [...queue].sort((a, b) => stations[a].target.distanceToSquared(camera.position) - stations[b].target.distanceToSquared(camera.position))[0];
  queue.delete(index); const s = stations[index];
  if (s.state !== 'idle') { pump(); return; }
  loading++; s.state = 'loading'; updateStatus();
  try {
    const displayPath = `assets/temple-models/${s.data.model.split('/').pop()}?v=20261219-g3`;
    const gltf = await loader.loadAsync(displayPath);
    const model = gltf.scene;
    // The original five scans face -X; current Tripo humanoid exports face +Z.
    const scans = ['保长公', '马夫', '赵世子', '张大世子', '张二世子', '七爷'];
    model.rotation.y = s.data.rotationY ?? (scans.includes(s.data.name) ? -Math.PI / 2 : 0);
    s.pose = applyRelaxedPose(model,s.data.name);
    const child = ['孩儿弟','小太子'].includes(s.data.name);
    fit(model, s.isAltar ? 6.3 : child ? 3.8 : 5.7, s.isAltar ? 12 : child ? Infinity : 4.725, s.isAltar ? 5.25 : child ? Infinity : 3.75, s.isAltar ? 1.2 : 1.08);
    s.bounds = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).toArray();
    const pivot = new THREE.Group(); pivot.add(model); s.root.add(pivot); s.model = pivot;
    names.raise(s, (s.isAltar ? 1.2 : 1.08) + s.bounds[1]);
    await warmup.reveal([pivot]);
    pivot.traverse(o => { if (o.isMesh) { o.userData.index = index; clickTargets.push(o); } });
    s.picture.visible = false; s.state = 'ready'; s.lastUsed = performance.now();
  } catch (error) { console.error('Deity model failed:', s.data.name, error); s.state = 'error'; showPicture(s); }
  loading--; updateStatus(); pump();
}
async function replaceProps() {
  for (const [type, config] of Object.entries(templeProps)) {
    if (!config.model || !propInstances.has(type)) continue; // some fittings belong to the old hall only
    try {
      const gltf = await loader.loadAsync(config.model);
      gltf.scene.rotation.y = config.rotationY || 0;
      fit(gltf.scene, config.height, Infinity, Infinity, 0);
      // Architectural fittings have fixed openings and top elevations.
      // Match their width/depth independently to the existing bays.
      const size = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
      if (type === 'curtain') {
        const natural = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
        gltf.scene.scale.multiplyScalar(Math.min(curtainFit.width / natural.x, curtainFit.height / natural.y));
      }
      if (config.width && type !== 'curtain') gltf.scene.scale.x *= config.width / size.x;
      if (config.depth && type !== 'curtain') gltf.scene.scale.z *= config.depth / size.z;
      const aligned = new THREE.Box3().setFromObject(gltf.scene);
      const center = aligned.getCenter(new THREE.Vector3());
      gltf.scene.position.sub(new THREE.Vector3(center.x, aligned.min.y, center.z));
      const replacements = [];
      for (const instance of propInstances.get(type)) {
        const replacement = gltf.scene.clone(true);
        instance.root.add(replacement); replacements.push(replacement);
        instance.root.userData.asset = config.model;
      }
      await warmup.reveal(replacements);
      propInstances.get(type).forEach(({ placeholder }) => { placeholder.visible = false; });
    } catch (e) { console.warn('Prop placeholder retained:', type, e); }
  }
  propsReady = true;
}

function start() { active = true; }
/** The wall label beside a figure: name in both languages, a few facts, the text. */
function labelFacts(deity) {
  const [roleZh] = deity.role.split(/\s+—\s+/);
  const { role, look } = textOf(deity);
  return isEnglish
    ? [['Section', stageName(deity.stage)], ['Role', role], ['Look', look]]
    : [['队序', deity.stage], ['身份', roleZh], ['形象', look]];
}
/** The way from a figure's label to speaking with it (deity-chat.html), for the figures that can be asked. */
function writeAsk(deity) {
  const ask = $('askDeity');
  const address = chatAddressFor(deity.name);
  ask.hidden = !address;
  if (!address) return;
  const chat = Object.values(DEITIES).find((d) => d.name === deity.name);
  ask.href = isEnglish ? `${address}&lang=en` : address;
  ask.textContent = ui(`问${chat.short}`, 'Speak with the deity');
  ask.setAttribute('aria-label', ui(`与${deity.name}对话`, `Speak with ${deityName(deity)}`));
}
function writeLabel(deity) {
  $('detailName').textContent = deityName(deity);
  const alt = $('detailAlt');
  alt.textContent = isEnglish ? deity.name : englishNames[deity.name] || '';
  alt.lang = isEnglish ? 'zh-CN' : 'en';
  $('detailFacts').replaceChildren(...labelFacts(deity).flatMap(([term, value]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = term; dd.textContent = value;
    return [dt, dd];
  }));
  $('detailLead').textContent = textOf(deity).lead;
  $('detailDesc').textContent = textOf(deity).text;
  writeAsk(deity);
  for (const el of [document.querySelector('.label'), $('detailDesc')]) el.scrollTop = 0;
}
const labelAtFoot = matchMedia('(max-width: 559px), (max-width: 700px) and (orientation: portrait)'); // as in temple-label.css
const LABEL_LIFT = .14; // how far the aim drops, per metre of distance
function select(index) {
  start(); selected = (index + stations.length) % stations.length;
  const s = stations[selected];
  const destination = s.target.clone();
  if (s.isAltar) destination.z = s.root.position.z + Math.max(17, 7 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect));
  else {
    const size = s.bounds || [4.725, 5.7, 3.75];
    const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
    const distance = Math.max(8.5, size[1] * .7 / Math.tan(halfFov), size[0] * .65 / (Math.tan(halfFov) * camera.aspect));
    destination.x = Math.sign(s.root.position.x) * Math.max(0, hall.statueX - distance);
  }
  const look = new THREE.Vector3(s.root.position.x, s.isAltar ? 6 : 3.45, s.root.position.z);
  // On a phone held upright the label covers the foot of the view: aim lower, so the figure stands above it.
  if (labelAtFoot.matches) look.y -= LABEL_LIFT * Math.hypot(destination.x - look.x, destination.z - look.z);
  desired = { position: destination, look };
  $('detail').hidden = false; $('directory').hidden = true;
  writeLabel(s.data);
  $('zone').textContent = s.isAltar ? ui('五福主坛', 'Five Emperors Altar') : stageName(s.data.stage);
  document.querySelectorAll('#deityList button').forEach((b, i) => b.classList.toggle('active', i === selected));
  requestModel(selected); updateStatus();
  rotationEnabled = false; $('rotate').textContent = ui('旋转神像', 'Rotate figure');
  vr.showCard(selected);
}
deities.forEach((d, i) => {
  const b = document.createElement('button');
  b.append(deityName(d)); b.addEventListener('click', () => select(i)); $('deityList').appendChild(b);
});
$('count').textContent = deities.length;
if ($('start')) $('start').onclick = () => { start(); $('help').showModal(); };
$('helpOpen').onclick = () => $('help').showModal();
$('helpClose').onclick = $('helpDone').onclick = () => $('help').close();
$('directoryOpen').onclick = () => { $('directory').hidden = !$('directory').hidden; $('detail').hidden = true; };
$('directoryClose').onclick = () => $('directory').hidden = true;
$('detailClose').onclick = () => $('detail').hidden = true;
$('previous').onclick = () => select(selected < 0 ? 0 : selected - 1);
$('next').onclick = () => select(selected + 1);
$('altar').onclick = () => select(stations.length - 1);
$('home').onclick = () => {
  start(); desired = { position: new THREE.Vector3(0, 2.5, 3.8), look: new THREE.Vector3(0, 2.5, -40) };
  selected = -1; $('detail').hidden = true; $('directory').hidden = true; $('zone').textContent = ui('入殿门庭', 'Entrance Hall'); rotationEnabled = false;
  vr.showCard(-1);
};
$('rotate').onclick = () => { rotationEnabled = !rotationEnabled; $('rotate').textContent = rotationEnabled ? ui('停止旋转', 'Stop rotating') : ui('旋转神像', 'Rotate figure'); };
$('retry').onclick = () => { if (selected >= 0) { stations[selected].state = 'idle'; requestModel(selected); } };

let pointer = null;
renderer.domElement.addEventListener('pointerdown', e => {
  if (entrance.active || $('help').open) return;
  renderer.domElement.focus(); renderer.domElement.setPointerCapture(e.pointerId);
  pointer = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
});
renderer.domElement.addEventListener('pointermove', e => {
  if (!pointer) return;
  if (Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 5) pointer.moved = true;
  if (pointer.moved) {
    start(); desired = null;
    yaw -= (e.clientX - pointer.lastX) * .0035;
    pitch = THREE.MathUtils.clamp(pitch - (e.clientY - pointer.lastY) * .0035, -.75, .75);
  }
  pointer.lastX = e.clientX; pointer.lastY = e.clientY;
});
renderer.domElement.addEventListener('pointerup', e => {
  if (pointer && !pointer.moved) {
    raycaster.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
    const hits = raycaster.intersectObjects(clickTargets, false).filter(h => h.object.visible);
    if (hits.length) select(hits[0].object.userData.index);
  }
  pointer = null;
});
renderer.domElement.addEventListener('pointercancel', () => pointer = null);
const movementKeys = { KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
addEventListener('keydown', e => {
  if (e.code === 'Escape') { $('detail').hidden = true; $('directory').hidden = true; keys.clear(); }
  if (!entrance.active && movementKeys[e.code] && !$('help').open && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    e.preventDefault(); start(); desired = null; keys.add(movementKeys[e.code]);
  }
});
addEventListener('keyup', e => keys.delete(movementKeys[e.code]));
addEventListener('blur', () => { keys.clear(); pointer = null; });
document.addEventListener('visibilitychange', () => { if (document.hidden) keys.clear(); });
document.querySelectorAll('[data-move]').forEach(b => {
  b.addEventListener('pointerdown', e => { start(); desired = null; b.setPointerCapture(e.pointerId); keys.add(b.dataset.move); });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(event, () => keys.delete(b.dataset.move));
});
renderer.domElement.addEventListener('webglcontextlost', e => {
  e.preventDefault(); $('fatal').hidden = false; $('fatalMessage').textContent = ui('图形资源已中断，请刷新页面重新进入，或使用图文神殿。', 'Graphics were interrupted. Refresh to enter again, or use the text temple.');
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); intro.resize();
  if (selected >= 0) select(selected);
});
let previousTime = performance.now(), nearbyCheck = 0;
function animate(time) {
  const frameMs = time - previousTime, dt = Math.min(frameMs / 1000, .045); previousTime = time;
  if (document.hidden) return;
  warmup.step();
  if (!intro.active && !vr.isPresenting) resolution.judge(frameMs, warmup.isIdle && loading === 0);
  if (intro.active) {
    // Skipping the prologue skips the globe shot with it.
    if (!entrance.active) intro.skip();
    intro.update(dt); intro.render();
    if (intro.active) return;
  }
  entrance.update(dt);
  if (vr.isPresenting) {
    // In a headset the visitor's own head and hands drive the view.
    vr.update(dt); streamNearby(dt, vr.viewpoint); names.update(dt, vr.viewpoint, -1);
    renderer.render(scene, camera);
    return;
  }
  if (desired) {
    const alpha = reducedMotion ? 1 : 1 - Math.exp(-dt * 4);
    camera.position.lerp(desired.position, alpha);
    const dx = desired.look.x - camera.position.x, dz = desired.look.z - camera.position.z;
    const targetYaw = Math.atan2(-dx, -dz);
    yaw += Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw)) * alpha;
    pitch += (Math.atan2(desired.look.y - camera.position.y, Math.hypot(dx, dz)) - pitch) * alpha;
    if (camera.position.distanceTo(desired.position) < .015 && Math.abs(Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw))) < .005) desired = null;
  } else if (keys.size && !$('help').open) {
    const f = Number(keys.has('forward')) - Number(keys.has('back'));
    const r = Number(keys.has('right')) - Number(keys.has('left'));
    const norm = Math.max(1, Math.hypot(f, r));
    camera.position.x += (-Math.sin(yaw) * f + Math.cos(yaw) * r) * dt * 4 / norm;
    camera.position.z += (-Math.cos(yaw) * f - Math.sin(yaw) * r) * dt * 4 / norm;
    // Keep visitors within the clear central aisle and in front of the altar steps.
    camera.position.x = THREE.MathUtils.clamp(camera.position.x, -hall.walkLimit, hall.walkLimit);
    camera.position.z = THREE.MathUtils.clamp(camera.position.z, hall.altar + 8, 7.8);
  }
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  if (rotationEnabled && stations[selected]?.model) stations[selected].model.rotation.y += dt * .3;
  streamNearby(dt, desired?.position || camera.position);
  names.update(dt, camera.position, selected);
  vr.update(dt);
  if (isStereoStill) renderStereo(); else renderer.render(scene, camera);
}
/** Ask for the figures nearest the visitor, a few at a time. */
function streamNearby(dt, viewpoint) {
  nearbyCheck += dt;
  if (nearbyCheck <= .75 || !active) return;
  nearbyCheck = 0;
  const closest = stations.filter(s => s.target.distanceTo(viewpoint) < 24).sort((a, b) => a.target.distanceTo(viewpoint) - b.target.distanceTo(viewpoint));
  if (closest[0]) { closest.slice(0, 4).forEach(s => requestModel(s.index)); if (selected < 0) $('zone').textContent = stageName(closest[0].data.stage); }
}
const HALL_EYE_HEIGHT = 2.5;
const vr = createVR({ renderer, scene, camera, stations, pickTargets: clickTargets, ui,
  walk: { minX: -hall.walkLimit, maxX: hall.walkLimit, minZ: hall.altar + 8, maxZ: 7.8, floorY: 0, eyeHeight: HALL_EYE_HEIGHT },
  describe: (index) => {
    const { data } = stations[index], [roleZh, roleEn = roleZh] = data.role.split(/\s+—\s+/);
    return { stage: stageName(data.stage), name: deityName(data), role: ui(roleZh, roleEn), description: textOf(data).lead };
  },
  selected: () => selected, select,
  // A session starts inside the hall: the prologue and the walk to the doors are skipped.
  onEnter: () => { if (intro.active) intro.skip(); entrance.finish(); $('detail').hidden = true; $('directory').hidden = true; },
  onExit: (pose) => { camera.position.copy(pose.position); yaw = pose.yaw; pitch = 0; desired = null; },
});
vr.addEntryButton(document.querySelector('.topbar nav'));
if (new URLSearchParams(location.search).get('vr') === 'preview') vr.startPreview();
// The hall comes before everything in it: its walls are drawn once their pictures are in, and only
// then do the figures start to download.
const TEMPLE_PATIENCE_MS = 90000;
let isTempleReady = false;
const templeReady = Promise.race([
  // Everything standing so far, doors and sky too. A model that failed is reported in temple-built.js.
  Promise.resolve(built?.ready).catch(() => {}).then(() => warmup.reveal([scene])),
  new Promise((resolve) => { setTimeout(resolve, TEMPLE_PATIENCE_MS); }),
]).then(() => { isTempleReady = true; });
const entrance = createEntrance({ templeReady, scene, camera, box, cylinder, prop, ui, reducedMotion,
  surfaces, exterior: built?.exterior,
  onPitch: (value) => { pitch = value; },
  onDoorsOpen: () => sound.cue('doors'),
  readiness: () => ({ ready: stations.filter(s => s.state === 'ready').length,
    settled: stations.filter(s => ['ready', 'error'].includes(s.state)).length, total: stations.length, propsReady }),
  onComplete: () => {
    active = true; keys.clear(); renderer.domElement.focus();

  }
});
const intro = createGlobeIntro({ renderer, ui, reducedMotion, soundReady: sound.ready, onCue: (name, beat) => sound.cue(name, beat), canLand: () => isTempleReady });
templeReady.then(() => { isHoldingModels = false; pump(); pump(); replaceProps(); });
// Without the globe shot (reduced motion) the hall music simply begins.
if (!intro.active) sound.enterTemple();
renderer.setAnimationLoop(animate); // also drives frames inside a headset
updateStatus();
// Start the entire reveal during narration, with the entrance bays requested first.
for (const index of [0, 1, 2, 3, stations.length - 1, ...stations.map(s => s.index)]) requestModel(index);
// Still images (shot-tool/portfolio.mjs): exact views instead of walking there by hand.
const STEREO_EYE_SEPARATION = .1; // 64 mm at the hall's 1.56x scale
const stereo = new THREE.StereoCamera();
stereo.aspect = .5; stereo.eyeSep = STEREO_EYE_SEPARATION;
let isStereoStill = false;
/** Both eyes side by side, as a headset's screen capture shows them. */
function renderStereo() {
  const size = renderer.getSize(new THREE.Vector2());
  camera.updateMatrixWorld();
  stereo.update(camera);
  renderer.setScissorTest(true);
  [stereo.cameraL, stereo.cameraR].forEach((eye, i) => {
    renderer.setScissor(i * size.x / 2, 0, size.x / 2, size.y);
    renderer.setViewport(i * size.x / 2, 0, size.x / 2, size.y);
    renderer.render(scene, eye);
  });
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, size.x, size.y);
}
let isTempleLoaded = !built;
built?.ready.then(() => { isTempleLoaded = true; }, () => {});
window.templeShot = {
  /** First surface a ray from `origin` along `direction` meets: { distance, name, material } or null. For checking fit. */
  probe(origin, direction) {
    const ray = new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...direction).normalize());
    const hit = ray.intersectObjects(scene.children, true).find((found) => found.object.visible);
    return hit ? { distance: hit.distance, name: hit.object.name, material: hit.object.material?.name ?? '' } : null;
  },
  /** World boxes of every hung prop of a type ('banner', 'curtain'): [{ min, max }]. */
  propBoxes(type) {
    return (propInstances.get(type) ?? []).map(({ root }) => { const box = new THREE.Box3().setFromObject(root); return { min: box.min.toArray(), max: box.max.toArray() }; });
  },
  /** Put the camera at `position` looking at `look`; `fov` is vertical, in degrees. */
  view({ position, look, fov }) {
    desired = null; keys.clear();
    camera.position.set(...position);
    const dx = look[0] - position[0], dy = look[1] - position[1], dz = look[2] - position[2];
    yaw = Math.atan2(-dx, -dz); pitch = Math.atan2(dy, Math.hypot(dx, dz));
    if (fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  },
  /** 1 lights the scene as from the forecourt, 0 as from inside the hall. */
  outdoors(amount) {
    built?.exterior.setExterior(amount);
    scene.fog.density = TEMPLE_COLORS.fogDensity + (EXTERIOR_FOG - TEMPLE_COLORS.fogDensity) * amount;
  },
  stereo(isOn) { isStereoStill = isOn; },
  select: (index) => select(index),
  startVrPreview: () => vr.startPreview(),
  /** The previewed left controller hangs off the camera after the right one. */
  leftHand(isShown) { const hands = camera.children.filter((child) => child.isGroup); if (hands[1]) hands[1].visible = isShown; },
  /** Move the previewed right controller (metres from the eye), so it stays in frame on a narrow view. */
  rightHandAt(position) { camera.children.filter((child) => child.isGroup)[0]?.position.set(...position); },
  hideVrCard: () => vr.showCard(-1),
  /** Where a figure stands, and what it is called. */
  station(index) { const { root, data } = stations[index]; return { position: root.position.toArray(), name: deityName(data) }; },
  /** Screen position (0..1 from the top left) of a world point, for aiming the previewed controller. */
  project(point) {
    const p = new THREE.Vector3(...point).project(camera);
    return [(p.x + 1) / 2, (1 - p.y) / 2];
  },
  get isSettled() { return isTempleLoaded && !entrance.active && stations.every((s) => ['ready', 'error'].includes(s.state)); },
};
// Read-only diagnostics used to verify navigation and progressive model loading.
window.templeDiagnostics = () => ({ entrance: entrance.active, loading, queued: [...queue], models: stations.map(s => ({ name: s.data.name, state: s.state, pose:s.pose, bounds:s.bounds, position:s.root.position.toArray() })), resident: stations.filter(s => s.model).length, selected, position: camera.position.toArray(), drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, props: Object.fromEntries([...propInstances].map(([k, v]) => [k, {count:v.length,loaded:v.filter(i=>i.root.userData.asset).length}])) });
