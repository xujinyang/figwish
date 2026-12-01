// Procedural, editable schematics for the things CS method figures show instead of words:
// photos, feature maps, tokens, attention maps, depth, noise, masks, point clouds, graphs, charts, documents, code…
// Every drawing is plain vector shapes coloured from the node's tone, so it stays editable and on-palette.
import { INK } from './theme.mjs';

export const DRAWINGS = {
  photo: [56, 42], photos: [62, 48], 'feature-map': [46, 44], tokens: [52, 11], vector: [11, 44], matrix: [40, 40],
  heatmap: [40, 40], depth: [56, 42], noise: [40, 40], mask: [44, 40], 'point-cloud': [52, 42], graph: [50, 42],
  bars: [46, 38], curve: [52, 38], doc: [32, 42], code: [46, 38], waveform: [60, 26], video: [64, 40], cube: [40, 40],
  table: [50, 38], chat: [52, 40], text: [52, 30], scene3d: [56, 42], map: [52, 40], molecule: [48, 42], volume: [44, 44],
};

const f = (v) => +(+v).toFixed(2);
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function mix(a, b, t) {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const VIRIDIS = ['#440154', '#3B528B', '#21918C', '#5DC863', '#FDE725'];
const ramp = (t, stops = VIRIDIS) => { const k = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1))); return mix(stops[k], stops[k + 1], t * (stops.length - 1) - k); };

