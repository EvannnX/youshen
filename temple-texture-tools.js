// Small procedural-texture helpers for the temple materials.
// Everything tiles seamlessly and is deterministic, so surfaces never flicker
// between visits.

export function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 0) / 4294967296;
  };
}

function latticeValue(ix, iy, periodX, periodY, salt) {
  const x = ((ix % periodX) + periodX) % periodX;
  const y = ((iy % periodY) + periodY) % periodY;
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Tileable value noise with `cellsX` × `cellsY` lattice cells across the texture. */
function valueNoise(x, y, size, cellsX, cellsY, salt) {
  const fx = (x / size) * cellsX, fy = (y / size) * cellsY;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = smooth(fx - ix), ty = smooth(fy - iy);
  const a = latticeValue(ix, iy, cellsX, cellsY, salt), b = latticeValue(ix + 1, iy, cellsX, cellsY, salt);
  const c = latticeValue(ix, iy + 1, cellsX, cellsY, salt), d = latticeValue(ix + 1, iy + 1, cellsX, cellsY, salt);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/**
 * Tileable fractal noise in 0..1. Pass a different `cellsY` to stretch the
 * pattern (wood grain runs along the fewer-cells axis).
 */
export function fbm(x, y, size, cells, octaves, cellsY = cells) {
  let sum = 0, amplitude = .5, total = 0;
  for (let octave = 0; octave < octaves; octave++) {
    sum += valueNoise(x, y, size, cells << octave, cellsY << octave, octave + 1) * amplitude;
    total += amplitude;
    amplitude *= .5;
  }
  return sum / total;
}

/** Tangent-space normal map canvas from a tiling height field (Float32Array, 0..1). */
export function normalMapFromHeight(height, size, strength) {
  const { canvas, ctx } = makeCanvas(size);
  const pixels = ctx.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
    const inverse = 1 / Math.hypot(dx, dy, 1);
    const i = (y * size + x) * 4;
    pixels.data[i] = (dx * inverse * .5 + .5) * 255;
    pixels.data[i + 1] = (dy * inverse * .5 + .5) * 255;
    pixels.data[i + 2] = (inverse * .5 + .5) * 255;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}
