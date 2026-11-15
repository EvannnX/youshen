import * as THREE from 'three';
import { agedTempleMaterial, roofTileMaterial } from './temple-materials.js?v=20261115-soffit';

// Curved Chinese roofs: a slope that sags between ridge and eave, widens toward
// the eave, and lifts at the corners. Built for the frontal views of the
// forecourt, with an optional rear slope so it also reads from above.

const SEGMENTS = { across: 56, down: 14 };
const TILE_REPEAT_METRES = 2.2;
const FULL_SIZE_DEPTH = 8; // roofs shallower than this get proportionally finer trim
const FULL_SIZE_RISE = 2.6;
const SOFFIT_DROP = .2; // the boarded underside sits just below the eave line

/**
 * @typedef {object} RoofTier
 * @property {number} z depth of the ridge (top edge)
 * @property {number} topY height of the top edge
 * @property {number} topHalf half-width at the top edge
 * @property {number} depth horizontal run from top edge to eave (toward +z)
 * @property {number} eaveY height of the eave at the centre
 * @property {number} eaveHalf half-width at the eave
 * @property {number} lift how far the corners rise
 * @property {number} sag how far the slope dips below a straight line
 * @property {boolean} [hasRear] mirror the slope behind the ridge
 */

/** Point on the front slope. u: -1..1 across, v: 0 (top) .. 1 (eave). */
function slopePoint(tier, u, v, side = 1) {
  const half = tier.topHalf + (tier.eaveHalf - tier.topHalf) * v;
  const y = tier.topY + (tier.eaveY - tier.topY) * v - tier.sag * Math.sin(Math.PI * v) + tier.lift * Math.abs(u) ** 3 * v * v;
  return new THREE.Vector3(u * half, y, tier.z + side * tier.depth * v);
}

function slopeGeometry(tier, side) {
  const positions = [], uvs = [], indices = [];
  const slopeLength = Math.hypot(tier.depth, tier.topY - tier.eaveY);
  for (let j = 0; j <= SEGMENTS.down; j++) for (let i = 0; i <= SEGMENTS.across; i++) {
    const u = i / SEGMENTS.across * 2 - 1, v = j / SEGMENTS.down;
    const p = slopePoint(tier, u, v, side);
    positions.push(p.x, p.y, p.z);
    uvs.push(p.x / TILE_REPEAT_METRES, v * slopeLength / TILE_REPEAT_METRES);
  }
  const row = SEGMENTS.across + 1;
  for (let j = 0; j < SEGMENTS.down; j++) for (let i = 0; i < SEGMENTS.across; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    if (side > 0) indices.push(a, c, b, b, c, d); else indices.push(a, b, c, b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Boarded underside following the eave line, so the roof is not a hollow shell
 * when seen from the ground. Spans eave to eave, or eave to wall on a single slope.
 */
function soffitGeometry(tier, drop) {
  const positions = [], indices = [];
  const backZ = tier.hasRear ? tier.z - tier.depth : tier.z;
  for (let i = 0; i <= SEGMENTS.across; i++) {
    const eave = slopePoint(tier, i / SEGMENTS.across * 2 - 1, 1);
    positions.push(eave.x, eave.y - drop, eave.z, eave.x, eave.y - drop, backZ);
  }
  for (let i = 0; i < SEGMENTS.across; i++) {
    const front = i * 2, back = front + 1;
    indices.push(front, back, front + 2, back, back + 2, front + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function tube(points, radius, material) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, radius, 8), material);
}

const samples = (count, pick) => Array.from({ length: count + 1 }, (_, i) => pick(i / count));

/**
 * Build one roof tier: tiled slope(s), eave trim and hip ridges.
 * @param {THREE.Object3D} parent
 * @param {RoofTier} tier
 */
export function addRoofTier(parent, tier) {
  const tile = roofTileMaterial();
  const trim = agedTempleMaterial('gold', 'column');
  const hip = agedTempleMaterial('tile', 'column');
  const scale = Math.min(1, tier.depth / FULL_SIZE_DEPTH);
  parent.add(new THREE.Mesh(soffitGeometry(tier, SOFFIT_DROP * scale), agedTempleMaterial('timber')));
  for (const side of tier.hasRear ? [1, -1] : [1]) {
    parent.add(new THREE.Mesh(slopeGeometry(tier, side), tile));
    // Eave edge: a gilt lip over a dark timber fascia.
    const eave = samples(40, (t) => slopePoint(tier, t * 2 - 1, 1, side));
    parent.add(tube(eave, .13 * scale, trim));
    parent.add(tube(eave.map((p) => p.clone().add(new THREE.Vector3(0, -.3 * scale, -side * .25 * scale))), .2 * scale, agedTempleMaterial('timber', 'column')));
    for (const edge of [-1, 1]) parent.add(tube(samples(14, (t) => slopePoint(tier, edge, t, side).setY(slopePoint(tier, edge, t, side).y + .12 * scale)), .24 * scale, hip));
  }
}

/**
 * Main ridge with upswept ends and a gilt finial at the centre.
 * @param {THREE.Object3D} parent
 * @param {{ y: number, z: number, half: number, rise: number }} ridge
 */
export function addRidge(parent, { y, z, half, rise }) {
  const scale = Math.min(1, rise / FULL_SIZE_RISE);
  const depth = .7 * scale, reach = half + rise * .9;
  const profile = new THREE.Shape();
  profile.moveTo(-half, 0); profile.lineTo(half, 0);
  profile.quadraticCurveTo(half + rise * .5, .05, reach, rise);
  profile.quadraticCurveTo(half + rise * .3, depth + .25, half - 1.6, depth);
  profile.lineTo(-half + 1.6, depth);
  profile.quadraticCurveTo(-half - rise * .3, depth + .25, -reach, rise);
  profile.quadraticCurveTo(-half - rise * .5, .05, -half, 0);
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: .5, bevelEnabled: false, curveSegments: 16 }), agedTempleMaterial('tile'));
  mesh.position.set(0, y, z - .25);
  parent.add(mesh);
  const gilt = agedTempleMaterial('gold', 'column');
  [[.55, .45], [.36, 1.15], [.2, 1.65]].forEach(([radius, height]) => {
    const bead = new THREE.Mesh(new THREE.SphereGeometry(radius * scale, 16, 12), gilt);
    bead.position.set(0, y + depth + height * scale, z);
    parent.add(bead);
  });
}
