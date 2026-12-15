// POST /together/image {prompt, width?, height?, seed?} -> image bytes, through Together AI's free
// FLUX.1 schnell model (secret TOGETHER_API_KEY; without it 501 unavailable and the app skips it).
// Together allows about 10 images a minute: its 429 is passed on as 429 quota with Retry-After.
export const TOGETHER_MODEL = 'black-forest-labs/FLUX.1-schnell-Free';
const URL_ = 'https://api.together.xyz/v1/images/generations';
const MAX_PROMPT = 4000;
const STEPS = 4; // the free schnell endpoint allows 1..4

const json = (obj, status, cors, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors, ...extra } });
const side = (v) => Math.min(1440, Math.max(256, Math.floor((Math.round(Number(v)) || 1024) / 16) * 16));

function sniff(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return 'image/webp';
  return 'image/jpeg';
}

export async function togetherImage(body, env, cors) {
  const key = env?.TOGETHER_API_KEY;
  if (!key) return json({ error: 'unavailable' }, 501, cors);
  const { prompt } = body;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT) return json({ error: 'prompt' }, 400, cors);
  const payload = { model: TOGETHER_MODEL, prompt, width: side(body.width), height: side(body.height), steps: STEPS, n: 1, response_format: 'b64_json' };
  if (body.seed != null && Number.isFinite(Number(body.seed))) payload.seed = Math.trunc(Number(body.seed));
  let up;
  try {
    up = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(payload) });
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  if (!up.ok) {
    let detail = '';
    try { detail = (await up.text()).split(key).join('[key]').slice(0, 300); } catch { /* ignore */ }
    if (up.status === 429) {
      const ra = up.headers.get('retry-after');
      return json({ error: 'quota', detail }, 429, cors, /^\d+$/.test(ra ?? '') ? { 'Retry-After': ra } : {});
    }
    if ((up.status === 400 || up.status === 422) && /nsfw|safety|moderation/i.test(detail)) return json({ error: 'blocked', detail }, 422, cors);
    return json({ error: 'upstream', status: up.status, detail }, 502, cors);
  }
  let bytes;
  try {
    const b64 = (await up.json())?.data?.[0]?.b64_json;
    if (typeof b64 !== 'string' || !b64) throw new Error('empty');
    bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  return new Response(bytes, { status: 200, headers: { 'Content-Type': sniff(bytes), ...cors } });
}
