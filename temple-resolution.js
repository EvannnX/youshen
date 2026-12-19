// Keeps the hall moving smoothly on a weaker graphics card: when frames stay slow, the picture is
// drawn a little less finely. It only ever steps down, so it does not waver between two sizes.

const SLOW_FRAME_MS = 24; // under about 42 frames a second
const FRAMES_JUDGED = 45;
const STEP = .25, LOWEST = .75;
const PAUSE_MS = 250; // longer than this is a pause (a hidden tab, a download), not a slow card

/**
 * @param {import('three').WebGLRenderer} renderer
 * @param {number} highest the pixel ratio to start from
 */
export function createResolution(renderer, highest) {
  let ratio = highest, total = 0, count = 0;
  renderer.setPixelRatio(ratio);
  return {
    /** Judge one frame; `isSteady` is false while models are still being prepared. */
    judge(frameMs, isSteady) {
      if (!isSteady || frameMs > PAUSE_MS) { total = 0; count = 0; return; }
      total += frameMs; count += 1;
      if (count < FRAMES_JUDGED) return;
      const average = total / count;
      total = 0; count = 0;
      if (average <= SLOW_FRAME_MS || ratio <= LOWEST) return;
      ratio = Math.max(LOWEST, ratio - STEP);
      renderer.setPixelRatio(ratio);
    },
  };
}
