// The shape of the lips while the deity speaks, read from the colour of the voice.
// A bright, hissing sound (i, s, x, sh, q) is made with the lips drawn wide and the teeth near
// together; a dark, round one (o, u, ü) with the lips gathered and pushed forward.
// For each step of the decoded voice: of the energy above the voice's pitch (300 Hz), how much
// lies above 1.5 kHz. Measured against the sentence's own middle value, so that a deep voice and
// a light one read alike: well above it is wide, below it round. `spread` runs from -1 (round)
// through 0 to 1 (wide). Tuned on the Doubao voices of 关帝 and 赵世子.

export const LIPS = {
  frame: 0.01,          // seconds per step, as mouth.js's loudness envelope
  pitchHz: 300,         // energy above this is the mouth's, not the voice's pitch
  brightHz: 1500,       // energy above this is the brightness of i and the hiss of s, x, sh
  wide: [0.6, 1.8],     // natural-log steps above the sentence's middle: neutral, then fully wide
  round: [0.15, 0.6],   // and below it: neutral, then fully round
  quiet: 0.012,         // a step quieter than this keeps the lips at rest
  attack: 0.05,         // seconds for the lips to take a new shape
  release: 0.12,        // and to let it go
  narrows: 0.3,         // a wide shape closes the jaw this much: i and s are said with the teeth near
};

const ramp = (x, [from, to]) => Math.min(1, Math.max(0, (x - from) / (to - from)));
const poleFor = (hz, sampleRate) => Math.exp((-2 * Math.PI * hz) / sampleRate);
const TINY = 1e-12;

/** Per step: the RMS level and the log share of the energy above pitchHz that lies above brightHz. */
function measure(samples, sampleRate, { frame, pitchHz, brightHz }) {
  const step = Math.max(1, Math.round(sampleRate * frame));
  const count = Math.ceil(samples.length / step);
  const level = new Float32Array(count);
  const brightness = new Float32Array(count);
  const aPitch = poleFor(pitchHz, sampleRate);
  const aBright = poleFor(brightHz, sampleRate);
  let belowPitch = 0;
  let belowBright = 0;
  for (let f = 0; f < count; f++) {
    let all = 0;
    let mouth = 0;
    let bright = 0;
    const end = Math.min(samples.length, (f + 1) * step);
    for (let i = f * step; i < end; i++) {
      const x = samples[i];
      belowPitch = aPitch * belowPitch + (1 - aPitch) * x;
      belowBright = aBright * belowBright + (1 - aBright) * x;
      all += x * x;
      mouth += (x - belowPitch) ** 2;
      bright += (x - belowBright) ** 2;
    }
    level[f] = Math.sqrt(all / Math.max(1, end - f * step));
    brightness[f] = Math.log(Math.max(bright, TINY) / Math.max(mouth, TINY));
  }
  return { level, brightness };
}

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

/**
 * The voice's shape, step by step: { level, spread }, one value per frame.
 * level is the step's RMS; spread is -1 (round) to 1 (wide), and 0 where the voice is quiet.
 */
export function voiceShape(samples, sampleRate, options = LIPS) {
  const { level, brightness } = measure(samples, sampleRate, options);
  const voiced = brightness.filter((_, f) => level[f] >= options.quiet);
  const middle = median(voiced);
  const spread = brightness.map((b, f) => (level[f] < options.quiet
    ? 0
    : ramp(b - middle, options.wide) - ramp(middle - b, options.round)));
  return { level, spread };
}

/** The value of a per-frame track at time t, or 0 outside it. */
export function trackAt(track, t, frame = LIPS.frame) {
  const f = Math.floor(t / frame);
  return f >= 0 && f < track.length ? track[f] : 0;
}

/** Move toward a lip shape, faster when taking one than when letting it go. */
export function approachShape(current, target, dt, { attack, release } = LIPS) {
  const tau = Math.abs(target) > Math.abs(current) ? attack : release;
  return target + (current - target) * Math.exp(-dt / tau);
}

// A lively mouth opens less than the jaw alone did (a carved face gapes easily), and within a
// phrase the lips stay a little apart instead of shutting between every syllable.
export const SPEAKING = {
  scale: 0.85,   // share of the jaw's full opening the loudest syllable reaches
  hold: 0.12,    // the parting kept between syllables of one phrase
  holdFor: 0.2,  // seconds of quiet after which the phrase is over and the lips close
};

/** The jaw's opening for a lively mouth: scaled down, and held a little apart within a phrase. */
export function speakingOpen(open, quietSeconds, { scale, hold, holdFor } = SPEAKING) {
  const scaled = open * scale;
  return quietSeconds < holdFor ? Math.max(scaled, hold) : scaled;
}

/** How open the jaw is once the lips' shape is taken into account. */
export function shapedOpen(open, spread, { narrows } = LIPS) {
  return open * (1 - narrows * Math.max(spread, 0));
}
