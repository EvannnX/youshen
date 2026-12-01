import * as THREE from 'three';

// A night sky for reflections only: lacquer, gilt and glazed tile pick up a
// cool sky from above, warm lantern light near the horizon and dark ground
// below. It is never drawn; scene.environment lights the materials with it.

const SKY = { zenith: '#141a2e', horizon: '#3a1c12', ground: '#0c0705' };
// Bright warm patches stand in for the lanterns and lit windows around the plaza.
const GLOWS = [
  { color: '#ff9a52', strength: 7, azimuth: 0, elevation: .08, size: .5 },
  { color: '#ff8442', strength: 5, azimuth: 1.4, elevation: .12, size: .35 },
  { color: '#ff8442', strength: 5, azimuth: -1.4, elevation: .12, size: .35 },
  { color: '#ffb070', strength: 3, azimuth: Math.PI, elevation: .2, size: .6 },
];
const MOON = { color: '#a9bce8', strength: 4, azimuth: -.7, elevation: .9, size: .18 };
const RADIUS = 50;
const PMREM_BLUR = .04;
export const ENVIRONMENT_INTENSITY = { outdoors: 1, indoors: .4 };

function skyDome() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: Object.fromEntries(Object.entries(SKY).map(([key, value]) => [key, { value: new THREE.Color(value) }])),
    vertexShader: /* glsl */`
      varying vec3 vDirection;
      void main() { vDirection = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 zenith; uniform vec3 horizon; uniform vec3 ground;
      varying vec3 vDirection;
      void main() {
        float h = vDirection.y;
        vec3 sky = mix(horizon, zenith, smoothstep(0.0, 0.6, h));
        gl_FragColor = vec4(h >= 0.0 ? sky : mix(horizon, ground, smoothstep(0.0, 0.25, -h)), 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 48, 24), material);
}

function glow({ color, strength, azimuth, elevation, size }) {
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide });
  const patch = new THREE.Mesh(new THREE.CircleGeometry(RADIUS * size * .2, 24), material);
  const distance = RADIUS * .9;
  patch.position.setFromSphericalCoords(distance, Math.PI / 2 - elevation, azimuth);
  patch.lookAt(0, 0, 0);
  return patch;
}

/**
 * Give every standard material in the scene night-time reflections.
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 * @returns {THREE.Texture} the environment map, so it can be disposed
 */
export function applyNightEnvironment(renderer, scene) {
  const sky = new THREE.Scene();
  sky.add(skyDome(), ...GLOWS.map(glow), glow(MOON));
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(sky, PMREM_BLUR);
  generator.dispose();
  sky.traverse((object) => { object.geometry?.dispose(); object.material?.dispose(); });
  scene.environment = target.texture;
  scene.environmentIntensity = ENVIRONMENT_INTENSITY.outdoors;
  return target.texture;
}
