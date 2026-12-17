import test from 'node:test';
import assert from 'node:assert/strict';
import { collectAudio, handleVoice, jsonObjects, ttsRequest, VOICE } from '../voice.mjs';
import { personas } from '../personas/index.mjs';

const SITE = 'https://youshen.example';
const say = (body) => new Request(`${SITE}/api/deity-voice`, {
  method: 'POST', headers: { 'content-type': 'application/json', origin: SITE }, body: JSON.stringify(body),
});
const env = { DOUBAO_SPEECH_KEY: 'k' };

/** A body that arrives in awkward pieces, as chunked responses do. */
function chunked(text, size = 5) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < text.length; i += size) controller.enqueue(encoder.encode(text.slice(i, i + size)));
      controller.close();
    },
  });
}
const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const doubaoBody = (...pieces) => pieces.map((bytes) => JSON.stringify({ code: 0, message: '', data: b64(bytes) })).join('\n')
  + `\n${JSON.stringify({ code: 20000000, message: 'ok', data: null })}\n`;

test('reads JSON objects however the chunks split them, braces inside strings included', async () => {
  const objects = [];
  for await (const object of jsonObjects(chunked('{"a":"}{\\"","b":{"c":1}}{"d":2}\n{"e":"x"}', 3))) objects.push(object);
  assert.deepEqual(objects, [{ a: '}{"', b: { c: 1 } }, { d: 2 }, { e: 'x' }]);
});

test('joins the audio pieces into one MP3 and stops at an error code', async () => {
  assert.deepEqual([...await collectAudio(chunked(doubaoBody([1, 2], [3])))], [1, 2, 3]);
  const failing = `${JSON.stringify({ code: 0, data: b64([1]) })}${JSON.stringify({ code: 45000001, message: 'speaker not found' })}`;
  await assert.rejects(collectAudio(chunked(failing)), /45000001/);
  await assert.rejects(collectAudio(chunked(JSON.stringify({ code: 20000000 }))), /no audio/);
});

test('asks Doubao in the persona voice, with the spoken-style instruction', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return new Response(chunked(doubaoBody([1, 2, 3])), { status: 200 });
  };
  const response = await handleVoice(say({ deity: 'zhao-shizi', text: '吾在此。' }), env, { fetchImpl });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'audio/mpeg');
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3]);
  const [{ url, init, body }] = calls;
  assert.equal(url, VOICE.endpoint);
  assert.equal(init.headers['x-api-key'], 'k');
  assert.equal(init.headers['x-api-resource-id'], 'seed-tts-2.0');
  assert.match(init.headers['x-api-request-id'], /^[0-9a-f-]{36}$/);
  const { voice } = personas['zhao-shizi'];
  assert.equal(body.req_params.text, '吾在此。');
  assert.equal(body.req_params.speaker, voice.speaker);
  assert.deepEqual(JSON.parse(body.req_params.additions).context_texts, [voice.instruction]);
  assert.deepEqual(body, ttsRequest(personas['zhao-shizi'], '吾在此。'));
});

test('answers 503 without a key, or when Doubao refuses the key, so the page uses the browser voice', async () => {
  const body = { deity: 'zhao-shizi', text: '你好' };
  assert.equal((await handleVoice(say(body), {})).status, 503);
  const original = console.error;
  console.error = () => {};
  try {
    const refused = async () => new Response('{"header":{"code":45000010,"message":"Invalid X-Api-Key"}}', { status: 401 });
    assert.equal((await handleVoice(say(body), env, { fetchImpl: refused })).status, 503);
  } finally {
    console.error = original;
  }
});

test('reports other Doubao failures as 502', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const busy = async () => new Response('{"header":{"code":45000000}}', { status: 429 });
    assert.equal((await handleVoice(say({ deity: 'zhao-shizi', text: '你好' }), env, { fetchImpl: busy })).status, 502);
    const broken = async () => new Response(chunked(JSON.stringify({ code: 55000000, message: 'internal' })), { status: 200 });
    assert.equal((await handleVoice(say({ deity: 'zhao-shizi', text: '你好' }), env, { fetchImpl: broken })).status, 502);
  } finally {
    console.error = original;
  }
});

test('rejects empty, overlong and unknown-deity requests', async () => {
  const fetchImpl = async () => assert.fail('nothing should reach Doubao');
  for (const body of [{ deity: 'zhao-shizi', text: ' ' }, { deity: 'zhao-shizi', text: '字'.repeat(VOICE.maxChars + 1) }, { deity: 'x', text: 'hi' }]) {
    assert.equal((await handleVoice(say(body), env, { fetchImpl })).status, 400);
  }
});