/** Draw `kind` into box (x, y, w, h). T = tone {fill, soft, stroke, ink, solid}. seed varies details. */
export function drawing(kind, x, y, w, h, T, seed = 'x', n = null) {
  const R = rng(hashStr(seed + kind));
  const g = [];
  const rect = (rx, ry, rw, rh, fill, extra = '') => g.push(`<rect x="${f(rx)}" y="${f(ry)}" width="${f(rw)}" height="${f(rh)}" fill="${fill}"${extra}/>`);
  const frame = (rx = 2) => g.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${rx}" fill="none" stroke="${T.stroke}" stroke-width="0.8"/>`);
  switch (kind) {
    case 'photo': case 'scene3d': {
      rect(x, y, w, h, mix(T.fill, '#FFFFFF', 0.1), ` rx="2"`);
      rect(x, y, w, h * 0.62, mix(T.soft, '#FFFFFF', 0.35), ` rx="2"`);
      g.push(`<circle cx="${f(x + w * 0.74)}" cy="${f(y + h * 0.26)}" r="${f(h * 0.1)}" fill="#F4B740"/>`);
      g.push(`<path d="M${f(x)},${f(y + h * 0.78)} L${f(x + w * 0.3)},${f(y + h * 0.36)} L${f(x + w * 0.52)},${f(y + h * 0.66)} L${f(x + w * 0.66)},${f(y + h * 0.5)} L${f(x + w)},${f(y + h * 0.86)} V${f(y + h)} H${f(x)} Z" fill="${T.solid}" opacity="0.75"/>`);
      g.push(`<path d="M${f(x)},${f(y + h * 0.9)} Q${f(x + w * 0.5)},${f(y + h * 0.74)} ${f(x + w)},${f(y + h * 0.92)} V${f(y + h)} H${f(x)} Z" fill="${T.ink}" opacity="0.55"/>`);
      if (kind === 'scene3d') g.push(`<path d="M${f(x + w * 0.12)},${f(y + h * 0.3)} l${f(w * 0.12)},-${f(h * 0.08)} l${f(w * 0.12)},${f(h * 0.08)} l-${f(w * 0.12)},${f(h * 0.08)} Z" fill="#FFFFFF" stroke="${T.ink}" stroke-width="0.6"/>`);
      frame();
      break;
    }
    case 'photos': {
      const k = 3, dx = w * 0.1, dy = h * 0.12, pw = w - dx * (k - 1), ph = h - dy * (k - 1);
      for (let i = k - 1; i >= 0; i--) g.push(drawing('photo', x + dx * (k - 1 - i), y + dy * i, pw, ph, T, seed + i));
      break;
    }
    case 'feature-map': case 'volume': {
      // k slices offset diagonally, back to front, drawn as skewed parallelograms
      const k = n || 4, step = Math.min(6, w * 0.12), sw = w - step * (k - 1) - 6, sh = h - step * (k - 1);
      for (let i = 0; i < k; i++) {
        const ox = x + step * i, oy = y + step * (k - 1 - i);
        const fill = mix(T.soft, T.solid, 0.1 + 0.55 * (i / Math.max(1, k - 1)));
        g.push(`<path d="M${f(ox)},${f(oy + 6)} L${f(ox + 6)},${f(oy)} L${f(ox + 6 + sw)},${f(oy)} L${f(ox + sw)},${f(oy + 6)} Z M${f(ox)},${f(oy + 6)} H${f(ox + sw)} V${f(oy + sh)} H${f(ox)} Z" fill="${fill}" stroke="${T.ink}" stroke-width="0.5" stroke-linejoin="round"/>`);
        g.push(`<path d="M${f(ox + sw)},${f(oy + 6)} L${f(ox + sw + 6)},${f(oy)} V${f(oy + sh - 6)} L${f(ox + sw)},${f(oy + sh)} Z" fill="${mix(fill, T.ink, 0.25)}" stroke="${T.ink}" stroke-width="0.5" stroke-linejoin="round"/>`);
      }
      break;
    }
    case 'tokens': case 'vector': {
      const k = n || (kind === 'tokens' ? 5 : 4);
      const horiz = kind === 'tokens';
      const cell = horiz ? Math.min(h, (w - (k - 1) * 2) / k) : Math.min(w, (h - (k - 1) * 2) / k);
      for (let i = 0; i < k; i++) {
        const t = R();
        const cx = horiz ? x + i * (cell + 2) : x + (w - cell) / 2, cy = horiz ? y + (h - cell) / 2 : y + i * (cell + 2);
        rect(cx, cy, cell, cell, mix(T.soft, T.solid, 0.1 + 0.7 * t), ` rx="1.5" stroke="${T.stroke}" stroke-width="0.6"`);
      }
      break;
    }
    case 'matrix': case 'heatmap': case 'table': {
      const cols = kind === 'table' ? 4 : 6, rows = kind === 'table' ? 4 : 6, cw = w / cols, ch = h / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        let fill;
        if (kind === 'table') fill = r === 0 ? T.soft : (r % 2 ? '#FFFFFF' : mix(T.fill, '#FFFFFF', 0.4));
        else if (kind === 'heatmap') fill = mix('#FFFFFF', T.solid, Math.min(1, (r === c ? 0.75 : 0.08) + R() * 0.35));
        else fill = mix(T.fill, T.solid, R() * 0.8);
        rect(x + c * cw, y + r * ch, cw, ch, fill, ` stroke="#FFFFFF" stroke-width="0.6"`);
      }
      frame(1);
      break;
    }
    case 'depth': {
      const bands = 8;
      for (let i = 0; i < bands; i++) rect(x, y + (h / bands) * i, w, h / bands + 0.4, ramp(i / (bands - 1)));
      g.push(`<path d="M${f(x + w * 0.15)},${f(y + h)} L${f(x + w * 0.3)},${f(y + h * 0.45)} L${f(x + w * 0.5)},${f(y + h * 0.6)} L${f(x + w * 0.7)},${f(y + h * 0.35)} L${f(x + w * 0.9)},${f(y + h)} Z" fill="${ramp(0.15)}" opacity="0.75"/>`);
      frame();
      break;
    }
    case 'noise': {
      const k = 10, cw = w / k, ch = h / k;
      for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) { const v = Math.round(90 + R() * 140).toString(16).padStart(2, '0'); rect(x + c * cw, y + r * ch, cw + 0.2, ch + 0.2, `#${v}${v}${v}`); }
      frame(1);
      break;
    }
    case 'mask': {
      rect(x, y, w, h, '#1D2127', ` rx="2"`);
      g.push(`<path d="M${f(x + w * 0.2)},${f(y + h * 0.8)} C${f(x + w * 0.1)},${f(y + h * 0.3)} ${f(x + w * 0.45)},${f(y + h * 0.1)} ${f(x + w * 0.6)},${f(y + h * 0.3)} C${f(x + w * 0.8)},${f(y + h * 0.2)} ${f(x + w * 0.95)},${f(y + h * 0.6)} ${f(x + w * 0.7)},${f(y + h * 0.85)} Z" fill="#FFFFFF"/>`);
      break;
    }
    case 'point-cloud': {
      for (let i = 0; i < 70; i++) {
        const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 0.5;
        const px = x + w / 2 + Math.cos(a) * r * w * 0.95, py = y + h * 0.55 + Math.sin(a) * r * h * 0.7 - (R() - 0.5) * h * 0.2;
        g.push(`<circle cx="${f(px)}" cy="${f(py)}" r="1.1" fill="${mix(T.solid, T.ink, R() * 0.6)}"/>`);
      }
      break;
    }
    case 'graph': case 'molecule': {
      const k = 6, pts = [];
      for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2 + R() * 0.5; pts.push([x + w / 2 + Math.cos(a) * w * 0.38, y + h / 2 + Math.sin(a) * h * 0.36]); }
      pts.push([x + w / 2, y + h / 2]);
      const es = [[0, 6], [1, 6], [2, 6], [3, 4], [4, 5], [5, 0], [1, 2], [3, 6]];
      for (const [a, b] of es) g.push(`<line x1="${f(pts[a][0])}" y1="${f(pts[a][1])}" x2="${f(pts[b][0])}" y2="${f(pts[b][1])}" stroke="${T.stroke}" stroke-width="1"/>`);
      pts.forEach((p, i) => g.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${kind === 'molecule' ? 3.6 : 3.2}" fill="${i === 6 ? T.solid : kind === 'molecule' && i % 2 ? '#E06C5A' : T.soft}" stroke="${T.ink}" stroke-width="0.6"/>`));
      break;
    }
    case 'bars': {
      const k = 5, bw = (w - 6) / k;
      for (let i = 0; i < k; i++) { const bh = h * (0.25 + 0.7 * R()); rect(x + 3 + i * bw + 1, y + h - bh, bw - 2, bh, i === k - 1 ? T.solid : T.soft, ` stroke="${T.stroke}" stroke-width="0.5"`); }
      g.push(`<path d="M${f(x)},${f(y)} V${f(y + h)} H${f(x + w)}" fill="none" stroke="${INK.muted}" stroke-width="0.8"/>`);
      break;
    }
    case 'curve': {
      let d = `M${f(x + 2)},${f(y + h * 0.85)}`;
      for (let i = 1; i <= 8; i++) d += ` L${f(x + 2 + (i / 8) * (w - 4))},${f(y + h * (0.85 - 0.7 * (1 - Math.exp(-i / 3))) + (R() - 0.5) * 3)}`;
      g.push(`<path d="M${f(x)},${f(y)} V${f(y + h)} H${f(x + w)}" fill="none" stroke="${INK.muted}" stroke-width="0.8"/>`);
      g.push(`<path d="${d}" fill="none" stroke="${T.solid}" stroke-width="1.4" stroke-linejoin="round"/>`);
      break;
    }
    case 'doc': case 'text': {
      if (kind === 'doc') g.push(`<path d="M${f(x)},${f(y)} H${f(x + w - 8)} L${f(x + w)},${f(y + 8)} V${f(y + h)} H${f(x)} Z" fill="#FFFFFF" stroke="${T.stroke}" stroke-width="0.9"/><path d="M${f(x + w - 8)},${f(y)} V${f(y + 8)} H${f(x + w)}" fill="${T.fill}" stroke="${T.stroke}" stroke-width="0.9"/>`);
      else rect(x, y, w, h, '#FFFFFF', ` rx="3" stroke="${T.stroke}" stroke-width="0.9"`);
      const rows = kind === 'doc' ? 5 : 3, top = y + (kind === 'doc' ? 11 : 7), step = (h - (kind === 'doc' ? 15 : 12)) / Math.max(1, rows - 1);
      for (let i = 0; i < rows; i++) g.push(`<line x1="${f(x + 5)}" y1="${f(top + i * step)}" x2="${f(x + 5 + (w - 10) * (i === rows - 1 ? 0.55 : 0.85 + R() * 0.15))}" y2="${f(top + i * step)}" stroke="${i === 0 ? T.solid : T.stroke}" stroke-width="${i === 0 ? 1.6 : 1.1}" stroke-linecap="round"/>`);
      break;
    }
    case 'code': {
      rect(x, y, w, h, '#2B303B', ` rx="3"`);
      const cols = ['#C792EA', '#82AAFF', '#C3E88D', '#F78C6C', '#89DDFF'];
      for (let i = 0; i < 5; i++) {
        const ind = [0, 1, 2, 1, 0][i] * 5, len = (w - 10 - ind) * (0.4 + R() * 0.55);
        g.push(`<line x1="${f(x + 5 + ind)}" y1="${f(y + 7 + i * ((h - 12) / 4))}" x2="${f(x + 5 + ind + len)}" y2="${f(y + 7 + i * ((h - 12) / 4))}" stroke="${cols[i]}" stroke-width="1.5" stroke-linecap="round"/>`);
      }
      break;
    }
    case 'waveform': {
      let d = '';
      const k = 30;
      for (let i = 0; i < k; i++) { const amp = (0.15 + 0.85 * Math.abs(Math.sin(i * 0.5 + R()))) * h / 2 * (0.4 + R() * 0.6); const xx = x + (i + 0.5) * (w / k); d += `M${f(xx)},${f(y + h / 2 - amp)} V${f(y + h / 2 + amp)} `; }
      g.push(`<path d="${d}" stroke="${T.solid}" stroke-width="1.3" stroke-linecap="round"/>`);
      break;
    }
    case 'video': {
      rect(x, y, w, h, '#2B303B', ` rx="2"`);
      const k = 3, fw = (w - 8) / k;
      for (let i = 0; i < k; i++) g.push(drawing('photo', x + 4 + i * fw + 1, y + 6, fw - 2, h - 12, T, seed + 'v' + i));
      for (let i = 0; i < 8; i++) { rect(x + 3 + i * (w - 6) / 8, y + 1.5, 3, 2.5, '#FFFFFF'); rect(x + 3 + i * (w - 6) / 8, y + h - 4, 3, 2.5, '#FFFFFF'); }
      break;
    }
    case 'cube': {
      const s = Math.min(w, h) * 0.62, d = s * 0.38, ox = x + (w - s - d) / 2, oy = y + (h - s - d) / 2 + d;
      g.push(`<path d="M${f(ox)},${f(oy)} h${f(s)} v${f(s)} h-${f(s)} Z" fill="${T.soft}" stroke="${T.ink}" stroke-width="0.8"/>`);
      g.push(`<path d="M${f(ox)},${f(oy)} l${f(d)},-${f(d)} h${f(s)} l-${f(d)},${f(d)} Z" fill="${T.fill}" stroke="${T.ink}" stroke-width="0.8"/>`);
      g.push(`<path d="M${f(ox + s)},${f(oy)} l${f(d)},-${f(d)} v${f(s)} l-${f(d)},${f(d)} Z" fill="${T.solid}" opacity="0.7" stroke="${T.ink}" stroke-width="0.8"/>`);
      break;
    }
    case 'chat': {
      g.push(`<path d="M${f(x)},${f(y + 2)} h${f(w * 0.7)} v${f(h * 0.38)} h-${f(w * 0.55)} l-${f(5)},${f(5)} v-5 h-${f(w * 0.15 - 5)} Z" fill="${T.soft}" stroke="${T.stroke}" stroke-width="0.8"/>`);
      g.push(`<path d="M${f(x + w)},${f(y + h * 0.5)} h-${f(w * 0.7)} v${f(h * 0.38)} h${f(w * 0.55)} l${f(5)},${f(5)} v-5 h${f(w * 0.15 - 5)} Z" fill="#FFFFFF" stroke="${T.stroke}" stroke-width="0.8"/>`);
      for (const [yy, xx] of [[y + 2 + h * 0.19, x + 5], [y + h * 0.69, x + w * 0.35]]) g.push(`<line x1="${f(xx)}" y1="${f(yy)}" x2="${f(xx + w * 0.45)}" y2="${f(yy)}" stroke="${T.ink}" stroke-width="1.2" stroke-linecap="round" opacity="0.6"/>`);
      break;
    }
    case 'map': {
      rect(x, y, w, h, mix(T.fill, '#FFFFFF', 0.2), ` rx="2"`);
      g.push(`<path d="M${f(x)},${f(y + h * 0.6)} C${f(x + w * 0.3)},${f(y + h * 0.4)} ${f(x + w * 0.6)},${f(y + h * 0.9)} ${f(x + w)},${f(y + h * 0.5)}" fill="none" stroke="#FFFFFF" stroke-width="3"/>`);
      g.push(`<path d="M${f(x + w * 0.35)},${f(y)} L${f(x + w * 0.45)},${f(y + h)}" stroke="#FFFFFF" stroke-width="2"/>`);
      for (let i = 0; i < 6; i++) rect(x + w * (0.05 + R() * 0.8), y + h * (0.05 + R() * 0.75), w * 0.12, h * 0.14, mix(T.soft, T.solid, 0.4), ' rx="1"');
      g.push(`<circle cx="${f(x + w * 0.62)}" cy="${f(y + h * 0.36)}" r="3" fill="#E0533D" stroke="#FFFFFF" stroke-width="1"/>`);
      frame();
      break;
    }
  }
  return g.join('');
}
