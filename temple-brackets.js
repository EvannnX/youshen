import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { agedTempleMaterial } from './temple-materials.js?v=20261219-warm';

// Bracket sets (斗拱) and rafters (椽) for the band between a hall's columns
// and its eaves. One set is modelled once, at full size, then instanced along
// the column line, so a whole eave of brackets costs two draw calls.

// A full-size set rises this far above its beam and reaches this far out.
export const BRACKET_HEIGHT = 1.38;
export const BRACKET_REACH = 1.75;
const ANG_TILT = -.42; // the cantilever (昂) slopes down toward the eave, radians
const RAFTER = { radius: .085, spacing: .34, edgeInset: .5, eaveInset: .2, segments: 4 };
const HIP_BEAM = { width: .34, height: .42 };
const END_OVERHANG = .4; // how far the boards and purlins run past the last set
const FORWARD = new THREE.Vector3(0, 0, 1);
const PANEL_DEPTH = .08;
const PANEL_RISE = .7; // the boards run on up to the roof's underside

/** A box as geometry, placed and optionally tilted about x. */
function part(width, height, depth, x, y, z, tilt = 0) {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  if (tilt) geometry.rotateX(tilt);
  return geometry.translate(x, y, z);
}

/**
 * The two kinds of member in one set, in metres, base at y = 0 on the column
 * line, reaching toward +z. Blocks (斗) carry; arms (栱, 昂) span.
 */
function bracketParts() {
  const blocks = [
    part(.72, .2, .72, 0, .26, 0), part(.52, .16, .52, 0, .08, 0), // cap block 栌斗
    ...[-.78, .78].map((x) => part(.3, .16, .3, x, .66, 0)), // small blocks 散斗 on the first arm
    part(.3, .16, .3, 0, .66, .78),
    ...[-1.15, 1.15].map((x) => part(.3, .16, .3, x, 1.06, 0)),
    part(.32, .16, .32, 0, 1.06, 1.25),
    ...[-.9, .9].map((x) => part(.28, .14, .28, x, 1.23, BRACKET_REACH - .2)),
  ];
  const arms = [
    part(1.86, .22, .24, 0, .47, 0), // 泥道栱 along the wall
    part(.24, .22, 1.3, 0, .47, .38), // first 华栱 out toward the eave
    part(2.6, .22, .24, 0, .87, 0), // 慢栱
    part(.24, .22, 1.9, 0, .87, .62), // second 华栱
    part(.22, .2, 1.9, 0, .78, 1.15, ANG_TILT), // 昂, its beak below the eave
    part(2.1, .2, .22, 0, 1.03, BRACKET_REACH - .2), // 令栱 under the eave purlin
    part(.24, .22, .7, 0, 1.27, BRACKET_REACH - .45), // 耍头
  ];
  return { blocks: mergeGeometries(blocks), arms: mergeGeometries(arms) };
}

let partsCache = null;

function instanced(geometry, material, placements) {
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const object = new THREE.Object3D();
  placements.forEach(({ x, y, z, scale }, i) => {
    object.position.set(x, y, z); object.scale.setScalar(scale); object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
  });
  mesh.computeBoundingSphere();
  return mesh;
}

/** Column positions plus one set midway in every bay. */
export function bracketPositions(columnsX) {
  const columns = [...columnsX.map((x) => -x), ...columnsX].sort((a, b) => a - b);
  const between = columns.slice(1).map((x, i) => (x + columns[i]) / 2);
  return [...columns, ...between];
}

/**
 * A row of bracket sets on a column line, with the panel boards between them
 * and the purlins they carry. The row is laid out along its own x axis and
 * reaches toward its own +z; `origin` and `turn` place it on any side of a hall.
 * @param {THREE.Object3D} parent
 * @param {object} row
 * @param {number[]} row.along positions of the sets along the row
 * @param {number} row.y top of the beam they stand on
 * @param {{ x: number, z: number }} row.origin where the row's zero sits
 * @param {number} [row.turn] rotation about y, radians
 * @param {number} [row.scale]
 * @param {boolean} [row.isBare] sets only, without boards and purlins (a diagonal corner set)
 */
