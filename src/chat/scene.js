// The figure on its altar: one warm lamp high to its left that lights the face and lets the
// robe fall away, a candle low in front for the underside of the lips, a faint warm edge from
// behind on the headdress. The camera kneels on the figure's axis and looks up. When the deity
// first speaks it moves in once, slowly, and stays; after a long silence it draws back.
// The head never moves on its own: head and body are one carved piece. A lively figure
// (deities.js) moves as a whole with its speech instead, and its lips take the sound's shape.
import * as THREE from 'three';
import { approach } from './mouth.js';
import { approachShape, shapedOpen, speakingOpen } from './lips.js';
import { createBearing, stepBearing } from './bearing.js';
import { loadFigure, prepareFigure } from './figure.js';

// From a kneeling visitor's eye height on the figure's axis, looking up 8 to 9 degrees at the face
// (any steeper and the nostrils show); the move in is a dolly, never a zoom, to head and shoulders.
// A tall screen frames wider and lower. Offsets from the middle of the face, in metres for a
// 2.45 m figure (赵世子), scaled with each figure's height.
const SHOTS = {
  wide: {
    rest: { position: [0, -0.55, 3.33], target: [0, -0.07, -0.02], fov: 18 },
    // the top edge cuts through the headdress itself, never a loose petal of it
    close: { position: [0, -0.33, 2.08], target: [0, -0.06, -0.02], fov: 18 },
    mouth: { position: [0, -0.06, 0.62], target: [0, -0.035, -0.02], fov: 18 }, // review only (?mark=mouth)
  },
  tall: {
    rest: { position: [0, -0.53, 2.88], target: [0, -0.3, -0.02], fov: 34 },
    close: { position: [0, -0.33, 2.08], target: [0, -0.09, -0.02], fov: 26 },
    mouth: { position: [0, -0.06, 0.62], target: [0, -0.035, -0.02], fov: 26 },
  },
};
const REFERENCE_HEIGHT = 2.45;
const FIRST_FACE = new THREE.Vector3(0, 1.93, 0.22); // until the figure has loaded
const TALL_BELOW = 0.8;                 // aspect ratios under this use the tall framing
const MOVE_SECONDS = { close: 8, rest: 10, mouth: 0.01 };
// While he speaks the whole figure inclines a little, then rights itself. It does not sway:
// a 塔骨 sways only when it is carried.
const BEARING = { bow: 0.6, bowSeconds: 2.4 }; // degrees, seconds
const CANDLE = 1.2;
const COLOURS = { ground: 0x080000, key: 0xffe2c8, candle: 0xffa868, rim: 0xffeedd, bounce: 0x3a1a0c, altar: 0x4a2212 };

const smootherstep = (x) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

function makeRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

function makeLights(scene, face, k) {
  const near = (x, y, z) => face.clone().add(new THREE.Vector3(x, y, z).multiplyScalar(k));
  // 40 degrees up and 35 to the figure's left, a narrow cone: the face is lit, the robe falls away.
  const key = new THREE.SpotLight(COLOURS.key, 60, 0, 0.2, 1, 2);
  key.position.copy(near(1.32, 1.87, 1.88));
  key.target.position.copy(face);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.005; // small enough for the upper lip to shade the parting
  // The candle's light that matters is what reaches the mouth from below: it alone reaches the
  // upper lip. On the axis, gathered on lips and chin, it fills neither the shadow side of the
  // face nor the nose, and leaves the robe to the dark.
  const candle = new THREE.SpotLight(COLOURS.candle, CANDLE, 0, 0.22, 1, 2);
  candle.position.copy(near(0.02, -0.57, 0.56));
  candle.target.position.copy(near(0, -0.13, 0));
  // High and well behind, aimed at the crown: it edges the hair and headdress against the
  // dark and never reaches round to the cheek or the nose.
  const rim = new THREE.SpotLight(COLOURS.rim, 18, 0, 0.35, 1, 2);
  rim.position.copy(near(-0.53, 1.47, -3.02));
  rim.target.position.copy(near(0, 0.25, 0));
  const bounce = new THREE.HemisphereLight(COLOURS.bounce, COLOURS.altar, 0.12); // the altar cloth throws candlelight back up
  scene.add(key, key.target, candle, candle.target, rim, rim.target, bounce);
  return { key, candle, rim };
}

/** For review (?marks): a small bright dot where the rig says the mouth is. */
function markAt(position, radius) {
  const dot = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), new THREE.MeshBasicMaterial({ color: 0x00ff66, depthTest: false }));
  dot.position.copy(position);
  dot.renderOrder = 10;
  return dot;
}

/** Each frame the candle wavers a little, never in a regular rhythm. */
function flicker(t) {
  return 1 + 0.07 * Math.sin(t * 7.3) * Math.sin(t * 2.9 + 1.3) + 0.04 * Math.sin(t * 17.1 + Math.sin(t * 3.7));
}

/**
 * figure: the figure's entry in deities.js; name: its name (the temple's pose table is keyed by it).
 */
