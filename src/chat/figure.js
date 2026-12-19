// One figure on the altar: loaded, posed as in the temple, dressed in lacquer, given a jaw, and
// stood with its feet on the floor and its mouth on the visitor's axis.
// A figure's file is either its own build for this page (assets/deity-chat/) or, for the skinned
// Tripo figures, the temple's source file, refined around the mouth here (refine.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { dressFigure } from './figure-materials.js';
import { makeShaderJaw } from './jaw.js';
import { applyLipDecal } from './lip-decal.js';
import { refineAround } from './refine.js';
import { MOUTH } from './mouth.js';
import { applyRelaxedPose } from '../../temple-pose.js';

const TURN = { '+x': -Math.PI / 2, '+z': 0 }; // the way the file faces, turned to face the visitor (+Z)
const FORWARD = { '+x': [1, 0, 0], '+z': [0, 0, 1] };
const FACE_ABOVE_MOUTH = 0.94;  // half-widths of the mouth: the middle of the face, where the lamps aim
const REFINE = { radius: 2.4, edge: 1 / 12, passes: 4 }; // in half-widths of the mouth
const BONE_HINGE = new THREE.Vector3(0, 0, -1); // 赵世子's Jaw bone opens about this axis of his file

const MODELS = '20261219-full'; // change when a model file changes, so visitors' saved copies are passed over

export function loadFigure(url, onProgress) {
  const draco = new DRACOLoader().setDecoderPath('assets/vendor/three/draco/');
  const loader = new GLTFLoader().setDRACOLoader(draco);
  return new Promise((resolve, reject) => {
    loader.load(`${url}?v=${MODELS}`, resolve, (event) => {
      if (event.total) onProgress?.(event.loaded / event.total);
    }, reject);
  });
}

/** 赵世子's file has a Jaw bone; returns open(share). */
function boneJaw(model) {
  model.updateMatrixWorld(true);
  const jaw = model.getObjectByName('Jaw');
  if (!jaw) throw new Error('the figure has no Jaw bone');
  const worldRest = jaw.getWorldQuaternion(new THREE.Quaternion());
  const axis = BONE_HINGE.clone().applyQuaternion(worldRest.invert()).normalize();
  const rest = jaw.quaternion.clone();
  return (share) => {
    const angle = THREE.MathUtils.degToRad(share * MOUTH.maxDegrees);
    jaw.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
  };
}

function refineMouth(model, jaw) {
  const centre = new THREE.Vector3(...jaw.mouth);
  model.traverse((node) => {
    if (!node.isMesh) return;
    const before = node.geometry;
    node.geometry = refineAround(before, centre, REFINE.radius * jaw.halfWidth, REFINE.edge * jaw.halfWidth, REFINE.passes);
    if (node.geometry !== before) before.dispose();
  });
}

function castShadows(model) {
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = node.material.name !== 'MouthInterior';
    node.receiveShadow = true;
    node.frustumCulled = false; // bounds do not follow the jaw
  });
}

/** Until a figure's mouth is measured: a sixth of the way down from the top, on the front, mid-width. */
function guessMouth(box, forward) {
  const height = box.max.y - box.min.y;
  const mid = box.getCenter(new THREE.Vector3());
  const y = box.max.y - height / 6;
  const mouth = forward === '+x' ? [box.max.x, y, mid.z] : [mid.x, y, box.max.z];
  return { mouth, halfWidth: height * 0.012 };
}

/**
 * Stand the figure up: scaled to its height in metres, turned to the visitor, feet at y 0, mouth
 * at x 0. Returns where its mouth and the middle of its face are, in metres.
 */
function place(model, figure) {
  const box = new THREE.Box3().setFromObject(model);
  const scale = figure.height / (box.max.y - box.min.y);
  model.scale.setScalar(scale);
  model.rotation.y = TURN[figure.forward];
  model.updateMatrixWorld(true);
  const placed = new THREE.Box3().setFromObject(model);
  const rig = figure.jaw ?? (figure.mouth ? figure : guessMouth(box, figure.forward));
  const mouth = model.localToWorld(new THREE.Vector3(...rig.mouth));
  model.position.set(-mouth.x, -placed.min.y, -(placed.min.z + placed.max.z) / 2);
  model.updateMatrixWorld(true);
  const mouthAt = model.localToWorld(new THREE.Vector3(...rig.mouth));
  const face = mouthAt.clone().add(new THREE.Vector3(0, FACE_ABOVE_MOUTH * rig.halfWidth * scale, 0));
  return { mouth: mouthAt, face, scale };
}

/** Both openers in step (赵世子: the bone turns the jaw, the shader lifts the upper lip), or the one there is. */
function both(first, second) {
  if (first && second) return (share) => { first(share); second(share); };
  return first ?? second ?? null;
}

/** The shader jaw for a scan with a jaw rig; for a figure with a jaw bone, only the lips, and only
 *  if it is one of the lively figures (deities.js). */
function shaderFor(model, figure) {
  const rig = figure.jaw ?? (figure.bone && figure.lively && figure.mouth ? { mouth: figure.mouth, halfWidth: figure.halfWidth, lips: figure.lips } : null);
  if (!rig) return null;
  return makeShaderJaw(model, { forward: FORWARD[figure.forward], ...rig }, { turns: !figure.bone });
}

/**
 * figure: { url, height, forward, bone?, pose?, refine?, mouth?, halfWidth?, jaw?, lively?, lips?, decal? }
 * Returns { model, openJaw(share), shapeLips(spread), face, mouth, scale }, the model standing in a
 * group pivoting at its feet.
 */
export function prepareFigure(gltf, figure, name) {
  const model = gltf.scene;
  if (figure.pose) applyRelaxedPose(model, name);
  if (figure.refine && figure.jaw) refineMouth(model, figure.jaw);
  const openBone = figure.bone ? boneJaw(model) : null;
  dressFigure(model);
  const shader = shaderFor(model, figure);
  if (figure.decal) applyLipDecal(model, figure.decal);
  castShadows(model);
  const { face, mouth, scale } = place(model, figure);
  const stand = new THREE.Group(); // pivots at the feet, to incline while the deity speaks
  stand.add(model);
  const still = () => {};
  return { model: stand, openJaw: both(openBone, shader?.open) ?? still, shapeLips: shader?.shape ?? still, face, mouth, scale };
}
