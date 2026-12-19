import * as THREE from 'three';
import { agedTempleMaterial, roofTileMaterial } from './temple-materials.js?v=20261219-warm';
import { addBracketRow, addRafters } from './temple-brackets.js?v=20261219-warm';
import { addRidge, addRoofTier, sideSpan, soffitHeight } from './temple-roof.js?v=20261219-warm';
import { buildGrounds } from './temple-grounds.js?v=20261219-warm';
import { buildSurroundings, TOWER } from './temple-surroundings.js?v=20261219-warm';

// What surrounds the hall: the garden below the terrace, a memorial gateway
// the camera passes under on arrival, and a tall pagoda beside the hall.

export const PLAZA_Y = -3.72;
// 牌楼, three bays: a tall middle roof on the inner columns, and a lower roof over each
// side bay that runs from an inner column out past its outer column. Every roof stands
// on a beam and a row of brackets, on both faces.
const GATEWAY = {
  z: 72, radius: .5,
  columns: [{ x: 5.4, height: 12 }, { x: 14.5, height: 9 }],
  roofs: [
    { centre: 0, half: 7.4, beamTop: 11.9, brackets: [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4] },
    { centre: 10.55, half: 5.15, beamTop: 8.9, brackets: [-3.35, -1.55, .25, 2.05, 3.95] },
    { centre: -10.55, half: 5.15, beamTop: 8.9, brackets: [3.35, 1.55, -.25, -2.05, -3.95] },
  ],
  // Above its beam: bracket scale, then eave and ridge heights and the roof's run each way.
  roof: { bracketScale: .5, eave: .25, ridge: 1.9, depth: 2.6, taper: .7, lift: 1.1, sag: .3 },
};
const PAGODA = { x: 47, z: -6, tiers: 11, tierHeight: 4.3, baseRadius: 5.6, topRadius: 3.1, sides: 8 };
const GATE_FACES = [{ name: 'front', turn: 0, mirror: 1 }, { name: 'rear', turn: Math.PI, mirror: -1 }];
const WINDOW_GLOW = '#ff8a3c';
// The garden's paths, laid out around what stands in it. The axial way is as wide as the
// gateway's middle opening allows; lanterns stand in line with its inner columns.
const PATH = { half: 4.2, crossWidth: 4, lanternX: GATEWAY.columns[0].x };
const GATE_THRESHOLD = { half: 17, depth: 8 };
const PAD = { tower: 13, pagoda: 21 };

function buildGateway(scene, box, cylinder, surfaces) {
  const vermilion = agedTempleMaterial('vermilion', 'column');
  const timber = agedTempleMaterial('timber');
  const jade = agedTempleMaterial('jade');
  const gold = agedTempleMaterial('gold');
  for (const side of [-1, 1]) for (const { x, height } of GATEWAY.columns) {
    cylinder(scene, side * x, PLAZA_Y + height / 2, GATEWAY.z, GATEWAY.radius, height, vermilion);
    cylinder(scene, side * x, PLAZA_Y + .5, GATEWAY.z, GATEWAY.radius * 1.9, 1, surfaces.stoneRound);
  }
  const { bracketScale, eave, ridge, depth, taper, lift, sag } = GATEWAY.roof;
  for (const { centre, half, beamTop, brackets } of GATEWAY.roofs) {
    const base = PLAZA_Y + beamTop, width = half * 2 - .6;
    // Beam (额枋) with a painted board hung beneath it.
    box(scene, centre, base - .3, GATEWAY.z, width, .6, .7, timber);
    box(scene, centre, base - 1.25, GATEWAY.z, width - 1, .7, .5, jade);
    for (const dy of [-.3, .3]) for (const face of [-1, 1]) box(scene, centre, base - 1.25 + dy, GATEWAY.z + face * .26, width - 1, .05, .02, gold);
    const group = new THREE.Group(); group.position.x = centre; scene.add(group);
    const tier = { z: GATEWAY.z, topY: base + ridge, topHalf: half - taper, depth, eaveY: base + eave, eaveHalf: half, lift, sag, hasRear: true };
    addRoofTier(group, tier);
    addRidge(group, { y: base + ridge - .05, z: GATEWAY.z, half: half - taper - .5, rise: 1.2 });
    // The gateway has two faces: brackets and rafters on both.
    for (const { name, turn, mirror } of GATE_FACES) {
      addBracketRow(group, { along: brackets.map((x) => x * mirror), y: base, origin: { x: 0, z: GATEWAY.z }, turn, scale: bracketScale });
      addRafters(group, { centre: { x: 0, z: GATEWAY.z }, turn, span: sideSpan(tier, name, 0), scale: bracketScale,
        underside: (position, out) => soffitHeight(tier, name, position, out) });
    }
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
 * @param {{ half: number, front: number, back: number }} context.terrace the hall's terrace
 */
export function buildPrecinct({ scene, box, cylinder, surfaces, terrace }) {
  buildGrounds({ scene, box, groundY: PLAZA_Y, surfaces, site: {
    path: PATH, terrace: { ...terrace, apron: 8.5, surround: 4 },
    gate: { z: GATEWAY.z, ...GATE_THRESHOLD }, towers: { x: TOWER.x, z: TOWER.z, pad: PAD.tower },
    pagoda: { x: PAGODA.x, z: PAGODA.z, pad: PAD.pagoda },
  } });
  buildGateway(scene, box, cylinder, surfaces);
  buildPagoda(scene, surfaces);
  buildSurroundings({ scene, box, groundY: PLAZA_Y, surfaces });
}
