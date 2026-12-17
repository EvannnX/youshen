// POST /api/deity-chat: a visitor's question in, the deity's answer streamed back as NDJSON lines.
//   request:  { deity: 'zhao-shizi', messages: [{ role: 'user' | 'assistant', content: string }, ...] }
//   response: {"text": "..."} per piece, then {"done": true, "stop": "end_turn" | "refusal" | ...}
//             or {"error": "upstream"} if the answer breaks off
// The page keeps the conversation; the key (ARK_API_KEY) and the persona stay here.
import { HttpError, errorResponse, rateLimit, readJson, requirePost, requireSameOrigin, streamResponse } from './http.mjs';
import { askArk, isInputModeration, toHttpError, UpstreamError } from './ark.mjs';
import { personas } from './personas/index.mjs';

export const CHAT = {
  maxMessages: 24,
  maxQuestionChars: 300,
  maxAnswerChars: 1200,
  maxBodyBytes: 48_000,
};

export function validateChat(body) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'bad-request', '请求格式不对');
  const persona = personas[body.deity];
  if (!persona) throw new HttpError(400, 'unknown-deity', '没有这位神明');
  const { messages } = body;
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > CHAT.maxMessages) {
    throw new HttpError(400, 'bad-messages', '对话记录不对');
  }
  const clean = messages.map((message, index) => {
    const role = index % 2 === 0 ? 'user' : 'assistant';
    if (!message || message.role !== role || typeof message.content !== 'string') {
      throw new HttpError(400, 'bad-messages', '对话记录不对');
    }
    const content = message.content.trim();
    const limit = role === 'user' ? CHAT.maxQuestionChars : CHAT.maxAnswerChars;
    if (!content || content.length > limit) throw new HttpError(400, 'bad-length', '这句话太长或是空的');
    return { role, content };
  });
  if (clean.at(-1).role !== 'user') throw new HttpError(400, 'bad-messages', '最后一句应是提问');
  return { persona, messages: clean };
}

/** NDJSON for the page: each piece as it arrives; a failure part-way becomes an error line. */
export function ndjson(pieces, abort = () => {}) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    async start(controller) {
      const send = (line) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      try {
        for await (const piece of pieces) send(piece);
      } catch (error) {
        console.error('deity-chat: stream failed', error?.status, error?.code, error?.message);
        send({ error: error instanceof UpstreamError ? 'upstream' : 'internal' });
      } finally {
        controller.close();
      }
    },
    cancel() {
      abort();
    },
  });
}

async function* silence() {
  yield { done: true, stop: 'refusal' };
}

const NDJSON = 'application/x-ndjson; charset=utf-8';

export async function handleChat(request, env, { fetchImpl = fetch } = {}) {
  try {
    requirePost(request);
    requireSameOrigin(request, env);
    await rateLimit(request, env, 'chat');
    if (!env.ARK_API_KEY) throw new HttpError(503, 'not-configured', '对话服务尚未配置');
    const { persona, messages } = validateChat(await readJson(request, CHAT.maxBodyBytes));
    const aborter = new AbortController();
    let pieces;
    try {
      pieces = await askArk({ persona, messages, apiKey: env.ARK_API_KEY, model: env.ARK_MODEL, signal: aborter.signal, fetchImpl });
    } catch (error) {
      if (!(error instanceof UpstreamError)) throw error;
      // Moderation stopped the question itself: he keeps silent, as he would at the figure.
      if (isInputModeration(error)) return streamResponse(ndjson(silence()), NDJSON);
      throw toHttpError(error);
    }
    return streamResponse(ndjson(pieces, () => aborter.abort()), NDJSON);
  } catch (error) {
    return errorResponse(error);
  }
}
