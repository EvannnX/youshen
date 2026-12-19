import * as THREE from 'three';
import { hall } from './temple-layout.js?v=20261219-warm';
import { ENVIRONMENT_INTENSITY } from './temple-environment.js?v=20261219-warm';
import { agedTempleMaterial, ashlarMaterial, pavingMaterial } from './temple-materials.js?v=20261219-warm';
import { addBracketRow, addHipBeam, addRafters, bracketPositions, BRACKET_HEIGHT } from './temple-brackets.js?v=20261219-warm';
import { addRidge, addRoofTier, sideSpan, soffitHeight } from './temple-roof.js?v=20261219-warm';
import { buildPrecinct, PLAZA_Y } from './temple-precinct.js?v=20261219-warm';

// The great hall at night, a double-eaved 歇山 hall in the manner of a large
// Fujian temple. It is a whole building, centred on z = 0: a stone terrace, a
// colonnade on the front and both flanks under a lower eave that wraps the
// corners, and an upper storey under a hip-and-gable roof with a swallowtail
// ridge. The visitor's hall runs back through its middle from the front doors,
// so the lower eave has no rear slope there.

const FRONT_Z = 12.2; // outer face of the hall's front wall
const BODY = { halfX: 23.4, halfZ: 13.2, height: 10.8 }; // the walled body inside the colonnade
const TERRACE = { half: 33, front: 24.5, back: -24 };
// The hall's own ceilings, beams and side walls run on past its front wall to
// this depth. A screen wall and two piers enclose them so nothing shows under the eave.
const HALL_OVERRUN_Z = 13.5;
const HALL_CEILING_TOP = 13.3;
const SCREEN = { front: 13.8, bottom: 8, top: 13.8, pierWidth: 1.8 };
const STAIR = { half: 8.5, steps: 12, rise: -PLAZA_Y / 12, run: .62 };
// Column lines: z on the front, the last columnsX on each flank.
const PORCH = { z: 18, radius: .44, beamY: 9.2, overhang: .8, columnsX: [4.7, 10.3, 15.9, 21.5, 27.1], sideColumnsZ: [3.6, 10.8, 18] };
const LOWER_ROOF = {
  cz: 0, topHalfX: BODY.halfX, topHalfZ: BODY.halfZ, eaveHalfX: 32, eaveHalfZ: 21.8,
  topY: 14.3, eaveY: 10.45, lift: 1.5, sag: .5, sides: ['front', 'left', 'right'],
};
const UPPER_STOREY = { z: 13.35, bottom: 13.4, top: 17.65, halfX: 23, halfZ: 13, columnsX: [2.9, 9.7, 16.5, 23.3], sideColumnsZ: [4.45, 13.35] };
// 歇山: a skirt of four slopes, and a gabled roof standing on the skirt's top rectangle.
// Each eave hangs lower than the brackets that carry it: the rafters run down over the purlins to the eave.
const UPPER_SKIRT = { cz: 0, topHalfX: 20, topHalfZ: 10, eaveHalfX: 29, eaveHalfZ: 19, topY: 20.95, eaveY: 18.35, lift: 1.7, sag: .5 };
const UPPER_GABLE = {
  cz: 0, topHalfX: UPPER_SKIRT.topHalfX, topHalfZ: 0, eaveHalfX: UPPER_SKIRT.topHalfX, eaveHalfZ: UPPER_SKIRT.topHalfZ,
  topY: 27.8, eaveY: UPPER_SKIRT.topY, lift: 0, sag: 1.3, sides: ['front', 'rear'], gable: 'vermilion', hasSoffit: false, hasEaveTrim: false,
};
const RIDGE = { y: UPPER_GABLE.topY - .1, z: 0, half: UPPER_GABLE.topHalfX - .4, rise: 2.6 };
// Bracket sets stand on the porch beam and on the upper storey's head beam.
const BEAM_HALF_HEIGHT = .275;
const HIP_BEAM_SEGMENTS = 4, HIP_BEAM_INSET = .35;
const UPPER_BRACKETS = { base: UPPER_STOREY.top - .025, scale: .9 }; // on the jade head beam
const LANTERNS = { xs: [7.5, 18.7], y: 4.5, scale: 2.4, height: 1.3 };
const WINDOWS = { xs: [9.6, 20.2], y: 2.0, scaleX: 1.5, scaleY: 1.15 };
const BALUSTRADE = { spacing: 2.2, height: 1.15, inset: .3 };
// Exterior lights are faded out as the visitor enters, because nothing in
// this scene casts shadows and they would otherwise leak into the hall.
const MOONLIGHT = { color: '#93a8dc', intensity: .85, from: [-40, 60, 90] };
const LANTERN_LIGHT = { color: '#ff8446', intensity: 260, distance: 40, x: 12 };
const FLANK_LIGHT = { color: '#ff8446', intensity: 200, distance: 44, x: 31, y: 6, z: 2 };
const UPPER_GLOW = { color: '#ffb070', intensity: 420, distance: 46, position: [0, 15, 27] };
const SIDES = [
  { name: 'front', turn: 0 }, { name: 'right', turn: Math.PI / 2 }, { name: 'left', turn: -Math.PI / 2 },
];

