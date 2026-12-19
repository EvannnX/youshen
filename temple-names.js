import * as THREE from 'three';
import { columnRows, hall } from './temple-layout.js?v=20261219-warm';

// Each figure's name stands over its head and turns to face the visitor. On the pedestal it was
// hidden by the offering table. Names come up as one approaches, and one that a column would cut
// through withdraws whole.

const NEAR = 20, FAR = 30; // metres: fully there, gone
const GAP = .5; // between the head and the name
const COLUMN_RADIUS = .75; // with its edge
const FADE_PER_SECOND = 5;

const COLUMNS = columnRows.flatMap((z) => [-1, 1].map((side) => ({ x: side * hall.columnX, z })));

/** Whether a column stands between two points, seen from above. */
function isBehindColumn(from, to) {
  const dx = to.x - from.x, dz = to.z - from.z, length = dx * dx + dz * dz;
  return COLUMNS.some((column) => {
    const t = THREE.MathUtils.clamp(((column.x - from.x) * dx + (column.z - from.z) * dz) / length, 0, 1);
    return Math.hypot(from.x + dx * t - column.x, from.z + dz * t - column.z) < COLUMN_RADIUS;
  });
}

/** @param {{ plaque: THREE.Mesh, root: THREE.Object3D, textWidth: number, index: number }[]} stations */
export function createNames(stations) {
  const place = new THREE.Vector3(), left = new THREE.Vector3(), right = new THREE.Vector3();
  stations.forEach(({ plaque }) => { plaque.material.opacity = 0; plaque.visible = false; });
  return {
    /** Put a name over its figure once the figure's height is known. */
    raise(station, top) { station.plaque.position.y = top + GAP; },
    /** `selected` is the figure whose text panel is open: its name is already there. */
    update(dt, eye, selected) {
      for (const { plaque, root, textWidth, index } of stations) {
        plaque.getWorldPosition(place);
        const turn = Math.atan2(eye.x - place.x, eye.z - place.z);
        plaque.rotation.y = turn - root.rotation.y;
        const distance = Math.hypot(eye.x - place.x, eye.z - place.z);
        let wanted = index === selected ? 0 : 1 - THREE.MathUtils.smoothstep(distance, NEAR, FAR);
        if (wanted > 0) {
          const half = textWidth / 2;
          left.set(place.x - Math.cos(turn) * half, 0, place.z + Math.sin(turn) * half);
          right.set(place.x + Math.cos(turn) * half, 0, place.z - Math.sin(turn) * half);
          if ([left, place, right].some((point) => isBehindColumn(eye, point))) wanted = 0;
        }
        const { material } = plaque;
        material.opacity += (wanted - material.opacity) * Math.min(1, dt * FADE_PER_SECOND);
        plaque.visible = material.opacity > .02;
      }
    },
  };
}
