---
name: figwish
description: 把论文的方法描述画成论文级、可编辑的矢量科研框架图（方法主图 / 模型架构图 / pipeline 图 / 动机图）。你只写"意图 JSON"（模块、分组、数据流），figwish 负责排版、测字宽、走线、渲染和质量检查，输出 SVG/PDF/PNG。Use when asked to draw a method overview, architecture diagram, pipeline or framework figure for a paper, thesis, proposal or slide.
---

# figwish：只写意图，不写坐标

你（Agent）只负责**理解内容、规划结构、写意图 JSON**。坐标、尺寸、配色、走线、字号检查全部交给 figwish。**永远不要手写或手改 SVG 坐标**。

## 0. 准备

运行 figwish 的三种方式，按顺序挑第一个能用的：

```bash
figwish doctor                                   # 已全局安装 (npm i -g github:xujinyang/figwish)
node <本仓库路径>/bin/figwish.mjs doctor          # 已 clone 本仓库（先在仓库里 npm install）
npx -y github:xujinyang/figwish doctor           # 免安装
```

`doctor` 需要 Node.js ≥ 20，以及本机已有的 Chrome 或 Edge（不需要另外下载浏览器）。

## 1. 规划（最重要，先想清楚再动笔）

在写 JSON 之前，先在回复里写出三行：

1. **brief**：读者看完这张图要记住的**一句话**。
2. **skeleton**：选一个骨架 `pipeline | two-branch | encoder-decoder | teacher-student | fusion | train-infer | loop | other`，并说明为什么。
3. **分区**：列出 2–5 个顶层分组（阶段 / 分支 / 训练与推理），每组 2–6 个节点。

规划规则：
- 只画论文里**真实存在**的模块和数据流，不要编造。原文没说清的，宁可模糊也不要臆造。
- 一张主图建议 ≤ 25 个节点。细节多就合并节点，或拆成多个面板。
- 标签要短：主标签 ≤ 3 个词，细节放进 `sub`（第二行灰字）。
- 冻结、可训练、共享权重用 `state` 表示，**不要写进标签文字**。
- 逐条核对数据来源、实际消费者和返回路径。一个模块同时处理多份输入时，只画一个共享模块；互斥设置写成一个节点的选项，不要用汇聚箭头暗示同时融合。
- 独立连入或连出的对象须有自己的节点（例如几何和特征分别流向不同消费者）。同一节点内的取值、评价项、输入条件可写入 `details`，避免用流程边表示列表；不要为了少节点省掉关键数据流。
- 有真实图像、空间网格、对话或几何输入时可声明相应的 `glyph`；它是可编辑的示意，不是原始样本或证据。只有原文支持的公式、取值与关系才写入。

## 2. 写意图 JSON

完整字段见 `figwish schema`，示例见 `figwish example clip`。最小结构如下：

```json
{
  "brief": "一句话结论",
  "skeleton": "two-branch",
  "figure": { "width": "double", "direction": "right" },
  "groups": [ { "id": "enc", "label": "Encoder", "tone": "blue" } ],
  "nodes": [
    { "id": "x", "label": "Image", "kind": "input", "group": "enc" },
    { "id": "vit", "label": "ViT", "sub": "frozen backbone", "state": "frozen", "group": "enc" }
  ],
  "edges": [ { "from": "x", "to": "vit" } ]
}
```

| 字段 | 取值 | 含义 |
|---|---|---|
| `figure.width` | `single` / `double` / `slide` | 目标版面（单栏 / 双栏 / 16:9 幻灯片），决定字号检查 |
| `figure.direction` | `right` / `down` | 整体数据流方向 |
| `groups[].direction` | `right` / `down` | 组内方向。整体向右、组内纵排，是压缩宽度的主要手段 |
| `groups[].parent` | 分组 id | 嵌套分组，例如"循环的第 k 步" |
| `groups[].style` | `panel` / `dashed` / `plain` | 虚线框适合"仅训练时"或"可选模块" |
| `groups[].tone` | `blue orange green purple teal red gray` | 每个顶层分组一种色调；不写会自动分配 |
| `nodes[].kind` | `module input output tensor op loss data note` | 模块框 / 输入 / 输出 / 张量（token 条）/ 运算符圆点 / 损失 / 文档数据 / 注释 |
| `nodes[].state` | `frozen` / `trainable` / `shared` | 雪花 / 火焰 / 链环徽章 |
| `nodes[].op` | `+ × ⊙ C σ` 等 | `kind: op` 时显示的符号 |
| `nodes[].glyph` | `views` / `grid` / `dialogue` / `geometry` | 语义示意（多视图 / 网格 / 对话 / 几何）；用于 module、input、output、data |
| `nodes[].details` | 1–5 条 `{ "label": "...", "value": "..." }` | 节点内部的单行属性 / 互斥选项；用于 module、input、output、data，不能作为边的端点 |
| `nodes[].tokens` | 1–8 | `kind: tensor` 时画几个 token 方块 |
| `nodes[].emphasis` | `true` | 本文核心贡献模块，加强显示。全图最多 1–2 个 |
| `edges[].kind` | `flow skip aux shared grad cond` | 主数据流 / 残差跳连 / 辅助（虚线）/ 权重共享 / 梯度回传（红虚线）/ 条件注入 |
| `edges[].label` | 短文本 | 边上标签，≤ 2 个词 |

书写顺序会影响排版：**按数据流顺序写 nodes 和 edges**，主干在前，辅助和训练专用的放在后面。

## 3. 渲染、读报告、改意图（循环）

```bash
figwish render fig.json -o out --png --pdf
```

- 退出码 `0`：通过，交付。
- 退出码 `1`：已经渲染，但检查没过。逐条阅读 `ERROR` 和 `WARN` 后面 `→` 的提示，**修改意图 JSON**（比如缩短标签、改分组 direction、调整分组归属、调整书写顺序），然后重新 render。
- 退出码 `2`：JSON 不合法。按提示修字段，提示里会给出"是不是想写 …"。

最多循环 5 轮。剩下的 WARN 可以接受，但要在交付时告诉用户。每轮都要**打开 PNG 自己看一眼**，确认图意和 brief 一致：沿主线逐条追踪支路的起点和终点，检查有无误接、交叉贴线和远距离绕行；按目标栏宽查看字号和整图比例。

## 4. 交付

把这些交给用户：`out/<名字>.svg`（可编辑矢量，可导入 Illustrator、Inkscape、Figma、PPT）、`.pdf`（可直接插入 LaTeX）、`.png`（预览），再加一句话说明图意，以及仍然存在的 WARN。
