// POST /api/deity-voice: one sentence in, the deity's voice back as MP3, from Doubao speech
// synthesis 2.0 (豆包语音合成) on Volcengine, told in words how he should sound.
//   request: { deity: 'zhao-shizi', text: '...' }
// Without DOUBAO_SPEECH_KEY it answers 503 and the page speaks with the browser's own voice.
// Docs: https://docs.volcengine.com/docs/doubao-voice/unidirectional-streaming-text-to-speech-http
import { HttpError, errorResponse, rateLimit, readJson, requirePost, requireSameOrigin, streamResponse } from './http.mjs';
import { personas } from './personas/index.mjs';

export const VOICE = {
  endpoint: 'https://openspeech.bytedance.com/api/v3/tts/unidirectional',
  resource: 'seed-tts-2.0',
  maxChars: 200,
  maxBodyBytes: 4_000,
};
const DONE = 20000000; // the stream's last message says the sentence is complete

export function ttsRequest(persona, text) {
  const { speaker, speechRate, instruction } = persona.voice;
  return {
    req_params: {
      text,
      speaker,
      audio_params: { format: 'mp3', sample_rate: 24000, speech_rate: speechRate },
      // How to say it, in plain words; not read aloud and not billed.
      additions: JSON.stringify({ context_texts: [instruction] }),
    },
  };
}

export function validateVoice(body) {
  const persona = personas[body?.deity];
  if (!persona) throw new HttpError(400, 'unknown-deity', '没有这位神明');
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > VOICE.maxChars) throw new HttpError(400, 'bad-length', '这句话太长或是空的');
  return { persona, text };
}

/** Each JSON object in a body of objects written one after another, however the network splits them. */
export async function* jsonObjects(body) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    for (const ch of value) {
      if (depth > 0) pending += ch;
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{') {
        if (depth === 0) pending = ch;
        depth += 1;
      } else if (ch === '}' && depth > 0) {
        depth -= 1;
        if (depth === 0) yield JSON.parse(pending);
      }
    }
  }
}

const statusOf = (message) => ({
  code: message.code ?? message.header?.code ?? 0,
  message: message.message ?? message.header?.message ?? '',
});

function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The whole sentence as one MP3: the page decodes it in one piece to read its loudness. */
export async function collectAudio(body) {
  const parts = [];
  for await (const message of jsonObjects(body)) {
    if (message.data) parts.push(fromBase64(message.data));
    const { code, message: said } = statusOf(message);
    if (code !== 0 && code !== DONE) throw new Error(`doubao speech ${code} ${said}`);
  }
  if (parts.length === 0) throw new Error('doubao speech returned no audio');
  const audio = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((offset, part) => (audio.set(part, offset), offset + part.length), 0);
  return audio;
}

export async function handleVoice(request, env, { fetchImpl = fetch } = {}) {
  try {
    requirePost(request);
    requireSameOrigin(request, env);
    await rateLimit(request, env, 'voice');
    if (!env.DOUBAO_SPEECH_KEY) throw new HttpError(503, 'not-configured', '语音服务尚未配置');
    const { persona, text } = validateVoice(await readJson(request, VOICE.maxBodyBytes));
    const upstream = await fetchImpl(VOICE.endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.DOUBAO_SPEECH_KEY,
        'x-api-resource-id': VOICE.resource,
        'x-api-request-id': crypto.randomUUID(),
      },
      body: JSON.stringify(ttsRequest(persona, text)),
    });
    if (!upstream.ok) {
      console.error('deity-voice: doubao answered', upstream.status, await upstream.text().catch(() => ''));
      // A key that is wrong or lacks the voice will not get better: let the page use its own voice.
      if (upstream.status === 401 || upstream.status === 403) throw new HttpError(503, 'not-configured', '语音服务的密钥无效');
      throw new HttpError(502, 'upstream', '语音合成暂时不可用');
    }
    const audio = await collectAudio(upstream.body).catch((error) => {
      console.error('deity-voice:', error.message);
      throw new HttpError(502, 'upstream', '语音合成暂时不可用');
    });
    return streamResponse(audio, 'audio/mpeg');
  } catch (error) {
    return errorResponse(error);
  }
}
