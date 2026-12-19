import * as THREE from 'three';
import { agedTempleMaterial, roofTileMaterial } from './temple-materials.js?v=20261219-warm';

// Curved Chinese roofs. A tier is a band of tiled slopes between a top
// rectangle and a wider eave rectangle: each slope sags between top and eave
// and lifts toward its corners, and neighbouring slopes meet along hips.
//
//   four sides, top rectangle with depth  → an eave ring (腰檐) or the skirt of a 歇山 roof
//   front and rear only, top a line       → a gabled roof with end walls (山花)
//
// A 歇山 roof is a ring tier with a gabled tier standing on its top rectangle.

const SEGMENTS = { across: 56, down: 14 };
const TILE_REPEAT_METRES = 2.2;
const FULL_SIZE_RUN = 8; // roofs shallower than this get proportionally finer trim
const FULL_SIZE_RISE = 2.6;
const SOFFIT_DROP = .2; // a gabled tier's end walls run this far below its eave line
const BOARD_CLEARANCE = .1; // the boarding's depth beneath the tile surface
const HIP_TIP = { out: 1.1, up: .9 }; // the hip ridge runs on past the eave corner and curls up (翘角)
const ALL_SIDES = ['front', 'rear', 'left', 'right'];
// Outward direction of each side, and whether its eave runs along x.
const SIDE = {
  front: { out: [0, 1], alongX: true }, rear: { out: [0, -1], alongX: true },
  right: { out: [1, 0], alongX: false }, left: { out: [-1, 0], alongX: false },
};

/**
 * @typedef {object} RoofTier
 * @property {number} cz depth (z) of the roof's centre
 * @property {number} topHalfX half-width of the top rectangle
 * @property {number} topHalfZ half-depth of the top rectangle; 0 for a ridge line
 * @property {number} eaveHalfX half-width at the eave
 * @property {number} eaveHalfZ half-depth at the eave
 * @property {number} topY height of the top edge
 * @property {number} eaveY height of the eave at the middle of a side
 * @property {number} lift how far the corners rise
 * @property {number} sag how far the slope dips below a straight line
 * @property {string[]} [sides] which slopes to build; all four by default
 * @property {string} [gable] pigment of the end walls when left and right are omitted
 * @property {boolean} [hasSoffit] board the underside (default true)
 * @property {boolean} [hasEaveTrim] gilt lip and fascia along the eave (default true)
 */

/**
 * Older callers describe a roof by its ridge: { z, topHalf, depth, eaveHalf,
 * hasRear }. That is a ridge-line tier with a front slope and maybe a rear one.
 */
