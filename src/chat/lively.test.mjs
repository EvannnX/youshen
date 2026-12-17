import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIPS, approachShape, shapedOpen, trackAt, voiceShape } from './lips.js';
import { BEARING, createBearing, phraseSway, springStep, stepBearing } from './bearing.js';

const RATE = 24000;

/** A tone of `hz` for `seconds`, at amplitude `amp`. */
function tone(hz, seconds, amp = 0.3) {
  return Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));
}

function join(...parts) {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const mean = (arr, from, to) => arr.slice(from, to).reduce((a, b) => a + b, 0) / (to - from);

test('a dark sound reads round and a bright one wide, against the sentence middle', () => {
  // Arrange: a pitched body (mid), then a dark stretch, then a hissing stretch
  const samples = join(tone(700, 0.3), tone(400, 0.3), tone(5000, 0.3));
  // Act
  const { spread } = voiceShape(samples, RATE);
  // Assert
  assert.ok(mean(spread, 33, 57) < -0.3, 'the dark stretch is round');
  assert.ok(mean(spread, 63, 87) > 0.3, 'the hissing stretch is wide');
});

test('silence keeps the lips at rest', () => {
  const { spread, level } = voiceShape(join(new Float32Array(RATE * 0.2), tone(5000, 0.2)), RATE);
  assert.ok(level[5] < LIPS.quiet);
  assert.equal(spread[5], 0);
});

test('trackAt reads zero outside the track', () => {
  const track = Float32Array.from([0.5, 0.75]);
  assert.equal(trackAt(track, 0.015), 0.75);
  assert.equal(trackAt(track, -1), 0);
  assert.equal(trackAt(track, 1), 0);
});

test('lips take a shape faster than they let it go', () => {
  const taking = approachShape(0, 1, 0.05);
  const letting = 1 - approachShape(1, 0, 0.05);
  assert.ok(taking > letting);
});

test('a wide shape narrows the jaw, a round one does not', () => {
  assert.ok(shapedOpen(1, 1) < 1);
  assert.equal(shapedOpen(1, -1), 1);
});

test('a spring settles at its goal', () => {
  let s = { at: 0, speed: 0 };
  for (let i = 0; i < 600; i++) s = springStep(s, 1, 1 / 60);
  assert.ok(Math.abs(s.at - 1) < 1e-3);
});

test('phrase sway is repeatable and within -1 to 1', () => {
  for (let n = 0; n < 50; n++) {
    const v = phraseSway(n, 1);
    assert.equal(v, phraseSway(n, 1));
    assert.ok(v >= -1 && v <= 1);
  }
});

/** Run the bearing over a sequence of mouth openings at 60 frames a second. */
function run(opens, close = true) {
  let state = createBearing();
  const seen = [];
  for (const open of opens) {
    state = stepBearing(state, { open, close }, 1 / 60);
    seen.push(state);
  }
  return seen;
}

test('each phrase begins with a dip and a new turn', () => {
  const speech = [...Array(30).fill(0), ...Array(60).fill(0.6), ...Array(30).fill(0), ...Array(60).fill(0.6)];
  const seen = run(speech);
  assert.equal(seen.at(-1).phrase, 2);
  assert.ok(seen[31].lean.speed > BEARING.dip * 0.5, 'the lean is kicked forward at the onset');
  assert.notEqual(seen[40].goal.turn, seen[130].goal.turn);
});

test('he leans further while speaking and comes back upright when silent', () => {
  const speaking = run(Array(120).fill(0.8));
  const after = run([...Array(120).fill(0.8), ...Array(400).fill(0)]);
  assert.ok(speaking.at(-1).lean.at > BEARING.bow);
  assert.ok(Math.abs(after.at(-1).lean.at - BEARING.bow) < 0.05);
  assert.ok(Math.abs(after.at(-1).turn.at) < 0.02);
});

test('the bearing stays within two and a half degrees', () => {
  const speech = Array.from({ length: 2000 }, (_, i) => (Math.sin(i / 7) > 0.2 ? 0.9 : 0));
  for (const s of run(speech)) {
    assert.ok(Math.abs(s.lean.at) < 2.5 && Math.abs(s.turn.at) < 2.5 && Math.abs(s.tilt.at) < 2.5);
  }
});

test('stepBearing does not change the state it is given', () => {
  const state = createBearing();
  const frozen = JSON.stringify(state);
  stepBearing(state, { open: 0.7, close: true }, 1 / 60);
  assert.equal(JSON.stringify(state), frozen);
});

test('a lively mouth opens less and stays parted within a phrase', async () => {
  const { speakingOpen, SPEAKING } = await import('./lips.js');
  assert.equal(speakingOpen(1, 1), SPEAKING.scale);
  assert.equal(speakingOpen(0, 0.05), SPEAKING.hold);
  assert.equal(speakingOpen(0, 1), 0);
});
