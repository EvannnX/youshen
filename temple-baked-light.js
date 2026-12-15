import * as THREE from 'three';

// The hall's lighting, worked out in Blender (blender/bake_light.py) and stored as one picture:
// a pool of amber light on every deity, candles, darkness between. Surfaces the picture covers
// show their own colour times that light, and ignore the page's realtime lamps.

const PICTURE = 'assets/temple-built/hall-light.jpg?v=20261215-g2';
const FACTS = 'assets/temple-built/hall-light.json?v=20261215-g2';
// Brings Blender's light to this page's exposure; and how much lamp reflection the surfaces keep.
// `amber` leans the light from flame red toward the amber a camera sees it as, the way the film's grade does.
const LOOK = { gain: .8, sheen: .5, amber: { tone: [1.3, .95, .58], amount: .35 } };
// Centuries of lamp smoke, as in blender/cinematic.py: colour multiplied into each named surface.
const AGE = {
  Floor: [.58, .52, .46], Hall_Lacquer: [.38, .25, .23], Hall_Vermilion: [.3, .2, .19], Hall_Jade: [.6, .62, .52],
  Hall_Stone: [.68, .62, .56], Hall_Timber: [.75, .7, .66], Ceiling: [.8, .74, .7], Paving: [.5, .44, .38], Bluestone: [.5, .46, .42],
  Cloth: [.6, .48, .44],
};
const NO_AGE = [1, 1, 1];
const glsl = (value) => value.toFixed(4);

/**
 * Fetch the baked light. Resolves to null when there is none (or `?bake=off`), and the hall keeps its realtime light.
 * @returns {Promise<{ picture: THREE.Texture, range: number, gamma: number } | null>}
 */
export async function loadBakedLight() {
  if (new URLSearchParams(location.search).get('bake') === 'off') return null;
  try {
    const response = await fetch(FACTS);
    if (!response.ok) return null;
    const { range, gamma } = await response.json();
    if (!(range > 0) || !(gamma > 0)) throw new Error(`unusable facts: range ${range}, gamma ${gamma}`);
    const picture = await new THREE.TextureLoader().loadAsync(PICTURE);
    picture.colorSpace = THREE.NoColorSpace;
    picture.flipY = false; // glTF texture coordinates
    picture.anisotropy = 4;
    return { picture, range, gamma };
  } catch (error) {
    console.error('Baked hall light could not load; using realtime light', error);
    return null;
  }
}

/**
 * A copy of `source` lit only by the baked light. The mesh wearing it needs a `bakeUv` attribute.
 * @param {THREE.Material} source
 * @param {{ picture: THREE.Texture, range: number, gamma: number }} light
 * @param {string} name the surface's name in the model, for its age tint
 */
export function withBakedLight(source, light, name) {
  // A copy: the hall shares its materials with the precinct outside, which has no baked light.
  const material = source.clone();
  material.defines = { ...source.defines }; // clone() resets these, and the mapping shader depends on them
  const compile = source.onBeforeCompile, cacheKey = source.customProgramCacheKey;
  const age = AGE[name] ?? NO_AGE;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.bakedLight = { value: light.picture };
    shader.uniforms.bakedAge = { value: new THREE.Vector3(...age) };
    shader.vertexShader = `attribute vec2 bakeUv;\nvarying vec2 vBakeUv;\n${shader.vertexShader.replace('void main() {', 'void main() {\n  vBakeUv = bakeUv;')}`;
    shader.fragmentShader = `uniform sampler2D bakedLight;\nuniform vec3 bakedAge;\nvarying vec2 vBakeUv;\n${shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 bakedIn = pow(texture2D(bakedLight, vBakeUv).rgb, vec3(${glsl(light.gamma)})) * ${glsl(light.range * LOOK.gain)};
      bakedIn = mix(bakedIn, dot(bakedIn, vec3(.3333)) * vec3(${LOOK.amber.tone.map(glsl).join(', ')}), ${glsl(LOOK.amber.amount)});
      outgoingLight = diffuseColor.rgb * bakedAge * bakedIn
        + (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * ${glsl(LOOK.sheen)};
      #include <opaque_fragment>`)}`;
  };
  material.customProgramCacheKey = () => `${cacheKey.call(source)}|baked-light`;
  return material;
}