function normalise(tier) {
  if ('cz' in tier) return { sides: ALL_SIDES, hasSoffit: true, hasEaveTrim: true, gable: 'tile', ...tier };
  return {
    cz: tier.z, topHalfX: tier.topHalf, topHalfZ: 0, eaveHalfX: tier.eaveHalf, eaveHalfZ: tier.depth,
    topY: tier.topY, eaveY: tier.eaveY, lift: tier.lift, sag: tier.sag,
    sides: tier.hasRear ? ['front', 'rear'] : ['front'], hasSoffit: true, hasEaveTrim: true, gable: 'tile',
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const run = (tier) => Math.max(tier.eaveHalfZ - tier.topHalfZ, tier.eaveHalfX - tier.topHalfX);
const trimScale = (tier) => Math.min(1, run(tier) / FULL_SIZE_RUN);
const hasEnds = (tier) => !tier.sides.includes('left') && !tier.sides.includes('right');

/** Half-length of a side's edge (v: 0 top, 1 eave) and its distance out from the centre. */
function sideExtent(tier, side, v) {
  const halfX = lerp(tier.topHalfX, tier.eaveHalfX, v), halfZ = lerp(tier.topHalfZ, tier.eaveHalfZ, v);
  return SIDE[side].alongX ? { half: halfX, out: halfZ } : { half: halfZ, out: halfX };
}

const eaveHeight = (tier, u) => tier.eaveY + tier.lift * Math.abs(u) ** 3;

/** Point on a slope. u: -1..1 along the eave, v: 0 (top) .. 1 (eave). */
function slopePoint(tier, side, u, v) {
  const { half, out } = sideExtent(tier, side, v);
  const y = tier.topY + (tier.eaveY - tier.topY) * v - tier.sag * Math.sin(Math.PI * v) + tier.lift * Math.abs(u) ** 3 * v * v;
  const [ox, oz] = SIDE[side].out;
  return SIDE[side].alongX
    ? new THREE.Vector3(u * half, y, tier.cz + oz * out)
    : new THREE.Vector3(ox * out, y, tier.cz + u * half);
}

/** Height of the boarding (望板) under a slope: it lies directly beneath the tiles. */
function undersideY(tier, side, u, v) {
  return slopePoint(tier, side, u, v).y - BOARD_CLEARANCE;
}

function meshGeometry(positions, indices, uvs) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (uvs) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Grid indices, wound so the surface faces up (or down, for undersides). */
function gridIndices(positions, columns, rows, facesUp) {
  const at = (index) => new THREE.Vector3().fromArray(positions, index * 3);
  const row = columns + 1;
  const normal = new THREE.Vector3().crossVectors(at(row).sub(at(0)), at(1).sub(at(0)));
  const isFlipped = (normal.y > 0) !== facesUp;
  const indices = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
    if (isFlipped) indices.push(a, b, c, b, d, c); else indices.push(a, c, b, b, c, d);
  }
  return indices;
}

function slopeGeometry(tier, side) {
  const positions = [], uvs = [];
  const slopeLength = Math.hypot(run(tier), tier.topY - tier.eaveY);
  for (let j = 0; j <= SEGMENTS.down; j++) for (let i = 0; i <= SEGMENTS.across; i++) {
    const u = i / SEGMENTS.across * 2 - 1, v = j / SEGMENTS.down;
    const p = slopePoint(tier, side, u, v);
    positions.push(p.x, p.y, p.z);
    // Tile rolls run from top to eave: u in metres along the eave, v down the slope.
    uvs.push(u * sideExtent(tier, side, v).half / TILE_REPEAT_METRES, v * slopeLength / TILE_REPEAT_METRES);
  }
  return meshGeometry(positions, gridIndices(positions, SEGMENTS.across, SEGMENTS.down, true), uvs);
}

/** Boarded underside of one side: the slope again, just beneath the tiles, facing down. */
function soffitGeometry(tier, side) {
  const positions = [];
  for (let j = 0; j <= SEGMENTS.down; j++) for (let i = 0; i <= SEGMENTS.across; i++) {
    const u = i / SEGMENTS.across * 2 - 1, v = 1 - j / SEGMENTS.down;
    const p = slopePoint(tier, side, u, v);
    positions.push(p.x, undersideY(tier, side, u, v), p.z);
  }
  return meshGeometry(positions, gridIndices(positions, SEGMENTS.across, SEGMENTS.down, false));
}

/** End walls of a gabled tier: from each slope's end edge down to the eave line. Faces both ways. */
function endWallGeometry(tier, drop) {
  const positions = [], indices = [];
  const bottom = eaveHeight(tier, 1) - drop;
  for (const side of tier.sides) for (const edge of [-1, 1]) {
    const first = positions.length / 3;
    for (let j = 0; j <= SEGMENTS.down; j++) {
      const top = slopePoint(tier, side, edge, j / SEGMENTS.down);
      positions.push(top.x, top.y, top.z, top.x, bottom, top.z);
    }
    for (let j = 0; j < SEGMENTS.down; j++) {
      const a = first + j * 2, b = a + 1, c = a + 2, d = a + 3;
      indices.push(a, b, c, b, d, c, a, c, b, b, c, d);
    }
  }
  return meshGeometry(positions, indices);
}

function tube(points, radius, material) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, radius, 8), material);
}

