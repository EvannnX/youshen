import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRange, withRange } from '../range.mjs';

const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
// Small chunks, so slices have to cross chunk borders.
const file = () => new Response(new ReadableStream({
  start(controller) {
    for (let i = 0; i < bytes.length; i += 64) controller.enqueue(bytes.slice(i, i + 64));
    controller.close();
  },
}), { headers: { 'content-type': 'video/mp4' } });

test('reads closed, open and suffix ranges', () => {
  assert.deepEqual(parseRange('bytes=0-1', 1000), { start: 0, end: 1 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=10-99999', 1000), { start: 10, end: 999 });
});

test('ignores malformed and multi-part ranges', () => {
  for (const value of [null, 'bytes=-', 'items=0-1', 'bytes=0-1,5-6', 'bytes=9-2']) assert.equal(parseRange(value, 1000), null);
});

test('reports a range outside the file', () => {
  assert.equal(parseRange('bytes=1000-', 1000), 'unsatisfiable');
  assert.equal(withRange(file(), 'bytes=1000-', 1000).status, 416);
});

test('answers 206 with exactly the requested bytes', async () => {
  const response = withRange(file(), 'bytes=60-200', 1000);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-range'), 'bytes 60-200/1000');
  assert.equal(response.headers.get('content-length'), '141');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes.slice(60, 201));
});

test('sends the whole file and advertises ranges when none is asked for', async () => {
  const response = withRange(file(), null, 1000);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('accept-ranges'), 'bytes');
  assert.equal((await response.arrayBuffer()).byteLength, 1000);
});

test('passes the file through untouched when its size is unknown', () => {
  const original = file();
  assert.equal(withRange(original, 'bytes=0-1', undefined), original);
});
