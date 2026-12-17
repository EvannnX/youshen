import { withRange } from './range.mjs';
import { handleChat } from './chat.mjs';
import { handleVoice } from './voice.mjs';
import mediaSizes from './media-sizes.json';

const API = { '/api/deity-chat': handleChat, '/api/deity-voice': handleVoice };

// Video, audio and the deity-chat API come through here (see run_worker_first in wrangler.jsonc);
// every other file is served straight from Cloudflare's static storage.
export default {
  async fetch(request, env) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    if (API[path]) return API[path](request, env);
    // Ask storage for the plain, complete file: conditional or ranged answers cannot be cut.
    const response = await env.ASSETS.fetch(new Request(request.url, { method: request.method }));
    return withRange(response, request.headers.get('range'), mediaSizes[path]);
  },
};
