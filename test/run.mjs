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

console.log(`\n${passed} passed`);