function buildTerrace(scene, box, surfaces) {
  // The body stops just short of the paving's surface and of the hall's own floor.
  const depth = TERRACE.front - TERRACE.back, centreZ = (TERRACE.front + TERRACE.back) / 2, height = -PLAZA_Y - .05;
  box(scene, 0, PLAZA_Y + height / 2, centreZ, TERRACE.half * 2, height, depth, surfaces.stone);
  // Paving on top, outside the hall.
  // It starts where the hall's own floor ends, so the two never share a surface.
  const pavingBack = HALL_OVERRUN_Z + .02;
  box(scene, 0, -.09, (pavingBack + TERRACE.front) / 2, TERRACE.half * 2, .18, TERRACE.front - pavingBack, surfaces.floor);
  for (const side of [-1, 1]) {
    const width = TERRACE.half - hall.wallX - .4;
    box(scene, side * (hall.wallX + .4 + width / 2), -.09, (TERRACE.back + pavingBack) / 2, width, .18, pavingBack - TERRACE.back, surfaces.floor);
  }
  for (let i = 0; i < STAIR.steps; i++) {
    const top = -i * STAIR.rise, stepHeight = top - PLAZA_Y;
    box(scene, 0, PLAZA_Y + stepHeight / 2, TERRACE.front + (i + .5) * STAIR.run, STAIR.half * 2, stepHeight, STAIR.run, surfaces.stone);
  }
  buildBalustrade(scene, box, surfaces);
}

/** Stone rail along the terrace's front (broken by the stair) and down both flanks. */
function buildBalustrade(scene, box, surfaces) {
  const { height, spacing, inset } = BALUSTRADE;
  const frontZ = TERRACE.front - inset, flankX = TERRACE.half - inset, flankLength = TERRACE.front - TERRACE.back;
  const flankZ = (TERRACE.front + TERRACE.back) / 2;
  const post = (x, z) => box(scene, x, (height + .2) / 2, z, .26, height + .2, .26, surfaces.stone);
  for (const side of [-1, 1]) {
    const length = TERRACE.half - STAIR.half, centre = side * (STAIR.half + length / 2);
    box(scene, centre, height, frontZ, length, .16, .2, surfaces.stone);
    box(scene, centre, height * .45, frontZ, length, .1, .12, surfaces.stone);
    for (let x = STAIR.half; x <= TERRACE.half; x += spacing) post(side * x, frontZ);
    box(scene, side * flankX, height, flankZ, .2, .16, flankLength, surfaces.stone);
    box(scene, side * flankX, height * .45, flankZ, .12, .1, flankLength, surfaces.stone);
    for (let z = TERRACE.front - spacing; z >= TERRACE.back; z -= spacing) post(side * flankX, z);
  }
}

