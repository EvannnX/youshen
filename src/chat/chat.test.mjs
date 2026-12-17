// Run: node --test src/chat/
import test from 'node:test';
import assert from 'node:assert/strict';
import { castBlocks, CASTS, CASTS_PER_DAY, closedForToday, readCastRecord, recordCast } from './divination.js';
import { approach, loudness, loudnessAt, openness, planOpenness, spokenLength, syllablePlan, MOUTH, planDuration } from './mouth.js';
import { askDeity, ChatError, splitLines, takeSentences, trimHistory } from './conversation.js';
import { chineseVoice, createVoice, forSpeech } from './voice.js';
import { HALL, MUSIC, musicTarget, reverbEnvelope } from './hall.js';

const sequence = (...values) => () => values.shift();

test('a cast reads the two blocks the way the custom does', () => {
  assert.equal(castBlocks(sequence(0.1, 0.9)), 'sheng');
  assert.equal(castBlocks(sequence(0.9, 0.1)), 'sheng');
  assert.equal(castBlocks(sequence(0.1, 0.2)), 'xiao');
  assert.equal(castBlocks(sequence(0.8, 0.9)), 'yin');
  assert.equal(CASTS.sheng.answered, true);
  assert.equal(CASTS.xiao.answered || CASTS.yin.answered, false);
});

test('half of all casts are consent', () => {
  let seed = 7; // mulberry32: consecutive draws independent enough for a frequency check
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const counts = { sheng: 0, xiao: 0, yin: 0 };
  for (let i = 0; i < 4000; i++) counts[castBlocks(random)]++;
  assert.ok(Math.abs(counts.sheng / 4000 - 0.5) < 0.05, JSON.stringify(counts));
});

test('silence keeps the mouth shut and a loud voice opens it fully', () => {
  assert.equal(openness(0), 0);
  assert.equal(openness(MOUTH.floor), 0);
  assert.equal(openness(MOUTH.ceiling * 2), 1);
  assert.ok(openness(0.08) > 0 && openness(0.08) < 1);
});

test('the jaw opens faster than it closes', () => {
  const opened = approach(0, 1, 0.03);
  const closed = 1 - approach(1, 0, 0.03);
  assert.ok(opened > closed);
  assert.ok(approach(0.5, 0.5, 1) === 0.5);
});

test('loudness follows the recording step by step', () => {
  const rate = 1000;
  const samples = Float32Array.from({ length: 200 }, (_, i) => (i < 100 ? 0 : (i % 2 ? 0.5 : -0.5)));
  const levels = loudness(samples, rate, 0.01);
  assert.equal(levels.length, 20);
  assert.equal(loudnessAt(levels, 0.05, 0.01), 0);
  assert.ok(Math.abs(loudnessAt(levels, 0.15, 0.01) - 0.5) < 1e-6);
  assert.equal(loudnessAt(levels, 5, 0.01), 0);
});

test('within a phrase the lips stay slightly parted; at a full stop they close', () => {
  const plan = syllablePlan('你来了。问吧', { charsPerSecond: 4 });
  const between = (plan[0].end + plan[1].start) / 2;
  assert.equal(planOpenness(plan, plan[0].end + 1e-6), MOUTH.phrase);
  assert.ok(planOpenness(plan, between) >= MOUTH.phrase);
  assert.equal(planOpenness(plan, (plan[2].end + plan[3].start) / 2), 0);
});

test('a syllable plan gives one opening per Han character and rests at punctuation', () => {
  const plan = syllablePlan('你来了。问吧', { charsPerSecond: 4 });
  assert.equal(plan.length, 5);
  assert.ok(plan[3].start - plan[2].end >= 0.38 - 1e-9, 'the full stop pauses');
  assert.equal(planOpenness(plan, plan[0].start), 0);
  assert.ok(planOpenness(plan, (plan[0].start + plan[0].end) / 2) >= 0.3);
  assert.equal(planOpenness(plan, planDuration(plan) + 1), 0);
});

test('subtitles reveal as far as the voice has got', () => {
  const text = '你来了。问吧';
  const plan = syllablePlan(text, { charsPerSecond: 4 });
  assert.equal(spokenLength(text, plan, -1), 0);
  assert.equal(spokenLength(text, plan, plan[1].start + 0.01), 2);
  assert.equal(spokenLength(text, plan, planDuration(plan) + 0.1), text.length);
});

test('english words still move the mouth', () => {
  assert.ok(syllablePlan('Ask the blocks first.').length >= 4);
});

test('NDJSON lines are parsed as they complete', () => {
  assert.deepEqual(splitLines('{"text":"a"}\n{"te'), { lines: [{ text: 'a' }], rest: '{"te' });
  assert.throws(() => splitLines('{oops}\n'), ChatError);
});

test('answers are cut into sentences that can be spoken', () => {
  assert.deepEqual(takeSentences('外头都这么讲。乡里的事'), { sentences: ['外头都这么讲。'], rest: '乡里的事' });
  assert.deepEqual(takeSentences('乡里的事', { force: true }), { sentences: ['乡里的事'], rest: '' });
  const long = '这是一句很长很长的话没有句号但是在这里有一个逗号，后面还有一些字继续说下去还没完';
  assert.equal(takeSentences(long).sentences.length, 1);
});

