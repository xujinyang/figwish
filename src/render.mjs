// Render positioned geometry to a single, self-contained, editable SVG.
// Every mark carries data-fw-* attributes so the checker (and later the PPTX/draw.io exporters)
// can recover semantics from the drawing itself.
import { FONT, TONES, INK, SPACE, EDGE_STYLES, CARD, VIS } from './theme.mjs';
import { drawing, DRAWINGS } from './draw.mjs';
import { iconMarkup } from './assets.mjs';
import { frameless } from './layout.mjs';
import { nodeGlyph } from './glyphs.mjs';
import { xmlText } from './text.mjs';

const esc = (s) => xmlText(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f = (v) => +(+v).toFixed(2);
const lines = (s) => (s ? String(s).split('\n') : []);

function roundedPath(P, r = 4) {
  if (P.length < 2) return '';
  let d = `M${f(P[0][0])},${f(P[0][1])}`;
  for (let i = 1; i < P.length - 1; i++) {
    const [ax, ay] = P[i - 1], [bx, by] = P[i], [cx, cy] = P[i + 1];
    const la = Math.hypot(bx - ax, by - ay), lb = Math.hypot(cx - bx, cy - by);
    const rr = Math.min(r, la / 2, lb / 2);
    if (rr < 0.5) { d += ` L${f(bx)},${f(by)}`; continue; }
    const p1 = [bx - ((bx - ax) / la) * rr, by - ((by - ay) / la) * rr];
    const p2 = [bx + ((cx - bx) / lb) * rr, by + ((cy - by) / lb) * rr];
    d += ` L${f(p1[0])},${f(p1[1])} Q${f(bx)},${f(by)} ${f(p2[0])},${f(p2[1])}`;
  }
  const L = P[P.length - 1];
  return d + ` L${f(L[0])},${f(L[1])}`;
}

function textBlock(cx, top, rows, owner, anchor = 'middle') {
  // rows: [{ text, size, weight, fill, style }]
  let y = top, out = '';
  for (const r of rows) {
    const h = r.size * FONT.lineHeight;
    out += `<text data-fw-text="${owner}" x="${f(cx)}" y="${f(y + h / 2)}" font-size="${r.size}" font-weight="${r.weight}" fill="${r.fill}"${r.style ? ` font-style="${r.style}"` : ''} text-anchor="${anchor}" dominant-baseline="central">${esc(r.text)}</text>`;
    y += h;
  }
  return out;
}

function rowsFor(n, ink) {
  const rows = lines(n.label).map((t) => ({ text: t, size: n.kind === 'note' ? FONT.sub : FONT.label, weight: n.kind === 'module' || n.kind === 'loss' ? 600 : 500, fill: ink, style: n.kind === 'note' ? 'italic' : null }));
  const sub = lines(n.sub).map((t) => ({ text: t, size: FONT.sub, weight: 400, fill: INK.muted }));
  return [rows, sub];
}

function snowflake(x, y, c) {
  let d = '';
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3, dx = Math.cos(a) * 4, dy = Math.sin(a) * 4;
    d += `M${f(x - dx)},${f(y - dy)} L${f(x + dx)},${f(y + dy)} `;
  }
  return `<path data-fw-badge="frozen" d="${d}" stroke="${c}" stroke-width="1" stroke-linecap="round" fill="none"/>`;
}
function flame(x, y, c) {
  const d = `M${f(x)},${f(y - 4.8)} C${f(x + 3.6)},${f(y - 1.6)} ${f(x + 3.4)},${f(y + 4.6)} ${f(x)},${f(y + 4.6)} C${f(x - 3.4)},${f(y + 4.6)} ${f(x - 3.4)},${f(y + 0.6)} ${f(x - 1.2)},${f(y - 1.2)} C${f(x - 0.9)},${f(y + 0.8)} ${f(x + 0.4)},${f(y + 1)} ${f(x + 0.3)},${f(y - 1.2)} C${f(x + 0.2)},${f(y - 2.6)} ${f(x - 0.3)},${f(y - 3.6)} ${f(x)},${f(y - 4.8)} Z`;
  return `<path data-fw-badge="trainable" d="${d}" fill="${c}"/>`;
}
function linkGlyph(x, y, c) {
  return `<g data-fw-badge="shared" fill="none" stroke="${c}" stroke-width="1"><rect x="${f(x - 4.5)}" y="${f(y - 2)}" width="5" height="4" rx="2"/><rect x="${f(x - 0.5)}" y="${f(y - 2)}" width="5" height="4" rx="2"/></g>`;
}

