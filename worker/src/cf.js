// Cloudflare Workers AI routes (free daily allocation, shared by both routes):
//   POST /cf/image  {prompt, steps, model?, width?, height?, seed?} -> image (FLUX.1 schnell by default)
//   POST /cf/check  {image, question}   -> {answer}    (Llama 4 Scout vision)
//   POST /cf/text   {messages, json?, temperature?, model?} -> {text} (Llama 3.3 70B fp8-fast by default)
// model is taken only from the allow-lists below (CF_IMAGE_MODELS, CF_TEXT_MODELS); anything else
// runs the default model.
// Bodies are rebuilt from known fields only. Any AI error that looks like the daily free allocation
// (e.g. 4006) is 429 quota so the app moves on; other AI errors are 502 upstream.

const json = (obj, status, cors) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors } });

function aiError(e, cors) {
  const msg = String(e?.message ?? e);
  const quota = /4006|neuron|allocation|limit/i.test(msg);
  return json({ error: quota ? 'quota' : 'upstream', detail: msg.slice(0, 200) }, quota ? 429 : 502, cors);
}

const hasAi = (env) => !!env?.AI && typeof env.AI.run === 'function';

// FLUX.1 schnell, 1024x1024 JPEG; the app crops it to the panel. Size is not a model input.
export const CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const CF_MAX_PROMPT = 2048;
const NSFW = /8007|NSFW/i;
const NSFW_TRIES = 3;
const KLEIN_SIDE = [256, 1920];
const side = (v) => (Number.isFinite(v) ? Math.min(KLEIN_SIDE[1], Math.max(KLEIN_SIDE[0], Math.floor(v / 16) * 16)) : 1024);

