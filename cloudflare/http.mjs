// Small helpers shared by the deity-chat endpoints.

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const NO_STORE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...NO_STORE },
  });
}

export function streamResponse(body, contentType) {
  return new Response(body, { headers: { 'content-type': contentType, ...NO_STORE } });
}

export function errorResponse(error) {
  if (error instanceof HttpError) return json(error.status, { error: error.code, message: error.message });
  console.error('deity-chat: unexpected failure', error?.stack || error);
  return json(500, { error: 'internal', message: '出了点差错，请稍后再试' });
}

export function requirePost(request) {
  if (request.method !== 'POST') throw new HttpError(405, 'method', '只接受 POST');
}

/** Browsers always send Origin on a POST; only this site (or a listed origin) may spend the keys. */
export function requireSameOrigin(request, env) {
  const origin = request.headers.get('origin');
  const allowed = new Set([new URL(request.url).origin, ...String(env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean)]);
  if (!origin || !allowed.has(origin)) throw new HttpError(403, 'origin', '不接受来自其他网站的请求');
}

/** Per-visitor limit from the Workers rate-limiting binding; without the binding (tests, plain node) nothing is limited. */
export async function rateLimit(request, env, bucket) {
  if (!env.CHAT_LIMITER) return;
  const visitor = request.headers.get('cf-connecting-ip') || 'unknown';
  const { success } = await env.CHAT_LIMITER.limit({ key: `${bucket}:${visitor}` });
  if (!success) throw new HttpError(429, 'rate-limited', '问得太急了，歇一歇再问');
}

export async function readJson(request, maxBytes) {
  if (!String(request.headers.get('content-type') || '').startsWith('application/json')) {
    throw new HttpError(415, 'content-type', '请求须为 JSON');
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) throw new HttpError(413, 'too-large', '请求太长');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad-json', '请求无法解析');
  }
}
