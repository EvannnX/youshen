import * as THREE from 'three';
import { hall } from './temple-layout.js?v=20261116-poster';
import { agedTempleMaterial } from './temple-materials.js?v=20261116-poster';
import { addRidge, addRoofTier } from './temple-roof.js?v=20261116-poster';
import { buildPrecinct, PLAZA_Y } from './temple-precinct.js?v=20261116-poster';

// The great hall seen from its plaza at night, in the manner of a large
// Fuzhou monastery hall: a stone terrace and wide stair, a ten-column porch of
// cinnabar pillars, and a double-eaved roof with lifted corners. Only the
// front is real — the visitor's hall sits behind the central doors.

const FRONT_Z = 12.2; // outer face of the hall's front wall
const TERRACE = { half: 33, front: 24.5 };
// The hall's own ceilings, beams and side walls run on past its front wall to
// this depth. A screen wall and two piers enclose them so nothing shows under the eave.
const HALL_OVERRUN_Z = 13.5;
const SCREEN = { front: 13.8, bottom: 8, top: 14.2, pierWidth: 1.8 };
const STAIR = { half: 8.5, steps: 12, rise: -PLAZA_Y / 12, run: .62 };
const PORCH = { z: 18, radius: .44, beamY: 10.6, columnsX: [4.7, 10.3, 15.9, 21.5, 27.1] };
const WING_HALF = 29; // the front wall continues past the visitor's hall
const LOWER_ROOF = { z: 13.2, topY: 14.9, topHalf: 29.5, depth: 8.6, eaveY: 10.9, eaveHalf: 32, lift: 2.6, sag: .8 };
const UPPER_STOREY = { z: 13, bottom: 14.4, top: 19, half: 22, columnsX: [2.8, 8.3, 13.8, 19.3] };
const UPPER_ROOF = { z: 9.5, topY: 27.2, topHalf: 14.5, depth: 9.2, eaveY: 19.3, eaveHalf: 27, lift: 3, sag: 1.4, hasRear: true };
const SOFFIT_OVERLAP = .4;
const LANTERNS = { xs: [7.5, 18.7], y: 5.2, scale: 2.4, height: 1.3 };
const WINDOWS = { xs: [9.6, 21.2], y: 2.0, scaleX: 1.5, scaleY: 1.15 };
const BALUSTRADE = { spacing: 2.2, height: 1.15 };
// Exterior lights are faded out as the visitor enters, because nothing in
// this scene casts shadows and they would otherwise leak into the hall.
const MOONLIGHT = { color: '#93a8dc', intensity: .85, from: [-40, 60, 90] };
const LANTERN_LIGHT = { color: '#ff8446', intensity: 260, distance: 40, x: 12 };
const UPPER_GLOW = { color: '#ffb070', intensity: 420, distance: 46, position: [0, 15, 27] };

function buildTerrace(scene, box, surfaces) {
  // The body stops just short of the paving's surface and of the hall's own floor.
  const back = FRONT_Z - .3, depth = TERRACE.front - back, height = -PLAZA_Y - .05;
  box(scene, 0, PLAZA_Y + height / 2, back + depth / 2, TERRACE.half * 2, height, depth, surfaces.stone);
  // Paving on top, outside the hall.
  // It starts where the hall's own floor ends, so the two never share a surface.
  const pavingBack = HALL_OVERRUN_Z + .02;
  box(scene, 0, -.09, (pavingBack + TERRACE.front) / 2, TERRACE.half * 2, .18, TERRACE.front - pavingBack, surfaces.floor);
  for (const side of [-1, 1]) {
    const width = TERRACE.half - hall.wallX - .4;
    box(scene, side * (hall.wallX + .4 + width / 2), -.09, (FRONT_Z + pavingBack) / 2, width, .18, pavingBack - FRONT_Z, surfaces.floor);
  }
  for (let i = 0; i < STAIR.steps; i++) {
    const top = -i * STAIR.rise, height = top - PLAZA_Y;
    box(scene, 0, PLAZA_Y + height / 2, TERRACE.front + (i + .5) * STAIR.run, STAIR.half * 2, height, STAIR.run, surfaces.stone);
  }
  const posts = [];
  for (const side of [-1, 1]) {
    const length = TERRACE.half - STAIR.half;
    const centre = side * (STAIR.half + length / 2);
    box(scene, centre, BALUSTRADE.height, TERRACE.front - .3, length, .16, .2, surfaces.stone);
    box(scene, centre, BALUSTRADE.height * .45, TERRACE.front - .3, length, .1, .12, surfaces.stone);
    for (let x = STAIR.half; x <= TERRACE.half; x += BALUSTRADE.spacing) posts.push(side * x);
  }
  for (const x of posts) box(scene, x, (BALUSTRADE.height + .2) / 2, TERRACE.front - .3, .26, BALUSTRADE.height + .2, .26, surfaces.stone);
}

function buildWalls(scene, box, prop, surfaces) {
  const wingWidth = WING_HALF - hall.wallX;
  const depth = SCREEN.front - FRONT_Z, z = FRONT_Z + depth / 2;
  const screenHeight = SCREEN.top - SCREEN.bottom;
  box(scene, 0, SCREEN.bottom + screenHeight / 2, z, (hall.wallX + SCREEN.pierWidth / 2) * 2, screenHeight, depth, surfaces.wall);
  for (const side of [-1, 1]) box(scene, side * hall.wallX, SCREEN.bottom / 2, z, SCREEN.pierWidth, SCREEN.bottom, depth, surfaces.wall);
  for (const side of [-1, 1]) {
    box(scene, side * (hall.wallX + wingWidth / 2), 5.4, FRONT_Z - .2, wingWidth, 10.8, .5, surfaces.wall);
    box(scene, side * (3.9 + (WING_HALF - 3.9) / 2), .65, FRONT_Z + .02, WING_HALF - 3.9, 1.3, .22, surfaces.stone);
    for (const x of WINDOWS.xs) prop('lattice', side * x, WINDOWS.y, FRONT_Z + .16).scale.set(WINDOWS.scaleX, WINDOWS.scaleY, 1);
  }
}

