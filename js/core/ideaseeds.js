// Local word pools for "Tab writes an idea": each request draws a random mix so the
// model starts from a different premise every time.
export const IDEAS_KEY = 'komiks-ai:ideas';
export const AVOID_MAX = 20;
const IDEA_MAX = 1200;

export const POOLS = {
  genre: [
    'sci-fi', 'fantasy', 'mystery', 'comedy', 'slice-of-life', 'horror-lite', 'sports', 'school',
    'cyberpunk', 'historical', 'fairy tale', 'post-apocalyptic', 'heist', 'romance', 'detective noir',
    'superhero', 'time travel', 'survival adventure', 'cooking drama', 'musical',
  ],
  setting: [
    'a Samarkand bazaar at dawn', 'the Chorsu market in Tashkent', 'a Tashkent metro station at midnight',
    'a mountain village in Chimgan', 'an ancient caravanserai on the Silk Road', 'a cotton field at harvest time',
    'a desert in Kyzylkum', 'the blue-tiled Registan square', 'a Bukhara madrasa courtyard',
    'a Khiva fortress wall', 'a dried-up shore of the Aral Sea', 'a Fergana valley silk workshop',
    'a Soviet-era apartment block courtyard', 'a floating city above the clouds', 'an underwater research base',
    'a night train crossing the steppe', 'an abandoned observatory', 'a rooftop garden in a megacity',
    'a lighthouse on a stormy coast', 'a tiny space station orbiting Jupiter', 'a school chess club',
    'a wedding hall (to\'yxona) during a huge feast',
  ],
  protagonist: [
    'a stubborn grandmother', 'a shy delivery courier', 'a retired circus strongman', 'a twelve-year-old inventor',
    'a nervous apprentice baker', 'a street cat who understands people', 'a forgetful wizard', 'a rookie police officer',
    'a lonely maintenance robot', 'a famous chess champion who lost everything', 'a taxi driver with a secret',
    'a girl who collects lost keys', 'an old carpet weaver', 'a football goalkeeper afraid of the ball',
    'a museum night guard', 'a runaway prince', 'a bored ghost', 'a teenage DJ', 'a pomegranate farmer',
    'a doctor on her first night shift',
  ],
  twist: [
    'the villain turns out to be their future self', 'the map they follow is alive', 'every lie they tell becomes true',
    'the town forgets them every sunset', 'their shadow starts acting on its own', 'the treasure is a recipe',
    'the rival is secretly helping them', 'time stops whenever they laugh', 'the monster is just lonely',
    'the clue was hidden in a children\'s song', 'the city is a sleeping giant', 'the stolen object steals back',
    'the mentor never existed', 'they swap bodies with a pet', 'the old photograph changes every day',
    'the winning move is to lose on purpose',
  ],
  tone: [
    'heartwarming', 'absurd and funny', 'tense and mysterious', 'bittersweet', 'epic', 'cozy',
    'dark but hopeful', 'whimsical', 'action-packed', 'nostalgic',
  ],
};

// Mulberry32: tiny seedable RNG returning floats in [0, 1).
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

export function drawIngredients(rng) {
  const pick = (list) => list[Math.floor(rng() * list.length) % list.length];
  return {
    genre: pick(POOLS.genre),
    setting: pick(POOLS.setting),
    protagonist: pick(POOLS.protagonist),
    twist: pick(POOLS.twist),
    tone: pick(POOLS.tone),
  };
}

const norm = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase();

// Newest first, case/space-insensitive de-duplication, at most AVOID_MAX.
export function rememberIdea(list, idea, max = AVOID_MAX) {
  const base = Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x.trim()) : [];
  const text = String(idea ?? '').trim().replace(/\s+/g, ' ');
  if (!text) return base.slice(0, max);
  return [text, ...base.filter((x) => norm(x) !== norm(text))].slice(0, max);
}

export function loadIdeas(storage = globalThis.localStorage) {
  try {
    const v = JSON.parse(storage?.getItem(IDEAS_KEY));
    return rememberIdea(v, '');
  } catch { return []; }
}

export function saveIdea(idea, storage = globalThis.localStorage) {
  const list = rememberIdea(loadIdeas(storage), idea);
  try { storage?.setItem(IDEAS_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
  return list;
}

// Tab writes an idea when the field is empty, and rerolls an untouched AI idea exactly once
// (rerolls = Tab rerolls since the field was last empty or edited); after that, and always
// with Shift, Tab moves focus on. The 🎲 button asks for a new idea any time.
// enabled: the "Tab bilan g'oya" setting (settings.general.ideaTab).
export function shouldInterceptTab({ value, aiFilled, edited, shift, rerolls = 0, enabled = true }) {
  if (shift || enabled === false) return false;
  if (!String(value ?? '').trim()) return true;
  return !!aiFilled && !edited && rerolls < 1;
}

// Model output -> plain idea text (no wrapping quotes or "Idea:" label).
export function cleanIdea(text) {
  let s = String(text ?? '').trim().replace(/\s+/g, ' ');
  s = s.replace(/^(?:g['ʻ’`]oya|idea|идея)\s*[:\-–—]\s*/i, '');
  s = s.replace(/^["“«„'‘]+|["”»“'’]+$/g, '').trim();
  return s.slice(0, IDEA_MAX).trim();
}
