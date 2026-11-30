// figwish lab — the self-improvement loop.
//   corpus → jobs (bare vs figwish, any agent) → collect → judge (AI) + review (human) → summary → brief → regress
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LAB, P } from './paths.mjs';

const HELP = `figwish lab — 让 figwish 自己进化（数据目录：${LAB}，可用环境变量 FIGWISH_LAB 修改）

  语料
    lab harvest [--query 词] [--cat cs.CV] [--n 5] [--any-license]   搜 arXiv，自动挑有框架图、许可开放的论文
    lab fetch <arXiv号...> [--any-license]                           指定论文
    lab corpus                                                       列出语料
    lab reject <arXiv号> [原因]                                      剔除（原图不是框架图等）
    lab use-figure <arXiv号> <图id>                                  换成论文里的另一张图作为原图

  生成
    lab jobs --round r1 --agents codex,agy,claude [--conds bare,figwish] [--papers id,id] [--split train|test|all]
             [--baseline r1 [--baseline-cands codex-bare,agy-bare]]  复用旧轮次的裸跑结果做对照
             生成作图任务。每个 (Agent, 条件) 一个 PROMPT.md，交给对应 Agent 跑
    lab status <轮次>                                                看哪些图交了
    lab collect <轮次> [--force]                                     统一转成 PNG，计算通用指标

  评审
    lab judge <轮次> --api [--name 名字]       用 OpenAI 兼容的视觉接口评审（FIGWISH_JUDGE_BASE_URL/API_KEY/MODEL）
    lab judge <轮次> --agent <名字>            生成盲评文件夹和 JUDGE.md，交给 Codex/Claude/agy 等 Agent 评
    lab judge-import <轮次> <名字>             导入 Agent 写的 answers.json
    lab review [--port 7788]                   打开人工评审台（盲评 → 揭晓 → 对 AI 意见表态）
    lab summary <轮次>                         汇总：分数、接入提升、高频问题、人机一致性

  进化
    lab brief --from r1[,r2] [--name evo-1]    生成进化任务书（交给 Agent 改引擎）
    lab regress --from r1[,r2] --name evo-1 [--base HEAD]
             用旧引擎和新引擎重渲染同一批意图，生成对比轮次 regress-<name>，再走评审
`;