export function createScene(canvas, { figure, name, onProgress, marks = false, lively = false } = {}) {
  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COLOURS.ground);
  scene.fog = new THREE.Fog(COLOURS.ground, 4, 9);
  const camera = new THREE.PerspectiveCamera(SHOTS.wide.rest.fov, 1, 0.05, 30);
  let face = FIRST_FACE.clone();
  let k = 1; // the figure's size against 赵世子's
  let lights = null;

  const framing = () => SHOTS[camera.aspect < TALL_BELOW ? 'tall' : 'wide'];
  const toShot = ({ position, target, fov }) => ({
    position: face.clone().add(new THREE.Vector3(...position).multiplyScalar(k)),
    target: face.clone().add(new THREE.Vector3(...target).multiplyScalar(k)),
    fov,
  });
  let mark = 'rest';
  let move = null; // { from, start, seconds }: the dolly under way, if any
  const shot = toShot(SHOTS.wide.rest);
  let mouthSource = () => 0;
  let jawOpen = 0;
  let openJaw = () => {};
  let shapeLips = () => {};
  let lipSource = () => 0;
  let spread = 0;
  let stand = null;
  let bow = 0;
  let bearing = createBearing();
  const clock = new THREE.Clock();

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function moveCamera(t) {
    const goal = toShot(framing()[mark]);
    const k = move ? smootherstep((t - move.start) / move.seconds) : 1;
    const from = move?.from ?? goal;
    shot.position.lerpVectors(from.position, goal.position, k);
    shot.target.lerpVectors(from.target, goal.target, k);
    shot.fov = from.fov + (goal.fov - from.fov) * k;
    if (k >= 1) move = null;
    // The faintest drift, as if the viewer breathes; the figure itself never moves.
    camera.position.copy(shot.position).add(new THREE.Vector3(Math.sin(t * 0.21) * 0.012, Math.sin(t * 0.33) * 0.006, 0));
    camera.lookAt(shot.target);
    if (Math.abs(camera.fov - shot.fov) > 1e-3) {
      camera.fov = shot.fov;
      camera.updateProjectionMatrix();
    }
  }

  /** The lively figure: lean, dip, turn and tilt with its own speech (bearing.js). */
  function carry(dt, heard) {
    // from the voice itself, not the jaw: the jaw is held apart within a phrase and would never fall quiet
    bearing = stepBearing(bearing, { open: heard, close: mark === 'close' }, dt);
    const deg = THREE.MathUtils.degToRad;
    stand.rotation.set(deg(bearing.lean.at), deg(bearing.turn.at), deg(bearing.tilt.at));
  }

  function bear(dt, heard) {
    if (!stand) return;
    if (lively) return carry(dt, heard);
    const goal = mark === 'close' ? BEARING.bow : 0;
    bow += (goal - bow) * (1 - Math.exp(-dt / BEARING.bowSeconds));
    stand.rotation.x = THREE.MathUtils.degToRad(bow);
  }

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1);
    const t = clock.elapsedTime;
    const heard = mouthSource();
    jawOpen = approach(jawOpen, lively ? speakingOpen(heard, bearing.quiet) : heard, dt);
    if (lively) {
      spread = approachShape(spread, lipSource(), dt);
      shapeLips(spread);
      openJaw(shapedOpen(jawOpen, spread));
    } else openJaw(jawOpen);
    bear(dt, heard);
    if (lights) lights.candle.intensity = CANDLE * flicker(t);
    moveCamera(t);
    renderer.render(scene, camera);
  }

  resize();
  addEventListener('resize', resize);
  renderer.setAnimationLoop(frame);

  const ready = loadFigure(figure.url, onProgress).then((gltf) => {
    const prepared = prepareFigure(gltf, figure, name);
    scene.add(prepared.model);
    stand = prepared.model;
    openJaw = prepared.openJaw;
    shapeLips = prepared.shapeLips;
    face = prepared.face;
    if (marks) scene.add(markAt(prepared.mouth, 0.004));
    k = (figure.height / REFERENCE_HEIGHT) * (figure.frame ?? 1);
    lights = makeLights(scene, face, k);
    const settled = toShot(framing()[mark]);
    Object.assign(shot, { position: settled.position, target: settled.target, fov: settled.fov });
    move = null;
    return true;
  });

  return {
    ready,
    /** A function the scene asks every frame for how open the mouth should be, 0 to 1. */
    setMouthSource(source) {
      mouthSource = source;
    },
    /** A function the scene asks every frame for the lips' shape, -1 (round) to 1 (wide). */
    setLipSource(source) {
      lipSource = source;
    },
    /** 'rest' for the whole figure, 'close' for the face while he speaks. */
    setMark(name) {
      const next = MOVE_SECONDS[name] ? name : 'rest';
      if (next === mark) return;
      const from = { position: shot.position.clone(), target: shot.target.clone(), fov: shot.fov };
      mark = next;
      move = { from, start: clock.elapsedTime, seconds: MOVE_SECONDS[next] };
    },
    get mark() {
      return mark;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      removeEventListener('resize', resize);
      renderer.dispose();
    },
  };
}
