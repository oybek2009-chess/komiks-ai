// Makes the fixed identities (identity.js) of characters and locations that have none yet:
// one JSON text call for all of them, the first time they are drawn. Free image routes take no
// reference image and no seed, so the same words in every prompt are what keeps people alike.
import { extractJson, sanitizeScene, characterLook } from './prompts.js';
import { charIdentity, locIdentity, charSource, locSource } from './identity.js';
import { charDetails } from '../core/charopts.js';

export const IDENTITY_MAX = 300;
const HEADER = 'Write a fixed visual identity';

// -> [{ key: 'C1' | 'L1', kind, item, name, text }] for those without a valid identity.
export function identityTargets(project, characters = project.characters ?? [], locations = project.locations ?? []) {
  const out = [];
  let nc = 0, nl = 0;
  characters.forEach((c) => {
    if (!charIdentity(c)) out.push({ key: `C${++nc}`, kind: 'character', item: c, name: String(c.name ?? ''), text: characterLook(c) + charDetails(c) });
  });
  locations.forEach((l) => {
    if (!locIdentity(l)) out.push({ key: `L${++nl}`, kind: 'location', item: l, name: String(l.name ?? ''), text: String(l.description ?? '') });
  });
  return out;
}

const line = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export function buildIdentityPrompt(items) {
  const list = items.map((x) => `${x.key}: ${line(x.name) || '(no name)'} - ${line(x.text) || '(no description, invent a fitting look)'}`).join('\n');
  return `${HEADER} for each item below, for an image generator that must draw it identically in every comic panel. `
    + 'English only, no names, one line of at most 40 words each, comma-separated.\n'
    + 'For a person (C keys), in this order: hair colour and style, eye colour, skin tone, age, body type, '
    + 'a distinctive outfit with its colours, one signature item.\n'
    + 'For a place (L keys): its key colours, lighting and landmarks.\n'
    + 'Keep everything the description says; invent only what is missing. '
    + 'Return JSON only, one string per key, e.g. {"C1":"...","L2":"..."}\n\n'
    + list;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One clean line: no quotes, brackets or names (models draw names as lettering), <= IDENTITY_MAX.
export function cleanIdentity(text, name = '') {
  let s = line(text).replace(/["'`“”„«»‘’<>{}[\]\\/|*#]/g, '');
  const n = line(name);
  if (n.length >= 2) {
    s = s.replace(new RegExp(`^${esc(n)}\\s*[:\\-–—,]\\s*`, 'i'), '');
    s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}(?:s)?(?![\\p{L}\\p{N}])`, 'giu'), '');
  }
  s = sanitizeScene(s).replace(/\s+([,;.])/g, '$1').replace(/([,;])(?:\s*[,;])+/g, '$1').replace(/^[\s,;:.\-]+/, '').trim();
  if (s.length > IDENTITY_MAX) s = s.slice(0, IDENTITY_MAX + 1).replace(/\s+\S*$/, '');
  return s.replace(/[\s,;:.\-]+$/, '');
}

// -> Map key -> identity text, for the keys asked about with a usable answer.
export function parseIdentities(text, items) {
  const data = extractJson(text);
  const out = new Map();
  if (!data || typeof data !== 'object') return out;
  for (const x of items) {
    const v = data[x.key];
    if (typeof v !== 'string') continue;
    const s = cleanIdentity(v, x.name);
    if (s.length >= 10) out.set(x.key, s);
  }
  return out;
}

const isAbort = (e) => e?.name === 'AbortError';

// Gives an identity to every listed character / location that lacks one. generate(prompt) is a
// JSON text call. A failure leaves them as they were (their plain look is used); an abort is
// rethrown. Returns true when something was stored.
export async function ensureIdentities(project, characters, locations, generate) {
  const items = identityTargets(project, characters, locations);
  if (!items.length) return false;
  let found;
  try {
    found = parseIdentities(await generate(buildIdentityPrompt(items)), items);
  } catch (e) {
    if (isAbort(e)) throw e;
    return false;
  }
  for (const x of items) {
    const s = found.get(x.key);
    if (!s) continue;
    x.item.identity = s;
    x.item.identitySource = x.kind === 'character' ? charSource(x.item) : locSource(x.item);
  }
  return found.size > 0;
}
