# figwish · 许愿出图

**让任何 AI Agent 只写"意图"、不写坐标，就能画出论文级、可编辑的矢量科研框架图。**

> Intent in, publication-grade editable vector figure out — for Claude Code, Codex, WorkBuddy, Antigravity, Doubao, Trae, Cursor and any agent that can run a command.

<p align="center"><img src="docs/gallery/panorama-stitching.png" width="760" alt="全景拼接方法图（figwish 生成）"></p>
<p align="center"><img src="docs/gallery/clip.png" width="640" alt="CLIP 双分支对比学习示意图（figwish 生成）"></p>
<p align="center"><img src="docs/gallery/vlm-latent-reasoning.png" width="640" alt="VLM 隐空间推理示意图（figwish 生成）"></p>

上面三张图都由 30–50 行意图 JSON 生成，全程没有手写任何坐标（[panorama-stitching.json](examples/panorama-stitching.json)、[clip.json](examples/clip.json)、[vlm-latent-reasoning.json](examples/vlm-latent-reasoning.json)）。

## 为什么做这个

让模型直接写几百行 SVG 坐标，模型强的时候勉强能画，弱一点就会撞字、越界、连线乱穿；让生图模型画，颜值不错，但画出来的是位图，改不了，拓扑也常常是错的。

figwish 把工作拆成两半：

| Agent 负责 | figwish 负责 |
|---|---|
| 读懂论文，写出一句话 brief | 用浏览器实测每段文字的真实宽度 |
| 选骨架（双分支 / 编码-解码 / 训练-推理 …） | 两级自动排版：组内用 ELK，组间按数据流分列堆叠 |
| 列出分组、模块、数据流、冻结/训练状态 | 正交走线，留出专用通道；梯度等反馈线从外道绕行 |
| 按 QA 报告修改意图 | 克制的配色和统一线宽，徽章、张量、运算符等组件 |
| 说清每份数据"长什么样"（照片 / 特征图 / token / 深度 / 掩码 / 图标…） | 26 种可编辑矢量示意、300 个 MIT 图标、开放许可照片检索（CC0/公有领域/CC BY，自动记录署名） |
| | 论文版式：编号阶段从左到右排成横条，主干竖条、编码器梯形，数据画成"图 + 图注" |
| | QA 门禁：重叠、溢出、穿模、标签碰撞、缩放到栏宽后的字号、**字数超标、缺少示意元素、主线不简明** |
| | 导出真矢量 SVG、PDF（可直接进 LaTeX）和 PNG |

**模型越弱，收益越大**：Agent 只需要写结构，而结构正是语言模型擅长的部分。

## 30 秒上手

需要 Node.js ≥ 20，以及本机已有的 Chrome 或 Edge（不用另外下载浏览器，国内也能直接用）。

```bash
npx -y github:xujinyang/figwish doctor
npx -y github:xujinyang/figwish example clip > clip.json
npx -y github:xujinyang/figwish render clip.json -o out --png --pdf
```

## 让你的 Agent 用起来

**最简单的办法**：直接把仓库链接发给你的 Agent。

> 用 https://github.com/xujinyang/figwish 帮我把这篇论文的方法部分画成框架图：[粘贴 Method 章节]

Agent 会读仓库根目录的 [`AGENTS.md`](AGENTS.md)，再按 [`skills/figwish/SKILL.md`](skills/figwish/SKILL.md) 的流程干活：先规划，再写意图，然后渲染、读报告、改意图，循环到通过为止。

| 宿主 | 安装方式 |
|---|---|
| Claude Code | `git clone` 后把 `skills/figwish` 复制到 `~/.claude/skills/` |
| Codex | 把 `skills/figwish` 复制到 `~/.codex/skills/`，或在提示里给出 SKILL.md 的路径 |
| WorkBuddy | 把 `skills/figwish` 打包成 zip，在「技能 → 上传技能」中导入（MCP 连接器在路线图里） |
| Antigravity / Trae / Cursor / 豆包等 | 发仓库链接，或让它运行 `npx -y github:xujinyang/figwish guide` 读流程 |

## 意图长什么样

```json
{
  "brief": "图像和文本各自编码后在共享空间里做对比学习。",
  "skeleton": "two-branch",
  "figure": { "width": "double", "direction": "right" },
  "groups": [ { "id": "img_branch", "label": "Image branch" }, { "id": "txt_branch", "label": "Text branch" } ],
  "nodes": [
    { "id": "venc", "label": "Image Encoder", "sub": "ViT-B/16", "state": "trainable", "group": "img_branch" },
    { "id": "loss", "label": "InfoNCE", "kind": "loss" }
  ],
  "edges": [ { "from": "venc", "to": "loss" }, { "from": "loss", "to": "venc", "kind": "grad" } ]
}
```

