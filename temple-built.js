import * as THREE from 'three';
import { agedTempleMaterial, ashlarMaterial, lawnMaterial, pavingMaterial, scannedMaterial, stoneMaterial } from './temple-materials.js?v=20261119-vr';
import { lightExterior } from './temple-facade.js?v=20261119-vr';
import { buildBackdrop } from './temple-surroundings.js?v=20261119-vr';

// The temple modelled in Blender (blender/build_hall.py, exported by
// blender/export_glb.py): hall inside and out, gateway, towers, pagoda, garden.
// The file carries geometry and material names only. Each name is given one
// of the site's own materials here, mapped by world metres like the rest.

const MODEL = 'assets/temple-built/temple.glb';
const MURAL = 'assets/temple-textures/taoist-mural-fresco-v1.jpg';
const GROUND_Y = -3.72;
const MURAL_TINT = '#8d7c69'; // lamplit and smoke-darkened, not freshly printed
const TILE_TINT = '#b4573a';
const GLOW = { lantern: '#ff9a4d', window: '#c9884c', flame: '#ffd27a' };

const plain = (color, options = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...options });
const lit = (color) => new THREE.MeshBasicMaterial({ color });
const plaster = (color) => scannedMaterial('plastered_wall', { color, metres: 3, normalStrength: .65, grime: .5 });
const qingshi = () => stoneMaterial({ metres: 2, grime: .3 });

// Material name in the model → the surface it gets. Sheets such as roof
// boarding are modelled one-sided, so everything is drawn on both faces.
const SURFACES = {
  Tile: () => plain(TILE_TINT, { roughness: .6, vertexColors: true }),
  Tile_Dark: () => plain('#7d3c2a', { roughness: .7, vertexColors: true }),
  Tile_End: () => plain('#7d3c2a', { roughness: .7 }),
  Ridge: () => plaster('#8a857c'),
  Vermilion: () => agedTempleMaterial('vermilion'),
  Vermilion_Lacquer: () => agedTempleMaterial('vermilion'),
  Hall_Vermilion: () => agedTempleMaterial('vermilion'),
  Hall_Lacquer: () => agedTempleMaterial('vermilion'),
  Jade: () => agedTempleMaterial('jade'),
  Hall_Jade: () => agedTempleMaterial('jade'),
  Gold: () => agedTempleMaterial('gold'),
  Hall_Gold: () => agedTempleMaterial('gold'),
  Timber: () => agedTempleMaterial('timber'),
  Hall_Timber: () => agedTempleMaterial('timber'),
  Ceiling: () => scannedMaterial('dark_wood', { color: '#5e4a38', metres: 2.5, normalStrength: .35 }),
  Stone: () => ashlarMaterial(),
  Hall_Stone: () => ashlarMaterial(),
  Paving: () => pavingMaterial(),
  Floor: () => stoneMaterial({ tiles: 2, metres: 2.4 }),
  Lawn: () => lawnMaterial(),
  Wall: () => plaster('#7a2c22'),
  Gable: () => plaster('#84362a'),
  Bluestone: qingshi,
  Dragon_Stone: qingshi,
  Rock: qingshi,
  Dragon_Jade: () => plain('#1f6a58', { roughness: .45 }),
  Ochre: () => plain('#8a6a2a'),
  Bronze: () => plain('#5a4326', { roughness: .45, metalness: .8 }),
  Cloth: () => plain('#84221b', { roughness: 1 }),
  Dark: () => plain('#100d0b'),
  Bark: () => plain('#1a120d', { roughness: 1 }),
  Leaf: () => plain('#14261a', { roughness: 1 }),
  Needle: () => plain('#10221a', { roughness: 1 }),
  Glow: () => lit(GLOW.lantern),
  Window: () => lit(GLOW.window),
  Flame: () => lit(GLOW.flame),
};

function muralMaterial() {
  const painting = new THREE.TextureLoader().load(MURAL);
  painting.colorSpace = THREE.SRGBColorSpace;
  painting.wrapS = THREE.MirroredRepeatWrapping; // every repeat is flipped, so the wall has no seams
  painting.anisotropy = 8;
  painting.flipY = false; // glTF texture coordinates
  return new THREE.MeshStandardMaterial({ color: MURAL_TINT, map: painting, roughness: 1, side: THREE.DoubleSide });
}

function dress(root) {
  const surfaces = new Map([['Mural', muralMaterial()]]);
  const unknown = new Set();
  root.traverse((object) => {
    if (!object.isMesh) return;
    const name = object.material.name.replace(/\.\d+$/, '');
    if (!surfaces.has(name)) {
      if (!SURFACES[name]) unknown.add(name);
      const surface = (SURFACES[name] ?? (() => plain('#6b5a4c')))();
      surface.side = THREE.DoubleSide;
      surfaces.set(name, surface);
    }
    object.material = surfaces.get(name);
    object.frustumCulled = !object.isInstancedMesh; // instanced parts span the whole precinct
  });
  if (unknown.size) console.warn('Temple model: no surface defined for', [...unknown]);
}

/**
 * Load the modelled temple into the scene, with the night sky and hills round it.
 * @param {object} context
 * @param {THREE.Scene} context.scene
 * @param {import('three/addons/loaders/GLTFLoader.js').GLTFLoader} context.loader
 * @returns {{ exterior: { setExterior: (amount: number) => void }, ready: Promise<THREE.Object3D> }}
 */
export function loadBuiltTemple({ scene, loader }) {
  buildBackdrop({ scene, groundY: GROUND_Y });
  const ready = loader.loadAsync(MODEL).then((gltf) => {
    dress(gltf.scene);
    scene.add(gltf.scene);
    return gltf.scene;
  });
  ready.catch((error) => console.error('Temple model could not load', error));
  return { exterior: lightExterior(scene), ready };
}
