// Minimal test suite: validation messages, layout invariants (no browser), end-to-end render (if a browser exists).
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { validate } from '../src/ir.mjs';
import { layout } from '../src/layout.mjs';
import { extractFromLayout, runChecks } from '../src/check.mjs';
import { renderFigure } from '../src/pipeline.mjs';
import { findBrowser } from '../src/browser.mjs';

let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; console.log('  ✓', name); } catch (e) { console.log('  ✗', name); console.log(e); process.exitCode = 1; } };
const load = (n) => JSON.parse(readFileSync(new URL(`../examples/${n}.json`, import.meta.url), 'utf8'));

await t('rejects edges to unknown nodes with a suggestion', () => {
  const v = validate({ nodes: [{ id: 'encoder' }], edges: [{ from: 'encodr', to: 'encoder' }] });
  assert.equal(v.ir, null);
  assert.match(v.errors[0].msg, /encoder/);
});
await t('rejects edges that target a group', () => {
  const v = validate({ groups: [{ id: 'g' }], nodes: [{ id: 'a', group: 'g' }, { id: 'b' }], edges: [{ from: 'b', to: 'g' }] });
  assert.match(v.errors[0].msg, /分组/);
});
await t('warns on unknown keys and missing brief', () => {
  const v = validate({ nodes: [{ id: 'a', lable: 'x' }] });
  assert.ok(v.ir);
  assert.ok(v.warnings.some((w) => /label/.test(w.msg)));
  assert.ok(v.warnings.some((w) => /brief/.test(w.msg)));
});
await t('examples are valid', () => { for (const n of ['clip', 'vlm-latent-reasoning']) assert.ok(validate(load(n)).ir, n); });
await t('unknown icon is rejected with suggestions; drawings and shapes validate', () => {
  const bad = validate({ nodes: [{ id: 'a', icon: 'robt' }] });
  assert.equal(bad.ir, null);
  assert.match(bad.errors[0].msg, /icons/);
  const ok = validate({ nodes: [{ id: 'a', icon: 'robot' }, { id: 'b', draw: 'feature-map', kind: 'tensor', count: 3 }, { id: 'c', shape: 'tall', icon: 'line:database' }], edges: [{ from: 'a', to: 'c' }, { from: 'c', to: 'b' }] });
  assert.ok(ok.ir, JSON.stringify(ok.errors));
  assert.equal(ok.ir.nodes[0].icon.set, 'color');
  assert.equal(ok.ir.nodes[2].icon.set, 'line');
});
await t('marks, size, arrange and slots validate and lay out', async () => {
  const spec = { nodes: [
    { id: 'v', label: 'Views', kind: 'input', slot: 'views', prompt: 'street photos', draw: 'photo', count: 5, arrange: 'column' },
    { id: 'c', label: 'Canvas', kind: 'data', draw: 'noise', size: 'XL', marks: [{ type: 'box', at: 'right', label: 'Window' }, { type: 'arrow', at: [0.1, 0.9, 0.5, 0.9] }, { type: 'check', at: 'top-left' }] },
  ], edges: [{ from: 'v', to: 'c' }] };
  const v = validate(spec);
  assert.ok(v.ir, JSON.stringify(v.errors));
  assert.equal(v.ir.nodes[1].marks.length, 3);
  assert.equal(validate({ nodes: [{ id: 'x', draw: 'photo', marks: [{ type: 'box', at: 'somewhere' }] }] }).ir, null);
  assert.equal(validate({ nodes: [{ id: 'x', slot: 'Bad Slot' }] }).ir, null);
  const L = await layout(v.ir, null);
  const big = L.nodes.find((n) => n.id === 'c'), small = L.nodes.find((n) => n.id === 'v');
  assert.ok(big.pic.w > 70, 'XL picture is enlarged');
  assert.ok(small.pic.h > small.pic.f.h * 2.5, 'column of frames with ellipsis');
});
await t('text budget and missing visuals fail QA', async () => {
  const long = 'a very long explanatory module label here';
  const { ir } = validate({ nodes: Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, label: long, sub: long })), edges: Array.from({ length: 5 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` })) });
  const L = await layout(ir, null);
  const r = runChecks(extractFromLayout(L), ir, { measured: false });
  assert.ok(r.errors.some((e) => e.code === 'text-heavy'));
  assert.ok(r.errors.some((e) => e.code === 'no-visual'));
});

for (const n of ['clip', 'vlm-latent-reasoning']) {
  await t(`layout invariants hold without a browser: ${n}`, async () => {
    const { ir } = validate(load(n));
    const L = await layout(ir, null);
    assert.equal(L.nodes.length, ir.nodes.length);
    assert.equal(L.edges.filter((e) => e.points.length >= 2).length, ir.edges.length);
    const r = runChecks(extractFromLayout(L), ir, { measured: false });
    const geo = r.errors.filter((e) => ['node-overlap', 'edge-through-node', 'outside-group', 'edge-missing'].includes(e.code));
    assert.deepEqual(geo, [], JSON.stringify(geo, null, 1));
  });
}

if (findBrowser()) {
  await t('end-to-end render passes QA: clip', async () => {
    const r = await renderFigure(load('clip'), { outDir: 'out/test', name: 'clip', png: true });
    assert.ok(r.ok, JSON.stringify(r.report?.errors, null, 1));
    rmSync('out/test', { recursive: true, force: true });
  });
} else console.log('  - 跳过端到端测试（没有找到浏览器）');

// ---------- lab: offline end-to-end on a fake paper ----------
if (findBrowser()) {
  await t('lab loop: collect → review → summary → brief → regress', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, existsSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const lab = mkdtempSync(join(tmpdir(), 'figwish-lab-test-'));
    process.env.FIGWISH_LAB = lab; // must be set before lab modules are imported
    const { makeRound } = await import('../lab/jobs.mjs');
    const { collectRound } = await import('../lab/collect.mjs');
    const { addReview } = await import('../lab/judge.mjs');
    const { aggregate } = await import('../lab/aggregate.mjs');
    const { writeBrief, regress } = await import('../lab/evolve.mjs');
    const pdir = join(lab, 'corpus', '0000.00001');
    mkdirSync(pdir, { recursive: true });
    copyFileSync('docs/gallery/clip.png', join(pdir, 'original.png'));
    writeFileSync(join(pdir, 'TASK.md'), '# fake');
    writeFileSync(join(pdir, 'paper.json'), JSON.stringify({ id: '0000.00001', title: 'Fake CLIP', url: '', license: 'CC BY 4.0', publishable: true, abstract: '', method: 'm', split: 'train', figure: { id: 'F1', caption: 'c', file: 'original.png' }, otherFigures: [] }));
    makeRound({ round: 'r0', papers: ['0000.00001'], agents: ['x'] });
    const bare = join(lab, 'rounds', 'r0', '0000.00001', 'x-bare');
    const fw = join(lab, 'rounds', 'r0', '0000.00001', 'x-figwish');
    writeFileSync(join(bare, 'figure.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 100"><text x="10" y="50" font-size="10">Encoder</text><text x="12" y="52" font-size="10">Overlap</text></svg>');
    await renderFigure(load('clip'), { outDir: fw, name: 'figure', png: true });
    writeFileSync(join(fw, 'intent.json'), JSON.stringify(load('clip')));
    const col = await collectRound('r0', { log: () => {} });
    assert.equal(col.filter((c) => c.status === 'ok').length, 2, JSON.stringify(col));
    assert.equal(col.find((c) => c.candidate === 'x-bare').metrics.textOverlaps, 1);
    for (const [c, o] of [['x-bare', 2], ['x-figwish', 4]]) {
      addReview({ round: 'r0', paper: '0000.00001', candidate: c, reviewer: 'human:t', reviewerType: 'human', scores: { overall: o }, tags: ['crowded'] });
      addReview({ round: 'r0', paper: '0000.00001', candidate: c, reviewer: 'ai:t', reviewerType: 'ai', scores: { overall: o + 1 } });
    }
    const s = aggregate('r0');
    assert.equal(s.lift.x.human.delta, 2);
    assert.equal(s.agreement.rate, 1);
    assert.ok(existsSync(writeBrief(['r0'], { name: 't' }).brief));
    const g = await regress({ from: ['r0'], name: 't', log: () => {} });
    assert.equal(g.rows.length, 1);
    assert.ok(g.rows[0].base.pass && g.rows[0].new.pass, JSON.stringify(g.rows[0]));
    assert.ok(existsSync('node_modules/elkjs/package.json'), 'regress must not delete the main repo node_modules');
    rmSync(lab, { recursive: true, force: true });
  });
}

console.log(`\n${passed} passed`);
