// A jaw for figures whose scans were never cut open (every figure but 赵世子, whose file carries a
// Jaw bone). The lower face turns about a hinge in front of the ears, in the vertex shader. The
// lips are one surface, so where the turning part meets the still part the row of triangles that
// straddles the parting stretches across the opening; those fragments are painted as the inside
// of the mouth, red at the lips and dark at the middle, and only while it is open.
//
// The weights follow blender/talking_head.py's jaw_weights, measured in half-widths of the mouth
// so that one set of proportions fits every face. All positions are in the file's own space, the
// space of the mesh's position attribute (before skinning), with +Y up.
import * as THREE from 'three';

/** Proportions, in half-widths of the mouth, taken from 赵世子's rig. */
export const JAW_DEFAULTS = {
  hinge: [2.8, 0.75],   // the hinge sits this far behind the parting and this far above it
  side: [0.95, 3.1],    // sideways, the jaw is whole within the first and still beyond the second
  behind: [3.0, 1.0],   // depth behind the lips' surface: still beyond the first, whole within the second
  chin: [1.8, 1.4],     // below the parting: still beyond the first (the collar), whole above the second
  taper: [0.22, 0.69],  // the lips part fully within the first of the midline, not at all beyond the second
  maxDegrees: 8,
};
// Fixed parts of the shape, from the same rig.
const FIELD = { below: -0.78, above: 0.31 };      // away from the lips the weight fades across the parting's height
const GIVE = { lip: 0.82, from: -0.078, to: -0.55 }; // the lower lip follows the jaw this much, the chin fully
const AT_LIPS = { near: 0.31, far: 0.7, depth: [-0.63, -0.31] }; // where the lips take a side
const INSIDE = { lining: '#661a14', deep: '#2a0504' }; // as figure-materials.js, the lining then the depth

/** smoothstep that also accepts falling edges (GLSL's is undefined for them). */
export function ease(edge0, edge1, x) {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}

/** The rig with its defaults filled in and its frame worked out. */
export function resolveRig(rig) {
  const full = { ...JAW_DEFAULTS, ...rig };
  const forward = new THREE.Vector3(...full.forward).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3().crossVectors(up, forward).normalize(); // turning about it lowers the chin
  const mouth = new THREE.Vector3(...full.mouth);
  const pivot = mouth.clone()
    .addScaledVector(forward, -full.hinge[0] * full.halfWidth)
    .addScaledVector(up, full.hinge[1] * full.halfWidth);
  return { ...full, forwardVec: forward, upVec: up, axisVec: axis, mouthVec: mouth, pivotVec: pivot };
}

/**
 * How far a point follows the jaw (0 to 1), and which side of the parting it is on.
 * The JavaScript twin of the shader's weight, for tests and checks.
 */
export function jawWeight(point, resolved) {
  const { halfWidth: hw, droop, side, behind, chin, taper } = resolved;
  const rel = new THREE.Vector3(...point).sub(resolved.mouthVec);
  const u = rel.dot(resolved.axisVec) / hw;
  const h = rel.dot(resolved.upVec) / hw;
  const d = rel.dot(resolved.forwardVec) / hw;
  const clampedU = Math.min(Math.abs(u), 1);
  const v = h + (droop / hw) * clampedU * clampedU; // height above the drooping parting
  const field = 1 - ease(FIELD.below, FIELD.above, v);
  const open = 1 - ease(taper[0], taper[1], Math.abs(u));
  const isLower = v < 0;
  const give = GIVE.lip + (1 - GIVE.lip) * ease(GIVE.from, GIVE.to, v);
  const taking = isLower ? field + (give - field) * open : field * (1 - open);
  const atLips = (1 - ease(AT_LIPS.near, AT_LIPS.far, Math.abs(v))) * ease(AT_LIPS.depth[0], AT_LIPS.depth[1], d);
  const vertical = field + (taking - field) * atLips;
  const lateral = 1 - ease(side[0], side[1], Math.abs(u));
  const depth = ease(-behind[0], -behind[1], d);
  const collar = ease(-chin[0], -chin[1], v);
  const weight = Math.min(Math.max(vertical * lateral * depth * collar, 0), 1);
  return { weight, isLower, mouth: atLips * open * lateral };
}

