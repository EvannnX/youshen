// A finer copy of the lips laid over the face's texture where they are. The scan's texture atlas
// gives the face only a small patch, so up close every texel of the lips is stretched over
// several pixels and their outline turns soft and stepped. blender/lip_crisp.py writes that patch
// again at four times the resolution, with the outline drawn at that size; here every fragment
// whose texture coordinate falls in the patch reads the finer copy instead.
import * as THREE from 'three';

/**
 * decal: { url, rect: [u, v, width, height] } in the texture's coordinates (as glTF: v down).
 * Wraps each material's onBeforeCompile (the jaw's patch stays in force). Until the decal has
 * loaded, the texture shows as it is.
 */
export function applyLipDecal(model, decal) {
  const uniforms = {
    uDecal: { value: null },
    uDecalRect: { value: new THREE.Vector4(...decal.rect) },
    uDecalOn: { value: 0 },
  };
  new THREE.TextureLoader().load(decal.url, (texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; // as glTF's own textures
    texture.anisotropy = 4;
    uniforms.uDecal.value = texture;
    uniforms.uDecalOn.value = 1;
  }, undefined, (error) => console.warn('lip decal unavailable, keeping the texture', error));

  const seen = new Set();
  model.traverse((node) => {
    if (!node.isMesh || !node.material.map || seen.has(node.material)) return;
    seen.add(node.material);
    patch(node.material, uniforms);
  });
}

function patch(material, uniforms) {
  const before = material.onBeforeCompile;
  const beforeKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uDecal;
        uniform vec4 uDecalRect;
        uniform float uDecalOn;`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D( map, vMapUv );
          vec2 decalUv = ( vMapUv - uDecalRect.xy ) / uDecalRect.zw;
          if ( uDecalOn > 0.5 && all( greaterThan( decalUv, vec2( 0.0 ) ) ) && all( lessThan( decalUv, vec2( 1.0 ) ) ) ) {
            sampledDiffuseColor = texture2D( uDecal, decalUv );
          }
          diffuseColor *= sampledDiffuseColor;
        #endif`);
  };
  material.customProgramCacheKey = () => `${beforeKey ? beforeKey() : ''}+lip-decal`;
  material.needsUpdate = true;
}
