// Collect: normalise every candidate into the same shape so humans and AI judge like with like.
//   figure.svg  →  view.png  (uniform raster, ~2000 px wide)
//   generic metrics that apply to ANY svg (bare or figwish): effective font size at 7in width,
//   overlapping text, text outside the canvas, element counts.
import { existsSync, readFileSync, writeFileSync, statSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from '../src/browser.mjs';
import { P, readJSON, writeJSON, safeId, listDirs } from './paths.mjs';

const COLUMN_PX = 7 * 96;

function measureInPage(columnPx) {
  const svg = document.querySelector('svg');
  if (!svg) return { error: 'no-svg' };
  const r = svg.getBoundingClientRect();
  const k = columnPx / r.width; // how much the figure is scaled when placed at full column width
  const texts = [...svg.querySelectorAll('text')].filter((t) => (t.textContent || '').trim());
  const boxes = [];
  let minPt = Infinity;
  for (const t of texts) {
    const b = t.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const ctm = t.getScreenCTM();
    const scale = ctm ? Math.hypot(ctm.a, ctm.b) : 1;
    const fs = parseFloat(getComputedStyle(t).fontSize) * scale;
    const pt = fs * k * 0.75;
    if (pt > 0.5) minPt = Math.min(minPt, pt);
    boxes.push({ x: b.x - r.x, y: b.y - r.y, w: b.width, h: b.height, s: t.textContent.trim().slice(0, 30), pt });
  }
  let overlaps = 0; const examples = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], c = boxes[j];
    const ix = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x);
    const iy = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y);
    if (ix > 1 && iy > 1 && ix * iy > 0.2 * Math.min(a.w * a.h, c.w * c.h)) { overlaps++; if (examples.length < 5) examples.push(`${a.s} ⟷ ${c.s}`); }
  }
  const outside = boxes.filter((b) => b.x < -1 || b.y < -1 || b.x + b.w > r.width + 1 || b.y + b.h > r.height + 1).map((b) => b.s);
  const small = boxes.filter((b) => b.pt < 6).length;
  return {
    width: Math.round(r.width), height: Math.round(r.height), aspect: +(r.width / r.height).toFixed(2),
    texts: boxes.length, shapes: svg.querySelectorAll('rect,circle,ellipse,polygon,path,line,polyline').length,
    minFontPt: Number.isFinite(minPt) ? +minPt.toFixed(1) : null, smallTexts: small,
    textOverlaps: overlaps, overlapExamples: examples, textOutside: outside.slice(0, 5), textOutsideCount: outside.length,
  };
}

function wrapSVG(svgText) {
  // Give the svg an explicit pixel size from its viewBox so every renderer agrees on it.
  let s = svgText.replace(/^﻿/, '').replace(/<\?xml[^>]*>/, '').replace(/<!DOCTYPE[^>]*>/i, '');
  const vb = s.match(/<svg[^>]*viewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)[\s,]+([-\d.]+)/i);
  const wAttr = s.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)(px)?["']/i);
  const hAttr = s.match(/<svg[^>]*\sheight\s*=\s*["']([\d.]+)(px)?["']/i);
  let w = vb ? +vb[3] : wAttr ? +wAttr[1] : 1200;
  let h = vb ? +vb[4] : hAttr ? +hAttr[1] : 800;
  if (wAttr && hAttr) { w = +wAttr[1]; h = +hAttr[1]; }
  return {
    w, h,
    html: `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}#w{width:${w}px;height:${h}px}#w>svg{width:${w}px!important;height:${h}px!important;display:block}</style></head><body><div id="w">${s}</div></body></html>`,
  };
}

export async function collectRound(round, { force = false, log = console.log } = {}) {
  const meta = readJSON(P.round(round, 'round.json'));
  if (!meta) throw new Error(`没有这一轮：${round}`);
  const page = await launch();
  const out = [];
  try {
    for (const id of meta.papers) {
      const pdir = P.round(round, safeId(id));
      const paper = readJSON(join(P.corpus(safeId(id)), 'paper.json'));
      if (paper && !existsSync(join(pdir, paper.figure.file))) copyFileSync(join(P.corpus(safeId(id)), paper.figure.file), join(pdir, paper.figure.file));
      for (const c of listDirs(pdir)) {
        const d = join(pdir, c);
        const svgP = join(d, 'figure.svg');
        if (!existsSync(svgP)) { out.push({ paper: id, candidate: c, status: 'missing' }); continue; }
        const viewP = join(d, 'view.png');
        const mP = join(d, 'metrics.json');
        if (!force && existsSync(viewP) && existsSync(mP) && statSync(viewP).mtimeMs > statSync(svgP).mtimeMs) { out.push({ paper: id, candidate: c, status: 'cached', metrics: readJSON(mP) }); continue; }
        try {
          const { w, h, html } = wrapSVG(readFileSync(svgP, 'utf8'));
          const tmp = join(d, '.view.html');
          writeFileSync(tmp, html);
          await page.goto(pathToFileURL(tmp).href);
          const m = await page.call(measureInPage, COLUMN_PX);
          const scale = Math.min(4, Math.max(1, 2000 / w));
          writeFileSync(viewP, await page.screenshot({ width: w, height: h, scale }));
          const rep = readJSON(join(d, 'figure.report.json'), null);
          if (rep) m.figwish = { pass: rep.pass, errors: rep.errors?.length || 0, warnings: rep.warnings?.length || 0 };
          writeJSON(mP, m);
          out.push({ paper: id, candidate: c, status: 'ok', metrics: m });
          log(`  ✓ ${id} ${c}  ${m.width}×${m.height} · 最小字号 ${m.minFontPt}pt · 文字重叠 ${m.textOverlaps}`);
        } catch (e) { out.push({ paper: id, candidate: c, status: 'error', error: e.message }); log(`  ✗ ${id} ${c}: ${e.message}`); }
      }
    }
  } finally { await page.close(); }
  writeJSON(P.round(round, 'collect.json'), out);
  return out;
}