function buildPorch(scene, box, cylinder, surfaces) {
  const vermilion = agedTempleMaterial('vermilion', 'column');
  const gold = agedTempleMaterial('gold');
  const width = LOWER_ROOF.eaveHalf * 2 - 3;
  const columnHeight = PORCH.beamY - .25;
  for (const side of [-1, 1]) for (const x of PORCH.columnsX) {
    cylinder(scene, side * x, columnHeight / 2, PORCH.z, PORCH.radius, columnHeight, vermilion);
    cylinder(scene, side * x, .22, PORCH.z, PORCH.radius * 1.7, .44, surfaces.stoneRound);
    cylinder(scene, side * x, .52, PORCH.z, PORCH.radius * 1.3, .16, surfaces.stoneRound);
  }
  box(scene, 0, PORCH.beamY, PORCH.z, width, .55, .55, agedTempleMaterial('timber'));
  box(scene, 0, PORCH.beamY - .68, PORCH.z, width, .4, .32, agedTempleMaterial('jade'));
  for (const dy of [-.17, .17]) box(scene, 0, PORCH.beamY - .68 + dy, PORCH.z + .17, width, .04, .02, gold);
}

function buildUpperStorey(scene, box, cylinder) {
  const { z, bottom, top, half, columnsX } = UPPER_STOREY;
  const height = top - bottom, centreY = (top + bottom) / 2;
  // The wall runs up into the roof's soffit so no gap opens under the eave.
  box(scene, 0, centreY + SOFFIT_OVERLAP / 2, z - .6, half * 2, height + SOFFIT_OVERLAP, .5, agedTempleMaterial('vermilion'));
  box(scene, 0, top - .25, z, half * 2 + .6, .45, .5, agedTempleMaterial('jade'));
  box(scene, 0, top - .25, z + .26, half * 2 + .6, .05, .02, agedTempleMaterial('gold'));
  // Dark lattice band between the short columns.
  box(scene, 0, centreY - .2, z - .3, half * 2 - .6, height * .5, .12, agedTempleMaterial('timber'));
  const column = agedTempleMaterial('vermilion', 'column');
  for (const side of [-1, 1]) for (const x of columnsX) cylinder(scene, side * x, centreY, z, .26, height, column);
}

function hangLanterns(scene, cylinder, prop) {
  const gold = agedTempleMaterial('gold', 'column');
  const top = LANTERNS.y + LANTERNS.height * LANTERNS.scale;
  const rodLength = PORCH.beamY - .9 - top;
  for (const side of [-1, 1]) for (const x of LANTERNS.xs) {
    prop('lantern', side * x, LANTERNS.y, PORCH.z).scale.setScalar(LANTERNS.scale);
    cylinder(scene, side * x, top + rodLength / 2, PORCH.z, .03, rodLength, gold);
  }
}

function lightExterior(scene) {
  const moon = new THREE.DirectionalLight(MOONLIGHT.color, MOONLIGHT.intensity);
  moon.position.set(...MOONLIGHT.from); moon.target.position.set(0, 8, FRONT_Z);
  const glow = new THREE.PointLight(UPPER_GLOW.color, UPPER_GLOW.intensity, UPPER_GLOW.distance, 2);
  glow.position.set(...UPPER_GLOW.position);
  const lanterns = [-1, 1].map((side) => {
    const light = new THREE.PointLight(LANTERN_LIGHT.color, LANTERN_LIGHT.intensity, LANTERN_LIGHT.distance, 2);
    light.position.set(side * LANTERN_LIGHT.x, LANTERNS.y + 1.4, PORCH.z + 1.6);
    return light;
  });
  scene.add(moon, moon.target, glow, ...lanterns);
  // Lantern light stays: it is what the visitor sees looking back out the doors.
  const fading = [moon, glow].map((light) => ({ light, full: light.intensity }));
  return { setExterior(amount) { fading.forEach(({ light, full }) => { light.intensity = full * amount; }); } };
}

/**
 * @param {object} context
 * @param {THREE.Scene} context.scene
 * @param {Function} context.box box(parent, x, y, z, w, h, d, material)
 * @param {Function} context.cylinder cylinder(parent, x, y, z, radius, height, material)
 * @param {Function} context.prop prop(type, x, y, z) → replaceable fitting
 * @param {object} context.surfaces shared hall materials: stone, stoneRound, floor, wall
 * @returns {{ setExterior: (amount: number) => void }} dims the outdoor-only lights
 */
export function buildFacade({ scene, box, cylinder, prop, surfaces }) {
  buildTerrace(scene, box, surfaces);
  buildWalls(scene, box, prop, surfaces);
  buildPorch(scene, box, cylinder, surfaces);
  addRoofTier(scene, LOWER_ROOF);
  buildUpperStorey(scene, box, cylinder);
  addRoofTier(scene, UPPER_ROOF);
  addRidge(scene, { y: UPPER_ROOF.topY - .1, z: UPPER_ROOF.z, half: UPPER_ROOF.topHalf - .4, rise: 2.6 });
  hangLanterns(scene, cylinder, prop);
  buildPrecinct({ scene, box, cylinder, surfaces });
  return lightExterior(scene);
}