test('history sent back starts on a question', () => {
  const turns = ['user', 'assistant', 'user', 'assistant', 'user'].map((role, i) => ({ role, content: String(i) }));
  assert.equal(trimHistory(turns, 4)[0].role, 'user');
  assert.equal(trimHistory(turns, 4).length, 3);
});

test('askDeity yields the streamed pieces and stops at done', async () => {
  const body = new ReadableStream({ start(c) {
    const enc = new TextEncoder();
    c.enqueue(enc.encode('{"text":"你"}\n{"text":"来'));
    c.enqueue(enc.encode('了"}\n{"done":true,"stop":"end_turn"}\n'));
    c.close();
  } });
  const fetchImpl = async () => new Response(body, { status: 200 });
  const pieces = [];
  for await (const line of askDeity({ deity: 'zhao-shizi', messages: [{ role: 'user', content: 'q' }], fetchImpl })) pieces.push(line);
  assert.deepEqual(pieces, [{ text: '你' }, { text: '来了' }, { done: true, stop: 'end_turn' }]);
});

test('askDeity turns server errors into ChatError codes', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ error: 'not-configured' }), { status: 503 });
  await assert.rejects(async () => {
    for await (const _ of askDeity({ deity: 'zhao-shizi', messages: [], fetchImpl })) { /* nothing */ }
  }, (error) => error.code === 'not-configured');
  const midway = async () => new Response('{"text":"a"}\n{"error":"busy"}\n', { status: 200 });
  await assert.rejects(async () => {
    for await (const _ of askDeity({ deity: 'zhao-shizi', messages: [], fetchImpl: midway })) { /* nothing */ }
  }, (error) => error.code === 'busy');
  const offline = async () => { throw new TypeError('network'); };
  await assert.rejects(async () => {
    for await (const _ of askDeity({ deity: 'zhao-shizi', messages: [], fetchImpl: offline })) { /* nothing */ }
  }, (error) => error.code === 'offline');
});

test('three casts without 圣杯 close the day, and only that day', () => {
  let record = readCastRecord(null, '2026-12-17');
  for (let i = 0; i < CASTS_PER_DAY; i++) {
    assert.equal(closedForToday(record), false);
    record = recordCast(record, CASTS.yin);
  }
  assert.equal(closedForToday(record), true);
  const kept = JSON.stringify(record);
  assert.equal(closedForToday(readCastRecord(kept, '2026-12-17')), true);
  assert.equal(closedForToday(readCastRecord(kept, '2026-12-18')), false);
  assert.deepEqual(readCastRecord('not json', '2026-12-17'), { day: '2026-12-17', misses: 0 });
  assert.equal(recordCast({ day: 'd', misses: 2 }, CASTS.sheng).misses, 0);
});

test('the voice reads a hotline digit by digit but leaves years and short numbers alone', () => {
  assert.equal(forSpeech('可以拨打12356心理援助热线，紧急就打110。'), '可以拨打1 2 3 5 6心理援助热线，紧急就打1 1 0。');
  assert.equal(forSpeech('2024年正月初十'), '2024年正月初十');
  assert.equal(forSpeech('正月26日'), '正月26日');
});

const voices = [
  { name: '婷婷', lang: 'zh-CN' },
  { name: 'Eddy (中文（台湾）)', lang: 'zh-TW' },
  { name: 'Eddy (中文（中国大陆）)', lang: 'zh-CN' },
  { name: 'Sinji', lang: 'zh-HK' },
];

test('he speaks with a male mainland voice when the browser has one', () => {
  assert.equal(chineseVoice({ getVoices: () => voices }).name, 'Eddy (中文（中国大陆）)');
  assert.equal(chineseVoice({ getVoices: () => voices.slice(0, 1) }).name, '婷婷');
  assert.equal(chineseVoice({ getVoices: () => [] }), null);
});

test('a browser voice that ends without a sound still moves the mouth, in silence', async () => {
  globalThis.SpeechSynthesisUtterance ??= class { constructor(text) { this.text = text; } };
  const speech = { getVoices: () => voices, speak: (utterance) => setTimeout(() => utterance.onend(), 1), cancel() {} };
  const voice = createVoice({ deity: 'zhao-shizi', speech });
  const said = voice.say('吾在此。');
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(voice.engine, 'reading');
  assert.ok(voice.speaking);
  assert.ok(voice.level() > 0);
  await said;
  assert.equal(voice.speaking, false);
});

test('the music sits low, drops under his voice, and waits out the pause between sentences', () => {
  assert.equal(musicTarget({ speaking: false, quietFor: Infinity }), MUSIC.level);
  assert.equal(musicTarget({ speaking: true, quietFor: 0 }), MUSIC.ducked);
  assert.equal(musicTarget({ speaking: false, quietFor: MUSIC.holdSeconds / 2 }), MUSIC.ducked);
  assert.equal(musicTarget({ speaking: false, quietFor: MUSIC.holdSeconds + 0.1 }), MUSIC.level);
  assert.ok(MUSIC.ducked * 4 <= MUSIC.level, 'ducked at least 12 dB below its resting level');
});

test('the hall answers after a short delay and is down 60 dB by the end of its reverberation', () => {
  const { seconds, preDelay } = HALL.reverb;
  assert.equal(reverbEnvelope(preDelay / 2), 0);
  assert.equal(reverbEnvelope(preDelay), 1);
  assert.ok(Math.abs(20 * Math.log10(reverbEnvelope(preDelay + seconds)) + 60) < 0.5);
});
