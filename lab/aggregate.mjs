// Aggregate human + AI opinions into: scores per candidate, "figwish lift" per agent, issue frequencies,
// human–AI agreement (how far we can trust the AI judge), and the worst examples for the next evolution step.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { P, readJSON, writeJSON, safeId } from './paths.mjs';
import { loadReviews } from './judge.mjs';
import { DIMS, TAGS } from './rubric.mjs';

const mean = (a) => (a.length ? +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2) : null);
const condOf = (c) => (c.includes('@') ? c.split('@')[1] : c.split('-').slice(1).join('-'));
const agentOf = (c) => c.split('-')[0];

export function aggregate(round) {
  const meta = readJSON(P.round(round, 'round.json'));
  if (!meta) throw new Error(`没有这一轮：${round}`);
  const { reviews, notes } = loadReviews(round);
  const humans = reviews.filter((r) => r.reviewerType === 'human');
  const ais = reviews.filter((r) => r.reviewerType === 'ai');
  const cands = [...new Set([...meta.candidates, ...reviews.map((r) => r.candidate)])];

  const byCand = {};
  for (const c of cands) {
    const row = { candidate: c, agent: agentOf(c), cond: condOf(c) };
    for (const [who, list] of [['human', humans], ['ai', ais]]) {
      const rs = list.filter((r) => r.candidate === c);
      row[who] = { n: rs.length };
      for (const d of DIMS) row[who][d.key] = mean(rs.map((r) => r.scores[d.key]).filter(Boolean));
      row[who].vsOriginal = Object.fromEntries(['worse', 'close', 'better'].map((k) => [k, rs.filter((r) => r.vsOriginal === k).length]));
      row[who].best = rs.filter((r) => r.best).length;
    }
    const ms = meta.papers.map((id) => readJSON(P.round(round, safeId(id), c, 'metrics.json'))).filter(Boolean);
    row.metrics = {
      n: ms.length, minFontPt: mean(ms.map((m) => m.minFontPt).filter((x) => x != null)),
      textOverlaps: mean(ms.map((m) => m.textOverlaps)), aspect: mean(ms.map((m) => m.aspect)),
      figwishPass: ms.some((m) => m.figwish) ? ms.filter((m) => m.figwish?.pass).length + '/' + ms.filter((m) => m.figwish).length : null,
    };
    byCand[c] = row;
  }

  // Pairwise wins on the same paper by the same reviewer (overall score) → win rate.
  const wins = {};
  for (const list of [humans, ais]) {
    const groups = {};
    for (const r of list) (groups[`${r.reviewer}|${r.paper}`] ||= []).push(r);
    for (const g of Object.values(groups)) for (const a of g) for (const b of g) {
      if (a === b || !a.scores.overall || !b.scores.overall) continue;
      const k = `${a.reviewerType}|${a.candidate}`;
      wins[k] ||= { w: 0, n: 0 };
      wins[k].n++;
      wins[k].w += a.scores.overall > b.scores.overall ? 1 : a.scores.overall === b.scores.overall ? 0.5 : 0;
    }
  }
  for (const c of cands) for (const who of ['human', 'ai']) {
    const w = wins[`${who}|${c}`];
    byCand[c][who].winRate = w ? +(w.w / w.n).toFixed(2) : null;
  }

  // figwish lift: same agent, same paper, figwish − bare (overall), per reviewer type.
  const lift = {};
  const agents = [...new Set(cands.filter((c) => !c.includes('@')).map(agentOf))];
  for (const a of agents) for (const [who, list] of [['human', humans], ['ai', ais]]) {
    const diffs = [];
    const groups = {};
    for (const r of list) if (agentOf(r.candidate) === a) (groups[`${r.reviewer}|${r.paper}`] ||= {})[condOf(r.candidate)] = r;
    for (const g of Object.values(groups)) if (g.bare?.scores.overall && g.figwish?.scores.overall) diffs.push(g.figwish.scores.overall - g.bare.scores.overall);
    (lift[a] ||= {})[who] = { n: diffs.length, delta: mean(diffs) };
  }

  // Tags by condition.
  const tagCount = {};
  for (const r of reviews) for (const t of r.tags) {
    const k = condOf(r.candidate);
    (tagCount[k] ||= {})[t] = (tagCount[k][t] || 0) + (r.reviewerType === 'human' ? 2 : 1); // human opinions weigh double
  }
  const tagName = Object.fromEntries(TAGS.map((t) => [t.key, t.name]));
  const topTags = Object.fromEntries(Object.entries(tagCount).map(([k, v]) => [k, Object.entries(v).sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ tag: t, name: tagName[t], weight: n }))]));

  // Human–AI agreement on pairwise order (same paper, two candidates).
  const agree = { pairs: 0, same: 0, absDiff: [] };
  for (const h of humans) for (const a of ais) {
    if (h.paper !== a.paper || h.candidate !== a.candidate || !h.scores.overall || !a.scores.overall) continue;
    agree.absDiff.push(Math.abs(h.scores.overall - a.scores.overall));
  }
  const hp = {}; for (const r of humans) (hp[`${r.reviewer}|${r.paper}`] ||= []).push(r);
  for (const g of Object.values(hp)) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const hd = Math.sign(g[i].scores.overall - g[j].scores.overall);
    if (!hd) continue;
    for (const aiName of [...new Set(ais.map((r) => r.reviewer))]) {
      const ai = (c) => ais.find((r) => r.reviewer === aiName && r.paper === g[i].paper && r.candidate === c);
      const x = ai(g[i].candidate), y = ai(g[j].candidate);
      if (!x || !y || x.scores.overall === y.scores.overall) continue;
      agree.pairs++;
      if (Math.sign(x.scores.overall - y.scores.overall) === hd) agree.same++;
    }
  }
  const agreement = { pairs: agree.pairs, rate: agree.pairs ? +(agree.same / agree.pairs).toFixed(2) : null, meanAbsDiff: mean(agree.absDiff) };
  const calib = notes.filter((n) => n.kind === 'calibrate');

  // Worst figwish examples (for the evolution brief): lowest overall, humans first.
  const examples = reviews.filter((r) => condOf(r.candidate).startsWith('figwish') || r.candidate.includes('@'))
    .sort((a, b) => (a.reviewerType === b.reviewerType ? 0 : a.reviewerType === 'human' ? -1 : 1) || (a.scores.overall || 9) - (b.scores.overall || 9))
    .slice(0, 30).map((r) => ({ paper: r.paper, candidate: r.candidate, reviewer: r.reviewer, overall: r.scores.overall, tags: r.tags, comment: r.comment,
      view: P.round(round, safeId(r.paper), r.candidate, 'view.png'), intent: existsSync(P.round(round, safeId(r.paper), r.candidate, 'intent.json')) ? P.round(round, safeId(r.paper), r.candidate, 'intent.json') : null }));

  const flags = notes.filter((n) => n.kind === 'paper-flag');
  const summary = { round, kind: meta.kind, at: new Date().toISOString(), counts: { human: humans.length, ai: ais.length, reviewers: [...new Set(reviews.map((r) => r.reviewer))] }, candidates: Object.values(byCand), lift, topTags, agreement, calibration: { n: calib.length, agree: calib.filter((c) => c.agree === 'agree').length, disagree: calib.filter((c) => c.agree === 'disagree').length }, examples, flags };
  writeJSON(P.round(round, 'summary.json'), summary);
  return summary;
}

