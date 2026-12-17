import * as THREE from 'three';
import { POSE_CONNECTIONS } from './src/pose/PoseTracker.js?v=20261110-hands';
import { LandmarkFilter } from './src/pose/LandmarkFilter.js';
import { AvatarLoader } from './src/avatar/AvatarLoader.js?v=20261215-draco';
import { HumanoidRetargeter } from './src/avatar/HumanoidRetargeter.js?v=20261110-hands';
import { RETARGET_OPTIONS, LEGACY_RETARGET_OPTIONS } from './src/avatar/retargetConfig.js?v=20261110-1';
import { MOTION_DEITIES as DEITIES } from './src/avatar/deityCatalog.js?v=20261217-heads';
import { computeFacingYaw } from './src/avatar/avatarFacing.js?v=20261110-2';
import {
    DEFAULT_GAIT,
    DEFAULT_NOISE,
    addDetectorNoise,
    toMediaPipeWorld,
    walkingBodyPose,
} from './src/sim/WalkingPoseGenerator.js';
import { AvatarMetrics, buildColliderHelper } from './src/sim/simMetrics.js';

// Walking-gait simulation: a procedural person walks in place, the pose is
// emitted as MediaPipe world landmarks at webcam rate, and the same frames
// drive two copies of the deity — legacy pipeline (left) vs new (right).

const AVATAR_HEIGHT = 2.35;
const AVATAR_OFFSET_X = 0.95;
const CAMERA_FPS = 30; // detection rate of a typical webcam
const LEGACY_MIN_VISIBILITY = 0.35;
const METRICS_REFRESH_MS = 250;

const els = {
    deitySelect: document.getElementById('deitySelect'),
    speed: document.getElementById('speed'),
    speedOut: document.getElementById('speedOut'),
    armSwing: document.getElementById('armSwing'),
    armSwingOut: document.getElementById('armSwingOut'),
    noise: document.getElementById('noise'),
    collider: document.getElementById('collider'),
    pause: document.getElementById('pause'),
    humanCanvas: document.getElementById('humanCanvas'),
    deityCanvas: document.getElementById('deityCanvas'),
    status: document.getElementById('status'),
    stats: {
        old: ['oldPen', 'oldJump', 'oldJitter'].map((id) => document.getElementById(id)),
        new: ['newPen', 'newJump', 'newJitter'].map((id) => document.getElementById(id)),
    },
};

// ---------------------------------------------------------------- 3D scene
const renderer = new THREE.WebGLRenderer({ canvas: els.deityCanvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0b0c);
scene.add(new THREE.HemisphereLight(0xffffff, 0x2b0800, 1.5));
const keyLight = new THREE.DirectionalLight(0xffffff, 3.5);
keyLight.position.set(2.8, 4.8, 4.2);
scene.add(keyLight);
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 0.04, 6.4);
camera.lookAt(0, 0.02, 0);

const humanCtx = els.humanCanvas.getContext('2d');

// ---------------------------------------------------------------- state
const sim = {
    time: 0,
    lastRealTime: null,
    isPaused: false,
    nextDetectAt: 0,
    rawFrame: null,
    filteredFrame: null,
    legacyValid: {},
    filter: new LandmarkFilter(),
    pipelines: [],
    colliderHelpers: [],
    lastMetricsAt: 0,
    loadToken: 0,
};

// ---------------------------------------------------------------- avatars
async function loadPipeline(deity, offsetX, options, key) {
    const loader = new AvatarLoader({
        modelUrl: new URL(deity.modelUrl, import.meta.url).href,
        targetHeight: AVATAR_HEIGHT,
    });
    const avatar = await loader.load();
    const stage = new THREE.Group();
    stage.add(avatar.root);
    stage.rotation.y = computeFacingYaw(stage, avatar.boneNameMap);
    stage.position.x = offsetX;
    scene.add(stage);
    stage.updateMatrixWorld(true);

    const retargeter = new HumanoidRetargeter({ avatarRoot: stage, boneNameMap: avatar.boneNameMap, ...options });
    return { key, stage, retargeter, metrics: new AvatarMetrics(retargeter, AVATAR_HEIGHT) };
}

