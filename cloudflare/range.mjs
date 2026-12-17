// Cloudflare's static files ignore Range requests and always send the whole file.
// Apple's players refuse such video, and no browser can seek in it, so the slice is cut here.

/** @returns {{start:number,end:number}|'unsatisfiable'|null} null means "send everything". */
export function parseRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value ?? '');
  if (!match || (!match[1] && !match[2])) return null;
  const [, first, last] = match;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (start >= size) return 'unsatisfiable';
  return end < start ? null : { start, end };
}

function cut({ start, end }) {
  let position = 0;
  return new TransformStream({
    transform(chunk, controller) {
      const from = Math.max(start - position, 0);
      const to = Math.min(end + 1 - position, chunk.byteLength);
      position += chunk.byteLength;
      if (to > from) controller.enqueue(chunk.subarray(from, to));
      if (position > end) controller.terminate();
    },
  });
}

/** size: the file's length in bytes; storage does not tell the Worker. Unknown means no slicing. */
export function withRange(response, rangeHeader, size) {
  const headers = new Headers(response.headers);
  if (response.status !== 200 || !size) return response;
  headers.set('accept-ranges', 'bytes');
  const range = parseRange(rangeHeader, size);
  if (!range) return new Response(response.body, { status: 200, headers });
  if (range === 'unsatisfiable') {
    headers.set('content-range', `bytes */${size}`);
    headers.delete('content-length');
    return new Response(null, { status: 416, headers });
  }
  const length = range.end - range.start + 1;
  headers.set('content-range', `bytes ${range.start}-${range.end}/${size}`);
  headers.set('content-length', String(length));
  let body = response.body?.pipeThrough(cut(range)) ?? null;
  // Workers drop Content-Length from a plain stream; this one states its size.
  if (body && globalThis.FixedLengthStream) body = body.pipeThrough(new FixedLengthStream(length));
  return new Response(body, { status: 206, headers });
}