export async function labMain(argv) {
  const sub = argv[0];
  const flag = (n) => argv.includes(`--${n}`);
  const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  const pos = argv.slice(1).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] || '').startsWith('--'));
  const list = (s) => (s ? s.split(',').map((x) => x.trim()).filter(Boolean) : undefined);

  switch (sub) {
    case undefined: case 'help': case '--help': console.log(HELP); return 0;
    case 'harvest': {
      const { harvest } = await import('./corpus.mjs');
      console.log(`搜索 arXiv：${opt('cat') || 'cs.CV'} · "${opt('query') || 'framework'}"，目标 ${opt('n') || 5} 篇`);
      const r = await harvest({ query: opt('query') || 'framework', cat: opt('cat') || 'cs.CV', want: +(opt('n') || 5), anyLicense: flag('any-license') });
      console.log(`\n新增 ${r.got.length} 篇，跳过 ${r.skipped.length} 篇。请打开 ${P.corpus()} 下的 original.* 确认是方法框架图，不是的用 lab reject 或 lab use-figure。`);
      return 0;
    }
    case 'fetch': {
      const { fetchPaper } = await import('./corpus.mjs');
      const { launch } = await import('../src/browser.mjs');
      const page = await launch();
      try {
        for (const id of pos) {
          const r = await fetchPaper(id, { page, anyLicense: flag('any-license'), force: flag('force') });
          console.log(r.status === 'ok' || r.status === 'cached' ? `  ✓ ${id} ${r.paper.title.slice(0, 70)} [${r.paper.license}] 图 ${r.paper.figure.id}` : `  · ${id} 跳过：${r.reason}`);
        }
      } finally { await page.close(); }
      return 0;
    }
    case 'corpus': {
      const { listCorpus } = await import('./corpus.mjs');
      for (const p of listCorpus({ all: true })) console.log(`  ${p.rejected ? '✗' : '✓'} ${p.id}  ${p.split === 'test' ? '[留出]' : '      '} ${p.title.slice(0, 64)}  · ${p.license} · 图 ${p.figure.id}${p.rejected ? ` · 已剔除：${p.rejected.reason}` : ''}`);
      return 0;
    }
    case 'reject': { const { rejectPaper } = await import('./corpus.mjs'); rejectPaper(pos[0], pos.slice(1).join(' ')); console.log('已剔除'); return 0; }
    case 'use-figure': { const { useFigure } = await import('./corpus.mjs'); const p = await useFigure(pos[0], pos[1]); console.log(`已换成 ${p.figure.id}：${p.figure.caption.slice(0, 100)}`); return 0; }
    case 'jobs': {
      const { makeRound } = await import('./jobs.mjs');
      const { listCorpus } = await import('./corpus.mjs');
      const round = opt('round'); const agents = list(opt('agents'));
      if (!round || !agents) { console.error('用法: lab jobs --round r1 --agents codex,agy'); return 2; }
      const split = opt('split') || 'train';
      const papers = list(opt('papers')) || listCorpus().filter((p) => split === 'all' || p.split === split).map((p) => p.id);
      const baseline = opt('baseline') ? { round: opt('baseline'), candidates: list(opt('baseline-cands')) || agents.map((a) => `${a}-bare`) } : null;
      const r = makeRound({ round, papers, agents, conds: list(opt('conds')) || ['bare', 'figwish'], baseline });
      console.log(`轮次 ${round}：${r.meta.papers.length} 篇论文，引擎 ${r.meta.engine}`);
      for (const j of r.jobs) console.log(`  ${j.candidate.padEnd(18)} ${j.prompt}`);
      console.log('\n把每个 PROMPT.md 的内容交给对应 Agent（工作目录设成 PROMPT.md 所在文件夹）。全部交卷后运行 lab collect ' + round);
      return 0;
    }
    case 'status': {
      const { roundStatus } = await import('./jobs.mjs');
      const { rows } = roundStatus(pos[0]);
      for (const r of rows) console.log(`  ${r.svg ? '✓' : '·'} ${r.paper}  ${r.candidate.padEnd(18)} ${r.png ? 'png' : ''} ${r.notes ? 'notes' : ''}`);
      console.log(`\n${rows.filter((r) => r.svg).length}/${rows.length} 已交`);
      return 0;
    }
    case 'collect': { const { collectRound } = await import('./collect.mjs'); await collectRound(pos[0], { force: flag('force') }); return 0; }
    case 'judge': {
      const J = await import('./judge.mjs');
      if (flag('api')) {
        const n = await J.judgeWithApi(pos[0], { baseUrl: process.env.FIGWISH_JUDGE_BASE_URL, apiKey: process.env.FIGWISH_JUDGE_API_KEY, model: process.env.FIGWISH_JUDGE_MODEL, name: opt('name') });
        console.log(`写入 ${n} 条 AI 评审`); return 0;
      }
      const name = opt('agent');
      if (!name) { console.error('用法: lab judge <轮次> --api | --agent <名字>'); return 2; }
      const r = J.makeJudgeJob(pos[0], name);
      console.log(`盲评任务：${r.prompt}\n让 Agent 在 ${r.dir} 里按 JUDGE.md 评审，完成后运行：lab judge-import ${pos[0]} ${name}`);
      return 0;
    }
    case 'judge-import': { const { importJudge } = await import('./judge.mjs'); console.log(`导入 ${importJudge(pos[0], pos[1])} 条`); return 0; }
    case 'review': {
      const { startReviewServer } = await import('./review/server.mjs');
      const port = +(opt('port') || 7788);
      await startReviewServer({ port });
      console.log(`评审台已启动：http://127.0.0.1:${port}  （Ctrl+C 退出）`);
      return new Promise(() => {});
    }
    case 'summary': {
      const { aggregate, summaryMarkdown } = await import('./aggregate.mjs');
      const md = summaryMarkdown(aggregate(pos[0]));
      writeFileSync(P.round(pos[0], 'summary.md'), md);
      console.log(md); return 0;
    }
    case 'brief': {
      const { writeBrief } = await import('./evolve.mjs');
      const r = writeBrief(list(opt('from')) || pos, { name: opt('name') });
      console.log(`进化任务书：${r.brief}`); return 0;
    }
    case 'regress': {
      const { regress } = await import('./evolve.mjs');
      const name = opt('name'); const from = list(opt('from'));
      if (!name || !from) { console.error('用法: lab regress --from r1 --name evo-1'); return 2; }
      const r = await regress({ from, name, base: opt('base') || 'HEAD' });
      console.log(`\n对比轮次 ${r.round}：通过 ${r.stats.pass.base} → ${r.stats.pass.new}（共 ${r.stats.n}），崩溃 ${r.stats.crash.base} → ${r.stats.crash.new}，平均最小字号 ${r.stats.minPt.base} → ${r.stats.minPt.new}pt，平均交叉 ${r.stats.crossings.base} → ${r.stats.crossings.new}`);
      console.log(`下一步：lab collect ${r.round}，然后 lab judge / lab review 盲评新旧两版。`);
      return 0;
    }
    default: console.error(`未知子命令 ${sub}\n` + HELP); return 2;
  }
}

export { join };
