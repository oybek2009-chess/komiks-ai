// "3 ta variant": three scripts written at the same time from one prompt, at slightly different
// temperatures around the "Ijodkorlik" setting. Pure apart from the chain it is given.
import { buildScriptPrompt } from '../ai/prompts.js';
import { textTemperature } from './genopts.js';
import { cleanScript } from './scriptdoc.js';
import { EXTRA_LIMITS } from './comicextra.js';

export const VARIANT_COUNT = 3;
const STEP = 0.2;
const AUTO_BASE = 0.9; // "Standart": the variants still need temperatures to differ

// [base - 0.2, base, base + 0.2], shifted to stay inside the temperature limits.
export function variantTemperatures(comic) {
  const [lo, hi] = EXTRA_LIMITS.temperature;
  const base = textTemperature(comic) ?? AUTO_BASE;
  const shift = Math.min(0, hi - (base + STEP)) + Math.max(0, lo - (base - STEP));
  return [-STEP, 0, STEP].map((d) => Math.round((base + d + shift) * 10) / 10);
}

// -> [script | null] x 3 (null: that call failed). Throws only when all three failed.
export async function scriptVariants(project, { settings, chain, story, signal }) {
  const prompt = buildScriptPrompt(project.idea, project.language, project.panelCountTarget, project.pageCountTarget, story);
  const results = await Promise.allSettled(variantTemperatures(settings.comic).map((temperature) =>
    chain.run('text', (p) => p.generateText(prompt, { settings, signal, temperature }))));
  const out = results.map((r) => (r.status === 'fulfilled' ? cleanScript(r.value.value) || null : null));
  if (!out.some(Boolean)) throw results.find((r) => r.status === 'rejected')?.reason ?? new Error('empty');
  return out;
}
