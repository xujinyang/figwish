// Orchestration: validate -> (browser) measure -> layout -> render -> read back -> check -> export.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validate } from './ir.mjs';
import { layout } from './layout.mjs';
import { renderSVG } from './render.mjs';
import { extractInPage, extractFromLayout, runChecks } from './check.mjs';
import { launch, findBrowser } from './browser.mjs';
import { loadImage, creditsFor, slotInfo } from './assets.mjs';
import { applyPalette } from './theme.mjs';

export async function renderFigure(spec, { outDir = 'out', name = 'figure', png = false, pdf = false, browser = true, baseDir = '.' } = {}) {
  const v = validate(spec);
  if (!v.ir) return { ok: false, stage: 'validate', errors: v.errors, warnings: v.warnings };
  const ir = v.ir;
  applyPalette(ir.figure.palette);
  const imgErrors = [];
  const slots = [];
  for (const n of ir.nodes) if (n.slot) {
    const s = slotInfo(n.slot, baseDir);
    slots.push({ node: n.id, slot: n.slot, status: s.status, file: s.file, prompt: n.prompt });
    if (s.file) { n.image = [s.rel]; }
    else { n.image = []; n._placeholder = true; if (!n.draw && !n.icon) n.draw = 'photo'; }
  }
  for (const n of ir.nodes) if (n.image.length) {
    n._img = n.image.map((p) => loadImage(p, baseDir));
    const bad = n._img.find((x) => x.error);
    if (bad) imgErrors.push({ path: `$.nodes[${n.id}].image`, msg: bad.error });
  }
  if (imgErrors.length) return { ok: false, stage: 'validate', errors: imgErrors, warnings: v.warnings };
  outDir = resolve(outDir);
  mkdirSync(outDir, { recursive: true });

  let page = null, browserNote = null;
  if (browser && findBrowser()) {
    try { page = await launch(); } catch (e) { browserNote = String(e.message || e); }
  } else if (browser) browserNote = '未找到 Chrome/Edge：文字宽度用估算值，且跳过文字类检查与 PNG/PDF 导出。';

  try {
    const L = await layout(ir, page);
    const svg = renderSVG(L, ir);
    const svgPath = join(outDir, `${name}.svg`);
    writeFileSync(svgPath, svg);
    const htmlPath = join(outDir, `.${name}.preview.html`);
    writeFileSync(htmlPath, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}svg{display:block}</style></head><body>${svg}</body></html>`);

    let D;
    if (page) { await page.goto(pathToFileURL(htmlPath).href); D = await page.call(extractInPage); }
    else D = extractFromLayout(L);
    const report = runChecks(D, ir, { measured: !!page });
    report.warnings.unshift(...v.warnings.map((w) => ({ code: 'ir', msg: `${w.path}: ${w.msg}`, fix: '', ids: [] })));
    if (browserNote) report.warnings.unshift({ code: 'browser', msg: browserNote, fix: '安装 Chrome 或 Edge，或设置 FIGWISH_CHROME', ids: [] });

    const files = { svg: svgPath };
    if (page && png) { const p = join(outDir, `${name}.png`); writeFileSync(p, await page.screenshot({ width: L.width, height: L.height, scale: 3 })); files.png = p; }
    if (page && pdf) { const p = join(outDir, `${name}.pdf`); writeFileSync(p, await page.pdf({ width: L.width, height: L.height })); files.pdf = p; }
    for (const s of slots) {
      if (s.status === 'missing') report.warnings.push({ code: 'asset-missing', msg: `素材槽 ${s.slot}（节点 ${s.node}）还没有图片，暂用矢量示意占位（橙色虚线框）`, fix: `放入自己的素材：figwish asset set <intent.json> ${s.slot} <图片文件>；或按 figwish assets <intent.json> 列出的提示生成占位图`, ids: [s.node] });
      if (s.status === 'generated') report.warnings.push({ code: 'asset-generated', msg: `素材槽 ${s.slot} 是 AI 生成的占位图`, fix: `投稿前换成真实素材：figwish asset set <intent.json> ${s.slot} <图片文件>`, ids: [s.node] });
    }
    report.info.slots = slots.map(({ slot, status, node }) => ({ slot, status, node }));
    const credits = creditsFor(ir.nodes.flatMap((n) => n.image), baseDir).filter((c) => c.kind !== 'user');
    if (ir.caption || credits.length) {
      const p = join(outDir, `${name}.caption.txt`);
      const credit = credits.filter((c) => !/^(CC0|PDM)/.test(c.license)).map((c) => `${c.title || c.image} by ${c.creator || 'unknown'} (${c.license}, ${c.source})`);
      writeFileSync(p, [ir.caption, credit.length ? `Image credits: ${credit.join('; ')}.` : ''].filter(Boolean).join('\n\n') + '\n');
      files.caption = p;
    }
    const reportPath = join(outDir, `${name}.report.json`);
    writeFileSync(reportPath, JSON.stringify({ ...report, files }, null, 2));
    files.report = reportPath;
    return { ok: report.pass, stage: 'check', report, files, layout: { width: L.width, height: L.height } };
  } finally {
    if (page) await page.close();
  }
}
