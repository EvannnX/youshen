// Talking to /api/deity-chat: send the conversation, read the answer line by line.

export const CHAT_ENDPOINT = 'api/deity-chat';
export const HISTORY_LIMIT = 12; // messages sent back with each question

export class ChatError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/** Split NDJSON received so far into parsed lines and the unfinished remainder. */
export function splitLines(buffer) {
  const parts = buffer.split('\n');
  const rest = parts.pop();
  const lines = [];
  for (const part of parts) {
    if (!part.trim()) continue;
    try {
      lines.push(JSON.parse(part));
    } catch {
      throw new ChatError('bad-stream');
    }
  }
  return { lines, rest };
}

/** Cut text into sentences that can be spoken; a long run without an ending breaks at a comma. */
export function takeSentences(buffer, { force = false, longRun = 36 } = {}) {
  const sentences = [];
  let rest = buffer;
  for (;;) {
    const end = rest.search(/[。！？；!?\n]|\.(?=\s)/); // an English full stop once a space follows it
    if (end >= 0) {
      const sentence = rest.slice(0, end + 1).trim();
      if (sentence) sentences.push(sentence);
      rest = rest.slice(end + 1);
      continue;
    }
    const comma = Math.max(rest.lastIndexOf('，'), rest.lastIndexOf(', '));
    if (rest.length > longRun && comma > 8) {
      sentences.push(rest.slice(0, comma + 1).trim());
      rest = rest.slice(comma + 1);
      continue;
    }
    break;
  }
  if (force && rest.trim()) {
    sentences.push(rest.trim());
    rest = '';
  }
  return { sentences, rest };
}

/** Keep the most recent turns, starting on a question, as the API expects. */
export function trimHistory(messages, limit = HISTORY_LIMIT) {
  let recent = messages.slice(-limit);
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
  return recent;
}

/** Yields { text } pieces, then { done, stop }. Throws ChatError on failure. */
export async function* askDeity({ deity, messages, signal, fetchImpl = fetch }) {
  let response;
  try {
    response = await fetchImpl(CHAT_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ deity, messages: trimHistory(messages) }),
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ChatError('offline');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ChatError(body.error || `http-${response.status}`, body.message);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const { lines, rest } = splitLines(buffer + value);
    buffer = rest;
    for (const line of lines) {
      if (line.error) throw new ChatError(line.error);
      yield line;
      if (line.done) return;
    }
  }
  throw new ChatError('cut-off');
}