function buildWalls(scene, box, prop, surfaces) {
  const wingWidth = BODY.halfX - hall.wallX;
  const depth = SCREEN.front - FRONT_Z, z = FRONT_Z + depth / 2;
  const screenHeight = SCREEN.top - SCREEN.bottom;
  box(scene, 0, SCREEN.bottom + screenHeight / 2, z, (hall.wallX + SCREEN.pierWidth / 2) * 2, screenHeight, depth, surfaces.wall);
  for (const side of [-1, 1]) box(scene, side * hall.wallX, SCREEN.bottom / 2, z, SCREEN.pierWidth, SCREEN.bottom, depth, surfaces.wall);
  const flankLength = FRONT_Z + BODY.halfZ, flankZ = (FRONT_Z - BODY.halfZ) / 2;
  for (const side of [-1, 1]) {
    box(scene, side * (hall.wallX + wingWidth / 2), BODY.height / 2, FRONT_Z - .2, wingWidth, BODY.height, .5, surfaces.wall);
    box(scene, side * (3.9 + (BODY.halfX - 3.9) / 2), .65, FRONT_Z + .02, BODY.halfX - 3.9, 1.3, .22, surfaces.stone);
    for (const x of WINDOWS.xs) prop('lattice', side * x, WINDOWS.y, FRONT_Z + .16).scale.set(WINDOWS.scaleX, WINDOWS.scaleY, 1);
    // Flank wall of the body, with its stone dado, and the rear wall beside the visitor's hall.
    box(scene, side * BODY.halfX, BODY.height / 2, flankZ, .5, BODY.height, flankLength, surfaces.wall);
    box(scene, side * (BODY.halfX + .22), .65, flankZ, .22, 1.3, flankLength, surfaces.stone);
    box(scene, side * (hall.wallX + wingWidth / 2), BODY.height / 2, -BODY.halfZ, wingWidth, BODY.height, .5, surfaces.wall);
  }
  // Behind the lower eave, above the hall's ceiling: closes the body from the rear.
  const rearHeight = LOWER_ROOF.topY - HALL_CEILING_TOP - .1;
  box(scene, 0, HALL_CEILING_TOP + rearHeight / 2, -BODY.halfZ, BODY.halfX * 2, rearHeight, .5, surfaces.wall);
}

/** Cinnabar columns on stone bases along the front and down both flanks, tied by beams. */
function buildColonnade(scene, box, cylinder, surfaces) {
  const vermilion = agedTempleMaterial('vermilion', 'column');
  const timber = agedTempleMaterial('timber'), jade = agedTempleMaterial('jade'), gold = agedTempleMaterial('gold');
  const columnHeight = PORCH.beamY - .25, cornerX = PORCH.columnsX.at(-1);
  const column = (x, z) => {
    cylinder(scene, x, columnHeight / 2, z, PORCH.radius, columnHeight, vermilion);
    cylinder(scene, x, .22, z, PORCH.radius * 1.7, .44, surfaces.stoneRound);
    cylinder(scene, x, .52, z, PORCH.radius * 1.3, .16, surfaces.stoneRound);
  };
  for (const side of [-1, 1]) {
    for (const x of PORCH.columnsX) column(side * x, PORCH.z);
    // The front corner column is already standing; the flank continues to the rear corner.
    for (const z of [...PORCH.sideColumnsZ.slice(0, -1), ...PORCH.sideColumnsZ.map((depth) => -depth)]) column(side * cornerX, z);
  }
  const width = (cornerX + PORCH.overhang) * 2, flank = (PORCH.z + PORCH.overhang) * 2;
  box(scene, 0, PORCH.beamY, PORCH.z, width, .55, .55, timber);
  box(scene, 0, PORCH.beamY - .68, PORCH.z, width, .4, .32, jade);
  for (const dy of [-.17, .17]) box(scene, 0, PORCH.beamY - .68 + dy, PORCH.z + .17, width, .04, .02, gold);
  for (const side of [-1, 1]) {
    box(scene, side * cornerX, PORCH.beamY, 0, .55, .55, flank, timber);
    box(scene, side * cornerX, PORCH.beamY - .68, 0, .32, .4, flank, jade);
    for (const dy of [-.17, .17]) box(scene, side * (cornerX + .17), PORCH.beamY - .68 + dy, 0, .02, .04, flank, gold);
  }
}

