---
name: figwish
description: 把论文的方法描述画成论文级、可编辑的矢量科研框架图（方法主图 / 模型架构图 / pipeline 图 / 动机图）。你只写"意图 JSON"（阶段、模块、数据长什么样、数据流），figwish 负责排版、配图、测字宽、走线、渲染和质量检查，输出 SVG/PDF/PNG。Use when asked to draw a method overview, architecture diagram, pipeline or framework figure for a paper, thesis, proposal or slide.
---

# figwish：只写意图，不写坐标

你（Agent）只负责**理解内容、规划结构、写意图 JSON**。坐标、尺寸、配色、走线、字号检查都交给 figwish。**永远不要手写或手改 SVG 坐标**。

## 0. 准备

运行 figwish 的三种方式，按顺序挑第一个能用的：

```bash
figwish doctor                                   # 已全局安装 (npm i -g github:xujinyang/figwish)
node <本仓库路径>/bin/figwish.mjs doctor          # 已 clone 本仓库（先在仓库里 npm install）
npx -y github:xujinyang/figwish doctor           # 免安装
```

需要 Node.js ≥ 20，以及本机已有的 Chrome 或 Edge。

## 1. 先记住：顶会方法图长什么样

人类评审对 AI 作图最常见的三条批评是：**字太多、示意元素太少、流程不够简明**。好的 CVPR / NeurIPS / ACL 方法图通常是这样的：

- **一条从左到右的主线**，分成 2–4 个带编号的阶段（"1 Initialization → 2 Refinement → 3 Expansion"），通栏横条，宽高比 2:1 到 5:1。
- **数据画成它本来的样子**：输入照片、深度图、特征图堆叠、token 条、注意力热力图、掩码、点云、对话气泡、机器人、人物。读者先看图，再看字。
- **模块只写名字**：1–3 个词的名词短语（"Shared Encoder"、"AnyStitch DiT"），不写句子、不写解释。大模型/主干画成竖长条，编码器画成梯形。
- **全图 20–45 个词**。解释性文字放进图注（`caption` 字段），不画在图上。
- **箭头少而直**：只画主数据流和最关键的一条反馈。

## 2. 规划（先想清楚再写 JSON）

在写 JSON 之前，先在回复里写出：

1. **brief**：读者看完这张图要记住的**一句话**。
2. **阶段**：2–4 个从左到右的顶层分组，每个写一个 1–3 词的标题。
3. **每个阶段里画什么**：每组 2–5 个节点，全图 6–14 个节点。对每个**数据**节点写出"它画成什么"（照片 / draw 示意 / 图标）。
4. **caption**：两三句图注，放所有被你从图上删掉的解释。

规划规则：
- 只画论文里**真实存在**的模块和数据流，不要编造。原文没说清的，宁可省略。
- 冻结、可训练、共享权重用 `state` 表示（雪花 / 火焰 / 链环），**不要写进标签文字**。
- 一个模块同时处理多份输入时，只画一个共享模块；互斥的设置不要用汇聚箭头暗示同时融合。
- 宁可少画一个次要步骤，也不要让主线变乱。

## 3. 示意元素：每个数据节点都要"看得见"

三种画法，按这个顺序选：

**a) `draw`：内置矢量示意（首选，可编辑、配色统一）**

| draw | 适合画 |
|---|---|
| `photo` / `photos` | 输入图像、渲染结果、多视角（`count` 叠几张） |
| `scene3d` | 3D 场景、新视角 |
| `video` | 视频帧序列 |
| `depth` | 深度图、视差、相机几何 |
| `feature-map` / `volume` | CNN 特征图、隐空间（`count` 张切片） |
| `tokens` / `vector` | token 序列 / 嵌入向量（`count` 个方块） |
| `matrix` / `heatmap` | 矩阵 / 注意力图、相似度矩阵 |
| `noise` | 高斯噪声、扩散初始化 |
| `mask` | 分割掩码 |
| `point-cloud` / `cube` | 点云 / 体素、3D 物体 |
| `graph` / `molecule` | 图结构、知识图谱 / 分子 |
| `doc` / `text` / `code` | 文档、论文 / 一段文本、提示词 / 程序 |
| `chat` | 对话、多轮交互 |
| `bars` / `curve` / `table` | 结果、分数 / 训练曲线 / 表格数据 |
| `waveform` | 语音、音频 |
| `map` | 地图、遥感、轨迹 |

**b) `icon`：内置图标**（`figwish icons [关键词]` 查看全部）
- 彩色图标（Fluent Emoji，MIT）：`robot` `person` `user` `users` `technologist` `doctor` `brain` `camera` `image` `document` `books` `globe` `car` `robot-arm` `satellite` `microscope` `speech` `idea` `check` `cross` `trophy` …
- 线框图标（Tabler，MIT，跟随节点配色）：`line:database` `line:search` `line:code` `line:brain` `line:filter` `line:refresh` `line:target` …
- 模块框里加图标会显示在名字左侧；数据节点加图标会画成大图标加名字。

**c) `image`：真实照片**（只在 draw 表达不了、领域特征很重要时用，例如遥感、医学影像、机器人场景）
```bash
figwish asset find "aerial photo of damaged buildings" -o assets --n 4
```
它从 Openverse 下载 CC0 / 公有领域 / CC BY 许可的缩略图到 `assets/`，并在 `assets/CREDITS.json` 记录来源。**先打开图片看一眼**再用，然后写 `"image": "assets/xxx.jpg"`（路径相对 intent.json；可以是 1–4 个路径的数组）。CC BY 图片的署名会自动写进 `*.caption.txt`。**不要**使用论文原图或来源不明的图片。

