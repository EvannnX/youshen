import * as THREE from 'three';
import { PoseTracker, POSE_CONNECTIONS } from './src/pose/PoseTracker.js?v=20261110-hands';
import { AvatarLoader } from './src/avatar/AvatarLoader.js?v=20261110-1';
import { HumanoidRetargeter } from './src/avatar/HumanoidRetargeter.js?v=20261110-hands';
import { RETARGET_OPTIONS } from './src/avatar/retargetConfig.js?v=20261110-1';
import { MOTION_DEITIES as DEITIES } from './src/avatar/deityCatalog.js?v=20261110-2';
import { computeFacingYaw } from './src/avatar/avatarFacing.js?v=20261110-2';
import { demoLandmarks } from './src/sim/DemoPoseGenerator.js?v=20261111-guide';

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
const MAX_PIXEL_RATIO = 2;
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
};

init();

function init() {
 renderDeityChoices();
 els.carryButton.addEventListener('click', startCarrying);
 window.addEventListener('resize', resizeCanvases);
 resizeCanvases();
 requestAnimationFrame(animate);
 loadAvatar(state.selectedIndex);
}

// ------------------------------------------------------------ deity choice
function renderDeityChoices() {
 els.deityChoices.replaceChildren(...DEITIES.map((deity, index) => {
 const button = document.createElement('button');
 button.type = 'button';
 button.textContent = deity.name;
 button.setAttribute('aria-pressed', String(index === state.selectedIndex));
 button.addEventListener('click', () => selectDeity(index));
 return button;
 }));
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
 setModelStatus(deity.name);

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
 if (token === state.loadToken) setModelStatus('神像暂时无法显示');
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
 setStatus(getCameraErrorMessage(error));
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

function getCameraErrorMessage(error) {
 if (error?.name === 'NotAllowedError') return '需要允许使用摄像头';
 if (error?.name === 'NotFoundError') return '没有找到摄像头';
 if (error?.name === 'NotReadableError') return '摄像头正被其他程序使用';
 return '摄像头暂时无法开启';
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
 setStatus(hasBody || !state.retargeter ? '' : '退后两步，让上半身入镜');
 }
}

// ------------------------------------------------------------ demo
function playDemo(timestamp) {
 const landmarks = demoLandmarks(timestamp / 1000);
 state.retargeter?.update(landmarks, {}, timestamp);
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

function setStatus(text) {
 els.status.textContent = text;
}

function setModelStatus(text) {
 els.modelStatus.textContent = text;
}