function buildUpperStorey(scene, box, cylinder) {
  const { z, bottom, top, halfX, halfZ, columnsX, sideColumnsZ } = UPPER_STOREY;
  const height = top - bottom, centreY = (top + bottom) / 2, cornerX = columnsX.at(-1);
  const jade = agedTempleMaterial('jade'), gold = agedTempleMaterial('gold'), timber = agedTempleMaterial('timber');
  // A solid block, as tall as the brackets that stand in front of it; the roof closes over both.
  const wallTop = UPPER_BRACKETS.base + BRACKET_HEIGHT * UPPER_BRACKETS.scale;
  box(scene, 0, (bottom + wallTop) / 2, 0, halfX * 2, wallTop - bottom, halfZ * 2, agedTempleMaterial('vermilion'));
  // Head beam and a dark lattice band between the short columns, on the front and both flanks.
  const frontWidth = cornerX * 2 + .6, flankLength = z * 2 + .6;
  box(scene, 0, top - .25, z, frontWidth, .45, .5, jade);
  box(scene, 0, top - .25, z + .26, frontWidth, .05, .02, gold);
  box(scene, 0, centreY - .2, halfZ + .06, halfX * 2 - .6, height * .5, .12, timber);
  const column = agedTempleMaterial('vermilion', 'column');
  for (const side of [-1, 1]) {
    box(scene, side * cornerX, top - .25, 0, .5, .45, flankLength, jade);
    box(scene, side * (cornerX + .26), top - .25, 0, .02, .05, flankLength, gold);
    box(scene, side * (halfX + .06), centreY - .2, 0, .12, height * .5, halfZ * 2 - .6, timber);
    for (const x of columnsX) cylinder(scene, side * x, centreY, z, .26, height, column);
    for (const depth of [...sideColumnsZ.slice(0, -1), ...sideColumnsZ.map((d) => -d)]) cylinder(scene, side * cornerX, centreY, depth, .26, height, column);
  }
}

/**
 * One eave's timber structure on the front and both flanks: rows of 斗拱 on
 * the column lines, a diagonal set (角科) at each corner with its hip beam out
 * to the eave corner, and rafters laid against the roof from top to eave.
 */
