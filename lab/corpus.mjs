// Corpus: find CS papers on arXiv, keep the ones with a usable license and a real framework figure,
// and turn each into a drawing task (method text + caption, never the original image).
//
// Source of truth is the arXiv HTML rendering (arxiv.org/html/<id>): it carries the license, the section
// structure, the figure captions and PNG versions of the figures. It is parsed with the system browser's
// DOMParser (no scripts executed, no extra dependency).
import { writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { launch } from '../src/browser.mjs';
import { P, ensureDir, readJSON, writeJSON, safeId, listDirs } from './paths.mjs';

const UA = { 'User-Agent': 'figwish-lab/0.2 (open-source research figure benchmark)' };
const OPEN = /CC BY(-SA)? \d|CC Zero|CC0|Public Domain/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 3) {
  for (let i = 0; ; i++) {
    try { return await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(60000) }); }
    catch (e) { if (i + 1 >= tries) throw e; await sleep(2000 * (i + 1)); }
  }
}

// ---------- search ----------
export async function searchArxiv(query, { cat = 'cs.CV', max = 40, start = 0 } = {}) {
  const terms = [];
  if (cat) terms.push(`cat:${cat}`);
  if (query) terms.push(...query.split(/\s+/).filter(Boolean).map((w) => `abs:${w}`));
  const q = terms.join('+AND+');
  const url = `https://export.arxiv.org/api/query?search_query=${q}&sortBy=submittedDate&sortOrder=descending&start=${start}&max_results=${max}`;
  const xml = await (await get(url)).text();
  const entries = xml.split('<entry>').slice(1);
  return entries.map((e) => {
    const get = (tag) => (e.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)) || [])[1]?.trim() || '';
    const absId = get('id').replace(/^https?:\/\/arxiv\.org\/abs\//, '');
    return {
      id: absId.replace(/v\d+$/, ''),
      title: get('title').replace(/\s+/g, ' '),
      published: get('published'),
      primary: (e.match(/<arxiv:primary_category term="([^"]+)"/) || [])[1] || '',
    };
  });
}

// ---------- parse one paper (runs inside the browser) ----------
function parsePaperHTML(html) {
  const d = new DOMParser().parseFromString(html, 'text/html');
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const textOf = (el) => {
    const c = el.cloneNode(true);
    c.querySelectorAll('math').forEach((m) => m.replaceWith(d.createTextNode(` $${m.getAttribute('alttext') || ''}$ `)));
    c.querySelectorAll('figure, .ltx_note, .ltx_bibliography, cite').forEach((x) => x.remove());
    return clean(c.textContent);
  };
  const body = d.body.textContent || '';
  const lic = (body.match(/License:\s*([^\n]{2,60})/) || [])[1] || '';
  const title = clean(d.querySelector('h1.ltx_title')?.textContent || d.title).replace(/^Title:\s*/, '');
  const abstract = clean(d.querySelector('.ltx_abstract')?.textContent || '').replace(/^Abstract\.?\s*/i, '');
  const sections = [...d.querySelectorAll('section.ltx_section')].filter((s) => !s.closest('.ltx_appendix') && !/^A\d/.test(s.id)).map((s) => ({
    id: s.id,
    title: clean(s.querySelector('h2')?.textContent || '').replace(/^\d+\s*/, ''),
    text: textOf(s),
  }));
  const figures = [...d.querySelectorAll('figure.ltx_figure')].filter((f) => !f.parentElement.closest('figure.ltx_figure')).map((f) => {
    const imgs = [...f.querySelectorAll('img')];
    const cap = f.querySelector(':scope > figcaption') || f.querySelector('figcaption');
    return {
      id: f.id,
      section: (f.closest('section.ltx_section') || {}).id || '',
      caption: cap ? textOf(cap) : '',
      imgs: imgs.map((i) => ({ src: i.getAttribute('src'), w: +i.getAttribute('width') || 0, h: +i.getAttribute('height') || 0 })),
    };
  });
  const base = d.querySelector('base')?.getAttribute('href') || '';
  return { title, abstract, license: clean(lic), sections, figures, base };
}

