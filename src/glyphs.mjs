// Editable, deliberately schematic data glyphs. Coordinates belong to reusable
// components, never the intent; all four use the same 24-unit box.
import { INK } from './theme.mjs';

export function nodeGlyph(name, x, y, T) {
  const rect = (x, y, w, h, fill, rx = 1.4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
  let marks = '';
  switch (name) {
    case 'views':
      marks = rect(6, 2, 17, 13, T.fill) + rect(1, 7, 18, 14, INK.white)
        + `<path d="M2 18 L7 13 L10 16 L14 12 L18 16 V20 H2 Z" fill="${T.soft}" stroke="none"/><circle cx="6" cy="11" r="1.2" fill="${T.ink}" stroke="none"/>`;
      break;
    case 'grid':
      marks = rect(3, 3, 18, 18, T.fill) + `<path d="M9 3v18 M15 3v18 M3 9h18 M3 15h18" fill="none"/><path d="M9 9h6v6H9Z M15 15h6v6h-6Z" fill="${T.solid}" stroke="none"/>`;
      break;
    case 'dialogue':
      marks = `<path d="M8 10h14v9h-3v3l-4-3H8Z" fill="${T.soft}"/><path d="M2 3h15v10h-8l-4 3v-3H2Z" fill="${INK.white}"/><path d="M5 7h9 M5 9.5h6" fill="none"/>`;
      break;
    case 'geometry':
      marks = `<path d="M2 10l10-6 10 6-10 6Z M2 10v5l10 6 10-6v-5 M12 16v5" fill="${T.soft}"/><path d="M2 10l10-6 10 6-10 6Z" fill="${T.fill}"/><path d="M12 10V1 M12 10l8 4 M12 10l-8 4" fill="none" stroke="${T.ink}"/>`;
      break;
  }
  return `<g aria-hidden="true" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})" stroke="${T.solid}" stroke-width="1" stroke-linejoin="round" stroke-linecap="round">${marks}</g>`;
}
