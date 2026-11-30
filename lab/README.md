# figwish lab：让作图能力自己进化

`figwish lab` 是 figwish 的进化实验室。它把"好不好看"这件主观的事，变成一个可以反复跑、可以量化、人能把关的循环：

```
 ┌─ 1 语料 ─────┐   ┌─ 2 生成 ─────────────────┐   ┌─ 3 评审 ───────────────┐
 │ arXiv 搜论文  │ → │ 每个 Agent × {裸跑, figwish} │ → │ AI 盲评 + 人盲评        │
 │ 只留开放许可  │   │ 只给方法文字和图注          │   │ 同一套评分标准          │
 │ 自动挑框架图  │   │ 统一转 PNG + 通用指标       │   │ 人对 AI 意见表态（校准） │
 └──────────────┘   └───────────────────────────┘   └───────────┬────────────┘
        ┌──────────────────────────────────────────────────────┘
        ▼
 ┌─ 4 汇总 ──────────────┐   ┌─ 5 进化 ─────────────────┐   ┌─ 6 回归 ──────────────────┐
 │ 接入提升（同 Agent 同题）│ → │ 任务书交给 Agent 改引擎    │ → │ 同一批意图，旧/新引擎各渲染 │
 │ 高频问题、最差样例      │   │ 提出审美准则（人确认）      │   │ 再盲评；赢了才合并          │
 │ 人机一致性              │   │                           │   │ 留出集只用于验收            │
 └───────────────────────┘   └───────────────────────────┘   └───────────────────────────┘
```

## 为什么这样设计

- **"接入能不能提升"必须是对照实验**：同一个 Agent、同一篇论文，一次裸跑、一次接入 figwish，人和 AI 盲评。两次在不同会话里跑，互不知道。
- **回归几乎免费**：figwish 的产物里留着 `intent.json`。改了排版、配色、组件之后，用旧引擎和新引擎把**同一批意图**各渲染一遍再盲评，不用让 Agent 重新画。只有改 SKILL.md（Agent 的作图指引）才需要重新生成。
- **AI 评审要被校准**：人提交评分后才看到 AI 的意见，可以点"同意/不同意"。汇总页给出人机两两排序一致率。一致率高，就可以放心让 AI 评审跑大规模回归；一致率低，进化以人的意见为准。
- **审美要沉淀成可执行的规则**：评审意见先被归纳成准则提案（`taste/proposals.md`），人确认后进入 `taste/principles.md`，并落到 theme、组件、排版或 QA 规则里。
- **防止自欺**：20% 的论文按 id 哈希分进留出集，进化 Agent 看不到它们，只在验收时使用。引擎改动不会自动合并，必须由人看过回归结果再决定。
- **版权**：默认只收 CC BY / CC BY-SA / CC0 论文；`--any-license` 收进来的论文只留在本地，不会进入仓库。实验数据目录默认是仓库旁边的 `../figwish-lab`，不在仓库里。

## 一轮完整流程

```bash
F="node bin/figwish.mjs"          # 或 npx -y github:xujinyang/figwish

# 1 语料：从 arXiv 自动找 5 篇有方法框架图的开放许可论文，再人工看一眼 original.*
$F lab harvest --cat cs.CV --query framework --n 5
$F lab corpus
$F lab reject 2611.xxxxx "原图是效果图"            # 或 lab use-figure <id> <图id>

# 2 生成：每个 (Agent, 条件) 得到一个 PROMPT.md
$F lab jobs --round r1 --agents codex,claude,agy,workbuddy,doubao
#   CLI 类 Agent：工作目录设成 PROMPT.md 所在文件夹，把内容当任务发过去
#   WorkBuddy / 豆包等桌面应用：把 PROMPT.md 粘贴进去，让它把文件写到指定文件夹
$F lab status r1
$F lab collect r1                 # 统一转 PNG，算最小字号、文字重叠等通用指标

# 3 评审
$F lab judge r1 --agent claude    # 生成盲评文件夹，交给一个没参与作图的 Agent
$F lab judge-import r1 claude
#   或者：FIGWISH_JUDGE_BASE_URL / FIGWISH_JUDGE_API_KEY / FIGWISH_JUDGE_MODEL 指向任意
#   OpenAI 兼容的视觉模型（豆包、通义、智谱、GPT…），然后 $F lab judge r1 --api
$F lab review                     # 浏览器打开 http://127.0.0.1:7788 人工盲评

# 4–6 汇总、进化、回归
$F lab summary r1
$F lab brief --from r1 --name evo-1        # 把任务书交给 Agent 改引擎
$F lab regress --from r1 --name evo-1      # 旧/新引擎对比
$F lab collect regress-evo-1 && $F lab review   # 盲评新旧两版，赢了再合并
```

## 数据目录结构

```
figwish-lab/
  corpus/<arXiv号>/        paper.json  TASK.md  original.png
  rounds/<轮次>/
    round.json             论文、候选、引擎版本
    _jobs/<agent>-<条件>/PROMPT.md
    _judge/<评审名>/        盲评文件夹（A.png、B.png…）和 JUDGE.md
    <论文>/<agent>-<条件>/  TASK.md  figure.svg  view.png  metrics.json  [intent.json  figure.report.json]  notes.md
    summary.json / summary.md
  reviews/<轮次>.jsonl      人和 AI 的评审记录（同一格式）
  evolve/<名字>/BRIEF.md    进化任务书、REPORT.md
```

## 评分标准

四个维度 1–5 分：忠实、清晰、美观、总体（愿不愿意直接放进论文）；外加问题标签和"对比原图"。定义在 [`rubric.mjs`](rubric.mjs)，人和 AI 共用。
