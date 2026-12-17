// The deity's words come from a Doubao model on Volcengine Ark (火山方舟), through its
// OpenAI-compatible Chat Completions API, streamed as server-sent events.
// Docs: https://ark.volcengine.com/region:cn-beijing/docs/chat-api.md
//       https://ark.volcengine.com/region:cn-beijing/docs/error-codes.md
import { HttpError } from './http.mjs';

export const ARK = {
  endpoint: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions',
  // Any text model the account has activated in the Ark console; ARK_MODEL overrides it.
  model: 'doubao-seed-2-1-lite-260915',
  maxTokens: 1024, // answers are one to three spoken sentences
};

// How Ark says an answer ended, in the words the page already understands.
const STOPS = { stop: 'end_turn', length: 'max_tokens', content_filter: 'refusal' };

export function arkRequest(persona, messages, model = ARK.model) {
  return {
    model,
    stream: true,
    max_tokens: ARK.maxTokens,
    // A visitor stands waiting before the figure: answer at once, without a thinking pass.
    thinking: { type: 'disabled' },
    messages: [{ role: 'system', content: persona.system }, ...messages],
  };
}

/** Each JSON payload of a server-sent event stream, until `data: [DONE]`. */
export async function* sseData(body) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    let cut;
    while ((cut = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, cut).trim();
      buffer = buffer.slice(cut + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      yield JSON.parse(data);
    }
  }
}

/** The answer's text as it arrives, then how it ended. Reasoning text, if any, is never shown. */
export async function* answerPieces(chunks) {
  let stop = 'end_turn';
  for await (const chunk of chunks) {
    if (chunk.error) throw new UpstreamError(502, chunk.error.code, chunk.error.message);
    const choice = chunk.choices?.[0];
    if (!choice) continue;
    if (choice.delta?.content) yield { text: choice.delta.content };
    if (choice.finish_reason) stop = STOPS[choice.finish_reason] ?? choice.finish_reason;
  }
  yield { done: true, stop };
}

export class UpstreamError extends Error {
  constructor(status, code, message) {
    super(message || code || `ark answered ${status}`);
    this.status = status;
    this.code = code;
  }
}

/** True when Ark's moderation stopped the visitor's question itself. */
export const isInputModeration = (error) => error.status === 400 && /SensitiveContent/i.test(error.code || '');

/** What the visitor's page is told when Ark fails; the details go to the Worker's log only. */
export function toHttpError(error) {
  console.error('deity-chat: ark failed', error.status, error.code, error.message);
  if (error.status === 401 || error.status === 403) return new HttpError(503, 'not-configured', '对话服务的密钥无效');
  if (error.status === 404) return new HttpError(503, 'not-configured', '对话模型未开通'); // ModelNotOpen, or a wrong ARK_MODEL
  if (error.status === 429) return new HttpError(503, 'busy', '问的人多，稍后再问');
  return new HttpError(502, 'upstream', '对话服务出错');
}

/** Ask Ark; resolves once it has accepted the request, with the answer still to stream. */
export async function askArk({ persona, messages, apiKey, model, signal, fetchImpl = fetch }) {
  const response = await fetchImpl(ARK.endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(arkRequest(persona, messages, model || ARK.model)),
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = body.error ?? body;
    throw new UpstreamError(response.status, detail.code, detail.message);
  }
  return answerPieces(sseData(response.body));
}
