import * as THREE from 'three';
import { deityRows, hall } from './temple-layout.js?v=20261115-soffit';

// A hall at night, lit the way the homepage is coloured: near-black ground,
// warm lantern pools, the altar glowing at the far end.

export const TEMPLE_COLORS = {
  background: '#080000', // homepage --bg
  fog: '#0b0302',
  fogDensity: .0105,
  exposure: 1.08,
  vermilion: '#c0392b', // homepage --vermilion
  lanternGlow: '#ff6a36',
  label: '#f3e9da',
};

const AMBIENT = { sky: '#ffd9b4', ground: '#1c0d09', intensity: .5 };
// Soft washes from the aisle toward each wall keep the figures readable
// without flooding the roof.
const FIGURE_WASH = { color: '#ffe3c4', intensity: 1.5, height: 9 };
// Frontal fill for the altar group and the column faces seen from the door.
const AISLE_FILL = { color: '#ffd2a1', intensity: .55, direction: [0, 6, 9] };
const LANTERN_POOL = { color: '#ff9354', intensity: 58, distance: 30, height: 6.5 };
const ALTAR_GLOW = { color: '#ffc68c', intensity: 150, distance: 44, height: 7.5, forward: 6 };

function directional(scene, { color, intensity }, from, to) {
  const light = new THREE.DirectionalLight(color, intensity);
  light.position.set(...from);
  light.target.position.set(...to);
  scene.add(light, light.target);
}

export function lightHall(scene) {
  scene.add(new THREE.HemisphereLight(AMBIENT.sky, AMBIENT.ground, AMBIENT.intensity));
  for (const side of [-1, 1]) {
    directional(scene, FIGURE_WASH, [0, FIGURE_WASH.height, 0], [side * hall.wallX, 2, 0]);
  }
  directional(scene, AISLE_FILL, AISLE_FILL.direction, [0, 0, 0]);
  // Every other bay: pools of light with darker bays between them. A small
  // count keeps the hall usable on laptops.
  deityRows.filter((_, i) => i % 2 === 0).forEach((z) => {
    const pool = new THREE.PointLight(LANTERN_POOL.color, LANTERN_POOL.intensity, LANTERN_POOL.distance, 2);
    pool.position.set(0, LANTERN_POOL.height, z);
    scene.add(pool);
  });
  const altar = new THREE.PointLight(ALTAR_GLOW.color, ALTAR_GLOW.intensity, ALTAR_GLOW.distance, 2);
  altar.position.set(0, ALTAR_GLOW.height, hall.altar + ALTAR_GLOW.forward);
  scene.add(altar);
}