async function loadDeity(index) {
    const token = ++sim.loadToken;
    els.status.textContent = `加载 ${DEITIES[index].name} 中…`;
    sim.pipelines.forEach((p) => scene.remove(p.stage));
    sim.colliderHelpers.forEach((h) => scene.remove(h));
    sim.pipelines = [];
    sim.colliderHelpers = [];

    try {
        const deity = DEITIES[index];
        const pipelines = await Promise.all([
            loadPipeline(deity, -AVATAR_OFFSET_X, LEGACY_RETARGET_OPTIONS, 'old'),
            loadPipeline(deity, AVATAR_OFFSET_X, RETARGET_OPTIONS, 'new'),
        ]);
        if (token !== sim.loadToken) {
            pipelines.forEach((p) => scene.remove(p.stage));
            return;
        }
        sim.pipelines = pipelines;
        sim.colliderHelpers = pipelines.map((p) => buildColliderHelper(p.retargeter));
        sim.colliderHelpers.forEach((h) => {
            h.visible = els.collider.checked;
            scene.add(h);
        });
        els.status.textContent = `${deity.name}：同一组模拟关键点同时驱动左右两尊`;
    } catch (error) {
        console.error('Failed to load deity model for simulation', error);
        els.status.textContent = '模型加载失败，请确认通过本地服务器打开页面（见控制台）';
    }
}

// ---------------------------------------------------------------- simulation
function currentGait() {
    return { ...DEFAULT_GAIT, strideHz: Number(els.speed.value), armSwing: Number(els.armSwing.value) };
}

function detectFrame(timeMs) {
    const clean = toMediaPipeWorld(walkingBodyPose(sim.time, undefined, currentGait()));
    const raw = els.noise.checked ? addDetectorNoise(clean, DEFAULT_NOISE) : clean;
    const filtered = sim.filter.apply(raw, timeMs);
    sim.rawFrame = raw;
    sim.filteredFrame = filtered;
    sim.legacyValid = Object.fromEntries(raw.map((l, i) => [i, l.visibility >= LEGACY_MIN_VISIBILITY]));
}

function step(nowMs) {
    const realDt = sim.lastRealTime === null ? 0 : (nowMs - sim.lastRealTime) / 1000;
    sim.lastRealTime = nowMs;
    if (sim.isPaused) return;

    sim.time += Math.min(realDt, 0.1);
    if (nowMs >= sim.nextDetectAt) {
        detectFrame(nowMs);
        sim.nextDetectAt = nowMs + 1000 / CAMERA_FPS;
    }
    if (!sim.rawFrame) return;

    sim.pipelines.forEach((pipeline) => {
        const isLegacy = pipeline.key === 'old';
        const landmarks = isLegacy ? sim.rawFrame : sim.filteredFrame.landmarks;
        const valid = isLegacy ? sim.legacyValid : sim.filteredFrame.valid;
        pipeline.retargeter.update(landmarks, valid, nowMs);
        pipeline.metrics.sample(sim.time);
    });
}

function refreshMetrics(nowMs) {
    if (nowMs - sim.lastMetricsAt < METRICS_REFRESH_MS) return;
    sim.lastMetricsAt = nowMs;
    sim.pipelines.forEach((pipeline) => {
        const { penetration, maxJump, jitter } = pipeline.metrics.summary();
        const [pen, jump, jit] = els.stats[pipeline.key];
        pen.textContent = penetration;
        jump.textContent = maxJump;
        jit.textContent = jitter;
    });
}

