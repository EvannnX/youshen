import * as THREE from 'three';
import { fbm, makeCanvas, normalMapFromHeight, seededRandom } from './temple-texture-tools.js?v=20261219-warm';

// Temple surface materials.
//
// Architecture is built from unit cubes and cylinders scaled to size, so the
// meshes' own UVs stretch a texture across whatever the box happens to
// measure. Every material here is instead mapped by real-world metres
// (mapByMetres), which keeps texel density constant on a 30 cm rail and a
// 130 m floor alike.

const TEXTURE_DIR = 'assets/temple-textures';
const TEXTURE_SIZE = 1024;
const ANISOTROPY = 8;
// Height (m) below which surfaces pick up floor grime.
const GRIME_HEIGHT = '2.4';

const loader = new THREE.TextureLoader();

function tiling(texture, isColor = false) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = ANISOTROPY;
  if (isColor) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Many surfaces share a scan: each picture is fetched and handed to the graphics card once.
const scans = new Map();
function scan(id, suffix, isColor = false) {
  const file = `${TEXTURE_DIR}/${id}-${suffix}.jpg`;
  if (!scans.has(file)) scans.set(file, tiling(loader.load(file), isColor));
  return scans.get(file);
}

const UV_VERTEX_CHUNK = /* glsl */`
  vec4 templeP = vec4(transformed, 1.0);
  vec3 templeN = objectNormal;
  mat4 templeM = modelMatrix;
  #ifdef USE_INSTANCING
    templeM = modelMatrix * instanceMatrix;
  #endif
  vTempleHeight = (templeM * templeP).y;
  #ifdef TEMPLE_MAP_LOCAL
    // Object space scaled to metres: stays fixed to parts that move (door leaves).
    templeP.xyz *= vec3(length(templeM[0].xyz), length(templeM[1].xyz), length(templeM[2].xyz));
  #else
    templeP = templeM * templeP;
    templeN = mat3(templeM) * templeN;
  #endif
  templeN = abs(normalize(templeN));
  vec2 templeUv = templeN.y > 0.5 ? templeP.xz : (templeN.x > templeN.z ? templeP.zy : templeP.xy);
  #ifdef TEMPLE_MAP_COLUMN
    // Wrap the shaft by its circumference instead of projecting through it.
    // The scan's grain runs along u, so u follows the shaft's height.
    if (templeN.y <= 0.5) templeUv = vec2(templeP.y, uv.x * 6.2832 * length(templeM[0].xyz));
  #endif
  templeUv *= templeUvScale;
  #ifdef USE_MAP
    vMapUv = templeUv;
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv = templeUv;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv = templeUv;
  #endif
`;

/**
 * Map a material's textures by world metres instead of mesh UVs.
 * @param {THREE.MeshStandardMaterial} material
 * @param {object} options
 * @param {number} options.metres size of one texture repeat
 * @param {'world'|'local'|'column'} options.mode
 *        world: static architecture; local: moving parts; column: cylinders
 * @param {number} options.grime 0..1 darkening where surfaces meet the floor
 * @param {{ gain: number, strength: number }} [options.detail] use the colour map only for its
 *        light-and-dark detail (wear, grain, flaking), coloured by the material's own colour
 */
