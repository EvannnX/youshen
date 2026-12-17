// Finer triangles around the mouth, for figures whose meshes are coarse there (the Tripo exports,
// about a centimetre to an edge at full size). The shader jaw parts the lips along the triangles
// that straddle the parting, so the opening is only as clean as they are small.
//
// Near the mouth, edges longer than the limit are split at their middles. A triangle with one split
// edge becomes two and one with three becomes four; one with two is given the third, so refined and
// unrefined triangles always meet edge to edge and no crack can open when the jaw moves them apart.
// Every attribute is carried to the new points: averaged (normals made unit length again), except
// skin joints, which cannot be averaged: a new point takes the joints and weights of whichever end
// holds its main joint more firmly, or the average when both ends share the same joints.
import * as THREE from 'three';

const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
// Triangles within this many radii are looked at; a split edge never reaches past them unless an
// edge near the mouth is longer than two radii, far coarser than any figure here.
const ZONE = 3;

function readAttributes(geometry) {
  return Object.entries(geometry.attributes).map(([name, attribute]) => ({
    name,
    itemSize: attribute.itemSize,
    normalized: attribute.normalized,
    Type: attribute.array.constructor,
    values: Array.from(attribute.array),
  }));
}

function sameJoints(values, a, b, size) {
  for (let k = 0; k < size; k++) if (values[a * size + k] !== values[b * size + k]) return false;
  return true;
}

function firmer(weights, a, b, size) {
  const peak = (i) => Math.max(...weights.slice(i * size, i * size + size));
  return peak(a) >= peak(b) ? a : b;
}

/** Append the middle of edge a-b to every attribute; returns its index. */
function addMidpoint(attributes, a, b) {
  const index = attributes[0].values.length / attributes[0].itemSize;
  const joints = attributes.find((at) => at.name === 'skinIndex');
  const weights = attributes.find((at) => at.name === 'skinWeight');
  const shared = joints ? sameJoints(joints.values, a, b, joints.itemSize) : true;
  const source = joints && !shared ? firmer(weights.values, a, b, weights.itemSize) : null;
  for (const at of attributes) {
    const size = at.itemSize;
    const fromOne = source !== null && (at.name === 'skinIndex' || at.name === 'skinWeight');
    const mid = [];
    for (let k = 0; k < size; k++) {
      const va = at.values[a * size + k];
      const vb = at.values[b * size + k];
      mid.push(fromOne ? at.values[source * size + k] : at.name === 'skinIndex' ? va : (va + vb) / 2);
    }
    if (at.name === 'normal') {
      const length = Math.hypot(mid[0], mid[1], mid[2]) || 1;
      for (let k = 0; k < 3; k++) mid[k] /= length;
    }
    at.values.push(...mid);
  }
  return index;
}

const distance = (position, i, x, y, z) => Math.hypot(position[i * 3] - x, position[i * 3 + 1] - y, position[i * 3 + 2] - z);
const edgeLength = (position, i, j) => distance(position, i, position[j * 3], position[j * 3 + 1], position[j * 3 + 2]);

/** Edges to split this pass: long ones near the mouth, closed so that no triangle has exactly two. */
function edgesToSplit(triangles, position, centre, radius, limit) {
  const marked = new Set();
  for (const [a, b, c] of triangles) {
    if (![a, b, c].some((i) => distance(position, i, centre.x, centre.y, centre.z) < radius)) continue;
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      if (edgeLength(position, i, j) > limit) marked.add(edgeKey(i, j));
    }
  }
  for (let changed = marked.size > 0; changed;) {
    changed = false;
    for (const [a, b, c] of triangles) {
      const keys = [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)];
      if (keys.filter((k) => marked.has(k)).length === 2) {
        keys.forEach((k) => marked.add(k));
        changed = true;
      }
    }
  }
  return marked;
}

function splitTriangles(triangles, marked, attributes) {
  const middles = new Map();
  const middle = (a, b) => {
    const key = edgeKey(a, b);
    if (!middles.has(key)) middles.set(key, addMidpoint(attributes, a, b));
    return middles.get(key);
  };
  return triangles.flatMap(([a, b, c]) => {
    const [ab, bc, ca] = [marked.has(edgeKey(a, b)), marked.has(edgeKey(b, c)), marked.has(edgeKey(c, a))];
    const count = ab + bc + ca;
    if (count === 0) return [[a, b, c]];
    if (count === 3) {
      const [mab, mbc, mca] = [middle(a, b), middle(b, c), middle(c, a)];
      return [[a, mab, mca], [mab, b, mbc], [mca, mbc, c], [mab, mbc, mca]];
    }
    if (ab) { const m = middle(a, b); return [[a, m, c], [m, b, c]]; }
    if (bc) { const m = middle(b, c); return [[a, b, m], [a, m, c]]; }
    const m = middle(c, a);
    return [[a, b, m], [m, b, c]];
  });
}

/**
 * A new geometry, finer near centre: no edge within radius of it longer than limit (after at most
 * `passes` halvings). Positions are in the geometry's own space. Returns the geometry unchanged if
 * it has groups (one material per mesh is all this needs) or no index.
 */
export function refineAround(geometry, centre, radius, limit, passes = 4) {
  if (!geometry.index || geometry.groups.length > 1) return geometry;
  const attributes = readAttributes(geometry);
  const position = attributes.find((at) => at.name === 'position');
  const index = geometry.index.array;
  // Only triangles near the mouth can change; the rest are kept as they are, in order.
  const zone = ZONE * radius;
  const near = [];
  const far = [];
  for (let i = 0; i < index.length; i += 3) {
    const triangle = [index[i], index[i + 1], index[i + 2]];
    const isNear = triangle.some((v) => distance(position.values, v, centre.x, centre.y, centre.z) < zone);
    (isNear ? near : far).push(triangle);
  }
  let triangles = near;
  for (let pass = 0; pass < passes; pass++) {
    const marked = edgesToSplit(triangles, position.values, centre, radius, limit);
    if (!marked.size) break;
    triangles = splitTriangles(triangles, marked, attributes);
  }
  triangles = [...far, ...triangles];
  const refined = new THREE.BufferGeometry();
  for (const at of attributes) {
    refined.setAttribute(at.name, new THREE.BufferAttribute(new at.Type(at.values), at.itemSize, at.normalized));
  }
  refined.setIndex(new THREE.BufferAttribute(new Uint32Array(triangles.flat()), 1));
  refined.computeBoundingBox();
  refined.computeBoundingSphere();
  return refined;
}