const samples = (count, pick) => Array.from({ length: count + 1 }, (_, i) => pick(i / count));

/** A hip or gable-edge ridge down a slope's end edge, curling up past the eave where two eaves meet. */
function edgeRidge(tier, side, edge, scale, curls) {
  const points = samples(14, (t) => { const p = slopePoint(tier, side, edge, t); p.y += .12 * scale; return p; });
  if (curls) {
    const corner = points.at(-1), [, oz] = SIDE[side].out;
    const outward = new THREE.Vector3(edge, 0, oz).normalize();
    points.push(corner.clone().addScaledVector(outward, HIP_TIP.out * scale * .5).setY(corner.y + HIP_TIP.up * scale * .3));
    points.push(corner.clone().addScaledVector(outward, HIP_TIP.out * scale).setY(corner.y + HIP_TIP.up * scale));
  }
  return points;
}

/**
 * Height of the underside of a tier's roof beneath one side.
 * @param {RoofTier} tier
 * @param {string} side
 * @param {number} along position along the eave from the side's middle
 * @param {number} out distance out from the roof's centre
 */
export function soffitHeight(tier, side, along, out) {
  const roof = normalise(tier);
  const top = sideExtent(roof, side, 0), eave = sideExtent(roof, side, 1);
  const v = Math.max(0, Math.min(1, (out - top.out) / (eave.out - top.out)));
  const u = Math.max(-1, Math.min(1, along / lerp(top.half, eave.half, v)));
  return undersideY(roof, side, u, v);
}

/** A side's half-length at a distance out from the centre, and where its eave lies. */
export function sideSpan(tier, side, out) {
  const roof = normalise(tier);
  const top = sideExtent(roof, side, 0), eave = sideExtent(roof, side, 1);
  const v = Math.max(0, Math.min(1, (out - top.out) / (eave.out - top.out)));
  return { half: lerp(top.half, eave.half, v), eaveOut: eave.out, eaveHalf: eave.half, topOut: top.out, topHalf: top.half };
}

/**
 * Build one roof tier: tiled slopes, eave trim, hip ridges and boarded underside.
 * @param {THREE.Object3D} parent
 * @param {RoofTier|object} tier
 */
export function addRoofTier(parent, tier) {
  const roof = normalise(tier);
  const tile = roofTileMaterial();
  const trim = agedTempleMaterial('gold', 'column');
  const ridge = agedTempleMaterial('tile', 'column');
  const fascia = agedTempleMaterial('timber', 'column');
  const scale = trimScale(roof), drop = SOFFIT_DROP * scale;
  if (hasEnds(roof)) parent.add(new THREE.Mesh(endWallGeometry(roof, drop), agedTempleMaterial(roof.gable)));
  for (const side of roof.sides) {
    parent.add(new THREE.Mesh(slopeGeometry(roof, side), tile));
    if (roof.hasSoffit) parent.add(new THREE.Mesh(soffitGeometry(roof, side), agedTempleMaterial('vermilion'))); // 望板
    // Eave edge: a gilt lip over a dark timber fascia set just behind and below it.
    const [ox, oz] = SIDE[side].out;
    const eave = samples(40, (t) => slopePoint(roof, side, t * 2 - 1, 1));
    if (roof.hasEaveTrim) parent.add(tube(eave, .13 * scale, trim));
    if (roof.hasEaveTrim) parent.add(tube(eave.map((p) => p.clone().add(new THREE.Vector3(-ox * .25 * scale, -.3 * scale, -oz * .25 * scale))), .2 * scale, fascia));
    // Ridges down the end edges. Where a side slope continues round the corner, the
    // front and rear slopes own the shared hip, and it curls up past the eave.
    if (!SIDE[side].alongX) continue;
    for (const edge of [-1, 1]) parent.add(tube(edgeRidge(roof, side, edge, scale, !hasEnds(roof)), .26 * scale, ridge));
  }
}

/**
 * Main ridge with upswept swallowtail ends and a gilt finial at the centre.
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
