import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lawnMaterial } from './temple-materials.js?v=20261219-warm';

// The temple garden: lawn within and beyond the precinct, crossed by stone
// paths. One axial way runs from far outside the gateway to the foot of the
// hall's stair; a paved apron surrounds the terrace; a cross path reaches the
// bell and drum towers. Stone lanterns stand on the lawn beside the axial way,
// in line with the gateway's inner columns, never in a gate opening.

const PAVING_LIFT = .06; // paving stands this far above the lawn
const KERB = { width: .3, height: .2 };
const LAWN = { half: 240, near: -90, far: 260 };
const LANTERN = { spacing: 7, clearOfGate: 6, outsideCount: 3, outsideSpacing: 13 };
const LANTERN_GLOW = '#ff8a3c';
const SHRUB = { color: '#0f1d12', radius: 1.5 };

/**
 * Stone lantern (石灯), about 2.7 m tall: plinth, shaft, table, a fire box
 * between four posts, a pyramid roof and a finial. Returned as stone and glow.
 */
function lanternGeometry() {
  const at = (geometry, y) => geometry.translate(0, y, 0);
  const posts = [-1, 1].flatMap((x) => [-1, 1].map((z) => new THREE.BoxGeometry(.1, .6, .1).translate(x * .28, 1.88, z * .28)));
  const stone = mergeGeometries([
    at(new THREE.BoxGeometry(1, .22, 1), .11),
    at(new THREE.BoxGeometry(.7, .16, .7), .3),
    at(new THREE.CylinderGeometry(.17, .22, 1.05, 8), .9),
    at(new THREE.BoxGeometry(.86, .14, .86), 1.5),
    ...posts,
    at(new THREE.ConeGeometry(.82, .5, 4).rotateY(Math.PI / 4), 2.43),
    at(new THREE.SphereGeometry(.12, 10, 8), 2.76),
  ]);
  return { stone, glow: at(new THREE.BoxGeometry(.5, .56, .5), 1.86) };
}

function instanced(geometry, material, spots, groundY, scale = () => 1) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const object = new THREE.Object3D();
  spots.forEach(([x, z], i) => {
    object.position.set(x, groundY, z); object.scale.setScalar(scale(i)); object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
  });
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Where the paving goes, as [centreX, centreZ, width, depth].
 * @param {object} site see buildGrounds
 */
function pavedAreas({ path, terrace, gate, towers, pagoda }) {
  const apronFront = terrace.front + terrace.apron, apronHalf = terrace.half + terrace.surround;
  const terraceDepth = terrace.front - terrace.back;
  const areas = [
    // The axial way, from beyond the gateway to the apron.
    [0, (apronFront + LAWN.far) / 2, path.half * 2, LAWN.far - apronFront],
    // Apron before the stair, and a walk round the terrace.
    [0, (terrace.front + apronFront) / 2, apronHalf * 2, terrace.apron],
    [0, terrace.back - terrace.surround / 2, apronHalf * 2, terrace.surround],
    // Threshold beneath the gateway.
    [0, gate.z, gate.half * 2, gate.depth],
    [pagoda.x, pagoda.z, pagoda.pad, pagoda.pad],
  ];
  for (const side of [-1, 1]) {
    areas.push([side * (terrace.half + terrace.surround / 2), (terrace.front + terrace.back) / 2, terrace.surround, terraceDepth]);
    // Cross path to each tower, ending in a pad around its base.
    const reach = towers.x - towers.pad / 2 - path.half;
    areas.push([side * (path.half + reach / 2), towers.z, reach, path.crossWidth]);
    areas.push([side * towers.x, towers.z, towers.pad, towers.pad]);
  }
  return areas;
}

/** Lantern positions down both sides of the axial way, inside and outside the gateway. */
function lanternSpots({ path, terrace, gate }) {
  const spots = [];
  const first = terrace.front + terrace.apron + 3, last = gate.z - LANTERN.clearOfGate;
  const count = Math.floor((last - first) / LANTERN.spacing);
  const zs = Array.from({ length: count + 1 }, (_, i) => last - i * LANTERN.spacing);
  for (let i = 1; i <= LANTERN.outsideCount; i++) zs.push(gate.z + LANTERN.clearOfGate + i * LANTERN.outsideSpacing);
  for (const z of zs) for (const side of [-1, 1]) spots.push([side * path.lanternX, z]);
  return spots;
}

/**
 * @param {object} context
 * @param {THREE.Scene} context.scene
 * @param {Function} context.box box(parent, x, y, z, w, h, d, material)
 * @param {number} context.groundY height of the lawn
 * @param {object} context.surfaces shared materials: stone (kerbs, lanterns), floor (paving)
 * @param {object} context.site path, terrace, gate, towers and pagoda dimensions
 */
export function buildGrounds({ scene, box, groundY, surfaces, site }) {
  const depth = LAWN.far - LAWN.near;
  box(scene, 0, groundY - .15, LAWN.near + depth / 2, LAWN.half * 2, .3, depth, lawnMaterial());
  for (const [x, z, width, length] of pavedAreas(site)) box(scene, x, groundY + PAVING_LIFT / 2, z, width, PAVING_LIFT, length, surfaces.floor);
  // Kerbs along the axial way, broken at the gateway threshold and the cross path.
  const { path, terrace, gate, towers } = site;
  const apronFront = terrace.front + terrace.apron;
  const runs = [
    [apronFront, towers.z - path.crossWidth / 2], [towers.z + path.crossWidth / 2, gate.z - gate.depth / 2],
    [gate.z + gate.depth / 2, LAWN.far],
  ];
  for (const [from, to] of runs) for (const side of [-1, 1]) {
    box(scene, side * (path.half + KERB.width / 2), groundY + KERB.height / 2, (from + to) / 2, KERB.width, KERB.height, to - from, surfaces.stone);
  }
  const spots = lanternSpots(site);
  const lantern = lanternGeometry();
  scene.add(instanced(lantern.stone, surfaces.stone, spots, groundY));
  scene.add(instanced(lantern.glow, new THREE.MeshBasicMaterial({ color: LANTERN_GLOW }), spots, groundY));
  // Clipped shrubs at the corners of the apron and beside the gateway.
  const apronHalf = terrace.half + terrace.surround;
  const shrubs = [-1, 1].flatMap((side) => [
    [side * (apronHalf + 2.5), apronFront + 2.5], [side * (apronHalf + 2.5), terrace.front - 6],
    [side * (path.half + 5), apronFront + 2.5], [side * (gate.half + 2.5), gate.z - 4],
    [side * (path.half + 5), towers.z + path.crossWidth / 2 + 3], [side * (path.half + 5), towers.z - path.crossWidth / 2 - 3],
  ]);
  const foliage = new THREE.MeshStandardMaterial({ color: SHRUB.color, roughness: 1, flatShading: true });
  const shrub = new THREE.IcosahedronGeometry(SHRUB.radius, 1).scale(1, .72, 1).translate(0, SHRUB.radius * .6, 0);
  scene.add(instanced(shrub, foliage, shrubs, groundY, (i) => .8 + (i % 3) * .18));
}
