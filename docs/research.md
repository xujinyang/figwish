# 竞品与思路调研（2026-11）

star 数是 2026-11-28 通过 GitHub API 查到的；论文分数来自论文摘要，没有逐篇复核，引用前请再核对原文。

## 现有路线

| 路线 | 代表 | 优点 | 短板 |
|---|---|---|---|
| 生图出位图 | [PaperBanana](https://github.com/dwzhu-pku/PaperBanana)（7.7k★）、[AutoFigure-Edit](https://github.com/ResearAI/AutoFigure-Edit)（4.4k★）、[paper-framework-figure-studio-pro](https://github.com/c-narcissus/paper-framework-figure-studio-pro)（2.4k★）、[academic-figure-generator](https://github.com/LigphiDonk/academic-figure-generator)（3.1k★）、nature-skills 中的示意图部分 | 观感好，上手快 | 位图或半矢量，难以修改，拓扑容易出错 |
| 模型直接写矢量代码 | [diagram-design](https://github.com/cathrynlavery/diagram-design)（74.7k★）、[schematic-figure](https://github.com/lgwrightlab/schematic-figure)（220★）、FigGenie | 真矢量，审美上限高 | **坐标靠模型自己算**，弱模型和复杂图容易崩 |
| 语义中间层 + 自动布局 | [drawio-skill](https://github.com/Agents365-ai/drawio-skill)（11k★）、[AutoIllustrate](https://github.com/SakanaAI/autoillustrate)、[VectorHarness](https://arxiv.org/abs/2609.13294)、Paper2SysArch | 稳定，可编辑 | 通用布局只会摆方框和箭头，精致度不够；没有方法图专用版式 |
| 原生工具对象 | [codex-visio-paper-figure-skill](https://github.com/pengjunchi0/codex-visio-paper-figure-skill)（1.3k★）、[LiveFigure](https://github.com/tsinghua-fib-lab/LiveFigure)（python-pptx） | 能在 Visio/PPT 里改 | 绑定平台，观感受限于原生形状 |

## 从中学到的

- **规划比自检更重要**：schematic-figure 的消融实验显示，去掉"brief / 结构 / spec"这一步损失最大（−6.8 分），而 critic、双稿、门禁对盲评分几乎没有影响。所以 figwish 要求必须写 brief 和 skeleton。
- **修改要结构化**：Crafter 把修订从类型化编辑换成自由文本后，分数下降 8.9 分。所以 figwish 的修改只改意图，不重写图。
- **不写坐标是可行的**：AutoIllustrate 用不含坐标的模板加布局程序和确定性碰撞检查，draw.io 文件是唯一可信源。
- **一份语义、多种输出**：VectorHarness 把语义表示确定性地编译成 SVG、XML 和 PPTX。
- **重排是免费功能**：One Figure, Every Canvas 把流程图重排到不同长宽比。有了意图 IR，改栏宽或比例不需要重画。
- **国内用户需要能在 PPT/Visio 里改的图**：codex-visio 的热度说明了这一点。
- **组件库是可以积累的资产**：schematic-figure 的 `cs.js` 有冻结/训练徽章、残差旁路、注意力分叉等部件。

## figwish 的差异化

1. **Agent 不写坐标**：意图 IR → 两级排版（组内用 ELK，组间按数据流分列）→ 正交通道走线。
2. **全程真矢量**，文字是真文本；计划导出 PPTX 和 draw.io。
3. **QA 从渲染结果读回几何**，每条问题都给出"怎么改意图"。
4. **多入口**：CLI 和技能包已有；MCP 在路线图里。
5. **公开的"裸跑 vs 接入"对照**，覆盖国产模型和国内 Agent。
6. **中文优先**：中英混排实测，技术路线图等中国特有场景。

## 其他学科

| 学科 | 典型图 | 能否复用 figwish 引擎 |
|---|---|---|
| 全学科（中国特有） | 技术路线图（国自然、开题报告、毕业论文） | 能，完全是方框箭头加分区 |
| 社科、管理、经济、教育 | 概念模型、理论框架、SEM 路径图 | 能，还可以加语法校验 |
| 医学临床 | CONSORT / PRISMA / STROBE 流程图 | 能，还可以校验各框人数 |
| 生物医学 | 机制图、通路图、graphical abstract | 版式能复用，核心是素材库（Servier、Bioicons、Reactome 等开放图标） |
| 化学 | 反应式、机理 | 需要领域引擎，参考 [chemdraw-skill](https://github.com/ZiChenWang114514/chemdraw-skill) 的做法：用解析器生成结构，不让模型凭记忆写 |
| 物理、光学、材料 | 装置图、器件图、3D | 需要器件部件库或 3D 渲染 |

## 评测集

[PaperBananaBench](https://arxiv.org/abs/2601.23265)（292 张 NeurIPS 2025 方法图）、[SridBench](https://arxiv.org/abs/2505.22126)（1,120 例，覆盖 13 个学科）、FigureBench。综述入口：[Agentic Artifact Creation](https://arxiv.org/abs/2608.28122)。
