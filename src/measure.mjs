// Text measurement. Real glyph widths come from the browser (canvas.measureText with the exact
// font stack used in the SVG). A heuristic is the fallback when no browser is available.
import { FONT } from './theme.mjs';
import { xmlText } from './text.mjs';

export function heuristicWidth(str, size, weight = 400) {
  let w = 0;
  for (const ch of str) {
    const c = ch.codePointAt(0);
    if (c >= 0x2e80) w += 1.0;               // CJK & full-width
    else if ('ilI.,:;|!\'`'.includes(ch)) w += 0.28;
    else if ('mwMW@'.includes(ch)) w += 0.85;
    else if (ch === ' ') w += 0.28;
    else if (ch >= 'A' && ch <= 'Z') w += 0.66;
    else w += 0.55;
  }
  return w * size * (weight >= 600 ? 1.06 : 1);
}

/** items: [{ text, size, weight }] -> widths[] (px). page may be null. */
export async function measureAll(page, items) {
  items = items.map((it) => ({ ...it, text: xmlText(it.text) }));
  if (!page) return items.map((it) => heuristicWidth(it.text, it.size, it.weight));
  return page.call((items, family) => {
    const ctx = document.createElement('canvas').getContext('2d');
    return items.map((it) => {
      ctx.font = `${it.weight || 400} ${it.size}px ${family}`;
      return ctx.measureText(it.text).width;
    });
  }, items, FONT.family);
}
