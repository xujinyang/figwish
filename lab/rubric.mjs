import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
// One rubric for humans and AI judges, so their opinions can be compared and merged.
export const DIMS = [
  { key: 'faithful', name: '忠实', desc: '模块、数据流、训练/推理关系与方法描述一致；没有漏掉关键模块，也没有臆造' },
  { key: 'clarity', name: '清晰', desc: '一眼看出主线和分区；箭头走向明确；缩放到论文通栏后文字仍清楚' },
  { key: 'aesthetic', name: '美观', desc: '对齐、留白、配色、风格统一，有顶会论文的专业感' },
  { key: 'overall', name: '总体', desc: '愿不愿意直接放进自己的论文（5 = 直接用，3 = 小改能用，1 = 不能用）' },
];

export const TAGS = [
  // 结构
  { key: 'missing-part', name: '漏了关键模块', group: '结构' },
  { key: 'hallucinated', name: '臆造/多余内容', group: '结构' },
  { key: 'wrong-flow', name: '连线或数据流错', group: '结构' },
  { key: 'no-hierarchy', name: '主次/分区不清', group: '结构' },
  // 版式
  { key: 'crowded', name: '拥挤', group: '版式' },
  { key: 'sparse', name: '松散/空白过多', group: '版式' },
  { key: 'misaligned', name: '没对齐', group: '版式' },
  { key: 'crossings', name: '连线交叉/绕路', group: '版式' },
  { key: 'bad-aspect', name: '长宽比不合适', group: '版式' },
  // 文字
  { key: 'tiny-text', name: '字太小', group: '文字' },
  { key: 'text-overlap', name: '文字重叠/溢出', group: '文字' },
  { key: 'verbose', name: '标签啰嗦', group: '文字' },
  { key: 'no-math', name: '缺少公式/符号', group: '文字' },
  // 视觉
  { key: 'color', name: '配色不好', group: '视觉' },
  { key: 'plain', name: '太朴素/像流程图', group: '视觉' },
  { key: 'busy', name: '太花哨', group: '视觉' },
  { key: 'no-visual', name: '缺少示意元素（图片/特征图/图标）', group: '视觉' },
  { key: 'inconsistent', name: '风格不统一', group: '视觉' },
  // 优点
  { key: 'good-structure', name: '👍 结构好', group: '优点' },
  { key: 'good-look', name: '👍 好看', group: '优点' },
  { key: 'better-than-original', name: '👍 比原图还清楚', group: '优点' },
];

export const VS_ORIGINAL = [
  { key: 'worse', name: '明显不如原图' },
  { key: 'close', name: '接近原图' },
  { key: 'better', name: '不比原图差' },
];

export function rubricMarkdown() {
  const hf = join(dirname(fileURLToPath(import.meta.url)), '..', 'taste', 'human-feedback.md');
  const human = existsSync(hf) ? readFileSync(hf, 'utf8').replace(/^# /, '## ') + '\n' : '';
  return `${human}## 评分标准（1–5 分）

${DIMS.map((d) => `- **${d.key}（${d.name}）**：${d.desc}`).join('\n')}

## 问题标签（可多选，用 key）

${[...new Set(TAGS.map((t) => t.group))].map((g) => `- ${g}：${TAGS.filter((t) => t.group === g).map((t) => `\`${t.key}\`（${t.name}）`).join('、')}`).join('\n')}

## 与原图比较（vsOriginal）

${VS_ORIGINAL.map((v) => `\`${v.key}\`（${v.name}）`).join('、')}
`;
}

export function cleanReviewItem(x) {
  const scores = {};
  for (const d of DIMS) {
    const v = Math.round(Number(x?.scores?.[d.key]));
    if (v >= 1 && v <= 5) scores[d.key] = v;
  }
  const tagKeys = new Set(TAGS.map((t) => t.key));
  return {
    scores,
    tags: (Array.isArray(x?.tags) ? x.tags : []).filter((t) => tagKeys.has(t)),
    comment: String(x?.comment || '').slice(0, 2000),
    vsOriginal: VS_ORIGINAL.some((v) => v.key === x?.vsOriginal) ? x.vsOriginal : null,
  };
}
