// Reviews: humans (review UI) and AI judges write the same record shape into reviews/<round>.jsonl.
// AI judges come in two flavours:
//   api    — any OpenAI-compatible vision endpoint (火山方舟/豆包, 通义, 智谱, OpenAI, a relay …)
//   agent  — a blinded folder + JUDGE.md that Codex / Claude Code / agy / WorkBuddy fill in by viewing images
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { P, ensureDir, readJSON, writeJSON, appendJSONL, readJSONL, safeId, listDirs } from './paths.mjs';
import { DIMS, rubricMarkdown, cleanReviewItem } from './rubric.mjs';

export const reviewFile = (round) => join(P.reviews(), `${round}.jsonl`);
export const token = (round, paper, cand) => createHash('sha1').update(`${round}|${paper}|${cand}`).digest('hex').slice(0, 10);

// Deterministic per-reviewer shuffle so order doesn't leak which candidate is which.
export function shuffled(list, seed) {
  const a = [...list];
  let h = createHash('sha1').update(seed).digest().readUInt32LE(0);
  for (let i = a.length - 1; i > 0; i--) { h = (h * 1664525 + 1013904223) >>> 0; const j = h % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function roundCandidates(round, paper) {
  const d = P.round(round, safeId(paper));
  return listDirs(d).filter((c) => existsSync(join(d, c, 'view.png')));
}

export function addReview(rec) {
  const item = cleanReviewItem(rec);
  const r = { kind: 'review', round: rec.round, paper: rec.paper, candidate: rec.candidate, reviewer: rec.reviewer, reviewerType: rec.reviewerType, best: !!rec.best, ...item, ts: new Date().toISOString() };
  appendJSONL(reviewFile(rec.round), r);
  return r;
}

export function addNote(rec) {
  const r = { ...rec, ts: new Date().toISOString() };
  appendJSONL(reviewFile(rec.round), r);
  return r;
}

// Latest record wins for each (reviewer, paper, candidate).
export function loadReviews(round) {
  const all = readJSONL(reviewFile(round));
  const latest = new Map();
  for (const r of all) if (r.kind === 'review') latest.set(`${r.reviewer}|${r.paper}|${r.candidate}`, r);
  return { reviews: [...latest.values()], notes: all.filter((r) => r.kind !== 'review') };
}

// ---------- API judge ----------
function judgePrompt(paper, letters) {
  return `你是顶会论文的资深审稿人和科研绘图专家。下面是一篇论文的作图任务，以及若干张 AI 根据文字画出的方法框架图（图 ${letters.join('、')}，顺序随机，作者匿名）。第一张图是论文作者的原图，只作参考标准。

论文：${paper.title}
原图图注：${paper.figure.caption}

方法章节（节选）：
${paper.method.slice(0, 6000)}

请逐张评价 AI 图（不评原图），严格、具体，指出能改进的地方。
${rubricMarkdown()}
只输出 JSON，不要其它文字：
{"items":{"A":{"scores":{"faithful":1-5,"clarity":1-5,"aesthetic":1-5,"overall":1-5},"tags":["..."],"vsOriginal":"worse|close|better","comment":"一到三句具体意见"}, ...},"best":"字母"}`;
}

const dataUrl = (p) => `data:image/png;base64,${readFileSync(p).toString('base64')}`;

export async function judgeWithApi(round, { baseUrl, apiKey, model, name, papers, log = console.log }) {
  if (!baseUrl || !apiKey || !model) throw new Error('需要环境变量 FIGWISH_JUDGE_BASE_URL、FIGWISH_JUDGE_API_KEY、FIGWISH_JUDGE_MODEL（任意 OpenAI 兼容、支持图片的接口）。');
  const meta = readJSON(P.round(round, 'round.json'));
  const reviewer = `ai:${name || model}`;
  let n = 0;
  for (const id of papers || meta.papers) {
    const paper = readJSON(join(P.corpus(safeId(id)), 'paper.json'));
    const cands = shuffled(roundCandidates(round, id), `${reviewer}|${id}`);
    if (!paper || !cands.length) continue;
    const letters = cands.map((_, i) => String.fromCharCode(65 + i));
    const content = [{ type: 'text', text: judgePrompt(paper, letters) },
      { type: 'text', text: '原图（参考）：' }, { type: 'image_url', image_url: { url: dataUrl(join(P.corpus(safeId(id)), paper.figure.file)) } },
      ...cands.flatMap((c, i) => [{ type: 'text', text: `图 ${letters[i]}：` }, { type: 'image_url', image_url: { url: dataUrl(P.round(round, safeId(id), c, 'view.png')) } }])];
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: [{ role: 'user', content }], temperature: 0.2 }),
    });
    if (!res.ok) { log(`  ✗ ${id}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`); continue; }
    const text = (await res.json()).choices?.[0]?.message?.content || '';
    const json = parseJSONLoose(text);
    if (!json?.items) { log(`  ✗ ${id}: 评审输出不是 JSON`); continue; }
    cands.forEach((c, i) => { const it = json.items[letters[i]]; if (it) { addReview({ round, paper: id, candidate: c, reviewer, reviewerType: 'ai', best: json.best === letters[i], ...it }); n++; } });
    log(`  ✓ ${id}: ${cands.length} 张`);
  }
  return n;
}

