import * as THREE from 'three';
import { agedTempleMaterial } from './temple-materials.js?v=20261115-soffit';
import { addRidge, addRoofTier } from './temple-roof.js?v=20261115-soffit';

// The night around the temple, kept in the site's black-and-cinnabar key:
// a walled precinct with bell and drum towers, stone lanterns lining the way
// to the stair, banyans, the lights of the city beyond the wall, and the dark
// line of the hills under a faintly glowing sky. Nothing here adds a light
// source; lit things are self-coloured so the hall's lighting cost is unchanged.

const SKY = { radius: 820, horizon: '#200907', zenith: '#080000', stars: 520 };
const HILLS = [
  { radius: 560, base: 46, relief: 70, color: '#0c0403', seed: 3 },
  { radius: 690, base: 80, relief: 95, color: '#120605', seed: 11 },
];
const CITY = { count: 2200, inner: 150, outer: 520, colors: ['#ffb060', '#ff8a45', '#ffd9a0', '#ff6a3a'] };
const WALL = { halfWidth: 66, back: -30, front: 72, height: 4.6, gateHalf: 16 }; // open at the back, behind the hall
const TOWER = { x: 46, z: 46, base: 9, storey: 5.4 };
const PATH_LANTERNS = { x: 10.5, from: 34, to: 66, step: 6.4 };
const LANTERN_GLOW = '#ff6f2a';
const WINDOW_GLOW = '#ff8a3c';
// Banyans: [x, z, size]. Along the wall, beside the hall, and outside the precinct.
// None may stand within the hall's own footprint (|x| < 18 behind the doors).
const TREES = [
  [-57, 20, 1], [-58, 36, 1.2], [-56, 58, .9], [57, 24, 1.1], [58, 60, 1],
  [-44, 2, 1.5], [-52, -14, 1.3], [-30, -20, 1.2], [38, -24, 1.2], [60, 8, 1.2], [-74, -8, 1.3], [76, -18, 1.2],
  [-84, 30, 1.5], [-88, 62, 1.3], [86, 40, 1.4], [84, 76, 1.2], [-36, 92, 1.2], [34, 96, 1.3], [-70, 96, 1.4], [72, 100, 1.2],
];

const cube = new THREE.BoxGeometry(1, 1, 1);

function instanced(geometry, material, items, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  const object = new THREE.Object3D();
  items.forEach((item, i) => { place(object, item, i); object.updateMatrix(); mesh.setMatrixAt(i, object.matrix); });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function seeded(seed) {
  let state = seed;
  return () => { state = (Math.imul(state, 1664525) + 1013904223) | 0; return (state >>> 0) / 4294967296; };
}

function buildSky(scene) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(SKY.radius, 32, 16), new THREE.ShaderMaterial({
    uniforms: { horizon: { value: new THREE.Color(SKY.horizon) }, zenith: { value: new THREE.Color(SKY.zenith) } },
    vertexShader: 'varying float vHeight; void main() { vHeight = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 horizon; uniform vec3 zenith; varying float vHeight;
      void main() {
        gl_FragColor = vec4(mix(horizon, zenith, smoothstep(-0.02, 0.32, vHeight)), 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  dome.renderOrder = -2;
  const random = seeded(77);
  const positions = [];
  for (let i = 0; i < SKY.stars; i++) {
    const azimuth = random() * Math.PI * 2, height = .08 + random() * .9;
    const flat = Math.sqrt(1 - height * height) * (SKY.radius - 20);
    positions.push(Math.cos(azimuth) * flat, height * (SKY.radius - 20), Math.sin(azimuth) * flat);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#ffe9d2', size: 1.3, sizeAttenuation: false, transparent: true, opacity: .5, depthWrite: false, fog: false }));
  stars.renderOrder = -1;
  scene.add(dome, stars);
}

/** A ring of hills: a strip whose top edge follows a few summed waves. */
function buildHills(scene, groundY) {
  const SEGMENTS = 220;
  for (const { radius, base, relief, color, seed } of HILLS) {
    const random = seeded(seed);
    const waves = Array.from({ length: 5 }, (_, i) => ({ frequency: 2 + i * 3 + Math.floor(random() * 2), phase: random() * 6.28, weight: 1 / (i + 1.5) }));
    const total = waves.reduce((sum, wave) => sum + wave.weight, 0);
    const positions = [], indices = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const angle = i / SEGMENTS * Math.PI * 2;
      const wave = waves.reduce((sum, w) => sum + Math.sin(angle * w.frequency + w.phase) * w.weight, 0) / total;
      const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
      positions.push(x, groundY - 5, z, x, groundY + base + relief * (.5 + .5 * wave), z);
      if (i < SEGMENTS) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false })));
  }
}

/** The city at night beyond the precinct wall: warm points, denser in clusters. */
function buildCityLights(scene, groundY) {
  const random = seeded(2024);
  const clusters = Array.from({ length: 26 }, () => ({ angle: random() * Math.PI * 2, distance: CITY.inner + random() * (CITY.outer - CITY.inner), spread: 14 + random() * 46 }));
  const positions = [], colors = [];
  const tint = new THREE.Color();
  for (let i = 0; i < CITY.count; i++) {
    const cluster = clusters[Math.floor(random() * clusters.length)];
    const angle = cluster.angle + (random() - .5) * cluster.spread / cluster.distance * 2;
    const distance = cluster.distance + (random() - .5) * cluster.spread * 2;
    if (distance < CITY.inner) continue;
    positions.push(Math.cos(angle) * distance, groundY + 1 + random() ** 3 * 26, Math.sin(angle) * distance);
    tint.set(CITY.colors[Math.floor(random() * CITY.colors.length)]).multiplyScalar(.45 + random() * .55);
    colors.push(tint.r, tint.g, tint.b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Points(geometry, new THREE.PointsMaterial({ size: 2.1, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: .9, depthWrite: false, fog: false })));
}

function buildWall(scene, box, groundY, surfaces) {
  const cap = agedTempleMaterial('tile');
  const lacquer = agedTempleMaterial('vermilion');
  const run = (x, z, width, depth) => {
    box(scene, x, groundY + WALL.height / 2, z, width, WALL.height, depth, lacquer);
    box(scene, x, groundY + .5, z, width + .3, 1, depth + .3, surfaces.stone);
    box(scene, x, groundY + WALL.height + .22, z, width + 1.2, .44, depth + 1.2, cap);
  };
  const length = WALL.front - WALL.back;
  for (const side of [-1, 1]) {
    run(side * WALL.halfWidth, WALL.back + length / 2, .8, length);
    const frontWidth = WALL.halfWidth - WALL.gateHalf;
    run(side * (WALL.gateHalf + frontWidth / 2), WALL.front, frontWidth, .8);
  }
}

/** Bell tower and drum tower: stone base, a lit timber storey, a small hipped roof. */
function buildTower(scene, box, groundY, side, surfaces) {
  const x = side * TOWER.x, top = groundY + TOWER.base;
  box(scene, x, groundY + TOWER.base / 2, TOWER.z, 8.5, TOWER.base, 8.5, surfaces.stone);
  box(scene, x, top + TOWER.storey / 2, TOWER.z, 6.6, TOWER.storey, 6.6, agedTempleMaterial('vermilion'));
  const glow = new THREE.MeshBasicMaterial({ color: WINDOW_GLOW });
  for (const offset of [-1.6, 1.6]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.6), glow);
    pane.position.set(x + offset, top + TOWER.storey / 2, TOWER.z + 3.32);
    scene.add(pane);
  }
  const group = new THREE.Group(); group.position.x = x; scene.add(group);
  const eaveY = top + TOWER.storey;
  addRoofTier(group, { z: TOWER.z, topY: eaveY + 3.4, topHalf: 2.6, depth: 5.6, eaveY, eaveHalf: 6.2, lift: 1.5, sag: .5, hasRear: true });
  addRidge(group, { y: eaveY + 3.35, z: TOWER.z, half: 2.2, rise: 1.3 });
}

