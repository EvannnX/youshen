import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAT, handleChat, validateChat } from '../chat.mjs';
import { ARK, arkRequest } from '../ark.mjs';
import { personas } from '../personas/index.mjs';

const SITE = 'https://youshen.example';
const ask = (body, { origin = SITE, headers = {} } = {}) => new Request(`${SITE}/api/deity-chat`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const question = { deity: 'zhao-shizi', messages: [{ role: 'user', content: '世子今年出巡吗？' }] };
const env = { ARK_API_KEY: 'test-key' };

/** A stand-in for Ark: answers with these SSE chunks (split oddly, as networks do) and records each call. */
function fakeArk(chunks, { status = 200, error } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (status !== 200) return new Response(JSON.stringify({ error }), { status });
    const text = chunks.map((chunk) => `data: ${typeof chunk === 'string' ? chunk : JSON.stringify(chunk)}\n\n`).join('');
    const encoder = new TextEncoder();
    const body = new ReadableStream({
      start(controller) {
        for (let i = 0; i < text.length; i += 7) controller.enqueue(encoder.encode(text.slice(i, i + 7)));
        controller.close();
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  };
  return { calls, fetchImpl };
}

const delta = (content, finish = null) => ({ choices: [{ index: 0, delta: { content }, finish_reason: finish }] });
const lines = async (response) => (await response.text()).trim().split('\n').map((line) => JSON.parse(line));

test('streams the answer as NDJSON text pieces and ends with how it stopped', async () => {
  const ark = fakeArk([delta('外头'), delta('都这么讲。'), delta('', 'stop'), '[DONE]']);
  const response = await handleChat(ask(question), env, ark);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /ndjson/);
  assert.deepEqual(await lines(response), [{ text: '外头' }, { text: '都这么讲。' }, { done: true, stop: 'end_turn' }]);
});

test('asks Ark with the key, the persona as system prompt and thinking off', async () => {
  const ark = fakeArk(['[DONE]']);
  await (await handleChat(ask(question), env, ark)).text();
  const [call] = ark.calls;
  assert.equal(call.url, ARK.endpoint);
  assert.equal(call.init.headers.authorization, 'Bearer test-key');
  assert.equal(call.body.model, ARK.model);
  assert.equal(call.body.stream, true);
  assert.deepEqual(call.body.thinking, { type: 'disabled' });
  assert.deepEqual(call.body.messages, [{ role: 'system', content: personas['zhao-shizi'].system }, ...question.messages]);
});

test('ARK_MODEL chooses another activated model', async () => {
  const ark = fakeArk(['[DONE]']);
  await (await handleChat(ask(question), { ...env, ARK_MODEL: 'doubao-seed-2-0-lite-260428' }, ark)).text();
  assert.equal(ark.calls[0].body.model, 'doubao-seed-2-0-lite-260428');
});

test('never passes reasoning text on to the page', async () => {
  const thinking = { choices: [{ delta: { reasoning_content: '先想想' }, finish_reason: null }] };
  const response = await handleChat(ask(question), env, fakeArk([thinking, delta('去吧。', 'stop'), '[DONE]']));
  assert.deepEqual(await lines(response), [{ text: '去吧。' }, { done: true, stop: 'end_turn' }]);
});

test('an answer stopped by moderation, or a question moderation refused, ends in silence', async () => {
  const stopped = await handleChat(ask(question), env, fakeArk([delta('我'), delta('', 'content_filter'), '[DONE]']));
  assert.deepEqual((await lines(stopped)).at(-1), { done: true, stop: 'refusal' });
  const refused = await handleChat(ask(question), env,
    fakeArk([], { status: 400, error: { code: 'InputTextSensitiveContentDetected', message: 'sensitive' } }));
  assert.equal(refused.status, 200);
  assert.deepEqual(await lines(refused), [{ done: true, stop: 'refusal' }]);
});

test('tells the page what kind of failure Ark had, without its details', async () => {
  const cases = [
    [401, 'AuthenticationError', 503, 'not-configured'],
    [404, 'ModelNotOpen', 503, 'not-configured'],
    [429, 'RateLimitExceeded.EndpointRPMExceeded', 503, 'busy'],
    [500, 'InternalServiceError', 502, 'upstream'],
  ];
  for (const [status, code, expected, kind] of cases) {
    const response = await handleChat(ask(question), env, fakeArk([], { status, error: { code, message: 'secret detail' } }));
    assert.equal(response.status, expected, code);
    const body = await response.json();
    assert.equal(body.error, kind, code);
    assert.doesNotMatch(JSON.stringify(body), /secret detail/);
  }
});

test('turns a broken stream into an error line', async () => {
  const response = await handleChat(ask(question), env, fakeArk([delta('我'), '{not json']));
  assert.deepEqual(await lines(response), [{ text: '我' }, { error: 'internal' }]);
  const failed = await handleChat(ask(question), env, fakeArk([{ error: { code: 'ServerOverloaded', message: 'x' } }]));
  assert.deepEqual(await lines(failed), [{ error: 'upstream' }]);
});

test('answers 503 when no API key is set, without calling Ark', async () => {
  const response = await handleChat(ask(question), {}, { fetchImpl: () => assert.fail('no call without a key') });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'not-configured');
});

test('refuses other sites, other methods and non-JSON bodies', async () => {
  const { fetchImpl } = fakeArk(['[DONE]']);
  assert.equal((await handleChat(ask(question, { origin: 'https://evil.example' }), env, { fetchImpl })).status, 403);
  assert.equal((await handleChat(ask(question, { origin: null }), env, { fetchImpl })).status, 403);
  assert.equal((await handleChat(new Request(`${SITE}/api/deity-chat`), env, { fetchImpl })).status, 405);
  assert.equal((await handleChat(ask('{oops'), env, { fetchImpl })).status, 400);
  const plain = new Request(`${SITE}/api/deity-chat`, { method: 'POST', headers: { origin: SITE, 'content-type': 'text/plain' }, body: 'hi' });
  assert.equal((await handleChat(plain, env, { fetchImpl })).status, 415);
});

test('accepts a listed extra origin', async () => {
  const response = await handleChat(ask(question, { origin: 'http://localhost:8000' }),
    { ...env, ALLOWED_ORIGINS: 'http://localhost:8000' }, fakeArk(['[DONE]']));
  assert.equal(response.status, 200);
});

test('answers 429 when the visitor is over the limit', async () => {
  const limiter = { limit: async ({ key }) => ({ success: !key.endsWith('1.2.3.4') }) };
  const response = await handleChat(ask(question, { headers: { 'cf-connecting-ip': '1.2.3.4' } }), { ...env, CHAT_LIMITER: limiter }, fakeArk([]));
  assert.equal(response.status, 429);
});

test('validates the conversation', () => {
  const user = (content) => ({ role: 'user', content });
  const bot = (content) => ({ role: 'assistant', content });
  assert.deepEqual(validateChat({ deity: 'zhao-shizi', messages: [user('  你好 ')] }).messages, [user('你好')]);
  const bad = [
    { deity: 'nobody', messages: [user('hi')] },
    { deity: 'zhao-shizi', messages: [] },
    { deity: 'zhao-shizi', messages: [bot('hi')] },
    { deity: 'zhao-shizi', messages: [user('hi'), bot('ok')] },
    { deity: 'zhao-shizi', messages: [user('hi'), user('again')] },
    { deity: 'zhao-shizi', messages: [user('   ')] },
    { deity: 'zhao-shizi', messages: [user('长'.repeat(CHAT.maxQuestionChars + 1))] },
    { deity: 'zhao-shizi', messages: Array.from({ length: CHAT.maxMessages + 1 }, (_, i) => (i % 2 ? bot('a') : user('q'))) },
    null,
  ];
  for (const body of bad) assert.throws(() => validateChat(body), (error) => error.status === 400, JSON.stringify(body));
});

test('the system prompt is the same on every call, so Ark can reuse it', () => {
  const persona = personas['zhao-shizi'];
  assert.deepEqual(arkRequest(persona, []).messages[0], arkRequest(persona, [{ role: 'user', content: 'x' }]).messages[0]);
});
