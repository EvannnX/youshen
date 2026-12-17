// Run: node --import ./src/chat/node-three.mjs --test src/chat/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ease, jawWeight, resolveRig } from './jaw.js';
import { refineAround } from './refine.js';

// 赵世子's measurements, in his file's space (he faces +X).
const zhao = resolveRig({ mouth: [0.09, 0.2695, -0.012], forward: [1, 0, 0], halfWidth: 0.0128, droop: 0.0033 });
const at = (forward, up, across) => [0.09 + forward, 0.2695 + up, -0.012 + across];

test('ease runs both ways', () => {
  assert.equal(ease(0, 1, 0.5), 0.5);
  assert.equal(ease(1, 0, 0.25), ease(0, 1, 0.75));
  assert.equal(ease(0, 1, -2), 0);
  assert.equal(ease(0, 1, 3), 1);
});

test('the lower lip follows the jaw and the upper lip stays', () => {
  const below = jawWeight(at(0, -0.0003, 0), zhao);
  const above = jawWeight(at(0, 0.0003, 0), zhao);
  assert.ok(below.weight > 0.75 && below.weight < 0.9, `lower lip ${below.weight}`);
  assert.ok(above.weight < 0.05, `upper lip ${above.weight}`);
  assert.equal(below.isLower, true);
  assert.equal(above.isLower, false);
});

test('the lips part only in the middle, closing toward the corners', () => {
  const corner = 0.0128;
  const below = jawWeight(at(0, -0.0003, corner * 0.95), zhao).weight;
  const above = jawWeight(at(0, 0.0003, corner * 0.95), zhao).weight;
  assert.ok(Math.abs(below - above) < 0.1, `a corner tears by ${below - above}`);
});

test('the chin moves, the collar, the back of the head and the cheeks beyond the jaw do not', () => {
  assert.ok(jawWeight(at(-0.003, -0.012, 0), zhao).weight > 0.9, 'chin');
  assert.equal(jawWeight(at(-0.005, -0.03, 0), zhao).weight, 0, 'collar');
  assert.equal(jawWeight(at(-0.06, -0.01, 0), zhao).weight, 0, 'back of the head');
  assert.equal(jawWeight(at(-0.01, -0.01, 0.045), zhao).weight, 0, 'beyond the jaw');
});

test('the hinge sits behind and above the parting', () => {
  assert.ok(zhao.pivotVec.x < 0.09 - 0.03);
  assert.ok(zhao.pivotVec.y > 0.2695);
  // turning about the axis by a positive angle lowers a point in front of the hinge
  const front = new THREE.Vector3(0.09, 0.2695, -0.012).sub(zhao.pivotVec);
  const turned = front.clone().applyAxisAngle(zhao.axisVec, 0.1);
  assert.ok(turned.y < front.y);
});

function grid(n, size) {
  const geometry = new THREE.PlaneGeometry(size, size, n, n);
  return geometry; // indexed, with position, normal and uv
}

function edgeUse(geometry) {
  const index = geometry.index.array;
  const use = new Map();
  for (let i = 0; i < index.length; i += 3) {
    for (const [a, b] of [[index[i], index[i + 1]], [index[i + 1], index[i + 2]], [index[i + 2], index[i]]]) {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      use.set(key, (use.get(key) ?? 0) + 1);
    }
  }
  return use;
}

test('refining makes the triangles near the mouth small and leaves no crack', () => {
  const coarse = grid(10, 1);
  const fine = refineAround(coarse, new THREE.Vector3(0, 0, 0), 0.15, 0.03);
  assert.ok(fine.index.count > coarse.index.count);
  const p = fine.attributes.position.array;
  const index = fine.index.array;
  for (let i = 0; i < index.length; i += 3) {
    const corners = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(p, index[i + k] * 3));
    if (corners.every((c) => c.length() < 0.1)) {
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) assert.ok(corners[a].distanceTo(corners[b]) <= 0.03 + 1e-9);
    }
  }
  // Every edge inside the square is shared by two triangles: none ends at a point on another's side.
  for (const [key, count] of edgeUse(fine)) {
    const [a, b] = key.split('_').map(Number);
    const mid = new THREE.Vector3().fromArray(p, a * 3).add(new THREE.Vector3().fromArray(p, b * 3)).multiplyScalar(0.5);
    const onBorder = Math.abs(Math.abs(mid.x) - 0.5) < 1e-6 || Math.abs(Math.abs(mid.y) - 0.5) < 1e-6;
    if (!onBorder) assert.equal(count, 2, `edge ${key} used ${count} times`);
  }
  // attributes come along, normals still unit length
  const n = fine.attributes.normal;
  for (let i = 0; i < n.count; i++) assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-6);
  assert.equal(fine.attributes.uv.count, fine.attributes.position.count);
});

test('refining far from the mouth changes nothing there', () => {
  const coarse = grid(10, 1);
  const fine = refineAround(coarse, new THREE.Vector3(0, 0, 0), 0.15, 0.03);
  const far = coarse.index.array.slice(0, 6); // a corner of the square, far from the centre
  assert.deepEqual(Array.from(fine.index.array.slice(0, 6)), Array.from(far));
});