// The picture part of a node: embedded image(s), a procedural drawing, or a large icon.
function pictureMarkup(n, x, y, pic, T) {
  let out = '';
  if (n._img?.length) {
    const img = (im, ix, iy, iw, ih, k) => {
      const id = `fw-clip-${n.id}-${k}`;
      return `<clipPath id="${esc(id)}"><rect x="${f(ix)}" y="${f(iy)}" width="${f(iw)}" height="${f(ih)}" rx="2"/></clipPath>`
        + `<image data-fw-image="" href="${im.href}" x="${f(ix)}" y="${f(iy)}" width="${f(iw)}" height="${f(ih)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${esc(id)})"/>`
        + `<rect x="${f(ix)}" y="${f(iy)}" width="${f(iw)}" height="${f(ih)}" rx="2" fill="none" stroke="#FFFFFF" stroke-width="0.8"/>`
        + `<rect x="${f(ix - 0.5)}" y="${f(iy - 0.5)}" width="${f(iw + 1)}" height="${f(ih + 1)}" rx="2.4" fill="none" stroke="${T.stroke}" stroke-width="0.6"/>`;
    };
    if (n._img.length === 1) {
      const k = (n.count || 1) - 1, iw = pic.w - k * VIS.deck, ih = pic.h - k * VIS.deck;
      for (let i = k; i >= 0; i--) out += img(n._img[0], x + i * VIS.deck, y + (k - i) * VIS.deck, iw, ih, i);
    } else {
      n._img.forEach((im, i) => {
        const ih = VIS.stackH, iw = Math.max(26, Math.min(VIS.imageMaxW, ih * (im.w / im.h)));
        out += img(im, x + (pic.w - iw) / 2, y + i * (ih + VIS.stackGap), iw, ih, i);
      });
    }
    return out;
  }
  if (n.draw) {
    const [dw, dh] = DRAWINGS[n.draw], k = Math.round((pic.w - dw) / VIS.deck);
    for (let i = k; i >= 0; i--) out += drawing(n.draw, x + i * VIS.deck, y + (k - i) * VIS.deck, dw, dh, T, n.id + i, n.count);
    return `<g data-fw-draw="${n.draw}">${out}</g>`;
  }
  if (n.icon) return iconMarkup(n.icon, x + (pic.w - VIS.icon) / 2, y, VIS.icon, T.solid);
  return '';
}

function modulePaint(n, T) {
  const frozen = n.state === 'frozen';
  return {
    fill: n.emphasis ? T.soft : frozen ? '#F3F4F6' : T.fill,
    stroke: n.emphasis ? T.solid : frozen ? TONES.gray.stroke : T.stroke,
    width: n.emphasis ? 1.4 : 1,
  };
}

function stateBadge(n, bx, by) {
  if (n.state === 'frozen') return snowflake(bx, by, TONES.blue.solid);
  if (n.state === 'trainable') return flame(bx, by + 0.5, TONES.orange.solid);
  if (n.state === 'shared') return linkGlyph(bx, by, TONES.purple.solid);
  return '';
}

