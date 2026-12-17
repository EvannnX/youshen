// The sound of two wooden blocks landing on a stone floor, made on the spot: no file to load.

const KNOCK = { seconds: 0.09, gap: 0.11, band: [900, 2400], gain: 0.5 };

function knock(context, at, pitch) {
  const length = Math.ceil(context.sampleRate * KNOCK.seconds);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.12));
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = KNOCK.band[0] + (KNOCK.band[1] - KNOCK.band[0]) * pitch;
  filter.Q.value = 6;
  const gain = context.createGain();
  gain.gain.value = KNOCK.gain;
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(at);
}

/** Two knocks and a smaller bounce, as the pair of blocks lands. */
export function clack(context) {
  if (!context) return;
  const t = context.currentTime + 0.02;
  knock(context, t, 0.35);
  knock(context, t + KNOCK.gap * (0.7 + Math.random() * 0.6), 0.55);
  knock(context, t + KNOCK.gap * 2.2, 0.45);
}