function buildEaveLevel(scene, { tier, columnsX, sideColumnsZ, lineZ, baseY, scale = 1 }) {
  const cornerX = columnsX.at(-1), top = baseY + BRACKET_HEIGHT * scale;
  const rows = {
    front: { origin: { x: 0, z: tier.cz + lineZ }, along: bracketPositions(columnsX), lineOut: lineZ },
    right: { origin: { x: cornerX, z: tier.cz }, along: bracketPositions(sideColumnsZ), lineOut: cornerX },
    left: { origin: { x: -cornerX, z: tier.cz }, along: bracketPositions(sideColumnsZ), lineOut: cornerX },
  };
  for (const { name, turn } of SIDES) {
    const { origin, along, lineOut } = rows[name];
    addBracketRow(scene, { along, y: baseY, origin, turn, scale });
    addRafters(scene, { centre: { x: 0, z: tier.cz }, turn, span: sideSpan(tier, name, lineOut), scale,
      underside: (position, out) => soffitHeight(tier, name, position, out) });
  }
  // Under a hip both neighbouring slopes meet; the lower of the two is the roof there.
  const under = (x, z) => Math.min(soffitHeight(tier, 'front', x, Math.abs(z)), soffitHeight(tier, 'right', z, Math.abs(x)));
  for (const sideX of [-1, 1]) for (const sideZ of [-1, 1]) {
    const origin = { x: sideX * cornerX, z: tier.cz + sideZ * lineZ };
    addBracketRow(scene, { along: [0], y: baseY, origin, turn: Math.atan2(sideX, sideZ), scale, isBare: true });
    const hip = Array.from({ length: HIP_BEAM_SEGMENTS + 1 }, (_, i) => {
      const t = i / HIP_BEAM_SEGMENTS;
      const x = cornerX + (tier.eaveHalfX - HIP_BEAM_INSET - cornerX) * t, z = lineZ + (tier.eaveHalfZ - HIP_BEAM_INSET - lineZ) * t;
      return new THREE.Vector3(sideX * x, i === 0 ? Math.min(top + .2 * scale, under(x, z)) : under(x, z), tier.cz + sideZ * z);
    });
    addHipBeam(scene, hip, scale);
  }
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

/** Moonlight and the warm lights of the porch. Returns a dimmer for when the visitor goes indoors. */
export function lightExterior(scene) {
  const moon = new THREE.DirectionalLight(MOONLIGHT.color, MOONLIGHT.intensity);
  moon.name = 'moon'; // the immersive view gives it shadows
  moon.position.set(...MOONLIGHT.from); moon.target.position.set(0, 8, FRONT_Z);
  const glow = new THREE.PointLight(UPPER_GLOW.color, UPPER_GLOW.intensity, UPPER_GLOW.distance, 2);
  glow.position.set(...UPPER_GLOW.position);
  const point = ({ color, intensity, distance }, x, y, z) => {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.set(x, y, z);
    return light;
  };
  const lanterns = [-1, 1].map((side) => point(LANTERN_LIGHT, side * LANTERN_LIGHT.x, LANTERNS.y + 1.4, PORCH.z + 1.6));
  const flanks = [-1, 1].map((side) => point(FLANK_LIGHT, side * FLANK_LIGHT.x, FLANK_LIGHT.y, FLANK_LIGHT.z));
  scene.add(moon, moon.target, glow, ...lanterns, ...flanks);
  // Front lantern light stays: it is what the visitor sees looking back out the doors.
  const fading = [moon, glow, ...flanks].map((light) => ({ light, full: light.intensity }));
  const { indoors, outdoors } = ENVIRONMENT_INTENSITY;
  return {
    setExterior(amount) {
      fading.forEach(({ light, full }) => { light.intensity = full * amount; });
      scene.environmentIntensity = indoors + (outdoors - indoors) * amount;
    },
  };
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
export function buildFacade({ scene, box, cylinder, prop, surfaces: hallSurfaces }) {
  // Outdoors the stone is scanned paving and coursed blocks; the hall keeps its own floor.
  const surfaces = { ...hallSurfaces, stone: ashlarMaterial(), stoneRound: ashlarMaterial('column'), floor: pavingMaterial() };
  buildTerrace(scene, box, surfaces);
  buildWalls(scene, box, prop, surfaces);
  buildColonnade(scene, box, cylinder, surfaces);
  addRoofTier(scene, LOWER_ROOF);
  buildUpperStorey(scene, box, cylinder);
  addRoofTier(scene, UPPER_SKIRT);
  addRoofTier(scene, UPPER_GABLE);
  addRidge(scene, RIDGE);
  buildEaveLevel(scene, { tier: LOWER_ROOF, columnsX: PORCH.columnsX, sideColumnsZ: PORCH.sideColumnsZ,
    lineZ: PORCH.z, baseY: PORCH.beamY + BEAM_HALF_HEIGHT });
  buildEaveLevel(scene, { tier: UPPER_SKIRT, columnsX: UPPER_STOREY.columnsX, sideColumnsZ: UPPER_STOREY.sideColumnsZ,
    lineZ: UPPER_STOREY.z, baseY: UPPER_BRACKETS.base, scale: UPPER_BRACKETS.scale });
  hangLanterns(scene, cylinder, prop);
  buildPrecinct({ scene, box, cylinder, surfaces, terrace: TERRACE });
  return lightExterior(scene);
}