export function addBracketRow(parent, { along, y, origin, turn = 0, scale = 1, isBare = false }) {
  partsCache ??= bracketParts();
  const row = new THREE.Group();
  row.position.set(origin.x, 0, origin.z); row.rotation.y = turn;
  parent.add(row);
  const placements = along.map((x) => ({ x, y, z: 0, scale }));
  row.add(instanced(partsCache.blocks, agedTempleMaterial('timber'), placements));
  row.add(instanced(partsCache.arms, agedTempleMaterial('jade'), placements));
  if (isBare) return;
  const start = Math.min(...along) - END_OVERHANG * scale, end = Math.max(...along) + END_OVERHANG * scale;
  const height = BRACKET_HEIGHT * scale;
  const box = (h, depth, cy, cz, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(end - start, h, depth), material);
    mesh.position.set((start + end) / 2, cy, cz); row.add(mesh);
  };
  // Boards between the sets (拱眼壁) close the band so the brackets read against them.
  // They run a little past the brackets' tops, up into the soffit.
  box(height + PANEL_RISE * scale, PANEL_DEPTH, y + (height + PANEL_RISE * scale) / 2, -.2 * scale, agedTempleMaterial('timber'));
  // Purlins on the column line and at the brackets' outer tips.
  box(.26 * scale, .26 * scale, y + height - .1 * scale, 0, agedTempleMaterial('timber'));
  // The outer purlin runs on to the corner, where it crosses its neighbour's under the hip beam.
  const reach = (BRACKET_REACH - .2) * scale;
  const outer = new THREE.Mesh(new THREE.BoxGeometry(end - start + reach * 2, .3 * scale, .3 * scale), agedTempleMaterial('timber'));
  outer.position.set((start + end) / 2, y + height - .12 * scale, reach); row.add(outer);
}

/** A straight timber between two points, in its parent's frame. */
function strut(geometry, material, from, to) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(from).lerp(to, .5);
  mesh.quaternion.setFromUnitVectors(FORWARD, to.clone().sub(from).normalize());
  mesh.scale.set(1, 1, from.distanceTo(to));
  return mesh;
}

/**
 * Hip beam (角梁): the diagonal timber from a corner column's brackets out to
 * the eave corner, following the underside of the hip.
 * @param {THREE.Object3D} parent
 * @param {THREE.Vector3[]} points along the underside of the hip, inner end first
 */
export function addHipBeam(parent, points, scale = 1) {
  const geometry = new THREE.BoxGeometry(HIP_BEAM.width * scale, HIP_BEAM.height * scale, 1);
  const lowered = points.map((point) => point.clone().setY(point.y - HIP_BEAM.height * scale / 2));
  lowered.slice(1).forEach((point, i) => parent.add(strut(geometry, agedTempleMaterial('timber'), lowered[i], point)));
}

/**
 * Round rafters under one side of a roof. They lie against the boarding and
 * follow the slope from the top of the roof down to the eave, passing over the
 * bracket band's purlins. Each starts no further in than its side's hip, so
 * the rafters of two sides meet along the hip beam without crossing.
 * @param {THREE.Object3D} parent
 * @param {object} eave
 * @param {{ x: number, z: number }} eave.centre the roof's centre
 * @param {number} eave.turn rotation that points the side outward (see addBracketRow)
 * @param {{ topOut: number, topHalf: number, eaveOut: number, eaveHalf: number }} eave.span the side's trapezoid
 * @param {(position: number, out: number) => number} eave.underside height of the roof's underside
 * @param {number} [eave.scale]
 */
export function addRafters(parent, { centre, turn, span, underside, scale = 1 }) {
  const radius = RAFTER.radius * scale, spacing = RAFTER.spacing * scale;
  const endOut = span.eaveOut - RAFTER.eaveInset, half = span.eaveHalf - RAFTER.edgeInset;
  // Distance out at which the side is wide enough to hold a rafter at this position.
  const hipOut = (position) => span.topOut + (Math.abs(position) + RAFTER.edgeInset * .5 - span.topHalf)
    / (span.eaveHalf - span.topHalf) * (span.eaveOut - span.topOut);
  const side = new THREE.Group();
  side.position.set(centre.x, 0, centre.z); side.rotation.y = turn;
  parent.add(side);
  const geometry = new THREE.CylinderGeometry(radius, radius, 1, 6).rotateX(Math.PI / 2); // unit length along z
  const count = Math.floor(half * 2 / spacing) + 1;
  // Green-painted rafters against the red boarding above them, as on Fujian halls.
  const mesh = new THREE.InstancedMesh(geometry, agedTempleMaterial('jade'), count * RAFTER.segments);
  const object = new THREE.Object3D();
  let placed = 0;
  for (let i = 0; i < count; i++) {
    const position = -half + i * spacing;
    const startOut = Math.max(span.topOut, hipOut(position));
    if (startOut > endOut - .3) continue;
    // The slope sags, so each rafter is laid in short straight lengths that follow it.
    const points = Array.from({ length: RAFTER.segments + 1 }, (_, j) => {
      const out = startOut + (endOut - startOut) * j / RAFTER.segments;
      return new THREE.Vector3(position, underside(position, out) - radius, out);
    });
    for (let j = 0; j < RAFTER.segments; j++) {
      object.position.copy(points[j]).lerp(points[j + 1], .5);
      object.quaternion.setFromUnitVectors(FORWARD, points[j + 1].clone().sub(points[j]).normalize());
      object.scale.set(1, 1, points[j].distanceTo(points[j + 1]));
      object.updateMatrix();
      mesh.setMatrixAt(placed++, object.matrix);
    }
  }
  mesh.count = placed;
  mesh.computeBoundingSphere();
  side.add(mesh);
}
