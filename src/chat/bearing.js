// How the whole figure carries itself while it speaks. A 塔骨 is one carved piece, head and body
// together, so nothing nods on its own: the figure leans toward the visitor as the voice grows,
// dips once at the start of each phrase as if to begin, and turns and tilts a fraction between
// phrases, coming back upright when it falls silent; while it speaks it sways very slowly, so a
// held pose is never dead still. Every move is a damped spring, so it eases in, passes its mark a
// little and settles, rather than travelling at one speed and stopping. Angles in degrees, about the figure's feet.

export const BEARING = {
  bow: 0.6,            // the steady incline while he faces the visitor up close
  lean: 0.4,           // further forward at the loudest of his voice
  leanSeconds: 0.45,   // how slowly the lean follows the voice
  dip: 1.6,            // degrees a second given to the lean at each phrase's start: a dip of about a fifth of a degree
  turn: 0.6,           // the widest turn to one side between phrases (about the body's axis, so the face turns in place)
  tilt: 0.3,           // and the widest tilt, about the feet: the face moves a centimetre or so aside
  onsetAfter: 0.22,    // seconds of quiet that end a phrase
  sounding: 0.12,      // the mouth's openness that counts as a voice
  stiffness: 4.5,      // the springs' natural frequency, radians a second: a turn takes most of a second
  damping: 0.62,       // under 1, so each move eases out past its mark a little and settles back
  sway: 0.05,          // while he speaks, a slow sway this wide never lets him hang dead still
  swayHz: [0.31, 0.47], // its two slow rhythms, for lean and tilt, never in step
  restSeconds: 1.2,    // after this long silent he turns back to face the visitor
};

const SPRINGS = ['lean', 'turn', 'tilt'];

export function createBearing() {
  return {
    lean: { at: 0, speed: 0 },
    turn: { at: 0, speed: 0 },
    tilt: { at: 0, speed: 0 },
    voice: 0,      // the slow follow of the voice
    quiet: 1e3,    // seconds since the voice last sounded
    phrase: 0,     // phrases begun so far
    goal: { turn: 0, tilt: 0 },
    time: 0,       // seconds, for the sway
  };
}

/** One step of a damped spring toward goal. */
export function springStep({ at, speed }, goal, dt, { stiffness, damping } = BEARING) {
  const pull = stiffness * stiffness * (goal - at) - 2 * damping * stiffness * speed;
  const nextSpeed = speed + pull * dt;
  return { at: at + nextSpeed * dt, speed: nextSpeed };
}

/** A repeatable number from -1 to 1 for the nth phrase. */
export function phraseSway(n, salt) {
  const x = Math.sin((n + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return 2 * (x - Math.floor(x)) - 1;
}

/**
 * The next bearing, from how open the mouth is (0 to 1), whether he faces the visitor up close,
 * and the seconds since the last step. Returns a new state; the figure's angles are its springs' `at`.
 */
export function stepBearing(state, { open, close }, dt, options = BEARING) {
  const sounding = open > options.sounding;
  const begins = sounding && state.quiet > options.onsetAfter;
  const phrase = state.phrase + (begins ? 1 : 0);
  const quiet = sounding ? 0 : state.quiet + dt;
  const voice = state.voice + (open - state.voice) * (1 - Math.exp(-dt / options.leanSeconds));
  const resting = quiet > options.restSeconds;
  const goal = begins
    ? { turn: options.turn * phraseSway(phrase, 1), tilt: options.tilt * phraseSway(phrase, 2) }
    : resting ? { turn: 0, tilt: 0 } : state.goal;
  const time = state.time + dt;
  const sway = (hz) => options.sway * Math.min(1, voice * 2) * Math.sin(2 * Math.PI * hz * time);
  const goals = {
    lean: (close ? options.bow : 0) + options.lean * voice + sway(options.swayHz[0]),
    turn: goal.turn,
    tilt: goal.tilt + sway(options.swayHz[1]),
  };
  const kicked = begins ? { ...state.lean, speed: state.lean.speed + options.dip } : state.lean;
  const springs = { ...state, lean: kicked };
  const moved = Object.fromEntries(SPRINGS.map((name) => [name, springStep(springs[name], goals[name], dt, options)]));
  return { ...moved, voice, quiet, phrase, goal, time };
}
