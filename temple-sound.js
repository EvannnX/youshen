// Sound for the temple: a synthesised score for the opening globe shot
// (drone, plucked pentatonic line, falling wind, gong and drum), then a
// cross-fade into the recorded hall music.
//
// Browsers keep a page silent until the visitor first touches it. `ready`
// resolves when sound is actually allowed, so the opening can wait for it
// instead of playing mute.

const MUSIC_LEVEL = 1;
const SCORE_LEVEL = .9;
const MUSIC_FADE_IN = 3.5; // seconds
const SCORE_FADE_OUT = 4.5;
const REVERB_SECONDS = 3.8;
const DRONE_NOTES = [73.42, 110, 146.83]; // D2 A2 D3
// D pentatonic line for the plucked voice: [seconds from start, Hz]
const MELODY = [
  [.6, 293.66], [1.9, 440], [3.1, 392], [4.5, 587.33], [5.6, 493.88], [6.8, 440],
  [8.0, 659.25], [9.0, 587.33], [10.3, 440], [11.4, 392], [12.6, 293.66], [13.9, 440],
  [15.0, 587.33], [16.2, 493.88], [17.3, 392], [18.5, 440], [19.6, 293.66],
];
const GONG_PARTIALS = [1, 1.48, 2.02, 2.74, 3.76, 4.9];
const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend'];

function noiseBuffer(ctx, seconds) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/** A plain hall reverb: decaying noise as the impulse response. */
function reverb(ctx) {
  const length = Math.floor(ctx.sampleRate * REVERB_SECONDS);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.6;
  }
  const node = ctx.createConvolver(); node.buffer = impulse;
  return node;
}

/** Gain that rises to `peak` then decays to silence, starting at `at`. */
function envelope(ctx, at, peak, attack, decay) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(.0001, at + attack + decay);
  return gain;
}

function tone(ctx, out, { at, frequency, type = 'sine', peak, attack, decay, bendTo }) {
  const oscillator = ctx.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  if (bendTo) oscillator.frequency.exponentialRampToValueAtTime(bendTo, at + attack + decay * .6);
  oscillator.connect(envelope(ctx, at, peak, attack, decay)).connect(out);
  oscillator.start(at); oscillator.stop(at + attack + decay + .1);
}

const instruments = {
  /** Plucked string: bright attack, quick decay, a quieter octave above. */
  pluck(ctx, out, at, frequency) {
    tone(ctx, out, { at, frequency, type: 'triangle', peak: .2, attack: .006, decay: 2.2 });
    tone(ctx, out, { at, frequency: frequency * 2, peak: .05, attack: .004, decay: .9 });
  },
  /** Temple gong: inharmonic partials, the high ones dying first. */
  gong(ctx, out, at, frequency, level = 1) {
    GONG_PARTIALS.forEach((ratio, i) => tone(ctx, out, {
      at, frequency: frequency * ratio, peak: level * .26 / (i + 1), attack: .012, decay: 7 / (1 + i * .6),
      bendTo: frequency * ratio * .985,
    }));
  },
  /** Big drum: a pitch-dropping thump with a short skin slap. */
  drum(ctx, out, at, level = 1) {
    tone(ctx, out, { at, frequency: 96, peak: level * .9, attack: .004, decay: .9, bendTo: 42 });
    const slap = ctx.createBufferSource(); slap.buffer = noiseBuffer(ctx, .12);
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 900;
    slap.connect(filter).connect(envelope(ctx, at, level * .35, .002, .1)).connect(out);
    slap.start(at);
  },
  /** Clear bell for the mark on the map. */
  bell(ctx, out, at) {
    tone(ctx, out, { at, frequency: 1174.66, peak: .12, attack: .004, decay: 2.6 });
    tone(ctx, out, { at, frequency: 1760, peak: .05, attack: .004, decay: 1.6 });
  },
  /** Wind: band-passed noise sweeping between two pitches. */
  wind(ctx, out, { at, seconds, from, to, peak }) {
    const source = ctx.createBufferSource(); source.buffer = noiseBuffer(ctx, 2); source.loop = true;
    const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = .8;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + seconds * .85);
    gain.gain.linearRampToValueAtTime(0, at + seconds + .5);
    source.connect(filter).connect(gain).connect(out);
    source.start(at); source.stop(at + seconds + .6);
  },
};

function startDrone(ctx, out, at) {
  const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
  const swell = ctx.createGain();
  swell.gain.setValueAtTime(0, at); swell.gain.linearRampToValueAtTime(.16, at + 3);
  filter.connect(swell).connect(out);
  return DRONE_NOTES.flatMap((frequency) => [-4, 4].map((cents) => {
    const oscillator = ctx.createOscillator();
    oscillator.type = 'sawtooth'; oscillator.frequency.value = frequency; oscillator.detune.value = cents;
    oscillator.connect(filter); oscillator.start(at);
    return oscillator;
  }));
}

