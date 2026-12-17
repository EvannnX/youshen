// How far the jaw opens while the deity speaks.
// From audio: the loudness of the voice, read from the decoded sound a little ahead of what is
// heard (a mouth moves before its sound arrives), smoothed so the jaw rises and settles gently.
// Without audio (the browser's own voice gives none): a syllable plan from the text itself,
// one opening per Han character, a slight parting held through each phrase, shut at punctuation.

export const MOUTH = {
  maxDegrees: 8,     // peaks of about 7 degrees read as speech at the near shot; 12 looks like a shout
  attack: 0.07,      // seconds for the jaw to follow a rising voice
  release: 0.14,     // and to settle as it falls
  lead: 0.06,        // the jaw moves this many seconds before the sound it makes
  floor: 0.015,      // voice level heard as silence
  ceiling: 0.2,      // voice level that opens the jaw fully
  phrase: 0.2,       // the lips stay this far apart between syllables of one phrase
  frame: 0.01,       // seconds per step of a loudness envelope
};
const PHRASE_GAP = 0.1; // a silence longer than this ends a phrase

const PAUSES = { '，': 0.16, '、': 0.12, ',': 0.16, '；': 0.3, '：': 0.24, '。': 0.38, '！': 0.38, '？': 0.4, '.': 0.38, '!': 0.38, '?': 0.4, '…': 0.4 };

export function clamp01(x) {
  return Math.min(1, Math.max(0, x));
}

/** Map an RMS voice level to how open the mouth is, 0 to 1. */
export function openness(level, { floor, ceiling } = MOUTH) {
  return clamp01((level - floor) / (ceiling - floor)) ** 0.7;
}

/** Move toward the target, quickly when opening and slower when closing. */
export function approach(current, target, dt, { attack, release } = MOUTH) {
  const tau = target > current ? attack : release;
  return target + (current - target) * Math.exp(-dt / tau);
}

/** Loudness (RMS) of a run of audio samples, step by step. */
export function loudness(samples, sampleRate, frame = MOUTH.frame) {
  const step = Math.max(1, Math.round(sampleRate * frame));
  const levels = new Float32Array(Math.ceil(samples.length / step));
  for (let f = 0; f < levels.length; f++) {
    let sum = 0;
    const end = Math.min(samples.length, (f + 1) * step);
    for (let i = f * step; i < end; i++) sum += samples[i] * samples[i];
    levels[f] = Math.sqrt(sum / Math.max(1, end - f * step));
  }
  return levels;
}

/** The loudness at time t (seconds), or silence outside the recording. */
export function loudnessAt(levels, t, frame = MOUTH.frame) {
  const f = Math.floor(t / frame);
  return f >= 0 && f < levels.length ? levels[f] : 0;
}

const isHan = (ch) => /\p{Script=Han}/u.test(ch);

/**
 * A timeline of syllables for text spoken at `charsPerSecond`.
 * Each entry: { start, end, peak, index } in seconds; index is the character it belongs to.
 */
export function syllablePlan(text, { charsPerSecond = 4.2 } = {}) {
  const plan = [];
  const step = 1 / charsPerSecond;
  let t = 0;
  let latin = 0;
  [...text].forEach((ch, index) => {
    if (PAUSES[ch] !== undefined) {
      t += PAUSES[ch];
      latin = 0;
    } else if (isHan(ch) || /\d/.test(ch)) {
      plan.push({ start: t, end: t + step, peak: 0.3 + 0.55 * pseudoRandom(ch.codePointAt(0) + index), index });
      t += step;
    } else if (/[A-Za-z]/.test(ch)) {
      latin += 1;
      if (latin % 3 === 1) {
        plan.push({ start: t, end: t + step * 0.8, peak: 0.3 + 0.5 * pseudoRandom(index), index });
        t += step * 0.8;
      }
    } else {
      latin = 0;
    }
  });
  return plan;
}

/** How open the mouth is at time t in a syllable plan: each syllable rises and falls once,
 *  and within a phrase the lips never quite close. */
export function planOpenness(plan, t, { phrase } = MOUTH) {
  for (let i = 0; i < plan.length; i++) {
    const s = plan[i];
    if (t < s.start) {
      const previous = plan[i - 1];
      return previous && s.start - previous.end < PHRASE_GAP ? phrase : 0;
    }
    if (t <= s.end) {
      const rise = s.peak * Math.sin(Math.PI * (t - s.start) / (s.end - s.start)) ** 0.8;
      // the half of a syllable that meets a neighbour in the same phrase never shuts
      const neighbour = t > (s.start + s.end) / 2 ? plan[i + 1] : plan[i - 1];
      const joined = neighbour && Math.max(neighbour.start - s.end, s.start - neighbour.end) < PHRASE_GAP;
      return joined ? Math.max(rise, phrase) : rise;
    }
  }
  return 0;
}

/** Characters of the text already spoken at time t, for revealing subtitles in step. */
export function spokenLength(text, plan, t) {
  const last = plan.filter((s) => s.start <= t).at(-1);
  if (!last) return 0;
  const done = t >= (plan.at(-1)?.end ?? 0);
  return done ? [...text].length : last.index + 1;
}

export function planDuration(plan) {
  return plan.at(-1)?.end ?? 0;
}

function pseudoRandom(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}