export function summaryMarkdown(s) {
  const f = (x) => (x == null ? '—' : x);
  const rows = s.candidates.map((c) => `| ${c.candidate} | ${f(c.human.overall)} (${c.human.n}) | ${f(c.ai.overall)} (${c.ai.n}) | ${f(c.human.winRate)} / ${f(c.ai.winRate)} | ${f(c.human.faithful)} / ${f(c.ai.faithful)} | ${f(c.human.aesthetic)} / ${f(c.ai.aesthetic)} | ${f(c.metrics.minFontPt)} | ${f(c.metrics.textOverlaps)} | ${f(c.metrics.figwishPass)} |`).join('\n');
  const lift = Object.entries(s.lift).map(([a, v]) => `| ${a} | ${f(v.human.delta)} (${v.human.n}) | ${f(v.ai.delta)} (${v.ai.n}) |`).join('\n');
  const tags = Object.entries(s.topTags).map(([k, v]) => `- **${k}**：${v.slice(0, 8).map((t) => `${t.name}×${t.weight}`).join('，')}`).join('\n');
  return `# ${s.round} 评审汇总

评审数：人 ${s.counts.human} 条，AI ${s.counts.ai} 条；评审者：${s.counts.reviewers.join('、') || '无'}

## 各候选

| 候选 | 人·总体(n) | AI·总体(n) | 胜率 人/AI | 忠实 人/AI | 美观 人/AI | 最小字号pt | 文字重叠 | figwish 通过 |
|---|---|---|---|---|---|---|---|---|
${rows}

## 接入 figwish 的提升（同一 Agent、同一篇论文，总体分 figwish − 裸跑）

| Agent | 人 | AI |
|---|---|---|
${lift || '| — | — | — |'}

## 高频问题（人的意见权重 ×2）

${tags || '暂无'}

## 人与 AI 评审一致性

- 两两排序一致率：${f(s.agreement.rate)}（${s.agreement.pairs} 对）
- 同一张图总体分平均差：${f(s.agreement.meanAbsDiff)}
- 人对 AI 意见的认可：同意 ${s.calibration.agree}，不同意 ${s.calibration.disagree}
`;
}
