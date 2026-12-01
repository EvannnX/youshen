import * as THREE from 'three';

// Light and shadow for the immersive view. The ordinary page casts no shadows;
// here the moon throws the eaves' shadows across the forecourt, and two warm
// key lights in the hall model each figure and lay its shadow on the wall.

const MOON_SHADOW = { size: 4096, extent: 78, near: 10, far: 320, bias: -.0006, normalBias: .35 };
const KEY = { color: '#ffc48a', intensity: 620, distance: 42, angle: .52, penumbra: .75, mapSize: 2048, bias: -.0008, normalBias: .06,
  height: 6.6, forward: 2.8, aimHeight: 3.4, altarIntensity: 1300, altarHeight: 11.5, altarBack: 13 };
const HUGE_RADIUS = 150; // ground planes and the sky receive shadows but never cast them

function shadowRole(mesh) {
  if (mesh.userData.noShadow) return null;
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!material?.isMeshStandardMaterial) return null; // glows, sky, labels
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const radius = mesh.geometry.boundingSphere.radius * Math.max(mesh.scale.x, mesh.scale.y, mesh.scale.z);
  return { casts: radius < HUGE_RADIUS && !material.transparent, receives: true };
}

/** Mark every lit surface in (or later added to) the scene to cast and receive shadows. */
function markShadows(root) {
  root.traverse((object) => {
    if (!object.isMesh) return;
    const role = shadowRole(object);
    if (!role) return;
    object.castShadow = role.casts; object.receiveShadow = role.receives;
  });
}

function keyLight() {
  const light = new THREE.SpotLight(KEY.color, 0, KEY.distance, KEY.angle, KEY.penumbra, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(KEY.mapSize, KEY.mapSize);
  light.shadow.bias = KEY.bias; light.shadow.normalBias = KEY.normalBias;
  light.shadow.camera.near = 1; light.shadow.camera.far = KEY.distance;
  return light;
}

/**
 * Turn on shadows and add the hall's key lights.
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @returns {{ aim: (station: object, opposite?: object) => void, refresh: () => void }}
 */
export function createImmersiveLight(renderer, scene) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const moon = scene.getObjectByName('moon');
  if (moon) {
    moon.castShadow = true;
    moon.shadow.mapSize.set(MOON_SHADOW.size, MOON_SHADOW.size);
    Object.assign(moon.shadow.camera, { left: -MOON_SHADOW.extent, right: MOON_SHADOW.extent, top: MOON_SHADOW.extent, bottom: -MOON_SHADOW.extent, near: MOON_SHADOW.near, far: MOON_SHADOW.far });
    moon.shadow.camera.updateProjectionMatrix();
    moon.shadow.bias = MOON_SHADOW.bias; moon.shadow.normalBias = MOON_SHADOW.normalBias;
  }
  const keys = [keyLight(), keyLight()];
  keys.forEach((light) => scene.add(light, light.target));
  markShadows(scene);
  // Materials compiled before shadows were enabled need recompiling to receive them.
  scene.traverse((object) => { if (object.isMesh) [].concat(object.material).forEach((material) => { material.needsUpdate = true; }); });

  const point = (light, station) => {
    if (!station) { light.intensity = 0; return; }
    const { x, z } = station.root.position;
    if (station.isAltar) {
      light.position.set(0, KEY.altarHeight, z + KEY.altarBack); light.target.position.set(0, 4, z);
      light.intensity = KEY.altarIntensity;
    } else {
      // From the aisle side, above and a little ahead: models the face, shadows the wall behind.
      light.position.set(Math.sign(x) * Math.max(0, Math.abs(x) - 8.2), KEY.height, z + KEY.forward);
      light.target.position.set(x, KEY.aimHeight, z);
      light.intensity = KEY.intensity;
    }
  };
  return {
    /** Light the figure being visited, and the one facing it across the aisle. */
    aim(station, opposite) { point(keys[0], station); point(keys[1], station?.isAltar ? null : opposite); },
    /** Call after figures finish loading so they cast shadows too. */
    refresh() { markShadows(scene); },
  };
}
