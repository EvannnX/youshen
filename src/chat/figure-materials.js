// Materials the figure is drawn with on this page.
// The scan: hard lacquer over paint, a soft sheen with a thin coat on top, no ageing (the
// figure is a few years old). The lining of the lips and the mouth behind them carry a depth
// in their UVs (0 at the parting, 1 deepest) and darken from red to near black along it;
// the mouth glows faintly instead of taking light, so the opening is never a flat black hole.
// Colours are the ones blender/talking_head.py renders its review frames with (INNER_COLOURS).
import * as THREE from 'three';

export const INNER_COLOURS = {
  LipInner: ['#661a14', '#3d100b'],
  // Darker than Blender's: the page shows it untouched by tone mapping, while the red around it
  // is compressed, so Blender's values read as a brown third lip. Seen through the parted lips it
  // should sit a little below the closed parting line.
  MouthInterior: ['#4a0906', '#2a0504'],
};
const LACQUER = { roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.32 };
const GRADIENT_TEXELS = 64;
const LINING_GLOW = 0.9;

const srgb = (hex) => new THREE.Color(hex).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);

function gradient([near, far]) {
  const a = srgb(near);
  const b = srgb(far);
  const data = new Uint8Array(GRADIENT_TEXELS * 4);
  for (let i = 0; i < GRADIENT_TEXELS; i++) {
    const t = i / (GRADIENT_TEXELS - 1); // mixed in sRGB, as Blender's colour ramp is
    data.set(['r', 'g', 'b'].map((k) => Math.round((a[k] + (b[k] - a[k]) * t) * 255)).concat(255), i * 4);
  }
  const texture = new THREE.DataTexture(data, GRADIENT_TEXELS, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function lacquer(source) {
  return new THREE.MeshPhysicalMaterial({
    name: source.name,
    map: source.map,
    normalMap: source.normalMap,
    roughness: LACQUER.roughness,
    metalness: 0,
    clearcoat: LACQUER.clearcoat,
    clearcoatRoughness: LACQUER.clearcoatRoughness,
  });
}

const DRESS = {
  // The lining sits in the shadow of the upper lip, where no lamp reaches; like a real lip it
  // still shows its red there, so it gives off a little light of its own.
  LipInner: () => {
    const shade = gradient(INNER_COLOURS.LipInner);
    return new THREE.MeshStandardMaterial({
      name: 'LipInner', map: shade, emissiveMap: shade, emissive: 0xffffff, emissiveIntensity: LINING_GLOW,
      roughness: 0.8, metalness: 0, side: THREE.DoubleSide,
    });
  },
  MouthInterior: () => new THREE.MeshBasicMaterial({
    // shown as painted, so the exposure never crushes the inside of the mouth to black
    name: 'MouthInterior', map: gradient(INNER_COLOURS.MouthInterior), fog: false, toneMapped: false,
  }),
};

/** Replace the file's materials with the page's own, by name; the rest become lacquer. */
export function dressFigure(model) {
  const made = new Map();
  model.traverse((node) => {
    if (!node.isMesh) return;
    const source = node.material;
    if (!made.has(source)) made.set(source, DRESS[source.name]?.() ?? lacquer(source));
    node.material = made.get(source);
    source.dispose();
  });
}
