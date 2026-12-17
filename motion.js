import * as THREE from 'three';
import { PoseTracker, POSE_CONNECTIONS } from './src/pose/PoseTracker.js?v=20261110-hands';
import { AvatarLoader } from './src/avatar/AvatarLoader.js?v=20261215-draco';
import { HumanoidRetargeter } from './src/avatar/HumanoidRetargeter.js?v=20261201-upright';
import { RETARGET_OPTIONS } from './src/avatar/retargetConfig.js?v=20261110-1';
import { MOTION_DEITIES as DEITIES } from './src/avatar/deityCatalog.js?v=20261217-heads';
import { computeFacingYaw } from './src/avatar/avatarFacing.js?v=20261110-2';
import { demoLandmarks } from './src/sim/DemoPoseGenerator.js?v=20261201-upright';
import { applyLanguage, deityName, otherLanguage, readLanguage, storeLanguage, translate } from './motion-i18n.js?v=20261201-lang';

// 顶塔骨 — museum-style flow: the deity is already standing on the stage,
// the visitor picks a name, presses 顶起, and their body drives the figure.
// Until then a small figure performs a few gestures and the deity follows it,
// so the page explains itself by example.

const AVATAR_HEIGHT = 2.35;
const POSE_LINE_COLOR = 'rgba(192, 57, 43, 0.9)';
const POSE_LINE_WIDTH = 2.5;
// Demo figure: metres → fraction of the canvas height, and where its hips sit.
const DEMO_SCALE = .44;
const DEMO_HIP_Y = .55;
const DEMO_HEAD_RADIUS = .09; // metres
const FIRST_BODY_LANDMARK = 11; // lower indices are face points
const DEMO_LEGS_UNTRACKED = Object.fromEntries([25, 26, 27, 28, 29, 30, 31, 32].map((index) => [index, false])); // knees, ankles, heels, toes
const MAX_PIXEL_RATIO = 2;
const PREVIEW_SIZE = { width: 160, height: 160 }; // the picker heads' layout size; the files are twice that
const MODEL_LOADING = 'loading';
const MODEL_ERROR = 'error';
const CAMERA_DISTANCE = 4.9;
// Narrower stages pull the camera back so outstretched arms stay in frame.
const MIN_FULL_WIDTH_ASPECT = 0.96;

const els = {
 page: document.getElementById('motionPage'),
 status: document.getElementById('motionStatus'),
 modelStatus: document.getElementById('modelStatus'),
 video: document.getElementById('cameraVideo'),
 poseCanvas: document.getElementById('poseCanvas'),
 rigCanvas: document.getElementById('rigCanvas'),
 deityChoices: document.getElementById('deitySelector'),
 carryButton: document.getElementById('carryButton'),
 demoCanvas: document.getElementById('demoCanvas'),
 cameraPane: document.getElementById('cameraPane'),
 langSwitch: document.getElementById('langSwitch'),
};

const poseCtx = els.poseCanvas.getContext('2d');
const demoCtx = els.demoCanvas.getContext('2d');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080000);

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0.04, CAMERA_DISTANCE);
camera.lookAt(0, 0.02, 0);

const renderer = new THREE.WebGLRenderer({ canvas: els.rigCanvas, antialias: true, alpha: false });
renderer.setPixelRatio(pixelRatio());
renderer.outputColorSpace = THREE.SRGBColorSpace;

// Rotated per model in loadAvatar so every figure faces the viewer.
const avatarStage = new THREE.Group();
scene.add(avatarStage);

scene.add(new THREE.HemisphereLight(0xffffff, 0x2b0800, 1.5));
const keyLight = new THREE.DirectionalLight(0xffffff, 3.5);
keyLight.position.set(2.8, 4.8, 4.2);
scene.add(keyLight);

const state = {
 selectedIndex: 0,
 poseTracker: null,
 retargeter: null,
 avatarRoot: null,
 isCameraOn: false,
 isStarting: false,
 isTracking: null,
 loadToken: 0,
 lang: readLanguage(),
 // Message keys, not text, so a language switch can re-render them.
 statusKey: '',
 modelStatus: '',
};

init();

function init() {
 applyLanguage(state.lang);
 renderDeityChoices();
 els.langSwitch.addEventListener('click', switchLanguage);
 window.addEventListener('hashchange', () => setLanguage(readLanguage()));
 els.carryButton.addEventListener('click', startCarrying);
 window.addEventListener('resize', resizeCanvases);
 resizeCanvases();
 requestAnimationFrame(animate);
 loadAvatar(state.selectedIndex);
}

// ------------------------------------------------------------ language
function switchLanguage(event) {
 event.preventDefault();
 setLanguage(otherLanguage(state.lang));
}