function silentSoundscape(music) {
  // No Web Audio: fall back to the plain music element and no score.
  const start = () => music.play().catch(() => {});
  return { ready: Promise.resolve(), cue(name) { if (name === 'arrive') start(); }, enterTemple: start, get muted() { return music.paused; }, setMuted(muted) { if (muted) music.pause(); else start(); } };
}

/**
 * @param {HTMLAudioElement} music the recorded hall music
 */
export function createSoundscape(music) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return silentSoundscape(music);

  const ctx = new AudioContextClass();
  const master = ctx.createGain(); master.connect(ctx.destination);
  const musicGain = ctx.createGain(); musicGain.gain.value = 0;
  ctx.createMediaElementSource(music).connect(musicGain).connect(master);
  const score = ctx.createGain(); score.gain.value = SCORE_LEVEL;
  const hall = reverb(ctx); const wet = ctx.createGain(); wet.gain.value = .5;
  score.connect(master); score.connect(hall).connect(wet).connect(master);
  const state = { muted: false, inTemple: false, drone: [] };

  const ready = new Promise((resolve) => {
    const check = () => { if (ctx.state === 'running') { cleanup(); resolve(); } };
    const unlock = () => ctx.resume().then(check).catch(() => {});
    const cleanup = () => { UNLOCK_EVENTS.forEach((name) => removeEventListener(name, unlock)); ctx.removeEventListener('statechange', check); };
    UNLOCK_EVENTS.forEach((name) => addEventListener(name, unlock, { passive: true }));
    ctx.addEventListener('statechange', check);
    unlock();
  });

  function playMusic() {
    if (state.muted) return;
    music.play().catch((error) => console.warn('Temple music could not start', error));
  }

  function enterTemple() {
    if (state.inTemple) return;
    state.inTemple = true;
    const now = ctx.currentTime;
    score.gain.cancelScheduledValues(now);
    score.gain.setValueAtTime(score.gain.value, now);
    score.gain.linearRampToValueAtTime(0, now + SCORE_FADE_OUT);
    state.drone.forEach((oscillator) => oscillator.stop(now + SCORE_FADE_OUT + .1));
    musicGain.gain.setValueAtTime(0, now);
    musicGain.gain.linearRampToValueAtTime(MUSIC_LEVEL, now + MUSIC_FADE_IN);
    ready.then(playMusic);
  }

  const cues = {
    /** The globe shot begins: drone, melody and the long fall. */
    start(beat) {
      const now = ctx.currentTime + .05;
      state.drone = startDrone(ctx, score, now);
      MELODY.forEach(([offset, frequency]) => instruments.pluck(ctx, score, now + offset, frequency));
      instruments.wind(ctx, score, { at: now + 1, seconds: beat.travel - 4, from: 160, to: 1300, peak: .085 });
    },
    /** Arriving over a named stage (China, Fujian): one low plucked note. */
    stage() { instruments.pluck(ctx, score, ctx.currentTime + .05, 146.83); },
    mark() { instruments.bell(ctx, score, ctx.currentTime + .05); },
    dive(beat) {
      const now = ctx.currentTime;
      instruments.wind(ctx, score, { at: now, seconds: beat.dive, from: 300, to: 3200, peak: .2 });
      instruments.drum(ctx, score, now + beat.dive * .55, .7);
    },
    /** The temple appears: gong and drum, then the hall music takes over. */
    arrive() {
      const now = ctx.currentTime + .05;
      instruments.gong(ctx, master, now, 98);
      instruments.drum(ctx, master, now, 1);
      instruments.drum(ctx, master, now + .9, .6);
      enterTemple();
    },
    /** The doors swing open. */
    doors() {
      const now = ctx.currentTime + .05;
      instruments.drum(ctx, master, now, .9);
      instruments.gong(ctx, master, now + .3, 73.42, .7);
      instruments.wind(ctx, master, { at: now, seconds: 4.5, from: 90, to: 240, peak: .12 });
    },
  };

  return {
    ready,
    cue(name, beat) { if (ctx.state === 'running') cues[name]?.(beat); else if (name === 'arrive') enterTemple(); },
    enterTemple,
    get muted() { return state.muted; },
    setMuted(muted) {
      state.muted = muted;
      master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, .08);
      if (!state.inTemple) return;
      if (muted) music.pause(); else playMusic();
    },
  };
}