// ---------------------------------------------------------------- 2D human view
function drawSkeleton(landmarks, project, color, width) {
    humanCtx.strokeStyle = color;
    humanCtx.fillStyle = color;
    humanCtx.lineWidth = width;
    humanCtx.lineCap = 'round';
    POSE_CONNECTIONS.forEach(([a, b]) => {
        const pa = project(landmarks[a]);
        const pb = project(landmarks[b]);
        humanCtx.beginPath();
        humanCtx.moveTo(pa.x, pa.y);
        humanCtx.lineTo(pb.x, pb.y);
        humanCtx.stroke();
    });
    [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach((i) => {
        const p = project(landmarks[i]);
        humanCtx.beginPath();
        humanCtx.arc(p.x, p.y, width * 1.1, 0, Math.PI * 2);
        humanCtx.fill();
    });
}

function drawHuman() {
    const { width, height } = els.humanCanvas;
    humanCtx.clearRect(0, 0, width, height);
    if (!sim.rawFrame) return;

    const unit = Math.min(height * 0.38, width * 0.42);
    const dpr = window.devicePixelRatio || 1;
    const cy = height * 0.48;
    // Front view: viewer sees the subject mirrored like a selfie camera.
    const front = (l) => ({ x: width * 0.28 - l.x * unit, y: cy + l.y * unit });
    // Side view: subject faces right, -z (towards camera) = forward.
    const side = (l) => ({ x: width * 0.74 - l.z * unit, y: cy + l.y * unit });

    humanCtx.fillStyle = '#2a2a2e';
    humanCtx.fillRect(width * 0.5, height * 0.12, 1, height * 0.76);
    [front, side].forEach((project) => {
        drawSkeleton(sim.rawFrame, project, '#5b5b60', 2 * dpr);
        drawSkeleton(sim.filteredFrame.landmarks, project, '#c0392b', 3 * dpr);
    });
}

// ---------------------------------------------------------------- loop & UI
function resize() {
    const deityBox = els.deityCanvas.parentElement.getBoundingClientRect();
    renderer.setSize(deityBox.width, deityBox.height, false);
    camera.aspect = deityBox.width / Math.max(deityBox.height, 1);
    // Keep both deities in frame on narrow screens.
    camera.position.z = camera.aspect < 1.1 ? 6.4 * (1.1 / camera.aspect) : 6.4;
    camera.updateProjectionMatrix();

    const humanBox = els.humanCanvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    els.humanCanvas.width = Math.round(humanBox.width * dpr);
    els.humanCanvas.height = Math.round(humanBox.height * dpr);
}

function animate(nowMs) {
    step(nowMs);
    drawHuman();
    refreshMetrics(nowMs);
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
}

function resetRun() {
    sim.filter.reset();
    sim.pipelines.forEach((p) => {
        p.retargeter.resetToRest(1);
        p.metrics.reset();
    });
}

function bindUi() {
    DEITIES.forEach((deity, index) => els.deitySelect.add(new Option(deity.name, String(index))));
    els.deitySelect.addEventListener('change', () => loadDeity(Number(els.deitySelect.value)));
    els.speed.addEventListener('input', () => {
        els.speedOut.textContent = `${Number(els.speed.value).toFixed(2)} Hz`;
    });
    els.armSwing.addEventListener('input', () => {
        els.armSwingOut.textContent = `${els.armSwing.value}°`;
    });
    els.noise.addEventListener('change', resetRun);
    els.collider.addEventListener('change', () => {
        sim.colliderHelpers.forEach((h) => { h.visible = els.collider.checked; });
    });
    els.pause.addEventListener('click', () => {
        sim.isPaused = !sim.isPaused;
        els.pause.textContent = sim.isPaused ? '继续' : '暂停';
    });
    window.addEventListener('resize', resize);
}

bindUi();
resize();
const requestedDeity = Number(new URLSearchParams(location.search).get('deity'));
const initialDeity = Number.isInteger(requestedDeity) && DEITIES[requestedDeity] ? requestedDeity : 0;
els.deitySelect.value = String(initialDeity);
loadDeity(initialDeity);
requestAnimationFrame(animate);
