#!/usr/bin/env node
// figwish CLI — designed to be driven by AI agents: stable exit codes, terse human output, --json for machines.
//   exit 0 = figure passed all checks, 1 = rendered but checks failed, 2 = invalid intent IR / usage error
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, basename, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderFigure } from '../src/pipeline.mjs';
import { validate } from '../src/ir.mjs';
import { findBrowser } from '../src/browser.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const argv = process.argv.slice(2);
const cmd = argv[0];
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, short) => { const i = argv.findIndex((a) => a === `--${n}` || (short && a === `-${short}`)); return i >= 0 ? argv[i + 1] : undefined; };
const positional = () => argv.slice(1).filter((a, i, arr) => !a.startsWith('-') && !['-o', '--out', '--name'].includes(arr[i - 1]));

function readSpec(p) {
  if (!p) { console.error('用法: figwish render <intent.json> [-o 输出目录] [--png] [--pdf]'); process.exit(2); }
  if (!existsSync(p)) { console.error(`找不到文件: ${p}`); process.exit(2); }
  try { return JSON.parse(readFileSync(p, 'utf8')); }
  catch (e) { console.error(`JSON 解析失败: ${e.message}`); process.exit(2); }
}

function printIssues(list, tag) {
  for (const x of list) console.log(`  ${tag} [${x.code || x.path}] ${x.msg}${x.fix ? `\n      → ${x.fix}` : ''}`);
}

const HELP = `figwish ${VERSION} — 许愿出图：只写意图，不写坐标

  figwish guide                 打印给 Agent 的完整作图流程（先读这个）
  figwish example [名称]        打印示例意图 JSON（不带名称则列出全部）
  figwish schema                打印意图 IR 的 JSON Schema
  figwish validate <intent.json>  只校验意图，不渲染
  figwish render <intent.json> [-o 目录] [--name 文件名] [--png] [--pdf] [--json] [--no-browser]
  figwish doctor                检查运行环境
  figwish lab                   进化实验室：找论文、多 Agent 对照、人机评审、改进引擎（见 lab/README.md）

退出码: 0 通过 · 1 已渲染但检查未通过（看报告修改意图后重跑）· 2 意图无效
`;

async function main() {
  switch (cmd) {
    case undefined: case 'help': case '--help': case '-h': console.log(HELP); return 0;
    case '--version': case '-v': console.log(VERSION); return 0;
    case 'guide': console.log(readFileSync(join(ROOT, 'skills/figwish/SKILL.md'), 'utf8')); return 0;
    case 'schema': console.log(readFileSync(join(ROOT, 'schema/intent-v0.schema.json'), 'utf8')); return 0;
    case 'example': {
      const name = positional()[0];
      const dir = join(ROOT, 'examples');
      const all = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => basename(f, '.json'));
      if (!name) { console.log('可用示例:\n' + all.map((n) => '  ' + n).join('\n')); return 0; }
      if (!all.includes(name)) { console.error(`没有示例 "${name}"。可用: ${all.join(', ')}`); return 2; }
      console.log(readFileSync(join(dir, `${name}.json`), 'utf8')); return 0;
    }
    case 'lab': { const { labMain } = await import('../lab/cli.mjs'); return labMain(argv.slice(1)); }
    case 'doctor': {
      const b = findBrowser();
      const [maj] = process.versions.node.split('.').map(Number);
      console.log(`figwish ${VERSION}`);
      console.log(`  Node.js  ${process.versions.node} ${maj >= 20 ? '✓' : '✗ 需要 ≥ 20'}`);
      console.log(`  浏览器   ${b ? `✓ ${b}` : '✗ 未找到 Chrome/Edge/Chromium（可设置 FIGWISH_CHROME）'}`);
      return maj >= 20 && b ? 0 : 1;
    }
    case 'validate': {
      const p = positional()[0];
      const v = validate(readSpec(p));
      if (flag('json')) { console.log(JSON.stringify(v.ir ? { ok: true, warnings: v.warnings } : { ok: false, errors: v.errors, warnings: v.warnings }, null, 2)); return v.ir ? 0 : 2; }
      if (!v.ir) { console.log('✗ 意图无效'); printIssues(v.errors, 'ERROR'); printIssues(v.warnings, 'WARN '); return 2; }
      console.log('✓ 意图有效'); printIssues(v.warnings, 'WARN '); return 0;
    }
    case 'render': {
      const p = positional()[0];
      const spec = readSpec(p);
      const name = opt('name') || basename(p, extname(p));
      const outDir = opt('out', 'o') || join(dirname(resolve(p)), 'out');
      const r = await renderFigure(spec, { outDir, name, png: flag('png'), pdf: flag('pdf'), browser: !flag('no-browser') });
      if (flag('json')) { console.log(JSON.stringify(r, null, 2)); return r.stage === 'validate' ? 2 : r.ok ? 0 : 1; }
      if (r.stage === 'validate') { console.log('✗ 意图无效，未渲染'); printIssues(r.errors, 'ERROR'); printIssues(r.warnings, 'WARN '); return 2; }
      const { report: R, files } = r;
      console.log(`${R.pass ? '✓ 通过' : '✗ 检查未通过'}  ${r.layout.width}×${r.layout.height}px · 缩放到栏宽 ×${R.info.scaleToColumn} · 最小字号 ${R.info.effectiveMinFontPt}pt · 交叉 ${R.info.edgeCrossings}`);
      printIssues(R.errors, 'ERROR');
      printIssues(R.warnings, 'WARN ');
      for (const [k, v] of Object.entries(files)) console.log(`  ${k.padEnd(6)} ${v}`);
      if (!R.pass) console.log('\n下一步：按上面的 → 提示修改意图 JSON（不要手改 SVG 坐标），然后重新 render。');
      return R.pass ? 0 : 1;
    }
    default: console.error(`未知命令 "${cmd}"\n`); console.log(HELP); return 2;
  }
}

main().then((code) => process.exit(code ?? 0), (e) => { console.error('figwish 内部错误:', e?.stack || e); process.exit(3); });