完整字段：`figwish schema`，或看 [`schema/intent-v0.schema.json`](schema/intent-v0.schema.json)。

## 命令

```
figwish guide                     给 Agent 的完整作图流程
figwish example [名称]            示例意图
figwish schema                    意图 IR 的 JSON Schema
figwish icons [关键词]            内置图标
figwish asset find "<英文描述>"   下载开放许可照片到 assets/（记录来源与许可）
figwish validate <intent.json>    只校验意图
figwish render <intent.json> [-o 目录] [--png] [--pdf] [--json]
figwish doctor                    检查环境
```

退出码：`0` 通过；`1` 已渲染但 QA 未通过，按报告修改意图后重跑；`2` 意图无效。

## 进化实验室：让作图能力自己变好

`figwish lab` 是一个可以反复运行的自我改进循环（详见 [lab/README.md](lab/README.md)）：

1. **找论文**：自动从 arXiv 搜方法框架图论文，只保留 CC BY / CC0 许可，自动挑出那张框架图作为"原图"。
2. **对照作图**：每个 Agent（Codex、agy、Claude Code、WorkBuddy、豆包…）在互不相干的会话里各画两次：一次裸跑，一次接入 figwish。只给方法文字和图注，不给原图。
3. **人机盲评**：AI 评审（任意 OpenAI 兼容的视觉模型，或者让 Agent 看图打分）和人在本地评审台用同一套标准打分。人提交后才看到 AI 的意见，可以表态同意或不同意，用来校准 AI 评审。
4. **汇总**：同 Agent 同论文的"接入提升"、高频问题、人机一致性，还有"哪些裸跑图赢了 figwish"。
5. **进化**：自动生成任务书，交给 Agent 改引擎。把可推广的意见写成审美准则提案（[taste/](taste/)），人确认后生效。
6. **回归**：用旧引擎和新引擎重渲染同一批意图，再盲评，赢了才合并。20% 的论文留作留出集，只用于验收。

```bash
figwish lab harvest --n 5                      # 找论文
figwish lab jobs --round r1 --agents codex,agy # 生成作图任务
figwish lab collect r1                         # 统一出图、算指标
figwish lab judge r1 --agent claude            # AI 盲评（或 --api）
figwish lab review                             # 人工评审台 http://127.0.0.1:7788
figwish lab brief --from r1                    # 进化任务书
figwish lab regress --from r1 --name evo-1     # 新旧引擎对比
```

## 现状与路线

当前是 **v0.1，早期原型**。已经能用的部分：意图校验、两级自动排版、组件库、QA 门禁、SVG/PDF/PNG 导出。接下来按顺序做：

1. **1+4+4 对照实验**：同一组论文，Codex、Antigravity、WorkBuddy、Claude Code 分别裸跑和接入后作图，与原图做盲评对比，结果公开成排行榜。
2. **方法图版式语法**：按 skeleton 选专门的宏观版式，长流水线自动折行。
3. **公式**：用 KaTeX 渲染并实测尺寸。
4. **更多组件**：注意力矩阵、特征图堆叠、编码器塔、图结构。
5. **可编辑导出**：PPTX 和 draw.io。
6. **MCP 服务器**：接入 WorkBuddy 自定义连接器等宿主。
7. **扩展到计算机以外**：技术路线图（国自然、开题报告）、社科概念模型/SEM 路径图、CONSORT/PRISMA 流程图。

详见 [docs/roadmap.md](docs/roadmap.md)，竞品与思路调研见 [docs/research.md](docs/research.md)。

## 参与

欢迎提 issue 和 PR，尤其是三类：画崩了的真实论文案例（附上意图 JSON 和截图）、新组件、新学科的版式。

## 许可

MIT。致谢：[elkjs](https://github.com/kieler/elkjs)（EPL-2.0，作为依赖使用）。设计上参考了 [schematic-figure](https://github.com/lgwrightlab/schematic-figure)、[diagram-design](https://github.com/cathrynlavery/diagram-design)、[AutoIllustrate](https://github.com/SakanaAI/autoillustrate)、[Crafter](https://github.com/HaozheZhao/Crafter) 等工作，详见调研文档。
