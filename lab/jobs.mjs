// Generation jobs. A "round" = a set of papers × candidates. Each candidate is one (agent, condition):
//   bare     — the agent draws the figure its own way (SVG required), no figwish
//   figwish  — the agent must use figwish (intent JSON → render → read report → fix intent)
// One agent session handles all papers of one candidate, so bare and figwish never share a session.
import { copyFileSync, cpSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { P, ROOT, ensureDir, readJSON, writeJSON, safeId, listDirs } from './paths.mjs';
import { listCorpus } from './corpus.mjs';

export function engineVersion(dir = ROOT) {
  try {
    const sha = execSync('git rev-parse --short HEAD', { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain -- src skills schema', { cwd: dir, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return dirty ? `${sha}+dirty` : sha;
  } catch { return 'unknown'; }
}

const FIGWISH_CMD_DEFAULT = `node "${join(ROOT, 'bin', 'figwish.mjs').replace(/\\/g, '/')}"`;

function promptFor({ agent, cond, folders, figwishCmd }) {
  const list = folders.map((f, i) => `${i + 1}. ${f.replace(/\\/g, '/')}`).join('\n');
  const common = `你要逐个完成下面 ${folders.length} 个论文作图任务。每个任务是一个文件夹，里面有 TASK.md（论文摘要、原图图注、方法章节）。

${list}

对每个文件夹依次：
1. 读 TASK.md，理解方法的模块、数据流和训练/推理关系。
`;
  const tail = `
通用要求：
- 不要打开论文链接、不要上网找原图或别人的复现图，只根据 TASK.md 作图。
- 图要能直接放进论文：结构正确、清晰、美观。宽度按双栏论文通栏（约 7 英寸）考虑，缩放后文字仍要看得清。
- 每个文件夹再写一个 notes.md：用几句话说明你的作图思路、你自己觉得的不足、用了大约几分钟。
- 一个任务做完再做下一个，不要跳过。全部完成后在最后一个文件夹的 notes.md 末尾写一行"ALL DONE"。`;
  if (cond === 'bare') {
    return common + `2. 用你自己的方式画方法框架图，保存为该文件夹下的 figure.svg（矢量 SVG，文字是真文本）。可以手写 SVG，也可以写代码生成，但只能用本机已有的工具，不要下载作图项目，**不要使用 figwish**。
3. 自己检查效果（例如转成图片看一眼），满意再继续。
` + tail;
  }
  return common + `2. 用 figwish 作图。figwish 的命令是：
   ${figwishCmd}
   第一次使用前先运行 \`${figwishCmd} guide\`，完整读完作图流程再动手。
3. 按流程在该文件夹写 intent.json，然后运行：
   ${figwishCmd} render intent.json -o . --name figure --png
   读输出和 figure.report.json，**只改 intent.json**，重新 render，直到通过或已经改了 5 轮。最后打开 figure.png 亲眼看一遍。
4. 文件夹里最终要有：intent.json、figure.svg、figure.png、figure.report.json。永远不要手改 figure.svg。
5. 照片、渲染图这类需要真实素材的地方用素材槽（slot）。可以用 \`${figwishCmd} asset find "<英文描述>" -o srcimg\` 下载开放许可图片，再用 \`asset set\` 放进槽（这是唯一允许的联网操作）；如果你自带生图工具，也可以按 \`${figwishCmd} assets intent.json\` 给出的提示生成占位图，再用 \`asset set … --generated\` 放进槽。绝不能去找这篇论文的原图。
6. 重点：用 marks 把方法的机制画在图上（窗口、重叠区、通过/失败、扫描方向等），关键结果用 size 放大。
` + tail;
}

export function makeRound({ round, papers, agents, conds = ['bare', 'figwish'], figwishCmd = FIGWISH_CMD_DEFAULT, baseline = null }) {
  const corpus = listCorpus();
  const chosen = papers === 'all' || !papers ? corpus.filter((p) => p.split === 'train') : corpus.filter((p) => papers.includes(p.id));
  if (!chosen.length) throw new Error('没有可用的论文。先运行 figwish lab harvest。');
  const rdir = ensureDir(P.round(round));
  const prev = readJSON(join(rdir, 'round.json'), null);
  const meta = {
    round, kind: 'generate', createdAt: prev?.createdAt || new Date().toISOString(), engine: engineVersion(),
    papers: [...new Set([...(prev?.papers || []), ...chosen.map((p) => p.id)])],
    candidates: [...new Set([...(prev?.candidates || []), ...agents.flatMap((a) => conds.map((c) => `${a}-${c}`))])],
  };
  // Reuse finished candidates from an earlier round (e.g. bare runs, which don't depend on the engine).
  if (baseline) {
    const prevMeta = readJSON(P.round(baseline.round, 'round.json'));
    if (!prevMeta) throw new Error(`没有这一轮：${baseline.round}`);
    for (const c of baseline.candidates) for (const p of chosen) {
      const src = P.round(baseline.round, safeId(p.id), c);
      if (!existsSync(join(src, 'figure.svg'))) continue;
      cpSync(src, P.round(round, safeId(p.id), c), { recursive: true });
      meta.candidates = [...new Set([...meta.candidates, c])];
    }
    meta.baseline = baseline;
  }
  writeJSON(join(rdir, 'round.json'), meta);
  const jobs = [];
  for (const a of agents) for (const c of conds) {
    const cand = `${a}-${c}`;
    const folders = [];
    for (const p of chosen) {
      const d = ensureDir(P.round(round, safeId(p.id), cand));
      copyFileSync(join(P.corpus(safeId(p.id)), 'TASK.md'), join(d, 'TASK.md'));
      writeJSON(join(d, 'meta.json'), { paper: p.id, candidate: cand, agent: a, cond: c, engine: c === 'figwish' ? meta.engine : null });
      folders.push(d);
    }
    const jdir = ensureDir(P.round(round, '_jobs', cand));
    const prompt = promptFor({ agent: a, cond: c, folders, figwishCmd });
    writeFileSync(join(jdir, 'PROMPT.md'), prompt);
    jobs.push({ candidate: cand, dir: jdir, prompt: join(jdir, 'PROMPT.md'), folders });
  }
  return { meta, jobs };
}

export function roundStatus(round) {
  const meta = readJSON(P.round(round, 'round.json'));
  if (!meta) throw new Error(`没有这一轮：${round}`);
  const rows = [];
  for (const id of meta.papers) for (const c of meta.candidates) {
    const d = P.round(round, safeId(id), c);
    rows.push({ paper: id, candidate: c, svg: existsSync(join(d, 'figure.svg')), png: existsSync(join(d, 'figure.png')), notes: existsSync(join(d, 'notes.md')) });
  }
  return { meta, rows };
}

export { listDirs };
