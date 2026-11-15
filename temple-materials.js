import * as THREE from 'three';
import { fbm, makeCanvas, normalMapFromHeight, seededRandom } from './temple-texture-tools.js?v=20261115-soffit';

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

const scan = (id, suffix, isColor = false) => tiling(loader.load(`${TEXTURE_DIR}/${id}-${suffix}.jpg`), isColor);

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
    if (templeN.y <= 0.5) templeUv = vec2(uv.x * 6.2832 * length(templeM[0].xyz), templeP.y);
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
 */
export function mapByMetres(material, { metres = 2, mode = 'world', grime = 0 } = {}) {
  material.defines = { ...material.defines, [`TEMPLE_MAP_${mode.toUpperCase()}`]: '' };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.templeUvScale = { value: 1 / metres };
    shader.uniforms.templeGrime = { value: grime };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float templeUvScale;\nvarying float vTempleHeight;')
      .replace('#include <project_vertex>', `#include <project_vertex>\n${UV_VERTEX_CHUNK}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float templeGrime;\nvarying float vTempleHeight;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(1.0 - templeGrime, 1.0, smoothstep(0.0, ${GRIME_HEIGHT}, vTempleHeight));`);
  };
  material.customProgramCacheKey = () => `temple-map-${mode}`;
  return material;
}

/** Same surface, mapped for a different kind of geometry. */
export function remapped(material, options) {
  return mapByMetres(material.clone(), options);
}

// ------------------------------------------------------------ scanned surfaces
/** CC0 Poly Haven scan tinted to the hall's palette. */
export function scannedMaterial(id, { color, metres = 2, normalStrength = .5, roughness = .9, grime = 0, mode = 'world' }) {
  const material = new THREE.MeshStandardMaterial({
    color, roughness,
    map: scan(id, 'color', true),
    normalMap: scan(id, 'normal'),
    roughnessMap: scan(id, 'roughness'),
    normalScale: new THREE.Vector2(normalStrength, normalStrength),
  });
  return mapByMetres(material, { metres, grime, mode });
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
const PIGMENTS = {
  // base colour, undercoat that shows where the paint has flaked
  timber: { base: [52, 35, 24], under: [34, 23, 16], roughness: .9, metalness: 0 },
  vermilion: { base: [122, 32, 22], under: [70, 22, 15], roughness: .62, metalness: 0 },
  jade: { base: [36, 60, 54], under: [30, 34, 28], roughness: .8, metalness: 0 },
  gold: { base: [150, 112, 50], under: [86, 56, 26], roughness: .58, metalness: .55 },
  tile: { base: [58, 58, 66], under: [36, 36, 42], roughness: .85, metalness: 0 },
};
const FLAKE_THRESHOLD = .7;
const PAINT_METRES = 1.6;
const PAINT_GRIME = .45;
const pigmentCache = new Map();

/** Lacquer or mineral paint over timber: mottled, crazed, flaking to the undercoat. */
function pigmentTexture(kind) {
  const { base, under } = PIGMENTS[kind];
  const size = TEXTURE_SIZE / 2;
  const random = seededRandom(7319);
  const { canvas, ctx } = makeCanvas(size);
  const pixels = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const cloud = fbm(x, y, size, 4, 4);
    const grain = fbm(x, y, size, 40, 2, 5); // stretched along the timber
    const flake = fbm(x, y, size, 26, 3);
    const worn = Math.min(1, Math.max(0, (flake - FLAKE_THRESHOLD) / .08));
    const light = .7 + cloud * .42 + (grain - .5) * .16;
    const at = (y * size + x) * 4;
    for (let c = 0; c < 3; c++) pixels.data[at + c] = (base[c] * (1 - worn) + under[c] * worn) * light;
    pixels.data[at + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  // Fine drying cracks along the grain.
  for (let i = 0; i < 120; i++) {
    const x = random() * size, y = random() * size, length = 10 + random() * 70;
    ctx.strokeStyle = `rgba(12,8,6,${.1 + random() * .22})`;
    ctx.lineWidth = .4 + random() * .7;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 2, y + length * .3, x - 2, y + length * .7, x + 1, y + length);
    ctx.stroke();
  }
  return tiling(new THREE.CanvasTexture(canvas), true);
}

/**
 * Aged painted surface (timber, vermilion lacquer, jade paint, worn gilt, roof tile).
 * @param {'timber'|'vermilion'|'jade'|'gold'|'tile'} kind
 * @param {'world'|'local'|'column'} mode
 */
export function agedTempleMaterial(kind, mode = 'world') {
  const key = `${kind}/${mode}`;
  if (pigmentCache.has(key)) return pigmentCache.get(key);
  const grime = kind === 'gold' ? 0 : PAINT_GRIME;
  const material = mode === 'world'
    ? mapByMetres(new THREE.MeshStandardMaterial({
      map: pigmentTexture(kind),
      normalMap: scan('dark_wood', 'normal'),
      roughnessMap: scan('dark_wood', 'roughness'),
      normalScale: new THREE.Vector2(.35, .35),
      roughness: PIGMENTS[kind].roughness, metalness: PIGMENTS[kind].metalness,
    }), { metres: PAINT_METRES, grime })
    : remapped(agedTempleMaterial(kind), { metres: PAINT_METRES, mode, grime });
  pigmentCache.set(key, material);
  return material;
}

// ------------------------------------------------------------ glazed roof tile
const ROOF_TILE = { ribs: 6, courses: 5, glaze: [124, 84, 34], shadow: [40, 26, 12] };
let roofTileCache = null;

/**
 * Ochre-glazed pan-and-roll tiling. Uses the roof mesh's own UVs (u across the
 * roof, v down the slope), one repeat = ROOF_TILE.ribs ribs.
 */
export function roofTileMaterial() {
  if (roofTileCache) return roofTileCache;
  const size = TEXTURE_SIZE / 2;
  const { canvas, ctx } = makeCanvas(size);
  const pixels = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const rib = Math.abs(Math.sin(Math.PI * ROOF_TILE.ribs * x / size)) ** .6; // 0 in the gutter, 1 on the roll
    const course = (y * ROOF_TILE.courses / size) % 1; // each tile laps the next
    const relief = rib * .8 + course * .2;
    const wear = fbm(x, y, size, 10, 3);
    const light = (.35 + relief * .75) * (.75 + wear * .5);
    const at = (y * size + x) * 4;
    for (let c = 0; c < 3; c++) pixels.data[at + c] = Math.min(255, ROOF_TILE.shadow[c] + (ROOF_TILE.glaze[c] - ROOF_TILE.shadow[c]) * light);
    pixels.data[at + 3] = 255;
    height[y * size + x] = relief;
  }
  ctx.putImageData(pixels, 0, 0);
  roofTileCache = new THREE.MeshStandardMaterial({
    map: tiling(new THREE.CanvasTexture(canvas), true),
    normalMap: tiling(new THREE.CanvasTexture(normalMapFromHeight(height, size, 5))),
    roughness: .48, metalness: .12, side: THREE.DoubleSide,
  });
  return roofTileCache;
}