export function parseJSONLoose(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

// ---------- agent judge ----------
// Writes a blinded folder: <paper>/original.png, A.png, B.png …, TASK.md. The mapping stays outside it.
export function makeJudgeJob(round, judge, { papers } = {}) {
  const meta = readJSON(P.round(round, 'round.json'));
  const dir = ensureDir(P.round(round, '_judge', judge));
  const mapping = {};
  const lines = [];
  for (const id of papers || meta.papers) {
    const paper = readJSON(join(P.corpus(safeId(id)), 'paper.json'));
    const cands = shuffled(roundCandidates(round, id), `ai:${judge}|${id}`);
    if (!paper || !cands.length) continue;
    const pd = ensureDir(join(dir, safeId(id)));
    copyFileSync(join(P.corpus(safeId(id)), paper.figure.file), join(pd, 'original.png'));
    copyFileSync(join(P.corpus(safeId(id)), 'TASK.md'), join(pd, 'TASK.md'));
    mapping[id] = {};
    cands.forEach((c, i) => { const L = String.fromCharCode(65 + i); copyFileSync(P.round(round, safeId(id), c, 'view.png'), join(pd, `${L}.png`)); mapping[id][L] = c; });
    lines.push(`- ${pd.replace(/\\/g, '/')}  （候选图：${Object.keys(mapping[id]).join('、')}）`);
  }
  writeJSON(P.round(round, '_judge', `${judge}.mapping.json`), mapping);
  const answer = join(dir, 'answers.json').replace(/\\/g, '/');
  writeFileSync(join(dir, 'JUDGE.md'), `# 科研框架图盲评任务

你是顶会论文的资深审稿人和科研绘图专家。下面每个文件夹是一篇论文：
- TASK.md：论文摘要、原图图注、方法章节；
- original.png：作者原图，只作参考标准，不评分；
- A.png、B.png ……：不同 AI 根据文字画的方法框架图，匿名、顺序随机。

${lines.join('\n')}

对每个文件夹：先读 TASK.md，再**逐张打开图片仔细看**（包括原图），然后逐张评价候选图。要严格、具体，指出能改进的地方；不要因为某张图元素多就给高分，结构错比难看更严重。

${rubricMarkdown()}
把结果写进 ${answer}，格式（只要合法 JSON）：

\`\`\`json
{
  "<论文 id>": {
    "items": {
      "A": { "scores": {"faithful": 4, "clarity": 3, "aesthetic": 3, "overall": 3}, "tags": ["crowded"], "vsOriginal": "worse", "comment": "一到三句具体意见" }
    },
    "best": "A"
  }
}
\`\`\`

论文 id 就是文件夹名。全部写完后再检查一遍 JSON 能否解析。不要打开任何 .mapping.json 文件，不要上网。
`);
  return { dir, prompt: join(dir, 'JUDGE.md'), answer };
}

export function importJudge(round, judge) {
  const mapping = readJSON(P.round(round, '_judge', `${judge}.mapping.json`));
  const ans = parseJSONLoose(readFileSync(P.round(round, '_judge', judge, 'answers.json'), 'utf8'));
  if (!mapping || !ans) throw new Error('找不到 mapping 或 answers.json 不是合法 JSON');
  let n = 0;
  for (const [id, m] of Object.entries(mapping)) {
    const a = ans[id] || ans[safeId(id)];
    if (!a?.items) continue;
    for (const [L, cand] of Object.entries(m)) {
      if (!a.items[L]) continue;
      addReview({ round, paper: id, candidate: cand, reviewer: `ai:${judge}`, reviewerType: 'ai', best: a.best === L, ...a.items[L] });
      n++;
    }
  }
  return n;
}

export { DIMS };