// Swaps the words in place: the figure, the camera and the selection carry on.
function setLanguage(lang) {
 if (lang === state.lang) return;
 state.lang = lang;
 storeLanguage(lang);
 applyLanguage(lang);
 renderDeityChoices();
 renderStatus();
 renderModelStatus();
}

// ------------------------------------------------------------ deity choice
// The cards are made once, so the portraits are not fetched again; a choice or a
// language change only updates their names and which one is pressed.
function renderDeityChoices() {
 if (!els.deityChoices.children.length) els.deityChoices.replaceChildren(...DEITIES.map(deityCard));
 [...els.deityChoices.children].forEach((card, index) => {
 card.querySelector('.figure-choice-name').textContent = deityName(state.lang, DEITIES[index]);
 card.setAttribute('aria-pressed', String(index === state.selectedIndex));
 });
}

function deityCard(deity, index) {
 const card = document.createElement('button');
 card.type = 'button';
 card.className = 'figure-choice';
 const portrait = document.createElement('img');
 portrait.src = deity.previewUrl;
 portrait.alt = '';
 portrait.width = PREVIEW_SIZE.width;
 portrait.height = PREVIEW_SIZE.height;
 portrait.decoding = 'async';
 // A missing portrait leaves the empty frame and the name, so the card still works.
 portrait.addEventListener('error', () => portrait.classList.add('is-missing'), { once: true });
 const name = document.createElement('span');
 name.className = 'figure-choice-name';
 card.append(portrait, name);
 card.addEventListener('click', () => selectDeity(index));
 return card;
}

function selectDeity(index) {
 if (index === state.selectedIndex) return;
 state.selectedIndex = index;
 renderDeityChoices();
 // The camera keeps running: the visitor stays in place, only the figure changes.
 loadAvatar(index);
}

async function loadAvatar(index) {
 const token = ++state.loadToken;
 const deity = DEITIES[index];
 state.retargeter = null;
 clearAvatar();
 setModelStatus(MODEL_LOADING);

 try {
 const loader = new AvatarLoader({ modelUrl: new URL(deity.modelUrl, import.meta.url).href, targetHeight: AVATAR_HEIGHT });
 const avatar = await loader.load();
 if (token !== state.loadToken) return;

 state.avatarRoot = avatar.root;
 avatarStage.rotation.y = 0;
 avatarStage.add(avatar.root);
 avatarStage.updateMatrixWorld(true);
 avatarStage.rotation.y = computeFacingYaw(avatarStage, avatar.boneNameMap);
 avatarStage.updateMatrixWorld(true);
 state.retargeter = new HumanoidRetargeter({ avatarRoot: avatarStage, boneNameMap: avatar.boneNameMap, ...RETARGET_OPTIONS });
 setModelStatus('');
 } catch (error) {
 console.error(`Failed to load deity model: ${deity.modelUrl}`, error);
 if (token === state.loadToken) setModelStatus(MODEL_ERROR);
 }
}

function clearAvatar() {
 if (!state.avatarRoot) return;
 avatarStage.remove(state.avatarRoot);
 state.avatarRoot = null;
}

// ------------------------------------------------------------ camera
async function startCarrying() {
 if (state.isCameraOn || state.isStarting) return;
 state.isStarting = true;
 els.page.classList.add('is-starting');
 setStatus('');

 try {
 state.poseTracker = new PoseTracker({ video: els.video });
 await state.poseTracker.init();
 await state.poseTracker.startCamera();
 state.isCameraOn = true;
 matchCameraAspect();
 els.page.classList.add('is-live');
 resizeCanvases();
 } catch (error) {
 console.error('Camera or pose model failed to start', error);
 state.poseTracker?.stopCamera();
 state.poseTracker = null;
 setStatus(getCameraErrorKey(error));
 } finally {
 state.isStarting = false;
 els.page.classList.remove('is-starting');
 }
}

// The self-view shows the whole camera frame, never a crop of it.
function matchCameraAspect() {
 const { videoWidth, videoHeight } = els.video;
 if (videoWidth && videoHeight) els.cameraPane.style.aspectRatio = `${videoWidth} / ${videoHeight}`;
}

function getCameraErrorKey(error) {
 if (error?.name === 'NotAllowedError') return 'cameraDenied';
 if (error?.name === 'NotFoundError') return 'cameraMissing';
 if (error?.name === 'NotReadableError') return 'cameraBusy';
 return 'cameraFailed';
}

// ------------------------------------------------------------ loop
function animate(timestamp) {
 if (state.isCameraOn) driveFromCamera(timestamp);
 else playDemo(timestamp);
 renderer.render(scene, camera);
 requestAnimationFrame(animate);
}

