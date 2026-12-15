// Cloudflare Workers AI routes (free daily allocation, shared by both routes):
//   POST /cf/image  {prompt, steps}     -> image/jpeg  (FLUX.1 schnell)
//   POST /cf/check  {image, question}   -> {answer}    (Llama 4 Scout vision)
//   POST /cf/text   {messages, json?, temperature?} -> {text} (Llama 3.3 70B fp8-fast)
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
export async function cfImage(body, env, cors) {
  if (!hasAi(env)) return json({ error: 'unavailable' }, 501, cors);
  const { prompt } = body; // flux-1-schnell on Workers AI rejects a seed field
  if (typeof prompt !== 'string' || !prompt.trim()) return json({ error: 'prompt' }, 400, cors);
  // steps 1..8 (more steps = more detail, more neurons); anything else falls back to 4
  const steps = Number.isInteger(body.steps) ? Math.min(8, Math.max(1, body.steps)) : 4;
  const input = { prompt: prompt.slice(0, CF_MAX_PROMPT), steps };
  let out;
  // flux-schnell sometimes refuses a harmless prompt ("8007: Input prompt contains NSFW content"):
  // the same input is tried up to NSFW_TRIES times; a lasting refusal is 422 blocked, which the
  // app treats as a refused prompt, not as a used-up free limit.
  for (let attempt = 1; ; attempt++) {
    try {
      out = await env.AI.run(CF_IMAGE_MODEL, input);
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
  return new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/jpeg', ...cors } });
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
  const input = { messages, max_tokens: TEXT_MAX_TOKENS };
  if (Number.isFinite(body.temperature)) input.temperature = Math.min(2, Math.max(0, body.temperature));
  if (body.json === true) input.response_format = { type: 'json_object' };
  let out;
  try {
    out = await env.AI.run(CF_TEXT_MODEL, input);
  } catch (e) {
    // JSON mode is best effort on Workers AI: once more without it (the prompt still asks for JSON)
    if (!input.response_format || !JSON_UNMET.test(String(e?.message ?? e))) return aiError(e, cors);
    delete input.response_format;
    try { out = await env.AI.run(CF_TEXT_MODEL, input); } catch (e2) { return aiError(e2, cors); }
  }
  const r = out?.response;
  const text = r && typeof r === 'object' ? JSON.stringify(r) : typeof r === 'string' ? r.trim() : '';
  if (!text) return json({ error: 'upstream' }, 502, cors);
  return json({ text }, 200, cors);
}