const GLSL_COMMON = /* glsl */ `
uniform float uJawAngle;
uniform vec3 uJawMouth, uJawForward, uJawAxis, uJawPivot;
uniform float uJawHalfWidth, uJawDroop;
uniform vec2 uJawSide, uJawBehind, uJawChin, uJawTaper;
varying float vJawCut;
varying float vJawMouth;
float jawEase(float a, float b, float x) {
  float t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
vec3 jawTurn(vec3 v, float angle) {
  float c = cos(angle), s = sin(angle);
  return v * c + cross(uJawAxis, v) * s + uJawAxis * dot(uJawAxis, v) * (1.0 - c);
}
// x: weight, y: 1 above the parting and 0 below, z: how much this point is lip, in the mouth's span
vec3 jawWeight(vec3 p) {
  vec3 rel = p - uJawMouth;
  float u = dot(rel, uJawAxis) / uJawHalfWidth;
  float h = rel.y / uJawHalfWidth;
  float d = dot(rel, uJawForward) / uJawHalfWidth;
  float cu = min(abs(u), 1.0);
  float v = h + uJawDroop / uJawHalfWidth * cu * cu;
  float field = 1.0 - jawEase(${FIELD.below.toFixed(3)}, ${FIELD.above.toFixed(3)}, v);
  float open = 1.0 - jawEase(uJawTaper.x, uJawTaper.y, abs(u));
  float lower = v < 0.0 ? 1.0 : 0.0;
  float give = ${GIVE.lip.toFixed(3)} + ${(1 - GIVE.lip).toFixed(3)} * jawEase(${GIVE.from.toFixed(3)}, ${GIVE.to.toFixed(3)}, v);
  float taking = lower > 0.5 ? mix(field, give, open) : field * (1.0 - open);
  float atLips = (1.0 - jawEase(${AT_LIPS.near.toFixed(3)}, ${AT_LIPS.far.toFixed(3)}, abs(v))) * jawEase(${AT_LIPS.depth[0].toFixed(3)}, ${AT_LIPS.depth[1].toFixed(3)}, d);
  float vertical = mix(field, taking, atLips);
  float lateral = 1.0 - jawEase(uJawSide.x, uJawSide.y, abs(u));
  float depth = jawEase(-uJawBehind.x, -uJawBehind.y, d);
  float collar = jawEase(-uJawChin.x, -uJawChin.y, v);
  return vec3(clamp(vertical * lateral * depth * collar, 0.0, 1.0), 1.0 - lower, atLips * open * lateral);
}
`;

function patch(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL_COMMON}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 jawW = jawWeight(position);
        objectNormal = jawTurn(objectNormal, uJawAngle * jawW.x);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = uJawPivot + jawTurn(transformed - uJawPivot, uJawAngle * jawW.x);
        vJawCut = jawW.y;
        vJawMouth = jawW.z;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uJawOpen;
        uniform vec3 uJawLining, uJawDeep;
        varying float vJawCut;
        varying float vJawMouth;`)
      .replace('#include <opaque_fragment>', `{
          // Across the opening the parting's triangles run from one lip (0) to the other (0) via 1.
          float gap = 1.0 - abs(2.0 * vJawCut - 1.0);
          float shown = smoothstep(0.0, 0.3, uJawOpen * vJawMouth) * smoothstep(0.0, 0.25, gap);
          vec3 inside = mix(uJawLining, uJawDeep, smoothstep(0.2, 0.9, gap));
          outgoingLight = mix(outgoingLight, inside, shown);
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'shader-jaw';
  material.needsUpdate = true;
}

/** Give every material of the figure the jaw; returns openJaw(share), share 0 (shut) to 1 (open). */
export function makeShaderJaw(model, rig) {
  const r = resolveRig(rig);
  const linear = (hex) => new THREE.Color(hex); // THREE.Color takes hex as sRGB and keeps it linear
  const uniforms = {
    uJawAngle: { value: 0 },
    uJawOpen: { value: 0 },
    uJawMouth: { value: r.mouthVec },
    uJawForward: { value: r.forwardVec },
    uJawAxis: { value: r.axisVec },
    uJawPivot: { value: r.pivotVec },
    uJawHalfWidth: { value: r.halfWidth },
    uJawDroop: { value: r.droop },
    uJawSide: { value: new THREE.Vector2(...r.side) },
    uJawBehind: { value: new THREE.Vector2(...r.behind) },
    uJawChin: { value: new THREE.Vector2(...r.chin) },
    uJawTaper: { value: new THREE.Vector2(...r.taper) },
    uJawLining: { value: linear(INSIDE.lining) },
    uJawDeep: { value: linear(INSIDE.deep) },
  };
  const seen = new Set();
  model.traverse((node) => {
    if (!node.isMesh || seen.has(node.material)) return;
    seen.add(node.material);
    patch(node.material, uniforms);
  });
  return (share) => {
    const open = Math.min(Math.max(share, 0), 1);
    uniforms.uJawAngle.value = THREE.MathUtils.degToRad(open * r.maxDegrees);
    uniforms.uJawOpen.value = open;
  };
}
