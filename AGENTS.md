# AGENTS.md — 给 AI Agent 的入口

如果用户让你**画论文框架图、方法图、模型架构图或流程图**，并且给了这个仓库的链接：

1. 阅读 [`skills/figwish/SKILL.md`](skills/figwish/SKILL.md)，按里面的流程走：先规划，再写意图 JSON，然后 `render`，读报告，改意图，循环到通过。
2. 用下面任意一种方式运行 figwish（不需要先 clone）：
   - `npx -y github:xujinyang/figwish doctor`
   - 已经 clone 的话：先 `npm install`，再 `node bin/figwish.mjs doctor`
3. **永远不要手写或手改 SVG 坐标**。所有修改都改意图 JSON，再重新 render。

## 在本仓库里开发 figwish 本身

- 运行时：Node.js ≥ 20，ESM。唯一的依赖是 `elkjs`。浏览器用系统自带的 Chrome/Edge，通过 CDP 驱动，见 `src/browser.mjs`。
- 流水线：`src/ir.mjs`（校验）→ `src/layout.mjs`（两级排版）→ `src/render.mjs`（SVG）→ `src/check.mjs`（从渲染结果读回几何并检查）→ `src/pipeline.mjs`（编排和导出）。
- 审美规则只能放在 `src/theme.mjs` 和组件代码里，**不要**写进提示词。
- QA 的每条报错都必须给出"怎么改意图"的提示，不能给"怎么改坐标"的提示。
- 改完跑 `npm test`，再跑 `npm run examples`，并打开 `out/` 里的 PNG 亲眼看一遍。
- 示例和测试只能用公开或自拟的内容，不要提交论文原图或未授权材料。