const SKIP_SEC = /introduction|related|background|experiment|evaluation|result|conclusion|discussion|limitation|reference|appendix|acknowledg|ablation|analysis|setup|implementation detail|dataset|benchmark|broader|ethic|future work/i;
const GOOD_CAP = /overview|framework|architecture|pipeline|schematic|workflow|design of/i;
const OK_CAP = /illustration of|our (method|model|approach)|the proposed|diagram|consists of|composed of|module/i;
const BAD_CAP = /result|score|comparison|qualitative|quantitative|visualiz|ablation|accuracy|performance|example|sample|curve|plot|distribution|statistic|t-sne|attention map|failure|case stud|success rate|benchmark|scaling/i;

export function pickMethod(paper) {
  const secs = paper.sections.filter((s) => s.title && !SKIP_SEC.test(s.title));
  const chosen = secs.slice(0, 2);
  let text = chosen.map((s) => `## ${s.title}\n\n${s.text}`).join('\n\n');
  if (text.length > 16000) text = text.slice(0, 16000) + '\n\n[……方法部分过长，已截断]';
  return { sections: chosen.map((s) => s.id), text };
}

export function scoreFigures(paper, methodSecs) {
  return paper.figures.map((f, i) => {
    let s = 0;
    const cap = f.caption.slice(0, 300);
    if (GOOD_CAP.test(cap)) s += 4; else if (OK_CAP.test(cap)) s += 2;
    if (BAD_CAP.test(cap)) s -= 4;
    if (methodSecs.includes(f.section)) s += 2;
    if (i < 3) s += 1;
    if (/^A\d/.test(f.id)) s -= 6; // appendix figures are almost never the method overview
    if (/^(S0|p\d)\./.test(f.id)) s -= 2; // teaser figures above the introduction are rarely the method figure
    if (f.imgs.length === 1) s += 2; else if (f.imgs.length > 2) s -= 3;
    const im = f.imgs[0];
    if (im && im.w && im.h && im.w / im.h > 1.3) s += 1;
    if (!im) s -= 10;
    return { ...f, score: s };
  }).sort((a, b) => b.score - a.score);
}

// ---------- fetch ----------
export async function fetchPaper(id, { page, anyLicense = false, force = false } = {}) {
  const dir = P.corpus(safeId(id));
  if (!force && existsSync(join(dir, 'paper.json'))) return { id, status: 'cached', paper: readJSON(join(dir, 'paper.json')) };
  // Cheap license pre-check on the abstract page (the HTML rendering is ~1 MB).
  if (!anyLicense) {
    const abs = await (await get(`https://arxiv.org/abs/${id}`)).text();
    const lic = (abs.match(/creativecommons\.org\/(licenses\/[a-z-]+|publicdomain\/zero)/) || [])[1];
    if (!lic || /-(nc|nd)\b/.test(lic)) return { id, status: 'license', reason: `许可不是 CC BY / CC BY-SA / CC0（${lic || 'arXiv 默认许可'}）` };
  }
  const res = await get(`https://arxiv.org/html/${id}`);
  if (!res.ok) return { id, status: 'no-html', reason: `arXiv 没有 HTML 版本（HTTP ${res.status}）` };
  const html = await res.text();
  const finalUrl = res.url; // img src is relative to this, e.g. "2611.37948v1/x1.png"
  const parsed = await page.call(parsePaperHTML, html);
  const publishable = OPEN.test(parsed.license);
  if (!publishable && !anyLicense) return { id, status: 'license', reason: `许可是 "${parsed.license || '未知'}"，不是 CC BY / CC0` };

  const method = pickMethod(parsed);
  if (method.text.length < 1500) return { id, status: 'no-method', reason: '没找到足够长的方法章节' };
  const figs = scoreFigures(parsed, method.sections);
  const best = figs[0];
  if (!best || best.score < 4) return { id, status: 'no-figure', reason: `没找到像框架图的图（最高分 ${best?.score ?? '无'}）` };

  const abs = (src) => new URL(src, parsed.base ? new URL(parsed.base, finalUrl) : finalUrl).href;
  const imgUrl = abs(best.imgs[0].src);
  const img = await get(imgUrl);
  if (!img.ok) return { id, status: 'no-image', reason: `原图下载失败 HTTP ${img.status}` };
  ensureDir(dir);
  const ext = (imgUrl.match(/\.(png|jpe?g|gif|svg|webp)(\?|$)/i) || [, 'png'])[1].toLowerCase();
  writeFileSync(join(dir, `original.${ext}`), Buffer.from(await img.arrayBuffer()));

  const paper = {
    id, title: parsed.title, url: `https://arxiv.org/abs/${id}`, html: finalUrl,
    license: parsed.license, publishable,
    abstract: parsed.abstract,
    method: method.text, methodSections: method.sections,
    figure: { id: best.id, caption: best.caption, score: best.score, file: `original.${ext}`, src: imgUrl },
    otherFigures: figs.slice(1, 6).filter((f) => f.imgs.length).map((f) => ({ id: f.id, caption: f.caption, score: f.score, src: abs(f.imgs[0].src) })),
    fetchedAt: new Date().toISOString(),
    split: hashSplit(id),
  };
  writeJSON(join(dir, 'paper.json'), paper);
  writeFileSync(join(dir, 'TASK.md'), taskMarkdown(paper));
  return { id, status: 'ok', paper };
}