// Visual and shaped nodes. Returns null when the classic renderer should handle the node.
function renderVisualNode(n, T, rows, sub) {
  const { x, y, w, h } = n, cx = x + w / 2, owner = `node:${n.id}`;
  const all = [...rows, ...sub];
  const textH = all.reduce((a, r) => a + r.size * FONT.lineHeight, 0) + (sub.length ? 2 : 0);
  const wrap = (inner) => `<g data-fw="node" data-id="${esc(n.id)}" data-kind="${n.kind}"${n.state ? ` data-state="${n.state}"` : ''}${n.group ? ` data-group="${esc(n.group)}"` : ''}>${inner}</g>`;
  const P = modulePaint(n, T);
  const rx = n.shape === 'pill' ? h / 2 : SPACE.radius + 1;
  if (n.pic && frameless(n)) {
    const px = x + (w - n.pic.w) / 2, py = y + 1 + (n.padTop || 0);
    const cap = all.map((r) => ({ ...r, weight: r.size === FONT.label ? 500 : r.weight }));
    return wrap(`<rect data-fw-box="" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="none"/><rect data-fw-pic="" x="${f(px)}" y="${f(py)}" width="${f(n.pic.w)}" height="${f(n.pic.h)}" fill="none" stroke="none"/>`
      + pictureMarkup(n, px, py, n.pic, T) + textBlock(cx, py + n.pic.h + VIS.captionGap, cap, owner));
  }
  if (n.kind === 'op' || n.glyph || n.details.length) return null;
  if (n.shape === 'tall') {
    const badgeH = n.state ? 14 : 0, cy = y + badgeH + (h - (n.iconH || 0)) / 2;
    const body = `<rect data-fw-box="" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(Math.min(8, w / 2))}" fill="${P.fill}" stroke="${P.stroke}" stroke-width="${P.width}"/>`;
    const label = `<g transform="rotate(-90 ${f(cx)} ${f(cy)})">${textBlock(cx, cy - textH / 2, all.map((r) => ({ ...r, fill: r.fill === INK.text ? T.ink : r.fill })), owner)}</g>`;
    const icon = n.icon ? iconMarkup(n.icon, cx - VIS.inlineIcon / 2, y + h - SPACE.padX - VIS.inlineIcon, VIS.inlineIcon, T.solid) : '';
    return wrap(body + icon + label + stateBadge(n, cx, y + 10));
  }
  const trap = n.shape === 'trapezoid' || n.shape === 'trapezoid-rev';
  let body;
  if (trap) {
    const k = Math.min(h * 0.2, 8), L = n.shape === 'trapezoid' ? 0 : k, Rr = n.shape === 'trapezoid' ? k : 0;
    body = `<path data-fw-box="" d="M${f(x)},${f(y + L)} L${f(x + w)},${f(y + Rr)} V${f(y + h - Rr)} L${f(x)},${f(y + h - L)} Z" fill="${P.fill}" stroke="${P.stroke}" stroke-width="${P.width}" stroke-linejoin="round"/>`;
  } else body = `<rect data-fw-box="" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(rx)}" fill="${P.fill}" stroke="${P.stroke}" stroke-width="${P.width}"/>`;
  if (n.pic) {
    const px = x + (w - n.pic.w) / 2, py = y + SPACE.padY;
    return wrap(body + pictureMarkup(n, px, py, n.pic, T) + textBlock(cx, py + n.pic.h + VIS.captionGap, all, owner) + stateBadge(n, x + w - 8, y + 8));
  }
  if (n.icon) {
    const badgeW = n.state ? 14 : 0;
    const ix = x + SPACE.padX + (trap && n.shape === 'trapezoid-rev' ? VIS.trap / 2 : 0);
    const tx = (ix + VIS.inlineIcon + 6 + x + w - SPACE.padX - badgeW - (trap && n.shape === 'trapezoid' ? VIS.trap / 2 : 0)) / 2;
    return wrap(body + iconMarkup(n.icon, ix, y + (h - VIS.inlineIcon) / 2, VIS.inlineIcon, T.solid) + textBlock(tx, y + (h - textH) / 2, all, owner) + stateBadge(n, x + w - 9, y + 9));
  }
  if (trap || n.shape === 'pill') {
    const shift = n.state ? -5 : 0;
    return wrap(body + textBlock(cx + shift, y + (h - textH) / 2, all, owner) + stateBadge(n, x + w - 9 - (n.shape === 'trapezoid' ? 4 : 0), y + h / 2));
  }
  return null;
}

