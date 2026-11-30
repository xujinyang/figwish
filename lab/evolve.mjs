// Evolution: turn aggregated opinions into an improvement brief, and check improvements by regression.
//
// The cheap trick that makes the loop affordable: figwish candidates leave their intent.json behind.
// An engine change (theme / layout / components / checks) can be evaluated by re-rendering those SAME
// intents with the old and the new engine — no agent needs to run again. Only SKILL.md changes need a
// fresh generation round.
import { execSync, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, cpSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { P, ROOT, ensureDir, readJSON, writeJSON, safeId, listDirs } from './paths.mjs';
import { engineVersion } from './jobs.mjs';
import { aggregate } from './aggregate.mjs';
import { loadReviews } from './judge.mjs';
import { rubricMarkdown } from './rubric.mjs';

const rel = (p) => p.replace(/\\/g, '/');

export function writeBrief(rounds, { name } = {}) {
  const sums = rounds.map((r) => aggregate(r));
  const id = name || `evo-${new Date().toISOString().slice(0, 10)}`;
  const dir = ensureDir(P.evolve(id));
  const principles = existsSync(join(ROOT, 'taste', 'principles.md')) ? readFileSync(join(ROOT, 'taste', 'principles.md'), 'utf8') : '';
  const tagLines = sums.flatMap((s) => Object.entries(s.topTags).map(([k, v]) => `- ${s.round} · ${k}：${v.slice(0, 10).map((t) => `${t.name}(${t.tag})×${t.weight}`).join('，')}`)).join('\n');
  const ex = sums.flatMap((s) => s.examples).slice(0, 25).map((e) =>
    `- **${e.paper} · ${e.candidate}** · ${e.reviewer} · 总体 ${e.overall ?? '—'} · ${e.tags.join(', ') || '无标签'}\n  - 意见：${e.comment || '（无）'}\n  - 图：${rel(e.view)}${e.intent ? `\n  - 意图：${rel(e.intent)}` : ''}`).join('\n');
  const scoreLines = sums.map((s) => s.candidates.map((c) => `- ${s.round} · ${c.candidate}：人 ${c.human.overall ?? '—'}（${c.human.n}）/ AI ${c.ai.overall ?? '—'}（${c.ai.n}），最小字号 ${c.metrics.minFontPt ?? '—'}pt`).join('\n')).join('\n');
  const origs = [...new Set(sums.flatMap((s) => s.examples.map((e) => e.paper)))].map((p) => {
    const paper = readJSON(join(P.corpus(safeId(p)), 'paper.json'));
    return paper ? `- ${p}：${rel(join(P.corpus(safeId(p)), paper.figure.file))}` : '';
  }).filter(Boolean).join('\n');
  // Per paper: every candidate ranked by score. Bare candidates that beat figwish are the best teachers.
  const perPaper = sums.flatMap((s) => {
    const { reviews } = loadReviews(s.round);
    const meta = readJSON(P.round(s.round, 'round.json'));
    return meta.papers.map((id) => {
      const rows = listDirs(P.round(s.round, safeId(id))).filter((c) => existsSync(P.round(s.round, safeId(id), c, 'view.png'))).map((c) => {
        const rs = reviews.filter((r) => r.paper === id && r.candidate === c && r.scores.overall);
        const avg = (t) => { const a = rs.filter((r) => r.reviewerType === t).map((r) => r.scores.overall); return a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null; };
        return { c, h: avg('human'), a: avg('ai'), view: P.round(s.round, safeId(id), c, 'view.png') };
      }).sort((x, y) => ((y.h ?? y.a ?? 0) - (x.h ?? x.a ?? 0)));
      return `- **${s.round} · ${id}**\n${rows.map((r) => `  - ${r.c}：人 ${r.h ?? '—'} / AI ${r.a ?? '—'} · ${rel(r.view)}`).join('\n')}`;
    });
  }).join('\n');
  // What the drawing agents themselves struggled with while using figwish (their notes.md).
  const agentNotes = sums.flatMap((s) => {
    const meta = readJSON(P.round(s.round, 'round.json'));
    return meta.papers.flatMap((id) => listDirs(P.round(s.round, safeId(id))).filter((c) => c.includes('figwish') && !c.includes('@')).map((c) => {
      const f = P.round(s.round, safeId(id), c, 'notes.md');
      return existsSync(f) ? `- **${s.round} · ${id} · ${c}**：${readFileSync(f, 'utf8').replace(/^﻿/, '').replace(/\s+/g, ' ').slice(0, 700)}` : '';
    }));
  }).filter(Boolean).join('\n');

  const brief = `# 进化任务 ${id}

你要改进 figwish（仓库 ${rel(ROOT)}），让 Agent 用它画出的科研框架图更接近顶会论文原图的水平。依据是下面的人类和 AI 评审意见。

## 当前分数
${scoreLines}

## 高频问题（人的意见权重 ×2）
${tagLines || '暂无'}

## 最差的若干张 figwish 图及意见（先看图，再看意图，再对照原图）
${ex || '暂无'}

## 每篇论文所有候选的得分（从高到低）
裸跑（bare）得分比 figwish 高的图，是最好的老师：看它们用了哪些 figwish 表达不了或排不出来的东西。
${perPaper || '暂无'}

## 作图 Agent 用 figwish 时自述的困难（notes.md）
${agentNotes || '暂无'}

## 对应论文原图（参考审美，不要复制具体内容）
${origs || '暂无'}

## 现有审美准则（taste/principles.md）
${principles || '（还没有）'}

## 你要做的
1. **先诊断**：打开上面的图和原图，归纳 3–5 个最影响观感的根因。区分是引擎问题（排版、组件、配色、字号）、Agent 写意图的问题（SKILL.md 指引不够）、还是 IR 表达力不够（缺组件、缺字段）。
2. **提出审美准则**：把可推广的意见写成准则，追加到 \`taste/proposals.md\`（每条：准则、依据的意见、怎么落地）。不要直接改 principles.md，那需要人确认。
3. **改引擎**：只改 \`src/\`、\`skills/figwish/SKILL.md\`、\`schema/\`、\`examples/\`。审美规则只能落在 theme 和组件代码里，QA 新规则要给出"怎么改意图"的提示。保持向后兼容：旧的 intent.json 必须还能渲染。
4. **自测**：\`npm test\`、\`npm run examples\`，亲眼看 out/ 里的 PNG。
5. **回归**：运行 \`node bin/figwish.mjs lab regress --from ${rounds.join(',')} --name ${id}\`。它用旧引擎和新引擎重渲染同一批意图，生成对比轮次，并输出质量指标的变化。看对比图，确认没有变差的。
6. **写报告** \`${rel(join(dir, 'REPORT.md'))}\`：诊断、改了什么、回归结果（附对比图路径）、还没解决的问题。
7. 不要 git commit，不要 push。人看过回归和盲评结果后再决定是否合并。

## 评审标准（供参考）
${rubricMarkdown()}
`;
  writeFileSync(join(dir, 'BRIEF.md'), brief);
  writeJSON(join(dir, 'state.json'), { id, rounds, base: engineVersion(), createdAt: new Date().toISOString(), status: 'brief' });
  return { id, dir, brief: join(dir, 'BRIEF.md') };
}

// Make a checkout of `ref` that can run figwish (shares node_modules with the main repo).
function worktree(ref) {
  const dir = mkdtempSync(join(tmpdir(), 'figwish-base-'));
  rmSync(dir, { recursive: true, force: true });
  execFileSync('git', ['worktree', 'add', '--detach', dir, ref], { cwd: ROOT, stdio: 'ignore' });
  // Copy, never link: `git worktree remove --force` follows a junction and would wipe the main repo's node_modules.
  cpSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), { recursive: true });
  return { dir, cleanup: () => { try { execFileSync('git', ['worktree', 'remove', '--force', dir], { cwd: ROOT, stdio: 'ignore' }); } catch { rmSync(dir, { recursive: true, force: true }); } } };
}