## 4. 写意图 JSON

完整字段见 `figwish schema`，示例见 `figwish example clip`。

```json
{
  "brief": "一句话结论",
  "skeleton": "pipeline",
  "caption": "图注：解释放这里，不画在图上。",
  "figure": { "width": "double", "direction": "right" },
  "groups": [
    { "id": "s1", "label": "Encoding", "tone": "blue" },
    { "id": "s2", "label": "Generation", "tone": "orange" }
  ],
  "nodes": [
    { "id": "x", "label": "Input views", "kind": "input", "draw": "photos", "group": "s1" },
    { "id": "enc", "label": "Encoder", "shape": "trapezoid", "state": "frozen", "group": "s1" },
    { "id": "z", "label": "Latents", "kind": "tensor", "draw": "feature-map", "group": "s1" },
    { "id": "dit", "label": "Diffusion Transformer", "shape": "tall", "state": "trainable", "emphasis": true, "group": "s2" },
    { "id": "y", "label": "Panorama", "kind": "output", "draw": "photo", "group": "s2" }
  ],
  "edges": [ { "from": "x", "to": "enc" }, { "from": "enc", "to": "z" }, { "from": "z", "to": "dit" }, { "from": "dit", "to": "y" } ]
}
```

| 字段 | 取值 | 含义 |
|---|---|---|
| `caption` | 字符串 | 图注。所有解释写这里，渲染时输出到 `*.caption.txt`，不画在图上 |
| `figure.width` | `single` / `double` / `slide` | 目标版面，决定字号检查 |
| `figure.direction` | `right`（推荐）/ `down` | 整体数据流方向。通栏方法图几乎总是 `right` |
| `figure.numbered` | `true` / `false` | 阶段标题前加编号；默认两个以上阶段时自动编号 |
| `groups[].direction` | `right` / `down` | 组内方向。阶段内并列的几样东西用 `down` 竖排 |
| `groups[].style` | `panel` / `dashed` / `plain` | 虚线框适合"仅训练时"或"可选模块"（不参与编号） |
| `groups[].parent` | 分组 id | 嵌套分组，例如"第 k 步" |
| `groups[].tone` | `blue orange green purple teal red gray` | 每个阶段一种色调 |
| `nodes[].kind` | `module input output tensor op loss data note` | 模块 / 输入 / 输出 / 张量 / 运算符 / 损失 / 数据 / 注释 |
| `nodes[].draw` | 见第 3 节表格 | 内置矢量示意 |
| `nodes[].icon` | 图标名 | 内置图标 |
| `nodes[].image` | 路径或路径数组 | 真实照片（用 `asset find` 获取） |
| `nodes[].count` | 1–8 | 叠几张（photo/doc/…）或几个方块（tokens/feature-map） |
| `nodes[].shape` | `box` `tall` `trapezoid` `trapezoid-rev` `pill` `plain` | `tall` 竖长条（主干网络、大模型），`trapezoid` 编码器，`trapezoid-rev` 解码器，`plain` 不画框 |
| `nodes[].state` | `frozen` / `trainable` / `shared` | 雪花 / 火焰 / 链环 |
| `nodes[].sub` | ≤ 3 个词 | 只放型号或符号（`ViT-B/16`、`×N`、`L×L`） |
| `nodes[].op` | `+ × ⊙ C σ` 等 | `kind: op` 的符号 |
| `nodes[].emphasis` | `true` | 本文核心贡献，全图最多 1–2 个 |
| `edges[].kind` | `flow skip aux shared grad cond` | 主数据流 / 跳连 / 辅助虚线 / 权重共享 / 梯度回传 / 条件注入 |
| `edges[].label` | ≤ 2 个词 | 边上标签，能不写就不写 |

`details` 和 `glyph` 是旧字段，仍能渲染但不推荐（会把节点变成文字表格）。

书写顺序影响排版：**按数据流顺序写 nodes 和 edges**，主干在前，训练专用、反馈放最后。

## 5. 渲染、读报告、改意图（循环）

```bash
figwish render fig.json -o out --png --pdf
```

- 退出码 `0`：通过，交付。
- 退出码 `1`：已渲染但没过检查。逐条读 `ERROR` / `WARN` 后面 `→` 的提示，**修改意图 JSON**，重新 render。常见的：
  - `text-heavy`：字太多 → 删 sub/details/边标签，把解释挪进 `caption`。
  - `no-visual` / `few-visuals`：数据节点没有示意 → 加 `draw` / `icon` / `image`。
  - `not-wide`：图太高 → `direction: right`，阶段从左到右，阶段内最多两三行。
  - `too-many-nodes`：主线不简明 → 合并次要步骤。
- 退出码 `2`：JSON 不合法，按提示修字段。

最多循环 5 轮。**每轮都要打开 PNG 亲眼看**，像审稿人一样对照这几条：一眼能看出主线吗？数据都画成了看得见的东西吗？有没有一句话以上的文字？箭头有没有绕远或交叉？

## 6. 交付

交给用户：`out/<名字>.svg`（可编辑矢量，可导入 Illustrator、Inkscape、Figma、PPT）、`.pdf`（可插入 LaTeX）、`.png`（预览）、`.caption.txt`（图注草稿），再加一句话说明图意，以及仍然存在的 WARN。
