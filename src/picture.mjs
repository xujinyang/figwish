// Pictures inside nodes: images (asset slots / local files), procedural drawings, icons —
// arranged as one frame, a deck, or a row/column with an ellipsis — plus annotation marks
// drawn on top (boxes, highlighted regions, arrows, ticks), which is how method figures show *mechanisms*.
import { VIS, FONT, TONES, INK } from './theme.mjs';
import { DRAWINGS, drawing } from './draw.mjs';
import { iconMarkup } from './assets.mjs';
import { xmlText } from './text.mjs';

const f = (v) => +(+v).toFixed(2);
const esc = (s) => xmlText(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const SCALE = { S: 0.75, M: 1, L: 1.45, XL: 1.9 };
const CELL_KINDS = ['tokens', 'vector', 'feature-map', 'volume'];   // count = number of cells, not copies
const GAP = 4, ELL = 13;

const hasPicture = (n) => !!(n._img?.length || n.draw || n.icon);
// Data-like nodes with a picture are drawn the way papers do: picture + caption, no box.
export const frameless = (n) => n.shape === 'plain' || (hasPicture(n) && ['input', 'output', 'data', 'tensor', 'note'].includes(n.kind));
const copies = (n) => (n.draw && CELL_KINDS.includes(n.draw) && !n._img?.length ? 1 : n.count || 1);

function frameSize(n) {
  const s = SCALE[n.size] || 1;
  if (n._img?.length === 1) {
    const ar = n._img[0].w / n._img[0].h, h = VIS.imageH * s;
    return { w: Math.max(30 * s, Math.min(VIS.imageMaxW * s, h * ar)), h };
  }
  if (n.draw) { const [w, h] = DRAWINGS[n.draw]; return { w: w * s, h: h * s }; }
  if (n.icon && frameless(n)) return { w: VIS.icon * s, h: VIS.icon * s };
  return null;
}

/** Size of the picture part of a node, or null. */
export function pictureSize(n) {
  if (n._img?.length > 1) {
    const s = SCALE[n.size] || 1, h = VIS.stackH * s;
    const ws = n._img.map((im) => Math.max(26 * s, Math.min(VIS.imageMaxW * s, h * (im.w / im.h))));
    return { w: Math.max(...ws), h: n._img.length * h + (n._img.length - 1) * VIS.stackGap, multi: ws };
  }
  const fr = frameSize(n);
  if (!fr) return null;
  const k = copies(n);
  if (k <= 1) return { ...fr, f: fr };
  const shown = k >= 4 ? 3 : k, ell = k >= 4 ? ELL : 0;
  if (n.arrange === 'row') return { w: shown * fr.w + (shown - 1) * GAP + ell, h: fr.h, f: fr };
  if (n.arrange === 'column') return { w: fr.w, h: shown * fr.h + (shown - 1) * GAP + ell, f: fr };
  const d = Math.min(k - 1, 3) * VIS.deck;
  return { w: fr.w + d, h: fr.h + d, f: fr };
}

/** Frame boxes (drawing order) + where to put the ellipsis + which frame carries the marks. */
function frames(n, x, y, pic) {
  const fr = pic.f, k = copies(n);
  if (k <= 1) return { list: [{ x, y, ...fr, i: 0 }], main: 0, dots: null };
  const shown = k >= 4 ? 3 : k;
  if (n.arrange === 'row' || n.arrange === 'column') {
    const R = n.arrange === 'row', list = [];
    let cur = R ? x : y, dots = null;
    for (let i = 0; i < shown; i++) {
      if (k >= 4 && i === shown - 1) { dots = R ? { x: cur + ELL / 2 - GAP / 2, y: y + fr.h / 2, R } : { x: x + fr.w / 2, y: cur + ELL / 2 - GAP / 2, R }; cur += ELL; }
      list.push(R ? { x: cur, y, ...fr, i } : { x, y: cur, ...fr, i });
      cur += (R ? fr.w : fr.h) + GAP;
    }
    return { list, main: 0, dots };
  }
  const m = Math.min(k - 1, 3), list = [];
  for (let i = m; i >= 0; i--) list.push({ x: x + i * VIS.deck, y: y + (m - i) * VIS.deck, ...fr, i });
  return { list, main: list.length - 1, dots: null };
}

function imageFrame(n, im, b, k, T) {
  const id = `fw-clip-${n.id}-${k}`;
  return `<clipPath id="${esc(id)}"><rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" rx="2"/></clipPath>`
    + `<image data-fw-image="${esc(n.slot || '')}" href="${im.href}" x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${esc(id)})"/>`
    + `<rect x="${f(b.x)}" y="${f(b.y)}" width="${f(b.w)}" height="${f(b.h)}" rx="2" fill="none" stroke="#FFFFFF" stroke-width="0.8"/>`
    + `<rect x="${f(b.x - 0.5)}" y="${f(b.y - 0.5)}" width="${f(b.w + 1)}" height="${f(b.h + 1)}" rx="2.4" fill="none" stroke="${T.stroke}" stroke-width="0.6"/>`;
}

function frameMarkup(n, b, T) {
  if (n._img?.length) return imageFrame(n, n._img[0], b, b.i, T);
  if (n.draw) return drawing(n.draw, b.x, b.y, b.w, b.h, T, n.id + b.i, CELL_KINDS.includes(n.draw) ? n.count : null);
  if (n.icon) return iconMarkup(n.icon, b.x, b.y, Math.min(b.w, b.h), T.solid);
  return '';
}

/** The picture part of a node at (x, y). */
export function pictureMarkup(n, x, y, pic, T) {
  let out = '';
  let main;
  if (pic.multi) {
    let yy = y;
    n._img.forEach((im, i) => {
      const w = pic.multi[i], h = (pic.h - (n._img.length - 1) * VIS.stackGap) / n._img.length;
      const b = { x: x + (pic.w - w) / 2, y: yy, w, h };
      out += imageFrame(n, im, b, i, T);
      if (i === 0) main = b;
      yy += h + VIS.stackGap;
    });
  } else {
    const F = frames(n, x, y, pic);
    for (const b of F.list) out += frameMarkup(n, b, T);
    if (F.dots) {
      const { x: cx, y: cy, R } = F.dots;
      for (const d of [-3.2, 0, 3.2]) out += `<circle cx="${f(R ? cx + d : cx)}" cy="${f(R ? cy : cy + d)}" r="1.1" fill="${INK.muted}"/>`;
    }
    main = F.list[F.main];
  }
  if (n._placeholder) out += `<rect data-fw-placeholder="${esc(n.slot)}" x="${f(main.x - 1.5)}" y="${f(main.y - 1.5)}" width="${f(main.w + 3)}" height="${f(main.h + 3)}" rx="3" fill="none" stroke="${TONES.orange.solid}" stroke-width="1" stroke-dasharray="3 2"/>`;
  out += marksMarkup(n, main, T);
  return out;
}

// ---------- annotation marks on the main frame
function marksMarkup(n, b, T0) {
  let out = '', labels = '';
  const placed = [];
  const hit = (r) => placed.some((q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h);
  for (const m of n.marks || []) {
    const T = TONES[m.tone] || (m.type === 'region' ? TONES.orange : TONES.red);
    const [ax, ay, aw, ah] = m.at;
    const X = b.x + ax * b.w, Y = b.y + ay * b.h, W = aw * b.w, H = ah * b.h;
    const dash = m.style === 'dashed' ? ' stroke-dasharray="3 2"' : '';
    switch (m.type) {
      case 'box':
        out += `<rect x="${f(X)}" y="${f(Y)}" width="${f(W)}" height="${f(H)}" rx="1.5" fill="none" stroke="#FFFFFF" stroke-width="2.6"/><rect x="${f(X)}" y="${f(Y)}" width="${f(W)}" height="${f(H)}" rx="1.5" fill="none" stroke="${T.solid}" stroke-width="1.4"${dash}/>`;
        break;
      case 'region':
        out += `<rect x="${f(X)}" y="${f(Y)}" width="${f(W)}" height="${f(H)}" fill="${T.solid}" fill-opacity="0.32" stroke="${T.solid}" stroke-width="1"${dash}/>`;
        break;
      case 'arrow': {
        const x2 = b.x + aw * b.w, y2 = b.y + ah * b.h, ang = Math.atan2(y2 - Y, x2 - X), L = 4.2;
        const head = `M${f(x2)},${f(y2)} L${f(x2 - L * Math.cos(ang - 0.45))},${f(y2 - L * Math.sin(ang - 0.45))} L${f(x2 - L * Math.cos(ang + 0.45))},${f(y2 - L * Math.sin(ang + 0.45))} Z`;
        out += `<path d="M${f(X)},${f(Y)} L${f(x2)},${f(y2)}" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/><path d="M${f(X)},${f(Y)} L${f(x2 - 2 * Math.cos(ang))},${f(y2 - 2 * Math.sin(ang))}" stroke="${T.solid}" stroke-width="1.4"${dash}/><path d="${head}" fill="${T.solid}" stroke="#FFFFFF" stroke-width="0.5"/>`;
        break;
      }
      case 'dot':
        out += `<circle cx="${f(X + W / 2)}" cy="${f(Y + H / 2)}" r="2.6" fill="${T.solid}" stroke="#FFFFFF" stroke-width="1"/>`;
        break;
      case 'check': case 'cross': {
        const cx = X + W / 2, cy = Y + H / 2, r = 5.5, col = m.type === 'check' ? TONES.green.solid : TONES.red.solid;
        const d = m.type === 'check' ? `M${f(cx - 3)},${f(cy + 0.2)} L${f(cx - 0.8)},${f(cy + 2.5)} L${f(cx + 3.2)},${f(cy - 2.6)}` : `M${f(cx - 2.6)},${f(cy - 2.6)} L${f(cx + 2.6)},${f(cy + 2.6)} M${f(cx + 2.6)},${f(cy - 2.6)} L${f(cx - 2.6)},${f(cy + 2.6)}`;
        out += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${r}" fill="${col}" stroke="#FFFFFF" stroke-width="1"/><path d="${d}" fill="none" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
        break;
      }
      case 'grid': {
        let d = '';
        for (let i = 1; i < m.n; i++) { d += `M${f(X + (W * i) / m.n)},${f(Y)} V${f(Y + H)} M${f(X)},${f(Y + (H * i) / m.n)} H${f(X + W)} `; }
        out += `<path d="${d}" stroke="#FFFFFF" stroke-width="0.8" stroke-opacity="0.9"${dash}/><rect x="${f(X)}" y="${f(Y)}" width="${f(W)}" height="${f(H)}" fill="none" stroke="#FFFFFF" stroke-width="0.8"/>`;
        break;
      }
    }
    if (m.label) {
      // try: inside top-left, inside bottom-left, above, below; first spot not taken by another label
      const size = FONT.sub - 1, w = m.label.length * size * 0.56 + 6, h = size + 4;
      const clampX = (x) => Math.min(Math.max(b.x - 4, x), b.x + b.w - w + 4);
      const spots = m.type === 'arrow' ? [[X, Y - h - 1], [X, Y + 2]] : [[X + 1.5, Y + 1.5], [X + 1.5, Y + H - h - 1.5], [X, Y - h - 1.5], [X, Y + H + 1.5]];
      let r = null;
      for (const [sx, sy] of spots) { const c = { x: clampX(sx), y: sy, w, h }; if (!hit(c)) { r = c; break; } }
      if (!r) r = { x: clampX(spots[0][0]), y: spots[0][1], w, h };
      placed.push(r);
      labels += `<rect x="${f(r.x)}" y="${f(r.y)}" width="${f(w)}" height="${f(h)}" rx="2" fill="${T.solid}" stroke="#FFFFFF" stroke-width="0.6"/>`
        + `<text data-fw-text="mark:${esc(n.id)}" x="${f(r.x + w / 2)}" y="${f(r.y + h / 2)}" font-size="${size}" font-weight="600" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">${esc(m.label)}</text>`;
    }
  }
  return out + labels;
}
