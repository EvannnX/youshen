// The sound of the hall around him. His voice carries a little of a stone temple's reverberation,
// and the temple's own music plays low beneath it, lower still while he speaks, so it never
// covers a word. The browser's fallback voice cannot be routed here; only the cloud voice is.

export const HALL = {
  reverb: { seconds: 2.6, preDelay: 0.025, damping: 2.2 }, // a tall hall of stone and lacquered wood
  wet: 0.16,                                 // heard from in front of the figure: mostly direct sound
  warmth: { frequency: 170, gain: 2.5 },     // a little more chest
  air: { frequency: 7000, gain: -2.5 },      // a little less of the synthetic sheen on top
};

export const MUSIC = {
  level: 0.49,       // between his answers the music sits back (70% of the earlier 0.7)
  ducked: 0.065,     // while he speaks: the music (mean -10.8 dBFS) sits 12 dB under his voice (about -22 dBFS)
  duckSeconds: 0.12, // time constant going down: out of the way before his first word lands
  riseSeconds: 1.4,  // and coming back once he has fallen quiet
  holdSeconds: 1.8,  // the pause between two of his sentences is not quiet
  fadeInSeconds: 6,
  tick: 100,         // ms between checks on whether he is speaking
};

/** The music level to aim for: low while he speaks and for a moment after. */
export function musicTarget({ speaking, quietFor }) {
  return speaking || quietFor < MUSIC.holdSeconds ? MUSIC.ducked : MUSIC.level;
}

/** Envelope of a hall's reverberation at time t: silent before the first reflection, -60 dB at `seconds`. */
export function reverbEnvelope(t, { seconds, preDelay } = HALL.reverb) {
  return t < preDelay ? 0 : Math.exp((-6.9 * (t - preDelay)) / seconds);
}

/** A stereo impulse response: decaying noise whose highs die away faster than its lows. */
export function hallImpulse(context, reverb = HALL.reverb, random = Math.random) {
  const rate = context.sampleRate;
  const length = Math.round(rate * (reverb.seconds + reverb.preDelay));
  const impulse = context.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smoothed = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const brightness = 0.08 + 0.92 * Math.exp(-reverb.damping * t);
      smoothed += (random() * 2 - 1 - smoothed) * brightness;
      data[i] = smoothed * reverbEnvelope(t, reverb);
    }
  }
  return impulse;
}

/** Where his voice goes in: warmed, then heard directly and through the hall. */
export function createHall(context) {
  const input = context.createGain();
  const warmth = Object.assign(context.createBiquadFilter(), { type: 'lowshelf' });
  warmth.frequency.value = HALL.warmth.frequency;
  warmth.gain.value = HALL.warmth.gain;
  const air = Object.assign(context.createBiquadFilter(), { type: 'highshelf' });
  air.frequency.value = HALL.air.frequency;
  air.gain.value = HALL.air.gain;
  const reverb = context.createConvolver();
  reverb.buffer = hallImpulse(context);
  const wet = context.createGain();
  wet.gain.value = HALL.wet;
  input.connect(warmth).connect(air);
  air.connect(context.destination);
  air.connect(reverb).connect(wet).connect(context.destination);
  return input;
}

/** The temple's music, started from a gesture, kept under his voice. */
export function createMusic(context, element, isSpeaking) {
  const gain = context.createGain();
  gain.gain.value = 0;
  context.createMediaElementSource(element).connect(gain).connect(context.destination);
  let started = false;
  let muted = false;
  let target = 0;
  let lastSpoke = -Infinity;
  let timer = 0;

  const aim = (level, seconds) => {
    if (level === target) return;
    target = level;
    gain.gain.setTargetAtTime(level, context.currentTime, seconds / 3);
  };
  const follow = () => {
    const now = context.currentTime;
    const speaking = isSpeaking();
    if (speaking) lastSpoke = now;
    const next = musicTarget({ speaking, quietFor: now - lastSpoke });
    aim(next, next < target ? MUSIC.duckSeconds * 3 : MUSIC.riseSeconds * 3);
  };
  const play = () => element.play().catch((error) => console.warn('hall music did not start', error));

  return {
    start() {
      if (started) return;
      started = true;
      if (muted) return;
      play();
      aim(isSpeaking() ? MUSIC.ducked : MUSIC.level, MUSIC.fadeInSeconds);
      timer = setInterval(follow, MUSIC.tick);
    },
    setMuted(value) {
      muted = value;
      if (!started) return;
      if (muted) {
        clearInterval(timer);
        element.pause();
        return;
      }
      play();
      clearInterval(timer);
      timer = setInterval(follow, MUSIC.tick);
    },
  };
}