function driveFromCamera(timestamp) {
 const frame = state.poseTracker.detect(timestamp);
 if (!frame) return;
 drawCameraPose(frame);

 const hasBody = Boolean(frame.hasPose && state.retargeter);
 if (hasBody) state.retargeter.update(frame.worldLandmarks, frame.validWorldLandmarks, timestamp);

 // Only speak up when the visitor needs to do something.
 if (hasBody !== state.isTracking) {
 state.isTracking = hasBody;
 setStatus(hasBody || !state.retargeter ? '' : 'stepBack');
 }
}

// ------------------------------------------------------------ demo
function playDemo(timestamp) {
 const landmarks = demoLandmarks(timestamp / 1000);
 // The demo only moves its arms. Its leg points are marked unreliable so the deity keeps the
 // stance it was sculpted in, with both feet level, instead of being posed from a stick figure.
 state.retargeter?.update(landmarks, DEMO_LEGS_UNTRACKED, timestamp);
 drawDemoFigure(landmarks);
}

/** The performer, drawn as seen in a mirror so it lines up with the deity. */
function drawDemoFigure(landmarks) {
 const { width, height } = els.demoCanvas;
 const unit = height * DEMO_SCALE;
 const toCanvas = (point) => [width / 2 - point.x * unit, height * DEMO_HIP_Y + point.y * unit];
 demoCtx.clearRect(0, 0, width, height);
 demoCtx.lineWidth = POSE_LINE_WIDTH * pixelRatio();
 demoCtx.lineCap = 'round';
 demoCtx.strokeStyle = POSE_LINE_COLOR;
 POSE_CONNECTIONS.forEach(([a, b]) => {
 if (a < FIRST_BODY_LANDMARK || b < FIRST_BODY_LANDMARK) return;
 demoCtx.beginPath();
 demoCtx.moveTo(...toCanvas(landmarks[a]));
 demoCtx.lineTo(...toCanvas(landmarks[b]));
 demoCtx.stroke();
 });
 const [headX, headY] = toCanvas(landmarks[0]);
 demoCtx.beginPath();
 demoCtx.arc(headX, headY, DEMO_HEAD_RADIUS * unit, 0, Math.PI * 2);
 demoCtx.stroke();
}

function drawCameraPose(frame) {
 const { width, height } = els.poseCanvas;
 poseCtx.clearRect(0, 0, width, height);
 if (!frame.landmarks) return;

 poseCtx.lineWidth = POSE_LINE_WIDTH * pixelRatio();
 poseCtx.lineCap = 'round';
 poseCtx.strokeStyle = POSE_LINE_COLOR;
 POSE_CONNECTIONS.forEach(([a, b]) => {
 if (!frame.validLandmarks[a] || !frame.validLandmarks[b]) return;
 const pa = frame.landmarks[a];
 const pb = frame.landmarks[b];
 poseCtx.beginPath();
 poseCtx.moveTo(pa.x * width, pa.y * height);
 poseCtx.lineTo(pb.x * width, pb.y * height);
 poseCtx.stroke();
 });
}

function resizeCanvases() {
 const stage = els.rigCanvas.parentElement.getBoundingClientRect();
 const width = Math.max(Math.floor(stage.width), 1);
 const height = Math.max(Math.floor(stage.height), 1);
 renderer.setSize(width, height, false);
 camera.aspect = width / height;
 camera.position.z = CAMERA_DISTANCE * Math.max(1, MIN_FULL_WIDTH_ASPECT / camera.aspect);
 camera.updateProjectionMatrix();

 const pane = els.poseCanvas.parentElement.getBoundingClientRect();
 const demo = els.demoCanvas.getBoundingClientRect();
 els.demoCanvas.width = Math.max(Math.floor(demo.width * pixelRatio()), 1);
 els.demoCanvas.height = Math.max(Math.floor(demo.height * pixelRatio()), 1);
 // Backing store at device resolution so the skeleton lines stay sharp.
 els.poseCanvas.width = Math.max(Math.floor(pane.width * pixelRatio()), 1);
 els.poseCanvas.height = Math.max(Math.floor(pane.height * pixelRatio()), 1);
}

function pixelRatio() {
 return Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
}

function setStatus(key) {
 state.statusKey = key;
 renderStatus();
}

function renderStatus() {
 els.status.textContent = state.statusKey ? translate(state.lang, state.statusKey) : '';
}

function setModelStatus(modelStatus) {
 state.modelStatus = modelStatus;
 renderModelStatus();
}

// While a figure loads, its name stands in for it.
function renderModelStatus() {
 if (state.modelStatus === MODEL_LOADING) els.modelStatus.textContent = deityName(state.lang, DEITIES[state.selectedIndex]);
 else if (state.modelStatus === MODEL_ERROR) els.modelStatus.textContent = translate(state.lang, 'modelError');
 else els.modelStatus.textContent = '';
}
