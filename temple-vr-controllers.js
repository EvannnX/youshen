import * as THREE from 'three';

// What the visitor holds and points with in VR: a pair of controllers in the
// shape of Meta Quest Touch Plus controllers, a pointing ray with a reticle,
// and the arc and landing ring used to teleport.

const SHELL = new THREE.MeshStandardMaterial({ color: '#e9e7e2', roughness: .42, metalness: .02 });
const DARK = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: .5 });
const RAY = { radius: .0022, color: '#ffffff', idle: 2.2 };
const ARC = { speed: 7.5, gravity: 9.8, step: .045, segments: 30, color: '#ffb070', ring: .32 };

function part(geometry, material, position, rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position); mesh.rotation.set(...rotation);
  mesh.userData.noShadow = true;
  return mesh;
}

/**
 * A controller, modelled in its grip space: handle angled down into the palm,
 * a round face with thumbstick and two buttons, and a trigger under the face.
 * @param {'left'|'right'} hand
 */
export function createControllerModel(hand) {
  const side = hand === 'left' ? -1 : 1;
  const model = new THREE.Group();
  model.add(
    part(new THREE.CapsuleGeometry(.0175, .062, 6, 14), SHELL, [0, -.03, .026], [-.95, 0, 0]),
    part(new THREE.CylinderGeometry(.034, .029, .022, 32), SHELL, [0, .006, -.02], [-.42, 0, 0]),
    part(new THREE.CylinderGeometry(.0085, .0095, .012, 16), DARK, [side * -.008, .021, -.014], [-.42, 0, 0]),
    part(new THREE.SphereGeometry(.0092, 14, 10), DARK, [side * -.008, .028, -.011]),
    part(new THREE.CylinderGeometry(.0052, .0052, .004, 14), DARK, [side * .013, .017, -.022], [-.42, 0, 0]),
    part(new THREE.CylinderGeometry(.0052, .0052, .004, 14), DARK, [side * .008, .012, -.034], [-.42, 0, 0]),
    part(new THREE.BoxGeometry(.016, .02, .026), DARK, [0, -.014, -.038], [.5, 0, 0]),
    part(new THREE.BoxGeometry(.012, .03, .012), DARK, [side * -.017, -.03, .012], [-.95, 0, 0]),
  );
  return model;
}

/** A ray along -z from its parent, with a reticle where it lands. */
export function createRay() {
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(RAY.radius, RAY.radius, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -.5),
    new THREE.MeshBasicMaterial({ color: RAY.color, transparent: true, opacity: .55, toneMapped: false, fog: false, depthWrite: false }));
  const reticle = new THREE.Mesh(new THREE.RingGeometry(.006, .011, 24),
    new THREE.MeshBasicMaterial({ color: RAY.color, transparent: true, opacity: .95, toneMapped: false, fog: false, depthTest: false, side: THREE.DoubleSide }));
  beam.renderOrder = reticle.renderOrder = 30;
  beam.userData.noShadow = reticle.userData.noShadow = true;
  const group = new THREE.Group(); group.add(beam, reticle);
  return {
    group,
    /** @param {number|null} distance in the parent's units; null when the ray hits nothing */
    setLength(distance) {
      const length = distance ?? RAY.idle;
      beam.scale.z = length; reticle.position.z = -length; reticle.visible = distance !== null;
      reticle.scale.setScalar(Math.max(1, length * .9));
    },
  };
}

/** The teleport arc and its landing ring, in world space. */
export function createTeleportArc(scene) {
  const positions = new Float32Array((ARC.segments + 1) * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: ARC.color, transparent: true, opacity: .9, toneMapped: false, fog: false }));
  const ring = new THREE.Mesh(new THREE.RingGeometry(ARC.ring * .78, ARC.ring, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: ARC.color, transparent: true, opacity: .9, toneMapped: false, fog: false, side: THREE.DoubleSide }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(ARC.ring * .78, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: ARC.color, transparent: true, opacity: .18, toneMapped: false, fog: false }));
  for (const object of [line, ring, disc]) { object.frustumCulled = false; object.renderOrder = 25; object.userData.noShadow = true; object.visible = false; scene.add(object); }
  return {
    /**
     * Trace a thrown arc from a controller down to the floor.
     * @returns {THREE.Vector3|null} where it lands
     */
    aim(origin, direction, floorY, clamp) {
      const point = origin.clone(), velocity = direction.clone().multiplyScalar(ARC.speed);
      let landing = null, count = 0;
      for (let i = 0; i <= ARC.segments; i++) {
        point.toArray(positions, i * 3); count = i + 1;
        if (i > 0 && point.y <= floorY) { landing = point.clone().setY(floorY); break; }
        point.addScaledVector(velocity, ARC.step); velocity.y -= ARC.gravity * ARC.step;
      }
      if (!landing) { this.hide(); return null; }
      clamp(landing);
      landing.toArray(positions, (count - 1) * 3);
      geometry.setDrawRange(0, count); geometry.attributes.position.needsUpdate = true;
      ring.position.copy(landing).setY(floorY + .02); disc.position.copy(ring.position);
      line.visible = ring.visible = disc.visible = true;
      return landing;
    },
    hide() { line.visible = ring.visible = disc.visible = false; },
  };
}