export function mapByMetres(material, { metres = 2, mode = 'world', grime = 0, detail = null } = {}) {
  material.defines = { ...material.defines, [`TEMPLE_MAP_${mode.toUpperCase()}`]: '', ...(detail ? { TEMPLE_DETAIL: '' } : {}) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.templeUvScale = { value: 1 / metres };
    shader.uniforms.templeGrime = { value: grime };
    shader.uniforms.templeDetail = { value: new THREE.Vector2(detail?.gain ?? 1, detail?.strength ?? 0) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float templeUvScale;\nvarying float vTempleHeight;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n${UV_VERTEX_CHUNK}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float templeGrime;\nuniform vec2 templeDetail;\nvarying float vTempleHeight;')
      .replace('#include <map_fragment>', `
        #ifdef TEMPLE_DETAIL
          float templeLuma = dot(texture2D(map, vMapUv).rgb, vec3(.299, .587, .114)) * templeDetail.x;
          diffuseColor.rgb *= mix(1.0, templeLuma, templeDetail.y);
        #else
          #include <map_fragment>
        #endif
        diffuseColor.rgb *= mix(1.0 - templeGrime, 1.0, smoothstep(0.0, ${GRIME_HEIGHT}, vTempleHeight));`);
  };
  material.customProgramCacheKey = () => `temple-map-${mode}-${detail ? 'detail' : 'colour'}`;
  return material;
}

/** Same surface, mapped for a different kind of geometry. */
export function remapped(material, options) {
  return mapByMetres(material.clone(), options);
}

// ------------------------------------------------------------ scanned surfaces
/** CC0 Poly Haven scan tinted to the hall's palette. */
export function scannedMaterial(id, { color, metres = 2, normalStrength = .5, roughness = .9, metalness = 0, grime = 0, mode = 'world', detail = null }) {
  const material = new THREE.MeshStandardMaterial({
    color, roughness, metalness,
    map: scan(id, 'color', true),
    normalMap: scan(id, 'normal'),
    roughnessMap: scan(id, 'roughness'),
    normalScale: new THREE.Vector2(normalStrength, normalStrength),
  });
  return mapByMetres(material, { metres, grime, mode, detail });
}

// ------------------------------------------------------------ dressed stone
const stoneTextures = new Map();

/**
 * Hand-worn dark stone. With `tiles` it is square paving (tiles × tiles per
 * repeat) whose centres are polished by feet and whose joints stay rough.
 */
function stoneTextureSet(tiles) {
  if (stoneTextures.has(tiles)) return stoneTextures.get(tiles);
  const size = TEXTURE_SIZE;
  const random = seededRandom(4201 + tiles);
  const tileTone = Array.from({ length: Math.max(tiles * tiles, 1) }, () => .86 + random() * .28);
  const height = new Float32Array(size * size);
  const colour = makeCanvas(size);
  const rough = makeCanvas(size);
  const colourPixels = colour.ctx.createImageData(size, size);
  const roughPixels = rough.ctx.createImageData(size, size);
  const cell = tiles ? size / tiles : size;
  const JOINT_PX = 7;

  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const lx = x % cell, ly = y % cell;
    const edge = tiles ? Math.min(lx, ly, cell - lx, cell - ly) : JOINT_PX * 4;
    const face = Math.min(1, edge / JOINT_PX); // 0 in the joint, 1 on the slab
    const centre = tiles ? Math.min(1, edge / (cell * .5)) : .5;
    const mottle = fbm(x, y, size, 6, 5);
    const pits = fbm(x, y, size, 48, 3);
    const tone = tiles ? tileTone[Math.floor(y / cell) * tiles + Math.floor(x / cell)] : 1;
    const light = tone * (.72 + mottle * .5) * (.82 + pits * .3) * (.45 + face * .55);
    const at = (y * size + x) * 4;
    // Blue-grey qingshi stone with a faint warm cast in the mottling.
    colourPixels.data[at] = 66 * light + mottle * 10;
    colourPixels.data[at + 1] = 64 * light + mottle * 6;
    colourPixels.data[at + 2] = 66 * light;
    colourPixels.data[at + 3] = 255;
    // Worn-smooth centres catch lantern light; joints and pits do not.
    const roughness = 1 - face * (.34 + centre * .2) + (pits - .5) * .25;
    const r = Math.max(0, Math.min(1, roughness)) * 255;
    roughPixels.data[at] = roughPixels.data[at + 1] = roughPixels.data[at + 2] = r;
    roughPixels.data[at + 3] = 255;
    height[y * size + x] = face * .7 + mottle * .18 + pits * .12;
  }
  colour.ctx.putImageData(colourPixels, 0, 0);
  rough.ctx.putImageData(roughPixels, 0, 0);

  const set = {
    map: tiling(new THREE.CanvasTexture(colour.canvas), true),
    roughnessMap: tiling(new THREE.CanvasTexture(rough.canvas)),
    normalMap: tiling(new THREE.CanvasTexture(normalMapFromHeight(height, size, 2.2))),
  };
  stoneTextures.set(tiles, set);
  return set;
}

/**
 * @param {object} options
 * @param {number} options.tiles paving slabs per repeat edge; 0 for a plain block
 */
export function stoneMaterial({ tiles = 0, metres = 2, color = '#ffffff', grime = 0, mode = 'world', normalStrength = .8 } = {}) {
  const material = new THREE.MeshStandardMaterial({
    ...stoneTextureSet(tiles), color, roughness: 1,
    normalScale: new THREE.Vector2(normalStrength, normalStrength),
  });
  return mapByMetres(material, { metres, grime, mode });
}