function renderNode(n) {
  const T = TONES[n.tone] || TONES.gray;
  const { x, y, w, h } = n;
  const cx = x + w / 2;
  const [rows, sub] = rowsFor(n, n.kind === 'loss' ? TONES.red.ink : INK.text);
  const vis = renderVisualNode(n, T, rows, sub);
  if (vis) return vis;
  const all = [...rows, ...sub];
  const textH = all.reduce((a, r) => a + r.size * FONT.lineHeight, 0) + (sub.length ? 2 : 0);
  let shape = '', text = '', badge = '';
  const box = (attrs) => `<rect data-fw-box="" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" ${attrs}/>`;
  switch (n.kind) {
    case 'op': {
      shape = `<circle data-fw-box="" cx="${f(cx)}" cy="${f(y + h / 2)}" r="${f(SPACE.opR)}" fill="${INK.white}" stroke="${INK.line}" stroke-width="1"/>`;
      text = `<text data-fw-text="node:${n.id}" x="${f(cx)}" y="${f(y + h / 2 + 0.5)}" font-size="11" font-weight="500" fill="${INK.text}" text-anchor="middle" dominant-baseline="central">${esc(n.op)}</text>`;
      break;
    }
    case 'tensor': {
      const tw = n.tokens * SPACE.token + (n.tokens - 1) * SPACE.tokenGap;
      let sx = cx - tw / 2;
      shape = `<rect data-fw-box="" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="none"/>`;
      for (let i = 0; i < n.tokens; i++) {
        shape += `<rect x="${f(sx)}" y="${f(y + 2)}" width="${SPACE.token}" height="${SPACE.token}" rx="1.5" fill="${T.soft}" stroke="${T.stroke}" stroke-width="0.8"/>`;
        sx += SPACE.token + SPACE.tokenGap;
      }
      text = textBlock(cx, y + SPACE.token + 5, [...rows.map((r) => ({ ...r, weight: 500, size: FONT.sub + 0.5 })), ...sub], `node:${n.id}`);
      break;
    }
    case 'input': case 'output':
      shape = box(`rx="4" fill="${TONES.gray.fill}" stroke="${TONES.gray.soft}" stroke-width="0.8"`);
      text = textBlock(cx, y + (h - textH) / 2, all, `node:${n.id}`);
      break;
    case 'data': {
      const k = 6;
      shape = `<path data-fw-box="" d="M${f(x)},${f(y)} H${f(x + w - k)} L${f(x + w)},${f(y + k)} V${f(y + h)} H${f(x)} Z" fill="${INK.white}" stroke="${TONES.gray.stroke}" stroke-width="0.9"/><path d="M${f(x + w - k)},${f(y)} V${f(y + k)} H${f(x + w)}" fill="none" stroke="${TONES.gray.stroke}" stroke-width="0.9"/>`;
      text = textBlock(cx, y + (h - textH) / 2, all, `node:${n.id}`);
      break;
    }
    case 'loss':
      shape = box(`rx="${f(h / 2)}" fill="${TONES.red.fill}" stroke="${TONES.red.stroke}" stroke-width="1"`);
      text = textBlock(cx, y + (h - textH) / 2, all, `node:${n.id}`);
      break;
    case 'note':
      shape = box('fill="none" stroke="none"');
      text = textBlock(cx, y + 3, all, `node:${n.id}`);
      break;
    default: {
      const frozen = n.state === 'frozen';
      const fill = n.emphasis ? T.soft : frozen ? '#F3F4F6' : T.fill;
      const stroke = n.emphasis ? T.solid : frozen ? TONES.gray.stroke : T.stroke;
      shape = box(`rx="${SPACE.radius}" fill="${fill}" stroke="${stroke}" stroke-width="${n.emphasis ? 1.4 : 1}"`);
      const badgeShift = n.state ? -5 : 0;
      text = textBlock(cx + badgeShift, y + (h - textH) / 2, [...rows, ...sub], `node:${n.id}`);
      if (n.state === 'frozen') badge = snowflake(x + w - 9, y + 9, TONES.blue.solid);
      if (n.state === 'trainable') badge = flame(x + w - 9, y + 9.5, TONES.orange.solid);
      if (n.state === 'shared') badge = linkGlyph(x + w - 9, y + 9, TONES.purple.solid);
    }
  }
  if (n.glyph || n.details.length) {
    const left = x + SPACE.padX, top = y + SPACE.padY, owner = 'node:' + n.id;
    const tx = left + (n.glyph ? CARD.icon + CARD.iconGap : 0);
    text = textBlock(tx, top + (n.headH - textH) / 2, all, owner, 'start');
    if (n.glyph) text += nodeGlyph(n.glyph, left, top + (n.headH - CARD.icon) / 2, T);
    if (n.details.length) {
      const y0 = top + n.headH, width = w - 2 * SPACE.padX;
      text += `<path d="M${f(left)},${f(y0 + CARD.detailTop / 2)} h${f(width)}" stroke="${T.stroke}" stroke-width="0.65"/>`;
      for (let i = 0; i < n.details.length; i++) {
        const row = n.details[i], yy = y0 + CARD.detailTop + i * FONT.sub * FONT.lineHeight;
        text += textBlock(left, yy, [{ text: row.label, size: FONT.sub, weight: 600, fill: T.ink }], owner, 'start');
        text += textBlock(left + n.keyW + CARD.detailGap, yy, [{ text: row.value, size: FONT.sub, weight: 400, fill: INK.muted }], owner, 'start');
      }
    }
  }
  return `<g data-fw="node" data-id="${esc(n.id)}" data-kind="${n.kind}"${n.state ? ` data-state="${n.state}"` : ''}${n.group ? ` data-group="${esc(n.group)}"` : ''}>${shape}${badge}${text}</g>`;
}

