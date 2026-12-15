// How image prompts describe characters and locations. Pure, no imports.
//
// Identity: a fixed, compact English description made once (identitygen.js) and stored on the
// character / location as `identity` with `identitySource` = the text it was made from. Every
// panel prompt repeats it word for word. It is reused for as long as the user's own text is
// unchanged; editing the description makes it stale, and a new one is made the next time it is
// drawn.

// Age and role (Personajlar) join the source only when set, so older identities stay valid.
const extra = (label, v) => (typeof v === 'string' && v.trim() ? `\n${label}: ${v.replace(/\s+/g, ' ').trim()}` : '');
export const charSource = (c) => String(c?.description ?? '') + extra('Yosh', c?.age) + extra('Rol', c?.role);
export const locSource = (l) => `${l?.name ?? ''}\n${l?.description ?? ''}`;

const valid = (x, source) => (typeof x?.identity === 'string' && x.identity && x.identitySource === source ? x.identity : '');
export const charIdentity = (c) => valid(c, charSource(c));
export const locIdentity = (l) => valid(l, locSource(l));

// Image models ignore Uzbek/Russian, so character descriptions are rewritten into English
// once (cached on the character as visual + visualSource) and reused by every image prompt.
const VISUAL_MAX = 400;

export function buildVisualDescriptionPrompt(character) {
  return 'Rewrite as a concise English visual description of ONE person for an image generator '
    + '(appearance, clothing, accessories, build, hair). Output only the description.\n\n'
    + `Name: ${character.name ?? ''}\nDescription: ${character.description ?? ''}`;
}

export function parseVisualDescription(text) {
  return String(text ?? '').trim().slice(0, VISUAL_MAX).trim();
}

// True when there is a description and no visual made from that exact description.
export function needsVisual(character) {
  const desc = character.description ?? '';
  return !!desc.trim() && !(character.visual && character.visualSource === desc);
}

// What image prompts show for a character: the fresh English visual, else the raw description.
export function characterLook(character) {
  const desc = character.description ?? '';
  return character.visual && character.visualSource === desc ? character.visual : desc;
}