// 20% of papers are held out: evolution may never look at them, only regression tests do.
export function hashSplit(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 5 === 0 ? 'test' : 'train';
}

export function taskMarkdown(p) {
  return `# 作图任务：${p.title}

请为下面这篇论文画一张**方法框架图**（论文里通常是 Figure 1 或 Figure 2 那张总览图），用于双栏论文的通栏（宽约 7 英寸）。

## 论文信息
- 标题：${p.title}
- 链接：${p.url}（**不要**打开链接去看原图，只根据下面的文字作图）

## 摘要
${p.abstract}

## 原图图注（作者对这张图的描述）
${p.figure.caption}

## 方法章节
${p.method}
`;
}

// Harvest: search → fetch → keep good ones until we have `want` new papers.
export async function harvest({ query = 'framework', cat = 'cs.CV', want = 5, anyLicense = false, log = console.log } = {}) {
  const page = await launch();
  const got = [], skipped = [];
  try {
    for (let start = 0; got.length < want && start < 400; start += 40) {
      const hits = await searchArxiv(query, { cat, max: 40, start });
      if (!hits.length) break;
      for (const h of hits) {
        if (got.length >= want) break;
        if (existsSync(join(P.corpus(safeId(h.id)), 'paper.json'))) continue;
        try {
          const r = await fetchPaper(h.id, { page, anyLicense });
          if (r.status === 'ok') { got.push(r.paper); log(`  ✓ ${h.id}  ${r.paper.title.slice(0, 70)}  [${r.paper.license}] ${r.paper.split}`); }
          else { skipped.push(r); log(`  · ${h.id}  跳过：${r.reason}`); }
        } catch (e) { skipped.push({ id: h.id, status: 'error', reason: e.message }); log(`  · ${h.id}  出错：${e.message}`); }
        await sleep(1200); // be polite to arXiv
      }
    }
  } finally { await page.close(); }
  return { got, skipped };
}

export function listCorpus({ all = false } = {}) {
  return listDirs(P.corpus()).map((d) => readJSON(join(P.corpus(d), 'paper.json'))).filter((p) => p && (all || !p.rejected));
}

// Human / agent curation: the heuristic picks the wrong figure sometimes (teasers, result plots).
export function rejectPaper(id, reason = '') {
  const f = join(P.corpus(safeId(id)), 'paper.json');
  const p = readJSON(f);
  if (!p) throw new Error(`语料里没有 ${id}`);
  p.rejected = { reason, at: new Date().toISOString() };
  writeJSON(f, p);
  return p;
}

export async function useFigure(id, figId) {
  const dir = P.corpus(safeId(id));
  const p = readJSON(join(dir, 'paper.json'));
  if (!p) throw new Error(`语料里没有 ${id}`);
  const alt = p.otherFigures.find((f) => f.id === figId);
  if (!alt) throw new Error(`没有图 ${figId}。可选：${p.otherFigures.map((f) => f.id).join(', ')}`);
  const img = await get(alt.src);
  if (!img.ok) throw new Error(`下载失败 HTTP ${img.status}`);
  const ext = (alt.src.match(/\.(png|jpe?g|gif|svg|webp)(\?|$)/i) || [, 'png'])[1].toLowerCase();
  writeFileSync(join(dir, `original.${ext}`), Buffer.from(await img.arrayBuffer()));
  p.otherFigures = [{ id: p.figure.id, caption: p.figure.caption, score: p.figure.score, src: p.figure.src }, ...p.otherFigures.filter((f) => f.id !== figId)];
  p.figure = { id: alt.id, caption: alt.caption, score: alt.score, file: `original.${ext}`, src: alt.src, manual: true };
  delete p.rejected;
  writeJSON(join(dir, 'paper.json'), p);
  writeFileSync(join(dir, 'TASK.md'), taskMarkdown(p));
  return p;
}