// Allow-listed image models, each with its own input builder:
// flux-1-schnell: JSON {prompt, steps 1..8 (more steps = more detail, more neurons; else 4)}; it
//   rejects a seed field.
// flux-2-klein-4b: multipart form only (prompt, width/height 256..1920, seed); steps are fixed at 4.
export const CF_IMAGE_MODELS = {
  [CF_IMAGE_MODEL]: (prompt, body) => ({ prompt, steps: Number.isInteger(body.steps) ? Math.min(8, Math.max(1, body.steps)) : 4 }),
  '@cf/black-forest-labs/flux-2-klein-4b': (prompt, body) => {
    const form = new FormData();
    form.append('prompt', prompt);
    form.append('width', String(side(body.width)));
    form.append('height', String(side(body.height)));
    if (Number.isInteger(body.seed) && body.seed >= 0) form.append('seed', String(body.seed));
    // FormData does not expose its boundary: a Response serializes it (Cloudflare's own example)
    const r = new Response(form);
    return { multipart: { body: r.body, contentType: r.headers.get('content-type') } };
  },
};
const isPng = (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;

export async function cfImage(body, env, cors) {
  if (!hasAi(env)) return json({ error: 'unavailable' }, 501, cors);
  const { prompt } = body;
  if (typeof prompt !== 'string' || !prompt.trim()) return json({ error: 'prompt' }, 400, cors);
  const model = Object.hasOwn(CF_IMAGE_MODELS, body.model) ? body.model : CF_IMAGE_MODEL;
  let out;
  // flux sometimes refuses a harmless prompt ("8007: Input prompt contains NSFW content"):
  // the same input is tried up to NSFW_TRIES times; a lasting refusal is 422 blocked, which the
  // app treats as a refused prompt, not as a used-up free limit. The input is rebuilt every try
  // (a multipart body is a stream that can be read once).
  for (let attempt = 1; ; attempt++) {
    try {
      out = await env.AI.run(model, CF_IMAGE_MODELS[model](prompt.slice(0, CF_MAX_PROMPT), body));
      break;
    } catch (e) {
      const msg = String(e?.message ?? e);
      if (!NSFW.test(msg)) return aiError(e, cors);
      if (attempt >= NSFW_TRIES) return json({ error: 'blocked', detail: msg.slice(0, 200) }, 422, cors);
    }
  }
  if (typeof out?.image !== 'string' || !out.image) return json({ error: 'upstream' }, 502, cors);
  let bytes;
  try { bytes = Uint8Array.from(atob(out.image), (c) => c.charCodeAt(0)); } catch { return json({ error: 'upstream' }, 502, cors); }
  return new Response(bytes, { status: 200, headers: { 'Content-Type': isPng(bytes) ? 'image/png' : 'image/jpeg', ...cors } });
}

// Image check: the app sends a JPEG (<= 512 px, base64, optional data: prefix) and a YES/NO
// question. llava was deprecated on 2026-11-20; Llama 4 Scout takes chat messages with the image
// as a data: URL and answers { response }.
export const CF_CHECK_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';
const CHECK_MAX_BYTES = 300 * 1024;
const QUESTION_MAX = 1000;
const ANSWER_MAX = 1000;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
export async function cfCheck(body, env, cors) {
  if (!hasAi(env)) return json({ error: 'unavailable' }, 501, cors);
  const raw = typeof body.image === 'string' ? body.image.replace(/^data:image\/jpeg;base64,/, '') : '';
  if (!raw || raw.length % 4 === 1 || !B64.test(raw)) return json({ error: 'image' }, 400, cors);
  if (raw.length > Math.ceil(CHECK_MAX_BYTES / 3) * 4) return json({ error: 'too_large' }, 413, cors);
  let bytes;
  try { bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)); } catch { return json({ error: 'image' }, 400, cors); }
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) return json({ error: 'image' }, 400, cors);
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > QUESTION_MAX) return json({ error: 'question' }, 400, cors);
  let out;
  try {
    out = await env.AI.run(CF_CHECK_MODEL, {
      messages: [{ role: 'user', content: [
        { type: 'text', text: question },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${raw}` } },
      ] }],
      max_tokens: 64,
    });
  } catch (e) {
    return aiError(e, cors);
  }
  // the model may hand back a bare number ("2") already parsed
  const r = out?.response ?? out?.description;
  const text = typeof r === 'number' ? String(r) : r;
  const answer = typeof text === 'string' ? text.trim().slice(0, ANSWER_MAX) : '';
  if (!answer) return json({ error: 'upstream' }, 502, cors);
  return json({ answer }, 200, cors);
}

// Free LLM for the app's text (script, panels, ideas) when Gemini is out: Llama 3.3 70B fp8-fast
// is in the current catalog and on Workers AI's JSON-mode list. {messages, json?, temperature?} -> {text}
export const CF_TEXT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
// Allow-listed text models (all take chat messages) and their input shape. jsonMode: takes
// response_format (Llama 3.3 is on Workers AI's JSON-mode list, Gemma 4 lists the field; Mistral
// Small 3.1 does not, the prompt itself still asks for JSON). tokens: the output-length field.
// Llama and Mistral answer { response }; Gemma 4 answers OpenAI-style choices[].
export const CF_TEXT_MODELS = {
  [CF_TEXT_MODEL]: { jsonMode: true, tokens: 'max_tokens' },
  '@cf/mistralai/mistral-small-3.1-24b-instruct': { jsonMode: false, tokens: 'max_tokens' },
  '@cf/google/gemma-4-26b-a4b-it': { jsonMode: true, tokens: 'max_completion_tokens' },
};
const TEXT_ROLES = new Set(['system', 'user', 'assistant']);
const TEXT_MAX_MESSAGES = 20;
const TEXT_MAX_CHARS = 20000;
const TEXT_MAX_TOKENS = 4096;
const JSON_UNMET = /JSON Mode couldn.?t be met/i;
export async function cfText(body, env, cors) {
  const raw = body.messages;
  if (!Array.isArray(raw) || !raw.length || raw.length > TEXT_MAX_MESSAGES) return json({ error: 'messages' }, 400, cors);
  const messages = [];
  let chars = 0;
  for (const m of raw) {
    if (!m || typeof m !== 'object' || !TEXT_ROLES.has(m.role) || typeof m.content !== 'string') return json({ error: 'messages' }, 400, cors);
    chars += m.content.length;
    messages.push({ role: m.role, content: m.content });
  }
  if (chars > TEXT_MAX_CHARS) return json({ error: 'messages' }, 400, cors);
  if (!hasAi(env)) return json({ error: 'unavailable' }, 501, cors);
  const model = Object.hasOwn(CF_TEXT_MODELS, body.model) ? body.model : CF_TEXT_MODEL;
  const spec = CF_TEXT_MODELS[model];
  const input = { messages, [spec.tokens]: TEXT_MAX_TOKENS };
  if (Number.isFinite(body.temperature)) input.temperature = Math.min(2, Math.max(0, body.temperature));
  if (body.json === true && spec.jsonMode) input.response_format = { type: 'json_object' };
  let out;
  try {
    out = await env.AI.run(model, input);
  } catch (e) {
    // JSON mode is best effort on Workers AI: once more without it (the prompt still asks for JSON)
    if (!input.response_format || !JSON_UNMET.test(String(e?.message ?? e))) return aiError(e, cors);
    delete input.response_format;
    try { out = await env.AI.run(model, input); } catch (e2) { return aiError(e2, cors); }
  }
  const r = out?.response ?? out?.choices?.[0]?.message?.content;
  // reasoning models may put their thinking in the answer: keep only what follows it
  const text = r && typeof r === 'object' ? JSON.stringify(r) : typeof r === 'string' ? stripThinking(r) : '';
  if (!text) return json({ error: 'upstream' }, 502, cors);
  return json({ text }, 200, cors);
}

export function stripThinking(t) {
  return String(t).replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '').replace(/^[\s\S]*<\/think(?:ing)?>/i, '').trim();
}
