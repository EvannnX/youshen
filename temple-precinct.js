import * as THREE from 'three';
import { agedTempleMaterial, roofTileMaterial } from './temple-materials.js?v=20261116-poster';
import { addRidge, addRoofTier } from './temple-roof.js?v=20261116-poster';
import { buildSurroundings } from './temple-surroundings.js?v=20261116-poster';

// What surrounds the hall: the plaza below the terrace, a memorial gateway
// the camera passes under on arrival, and a tall pagoda beside the hall.

export const PLAZA_Y = -3.72;
const PLAZA = { half: 240, near: 6, far: 260 }; // edges lie beyond the night haze
const GATEWAY = {
  z: 72, columns: [{ x: 5.4, height: 12 }, { x: 14.5, height: 9 }], radius: .5,
  roofs: [{ x: 0, half: 7.2, eaveY: 12.4 }, { x: -10, half: 5.6, eaveY: 9.4 }, { x: 10, half: 5.6, eaveY: 9.4 }],
};
const PAGODA = { x: 47, z: -6, tiers: 11, tierHeight: 4.3, baseRadius: 5.6, topRadius: 3.1, sides: 8 };
const WINDOW_GLOW = '#ff8a3c';

function buildPlaza(box, scene, surfaces) {
  const depth = PLAZA.far - PLAZA.near;
  box(scene, 0, PLAZA_Y - .15, PLAZA.near + depth / 2, PLAZA.half * 2, .3, depth, surfaces.floor);
}

function buildGateway(scene, box, cylinder, surfaces) {
  const vermilion = agedTempleMaterial('vermilion', 'column');
  const timber = agedTempleMaterial('timber');
  const jade = agedTempleMaterial('jade');
  const gold = agedTempleMaterial('gold');
  for (const side of [-1, 1]) for (const { x, height } of GATEWAY.columns) {
    cylinder(scene, side * x, PLAZA_Y + height / 2, GATEWAY.z, GATEWAY.radius, height, vermilion);
    cylinder(scene, side * x, PLAZA_Y + .5, GATEWAY.z, GATEWAY.radius * 1.9, 1, surfaces.stoneRound);
  }
  for (const { x, half, eaveY } of GATEWAY.roofs) {
    const y = PLAZA_Y + eaveY;
    box(scene, x, y - 1.5, GATEWAY.z, half * 2 - 2, .7, .6, jade);
    for (const dy of [-.3, .3]) box(scene, x, y - 1.5 + dy, GATEWAY.z + .31, half * 2 - 2, .05, .02, gold);
    box(scene, x, y - .6, GATEWAY.z, half * 2 - 1.2, .5, .7, timber);
    const group = new THREE.Group(); group.position.x = x; scene.add(group);
    addRoofTier(group, { z: GATEWAY.z, topY: y + 2.1, topHalf: half - .8, depth: 2.6, eaveY: y, eaveHalf: half, lift: 1.3, sag: .35, hasRear: true });
    addRidge(group, { y: y + 2.05, z: GATEWAY.z, half: half - 1.4, rise: 1.2 });
  }
}

function buildPagoda(scene, surfaces) {
  const tower = new THREE.Group(); tower.position.set(PAGODA.x, PLAZA_Y, PAGODA.z); scene.add(tower);
  const tile = roofTileMaterial();
  const glow = new THREE.MeshBasicMaterial({ color: WINDOW_GLOW });
  const windowGeometry = new THREE.PlaneGeometry(.7, 1.5);
  const windows = [];
  for (let tier = 0; tier < PAGODA.tiers; tier++) {
    const t = tier / (PAGODA.tiers - 1);
    const radius = PAGODA.baseRadius + (PAGODA.topRadius - PAGODA.baseRadius) * t;
    const base = tier * PAGODA.tierHeight, bodyHeight = PAGODA.tierHeight * .72;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(radius * .97, radius, bodyHeight, PAGODA.sides), surfaces.wall);
    body.position.y = base + bodyHeight / 2;
    const eave = new THREE.Mesh(new THREE.CylinderGeometry(radius * .98, radius * 1.55, PAGODA.tierHeight * .28, PAGODA.sides, 1, true), tile);
    eave.position.y = base + bodyHeight + PAGODA.tierHeight * .14;
    tower.add(body, eave);
    // A lit opening on every other face.
    for (let face = 0; face < PAGODA.sides; face += 2) {
      const angle = (face + .5) * Math.PI * 2 / PAGODA.sides;
      const reach = radius * Math.cos(Math.PI / PAGODA.sides) + .03;
      windows.push({ x: Math.sin(angle) * reach, y: base + bodyHeight * .5, z: Math.cos(angle) * reach, angle });
    }
  }
  const lit = new THREE.InstancedMesh(windowGeometry, glow, windows.length);
  const object = new THREE.Object3D();
  windows.forEach(({ x, y, z, angle }, i) => {
    object.position.set(x, y, z); object.rotation.y = angle; object.updateMatrix();
    lit.setMatrixAt(i, object.matrix);
  });
  tower.add(lit);
  const top = PAGODA.tiers * PAGODA.tierHeight;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(.5, 7, 12), agedTempleMaterial('gold', 'column'));
  spire.position.y = top + 3.5;
  tower.add(spire);
}

/**
 * @param {object} context
 * @param {THREE.Scene} context.scene
 * @param {Function} context.box
 * @param {Function} context.cylinder
 * @param {object} context.surfaces shared hall materials
 */
export function buildPrecinct({ scene, box, cylinder, surfaces }) {
  buildPlaza(box, scene, surfaces);
  buildGateway(scene, box, cylinder, surfaces);
  buildPagoda(scene, surfaces);
  buildSurroundings({ scene, box, groundY: PLAZA_Y, surfaces });
}