// ------------------------------------------------------------ painted timber
// Each pigment is a colour laid over one scan of weathered, flaking paint on
// timber: the scan supplies grain, cracks and wear; the pigment supplies hue.
const PAINT_SCAN = 'wood_peeling_paint_weathered';
const PIGMENTS = {
  timber: { color: '#4f3626', roughness: 1, metalness: 0, wear: .9 },
  vermilion: { color: '#8f2a1c', roughness: .5, metalness: 0, wear: .5 },
  jade: { color: '#2f5148', roughness: .7, metalness: 0, wear: .75 },
  gold: { color: '#a67c38', roughness: .42, metalness: .55, wear: .5 },
  tile: { color: '#5a5a66', roughness: 1, metalness: 0, wear: .8 },
};
const PAINT_METRES = 2.4;
const PAINT_GRIME = .45;
const PAINT_LUMA_GAIN = 14; // brings the scan's mean brightness to about 1
const pigmentCache = new Map();

/**
 * Aged painted surface (timber, vermilion lacquer, jade paint, worn gilt, roof ridge).
 * @param {'timber'|'vermilion'|'jade'|'gold'|'tile'} kind
 * @param {'world'|'local'|'column'} mode
 */
export function agedTempleMaterial(kind, mode = 'world') {
  const key = `${kind}/${mode}`;
  if (pigmentCache.has(key)) return pigmentCache.get(key);
  const { color, roughness, metalness, wear } = PIGMENTS[kind];
  const material = scannedMaterial(PAINT_SCAN, {
    color, roughness, metalness, mode, metres: PAINT_METRES, normalStrength: .7,
    grime: kind === 'gold' ? 0 : PAINT_GRIME,
    detail: { gain: PAINT_LUMA_GAIN, strength: wear },
  });
  pigmentCache.set(key, material);
  return material;
}

// ------------------------------------------------------------ exterior stone
const PAVING_LUMA_GAIN = 13; // the scan is a very dark granite; see PAINT_LUMA_GAIN
/** Square-cut grey stone paving for the plaza and terrace. */
export const pavingMaterial = () => scannedMaterial('granite_tile', { color: '#6a6765', metres: 3.2, normalStrength: 1.2, roughness: 1, detail: { gain: PAVING_LUMA_GAIN, strength: 1 } });
/** Coursed stone blocks for the terrace, stair and walls. */
export const ashlarMaterial = (mode = 'world') => scannedMaterial('stone_tile_wall', { color: '#b0aba5', metres: 2.6, normalStrength: 1.3, roughness: 1, grime: .3, mode });

// ------------------------------------------------------------ garden
const LAWN_LUMA_GAIN = 4.1; // see PAINT_LUMA_GAIN
/** Lawn at night: a scanned grass surface under a deep green. */
export const lawnMaterial = () => scannedMaterial('leafy_grass', { color: '#2b4424', metres: 5, normalStrength: 1, roughness: 1, detail: { gain: LAWN_LUMA_GAIN, strength: 1 } });

const FOLIAGE_METRES = 2.2;
/** Trees and shrubs at night: the same scanned leaves over the crown's own green. */
export const foliageMaterial = (color) => scannedMaterial('leafy_grass', { color, metres: FOLIAGE_METRES, normalStrength: 1.6, roughness: .9, detail: { gain: LAWN_LUMA_GAIN, strength: 1 } });

// ------------------------------------------------------------ glazed roof tile
const ROOF_TILE_TINT = '#e2bd92'; // warms the clay toward the ochre glaze of Fujian halls
let roofTileCache = null;

/**
 * Scanned clay barrel tiles. Uses the roof mesh's own UVs (u across the roof,
 * v down the slope), so the rolls run from ridge to eave.
 */
export function roofTileMaterial() {
  if (roofTileCache) return roofTileCache;
  roofTileCache = new THREE.MeshStandardMaterial({
    color: ROOF_TILE_TINT,
    map: scan('clay_roof_tiles_02', 'color', true),
    normalMap: scan('clay_roof_tiles_02', 'normal'),
    roughnessMap: scan('clay_roof_tiles_02', 'roughness'),
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: .55, metalness: 0, side: THREE.DoubleSide, // glazed
  });
  return roofTileCache;
}
