import * as THREE from 'three';
import { agedTempleMaterial, ashlarMaterial, foliageMaterial, lawnMaterial, pavingMaterial, scannedMaterial, stoneMaterial } from './temple-materials.js?v=20261219-warm';
import { lightExterior } from './temple-facade.js?v=20261219-warm';
import { buildBackdrop } from './temple-surroundings.js?v=20261219-warm';
import { loadBakedLight, withBakedLight } from './temple-baked-light.js?v=20261219-warm';

// The temple modelled in Blender (blender/build_hall.py, exported by
// blender/export_glb.py): hall inside and out, gateway, towers, pagoda, garden.
// The file carries geometry and material names only. Each name is given one
// of the site's own materials here, mapped by world metres like the rest.

const MODEL = 'assets/temple-built/temple.glb?v=20261215-g2';
const MURAL = 'assets/temple-textures/taoist-mural-fresco-v1.jpg';
const GROUND_Y = -3.72;
const MURAL_TINT = '#8d7c69'; // lamplit and smoke-darkened, not freshly printed
const TILE_TINT = '#b4573a';
const GLOW = { lantern: '#ff9a4d', window: '#c9884c', flame: '#ffd27a', ember: '#ff4a12' };

// The hall's dressing (blender/dressing.py): candles, censers, offerings, the paper and ash at the door.
// Colour as modelled there, in linear light, with roughness and metalness.
const DRESSING = {
  Dress_Wax: [.34, .018, .016, .42, 0], Dress_Wick: [.02, .016, .014, .9, 0], Dress_Ash: [.06, .057, .054, 1, 0],
  Dress_Incense: [.2, .07, .04, .9, 0], Dress_Porcelain: [.72, .7, .64, .22, 0], Dress_Citrus: [.72, .27, .025, .5, 0],
  Dress_Cake: [.5, .33, .15, .75, 0], Dress_Straw: [.4, .29, .14, .92, 0], Dress_Gold_Paper: [.72, .52, .18, .48, .55],
  Dress_Red_Paper: [.52, .035, .03, .85, 0], Dress_Pewter: [.27, .27, .26, .5, .9], Dress_Rack_Timber: [.06, .03, .02, .6, 0],
};
// The page's lamps are far brighter than the candlelight these things stand in, so they are shown darker.
const DRESSING_DIM = .4;
const dressed = ([red, green, blue, roughness, metalness]) =>
  new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(red, green, blue).multiplyScalar(DRESSING_DIM), roughness, metalness });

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
  Bark: () => scannedMaterial('dark_wood', { color: '#6b5240', metres: 1.4, normalStrength: 1 }),
  Leaf: () => foliageMaterial('#3f6034'),
  Needle: () => foliageMaterial('#34543a'),
  Glow: () => lit(GLOW.lantern),
  Window: () => lit(GLOW.window),
  Flame: () => lit(GLOW.flame),
  Dress_Flame: () => lit(GLOW.flame),
  Dress_Ember: () => lit(GLOW.ember),
  ...Object.fromEntries(Object.entries(DRESSING).map(([name, spec]) => [name, () => dressed(spec)])),
};

function muralMaterial() {
  const painting = new THREE.TextureLoader().load(MURAL);
  painting.colorSpace = THREE.SRGBColorSpace;
  painting.wrapS = THREE.MirroredRepeatWrapping; // every repeat is flipped, so the wall has no seams
  painting.anisotropy = 8;
  painting.flipY = false; // glTF texture coordinates
  return new THREE.MeshStandardMaterial({ color: MURAL_TINT, map: painting, roughness: 1, side: THREE.DoubleSide });
}

function dress(root, light) {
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
    if (light && object.userData.baked) wearBakedLight(object, name, surfaces, light);
    object.frustumCulled = !object.isInstancedMesh; // instanced parts span the whole precinct
  });
  if (unknown.size) console.warn('Temple model: no surface defined for', [...unknown]);
}

/** Surfaces the baked light covers wear their own copy of the material, lit by that picture alone. */
function wearBakedLight(object, name, surfaces, light) {
  const key = `${name}|baked`;
  if (!surfaces.has(key)) surfaces.set(key, withBakedLight(surfaces.get(name), light, name));
  object.material = surfaces.get(key);
  // The light's coordinates are the mesh's last set: its only one, or the one after the mural's own.
  object.geometry.setAttribute('bakeUv', object.geometry.attributes.uv1 ?? object.geometry.attributes.uv);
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
  const ready = Promise.all([loader.loadAsync(MODEL), loadBakedLight()]).then(([gltf, light]) => {
    dress(gltf.scene, light);
    scene.add(gltf.scene);
    return gltf.scene;
  });
  ready.catch((error) => console.error('Temple model could not load', error));
  return { exterior: lightExterior(scene), ready };
}