function buildPathLanterns(scene, groundY, surfaces) {
  const spots = [];
  for (let z = PATH_LANTERNS.from; z <= PATH_LANTERNS.to; z += PATH_LANTERNS.step) for (const side of [-1, 1]) spots.push([side * PATH_LANTERNS.x, z]);
  const part = (y, width, height) => (object, [x, z]) => { object.position.set(x, groundY + y, z); object.scale.set(width, height, width); };
  scene.add(instanced(cube, surfaces.stone, spots, part(.75, .34, 1.5)));
  scene.add(instanced(cube, surfaces.stone, spots, part(2.0, .7, .14)));
  scene.add(instanced(cube, new THREE.MeshBasicMaterial({ color: LANTERN_GLOW }), spots, part(1.72, .34, .4)));
}

function buildTrees(scene, groundY) {
  const random = seeded(408);
  const leaves = [], trunks = [];
  for (const [x, z, size] of TREES) {
    trunks.push({ x, z, height: 5.5 * size, radius: .7 * size });
    for (let i = 0; i < 5; i++) {
      leaves.push({ x: x + (random() - .5) * 9 * size, y: groundY + (6.5 + random() * 5) * size, z: z + (random() - .5) * 9 * size,
        width: (4.5 + random() * 3.5) * size, height: (3 + random() * 2) * size, turn: random() * 6.28 });
    }
  }
  const foliage = new THREE.MeshStandardMaterial({ color: '#0d1710', roughness: 1, flatShading: true });
  const bark = new THREE.MeshStandardMaterial({ color: '#1a120d', roughness: 1 });
  scene.add(instanced(new THREE.IcosahedronGeometry(1, 1), foliage, leaves, (object, leaf) => {
    object.position.set(leaf.x, leaf.y, leaf.z); object.scale.set(leaf.width, leaf.height, leaf.width); object.rotation.y = leaf.turn;
  }));
  scene.add(instanced(new THREE.CylinderGeometry(.7, 1, 1, 7), bark, trunks, (object, trunk) => {
    object.position.set(trunk.x, groundY + trunk.height / 2, trunk.z); object.scale.set(trunk.radius, trunk.height, trunk.radius);
  }));
}

/**
 * @param {object} context
 * @param {THREE.Scene} context.scene
 * @param {Function} context.box box(parent, x, y, z, w, h, d, material)
 * @param {number} context.groundY height of the plaza
 * @param {object} context.surfaces shared hall materials
 */
export function buildSurroundings({ scene, box, groundY, surfaces }) {
  buildSky(scene);
  buildHills(scene, groundY);
  buildCityLights(scene, groundY);
  buildWall(scene, box, groundY, surfaces);
  for (const side of [-1, 1]) buildTower(scene, box, groundY, side, surfaces);
  buildPathLanterns(scene, groundY, surfaces);
  buildTrees(scene, groundY);
}