function renderWith(engineRoot, intent, outDir) {
  ensureDir(outDir);
  copyFileSync(intent, join(outDir, 'intent.json'));
  try {
    const out = execFileSync(process.execPath, [join(engineRoot, 'bin', 'figwish.mjs'), 'render', join(outDir, 'intent.json'), '-o', outDir, '--name', 'figure', '--png', '--json'], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 }).toString();
    return JSON.parse(out);
  } catch (e) {
    const out = e.stdout?.toString() || '';
    try { return JSON.parse(out); } catch { return { ok: false, stage: 'crash', error: (e.stderr?.toString() || e.message).slice(0, 500) }; }
  }
}

export async function regress({ from, name, base = 'HEAD', log = console.log }) {
  const round = `regress-${name}`;
  const rdir = ensureDir(P.round(round));
  const papers = new Set(); const cands = new Set(); const rows = [];
  const wt = worktree(base);
  try {
    for (const src of from) {
      const meta = readJSON(P.round(src, 'round.json'));
      if (!meta) throw new Error(`没有这一轮：${src}`);
      for (const id of meta.papers) for (const c of listDirs(P.round(src, safeId(id)))) {
        const intent = P.round(src, safeId(id), c, 'intent.json');
        if (!existsSync(intent) || c.startsWith('_')) continue;
        papers.add(id);
        const res = {};
        for (const [tag, root] of [['base', wt.dir], ['new', ROOT]]) {
          const cand = `${c}@${tag}`; cands.add(cand);
          const od = P.round(round, safeId(id), cand);
          const r = renderWith(root, intent, od);
          writeJSON(join(od, 'meta.json'), { paper: id, candidate: cand, from: src, source: c, engine: tag === 'base' ? base : engineVersion() });
          res[tag] = r.report ? { pass: r.ok, errors: r.report.errors.length, warnings: r.report.warnings.length, minPt: r.report.info?.effectiveMinFontPt, crossings: r.report.info?.edgeCrossings, size: r.layout } : { pass: false, crash: r.stage, error: r.error || r.errors?.[0]?.msg };
        }
        rows.push({ paper: id, source: c, ...res });
        log(`  ${id} ${c}: 旧 ${fmt(res.base)} → 新 ${fmt(res.new)}`);
      }
    }
  } finally { wt.cleanup(); }
  writeJSON(join(rdir, 'round.json'), { round, kind: 'regress', createdAt: new Date().toISOString(), base, engine: engineVersion(), from, papers: [...papers], candidates: [...cands] });
  writeJSON(join(rdir, 'regress.json'), rows);
  const s = (k, f) => rows.map((r) => r[k]).filter((x) => x && !x.crash).map(f);
  const avg = (a) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : null);
  const stats = {
    n: rows.length,
    pass: { base: rows.filter((r) => r.base?.pass).length, new: rows.filter((r) => r.new?.pass).length },
    crash: { base: rows.filter((r) => r.base?.crash).length, new: rows.filter((r) => r.new?.crash).length },
    minPt: { base: avg(s('base', (x) => x.minPt ?? 0)), new: avg(s('new', (x) => x.minPt ?? 0)) },
    crossings: { base: avg(s('base', (x) => x.crossings ?? 0)), new: avg(s('new', (x) => x.crossings ?? 0)) },
  };
  writeJSON(join(rdir, 'regress-stats.json'), stats);
  return { round, rows, stats };
}

const fmt = (x) => (!x ? '—' : x.crash ? `崩溃(${x.crash})` : `${x.pass ? '通过' : `${x.errors}错`} ${x.minPt}pt 交叉${x.crossings}`);