function renderGroup(g) {
  const T = TONES[g.tone] || TONES.gray;
  const rx = g.depth === 0 ? 8 : 6;
  let rect;
  if (g.style === 'dashed') rect = `<rect data-fw-box="" x="${f(g.x)}" y="${f(g.y)}" width="${f(g.w)}" height="${f(g.h)}" rx="${rx}" fill="none" stroke="${T.stroke}" stroke-width="1" stroke-dasharray="4 3"/>`;
  else if (g.style === 'plain') rect = `<rect data-fw-box="" x="${f(g.x)}" y="${f(g.y)}" width="${f(g.w)}" height="${f(g.h)}" fill="none" stroke="none"/>`;
  else rect = `<rect data-fw-box="" x="${f(g.x)}" y="${f(g.y)}" width="${f(g.w)}" height="${f(g.h)}" rx="${rx}" fill="${g.depth === 0 ? '#FBFBFC' : 'none'}" stroke="${g.depth === 0 ? '#D3D7DD' : T.stroke}" stroke-width="${g.depth === 0 ? 1 : 0.9}"${g.depth > 0 ? ' stroke-dasharray="4 2.5"' : ''}/>`;
  const label = g.label ? `<text data-fw-text="group:${esc(g.id)}" x="${f(g.x + SPACE.groupPad)}" y="${f(g.y + SPACE.groupTitle / 2 + 4)}" font-size="${g.depth === 0 ? FONT.group : FONT.group - 1.5}" font-weight="600" fill="${T.ink}" dominant-baseline="central">${g.num ? `<tspan font-weight="700">${g.num}</tspan>${esc(g.label.slice(String(g.num).length))}` : esc(g.label)}</text>` : '';
  return `<g data-fw="group" data-id="${esc(g.id)}">${rect}${label}</g>`;
}

function renderEdge(e) {
  const st = EDGE_STYLES[e.kind] || EDGE_STYLES.flow;
  const d = roundedPath(e.points, 4);
  const marker = st.arrow ? ` marker-end="url(#fw-ah-${e.kind})"` : '';
  let label = '';
  if (e.label && e.labelBox) {
    const b = e.labelBox;
    label = `<text data-fw-text="edge:${e.id}" x="${f(b.x + b.w / 2)}" y="${f(b.y + b.h / 2)}" font-size="${FONT.edge}" fill="${INK.muted}" text-anchor="middle" dominant-baseline="central" stroke="${INK.white}" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${esc(e.label)}</text>`;
  }
  return `<g data-fw="edge" data-id="${e.id}" data-from="${esc(e.from)}" data-to="${esc(e.to)}" data-kind="${e.kind}" data-fw-route="${e.points.map((p) => p.map(f).join(',')).join(' ')}"><path d="${d}" fill="none" stroke="${st.stroke}" stroke-width="${st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''} stroke-linejoin="round"${marker}/>${label}</g>`;
}

export function renderSVG(L, ir) {
  const markers = Object.entries(EDGE_STYLES).filter(([, s]) => s.arrow).map(([k, s]) =>
    `<marker id="fw-ah-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 L2.2,5 Z" fill="${s.stroke}"/></marker>`).join('');
  const body = [
    ...L.groups.map(renderGroup),
    ...L.edges.map(renderEdge),
    ...L.nodes.map(renderNode),
  ].join('\n');
  const meta = esc(JSON.stringify({ generator: 'figwish', version: '0.1.0', brief: ir.brief, skeleton: ir.skeleton }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${L.width}" height="${L.height}" viewBox="0 0 ${L.width} ${L.height}" font-family="${esc(FONT.family)}" data-fw-meta="${meta}">
<desc>${esc(ir.brief || 'figwish figure')}</desc>
<defs>${markers}</defs>
<rect width="100%" height="100%" fill="#FFFFFF"/>
${body}
</svg>
`;
}
