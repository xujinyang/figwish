// Intent IR v0: what the figure MEANS. No coordinates, no sizes, no colors in hex.
// The agent writes this; figwish does layout, measurement, rendering and checks.
import { DRAWINGS } from './draw.mjs';
import { resolveIcon, suggestIcons } from './assets.mjs';

export const NODE_KINDS = ['module', 'input', 'output', 'tensor', 'op', 'loss', 'data', 'note'];
export const GLYPHS = ['views', 'grid', 'dialogue', 'geometry'];
const CARD_KINDS = ['module', 'input', 'output', 'data'];
export const STATES = ['frozen', 'trainable', 'shared'];
export const EDGE_KINDS = ['flow', 'skip', 'aux', 'shared', 'grad', 'cond'];
export const SKELETONS = ['pipeline', 'two-branch', 'encoder-decoder', 'teacher-student', 'fusion', 'train-infer', 'loop', 'other'];
export const TONE_NAMES = ['blue', 'orange', 'green', 'purple', 'teal', 'red', 'gray'];
export const WIDTHS = ['single', 'double', 'slide'];
export const DIRECTIONS = ['right', 'down'];
export const SHAPES = ['box', 'tall', 'trapezoid', 'trapezoid-rev', 'plain', 'pill'];
export const SIZES = ['S', 'M', 'L', 'XL'];
export const ARRANGES = ['deck', 'row', 'column'];
export const MARK_TYPES = ['box', 'region', 'arrow', 'dot', 'check', 'cross', 'grid', 'label'];
export const AT_NAMES = {
  center: [0.3, 0.3, 0.4, 0.4], left: [0.06, 0.2, 0.38, 0.6], right: [0.56, 0.2, 0.38, 0.6], top: [0.2, 0.06, 0.6, 0.38], bottom: [0.2, 0.56, 0.6, 0.38],
  'top-left': [0.06, 0.06, 0.4, 0.4], 'top-right': [0.54, 0.06, 0.4, 0.4], 'bottom-left': [0.06, 0.54, 0.4, 0.4], 'bottom-right': [0.54, 0.54, 0.4, 0.4], full: [0, 0, 1, 1],
};
const SLOT_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
export { DRAWINGS };

// Word count as a reader sees it: latin words, or ~2 CJK characters per word.
const CJK = /[⺀-鿿豈-﫿]/g;
export function wordCount(s) {
  s = String(s || '');
  const cjk = (s.match(CJK) || []).length;
  const latin = s.replace(CJK, ' ').split(/[\s/·,;:+]+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
  return latin + Math.ceil(cjk / 2);
}

const KEYS = {
  root: ['$schema', 'brief', 'skeleton', 'figure', 'groups', 'nodes', 'edges', 'notes', 'caption'],
  figure: ['width', 'direction', 'title', 'lang', 'numbered', 'palette'],
  group: ['id', 'label', 'tone', 'parent', 'direction', 'style'],
  node: ['id', 'label', 'sub', 'kind', 'group', 'state', 'tone', 'op', 'tokens', 'emphasis', 'glyph', 'details', 'icon', 'image', 'draw', 'shape', 'count', 'slot', 'prompt', 'marks', 'size', 'arrange'],
  edge: ['from', 'to', 'kind', 'label'],
};
const ID_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

function closest(word, list) {
  let best = null, bd = Infinity;
  for (const w of list) {
    const d = lev(word, w);
    if (d < bd) { bd = d; best = w; }
  }
  return bd <= Math.max(2, Math.floor(word.length / 3)) ? best : null;
}
function lev(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

/** Validate and normalize. Returns { ir, errors, warnings } — messages are written for an LLM to act on. */
export function validate(input) {
  const errors = [], warnings = [];
  const E = (path, msg) => errors.push({ path, msg });
  const W = (path, msg) => warnings.push({ path, msg });
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    E('$', '顶层必须是 JSON 对象 / top level must be an object');
    return { ir: null, errors, warnings };
  }
  const unknown = (obj, allowed, path) => {
    for (const k of Object.keys(obj)) if (!allowed.includes(k)) {
      const s = closest(k, allowed);
      W(`${path}.${k}`, `未知字段 "${k}" 将被忽略${s ? `；是不是想写 "${s}"？` : ''} (unknown key)`);
    }
  };
  const enumCheck = (val, list, path, fallback) => {
    if (val === undefined) return fallback;
    if (typeof val !== 'string') {
      E(path, `请填写字符串，可选: ${list.join(' | ')}`);
      return fallback;
    }
    if (list.includes(val)) return val;
    const s = closest(String(val), list);
    E(path, `取值 "${val}" 不合法，可选: ${list.join(' | ')}${s ? `（是不是 "${s}"？）` : ''}`);
    return fallback;
  };
  unknown(input, KEYS.root, '$');

  const ir = { brief: '', skeleton: 'other', figure: {}, groups: [], nodes: [], edges: [] };
  if (typeof input.brief === 'string' && input.brief.trim()) ir.brief = input.brief.trim();
  else W('$.brief', '缺少 brief：先用一句话写清"读者看完这张图要记住什么"，再写节点。规划阶段对质量影响最大。');
  ir.skeleton = enumCheck(input.skeleton, SKELETONS, '$.skeleton', 'other');
  if (input.skeleton === undefined) W('$.skeleton', `建议声明 skeleton（${SKELETONS.join(' | ')}），先定骨架再填内容。`);

  const fig = input.figure || {};
  unknown(fig, KEYS.figure, '$.figure');
  ir.figure.width = typeof fig.width === 'number' ? fig.width : enumCheck(fig.width, WIDTHS, '$.figure.width', 'double');
  ir.figure.direction = enumCheck(fig.direction, DIRECTIONS, '$.figure.direction', 'right');
  ir.figure.title = typeof fig.title === 'string' ? fig.title : null;
  ir.figure.lang = fig.lang || 'en';
  ir.figure.numbered = fig.numbered === undefined ? null : !!fig.numbered;
  ir.figure.palette = enumCheck(fig.palette, ['pastel', 'paper', 'duo', 'nature'], '$.figure.palette', process.env.FIGWISH_PALETTE || 'pastel');
  ir.caption = typeof input.caption === 'string' ? input.caption.trim() : '';

  const groupIds = new Set();
  (Array.isArray(input.groups) ? input.groups : []).forEach((g, i) => {
    const p = `$.groups[${i}]`;
    if (!g || typeof g !== 'object') return E(p, '分组必须是对象');
    unknown(g, KEYS.group, p);
    if (!ID_RE.test(g.id || '')) return E(`${p}.id`, `分组 id "${g.id}" 不合法：用字母开头的英文/数字/下划线/连字符`);
    if (groupIds.has(g.id)) return E(`${p}.id`, `分组 id "${g.id}" 重复`);
    groupIds.add(g.id);
    ir.groups.push({
      id: g.id, label: typeof g.label === 'string' ? g.label : '',
      tone: enumCheck(g.tone, TONE_NAMES, `${p}.tone`, null),
      parent: g.parent ?? null,
      direction: enumCheck(g.direction, DIRECTIONS, `${p}.direction`, null),
      style: enumCheck(g.style, ['panel', 'dashed', 'plain'], `${p}.style`, 'panel'),
    });
  });
  for (const g of ir.groups) if (g.parent !== null && !groupIds.has(g.parent)) {
    E(`$.groups[${g.id}].parent`, `父分组 "${g.parent}" 不存在${closest(g.parent, [...groupIds]) ? `（是不是 "${closest(g.parent, [...groupIds])}"？）` : ''}`);
    g.parent = null;
  }
  // cycle check for group nesting
  for (const g of ir.groups) {
    const seen = new Set([g.id]);
    let cur = g.parent;
    while (cur) {
      if (seen.has(cur)) { E(`$.groups[${g.id}]`, '分组嵌套出现循环'); g.parent = null; break; }
      seen.add(cur);
      cur = ir.groups.find((x) => x.id === cur)?.parent ?? null;
    }
  }

  const nodeIds = new Set();
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) E('$.nodes', '至少需要一个节点 nodes[]');
  (Array.isArray(input.nodes) ? input.nodes : []).forEach((n, i) => {
    const p = `$.nodes[${i}]`;
    if (!n || typeof n !== 'object') return E(p, '节点必须是对象');
    unknown(n, KEYS.node, p);
    if (!ID_RE.test(n.id || '')) return E(`${p}.id`, `节点 id "${n.id}" 不合法：用字母开头的英文/数字/下划线/连字符`);
    if (nodeIds.has(n.id) || groupIds.has(n.id)) return E(`${p}.id`, `id "${n.id}" 与已有节点或分组重复`);
    nodeIds.add(n.id);
    const kind = enumCheck(n.kind, NODE_KINDS, `${p}.kind`, 'module');
    const node = {
      id: n.id, kind,
      label: typeof n.label === 'string' ? n.label : (kind === 'op' ? '' : n.id),
      sub: typeof n.sub === 'string' ? n.sub : '',
      group: n.group ?? null,
      state: enumCheck(n.state, STATES, `${p}.state`, null),
      tone: enumCheck(n.tone, TONE_NAMES, `${p}.tone`, null),
      op: typeof n.op === 'string' ? n.op : '+',
      tokens: Number.isInteger(n.tokens) ? Math.max(1, Math.min(8, n.tokens)) : 4,
      emphasis: !!n.emphasis,
      glyph: enumCheck(n.glyph, GLYPHS, `${p}.glyph`, null),
      details: [],
      icon: null, image: [], draw: null,
      shape: enumCheck(n.shape, SHAPES, `${p}.shape`, 'box'),
      count: Number.isInteger(n.count) ? Math.max(1, Math.min(8, n.count)) : null,
    };
    if (n.icon !== undefined) {
      const ref = resolveIcon(n.icon);
      if (!ref) { const s = suggestIcons(n.icon); E(`${p}.icon`, `没有名为 "${n.icon}" 的图标${s.length ? `；相近的有：${s.join(', ')}` : ''}。运行 figwish icons 查看全部`); }
      else node.icon = ref;
    }
    if (n.draw !== undefined) node.draw = enumCheck(n.draw, Object.keys(DRAWINGS), `${p}.draw`, null);
    if (n.image !== undefined) {
      const list = Array.isArray(n.image) ? n.image : [n.image];
      if (!list.length || list.length > 4 || list.some((x) => typeof x !== 'string' || !x.trim())) E(`${p}.image`, 'image 填图片路径（相对 intent.json），或 1–4 个路径的数组');
      else node.image = list.map((x) => x.trim());
    }
    if (node.image.length && node.draw) W(p, '同时写了 image 和 draw，只会画 image');
    // asset slot: a named picture the user (or an image model) supplies later as assets/<slot>.png
    node.slot = null; node.prompt = ''; node.marks = []; node.size = 'M'; node.arrange = 'deck';
    if (n.slot !== undefined) {
      if (typeof n.slot !== 'string' || !SLOT_RE.test(n.slot)) E(`${p}.slot`, `slot "${n.slot}" 不合法：用小写字母、数字和连字符，例如 "robot-arm"`);
      else node.slot = n.slot;
      if (node.image.length) W(p, '同时写了 slot 和 image：slot 优先（文件放在 assets/<slot>.png）');
    }
    if (n.prompt !== undefined) {
      if (typeof n.prompt !== 'string' || !n.prompt.trim()) E(`${p}.prompt`, 'prompt 写成一句英文画面描述，用于生成占位素材');
      else node.prompt = n.prompt.trim();
      if (!n.slot) W(`${p}.prompt`, 'prompt 只在有 slot 时使用');
    }
    node.size = enumCheck(n.size, SIZES, `${p}.size`, 'M');
    node.arrange = enumCheck(n.arrange, ARRANGES, `${p}.arrange`, 'deck');
    if (n.marks !== undefined) {
      if (!Array.isArray(n.marks) || n.marks.length > 8) E(`${p}.marks`, 'marks 是 1–8 个标注的数组');
      else n.marks.forEach((m, j) => {
        const q = `${p}.marks[${j}]`;
        if (!m || typeof m !== 'object') return E(q, '标注写成对象 {type, at, label?}');
        unknown(m, ['type', 'at', 'label', 'tone', 'style', 'n'], q);
        const type = enumCheck(m.type, MARK_TYPES, `${q}.type`, null);
        if (!type) return;
        let at = m.at;
        if (typeof at === 'string') { if (!AT_NAMES[at]) return E(`${q}.at`, `at 可写位置名 ${Object.keys(AT_NAMES).join(' | ')}，或 0–1 之间的 [x, y, w, h]（箭头为 [x1, y1, x2, y2]）`); at = AT_NAMES[at]; }
        else if (at === undefined && type === 'grid') at = [0, 0, 1, 1];
        else if (!Array.isArray(at) || at.length !== 4 || at.some((v) => typeof v !== 'number' || v < -0.05 || v > 1.05)) return E(`${q}.at`, 'at 写成 0–1 之间的 [x, y, w, h]（相对图片；箭头为 [x1, y1, x2, y2]），或位置名如 "right"');
        if (m.label !== undefined && (typeof m.label !== 'string' || wordCount(m.label) > 3)) W(`${q}.label`, '标注文字最多 3 个词');
        node.marks.push({ type, at, label: typeof m.label === 'string' ? m.label : '', tone: enumCheck(m.tone, TONE_NAMES, `${q}.tone`, null), style: m.style === 'dashed' ? 'dashed' : 'solid', n: Number.isInteger(m.n) ? Math.max(2, Math.min(8, m.n)) : 4 });
      });
      if (node.marks.length && !(node.image.length || node.draw || node.slot)) W(`${p}.marks`, 'marks 画在图片上：需要同时有 image、draw 或 slot');
    }
    if ((n.glyph !== undefined || n.details !== undefined) && !CARD_KINDS.includes(kind)) {
      E(p, 'glyph 和 details 只支持 module、input、output、data；请选择对应 kind 或移除这两个字段');
    }
    if (n.details !== undefined) {
      if (!Array.isArray(n.details) || n.details.length < 1 || n.details.length > 5) {
        E(`${p}.details`, 'details 需要 1–5 条 {label, value}；删掉次要信息或改为单独面板');
      } else n.details.forEach((d, j) => {
        const q = `${p}.details[${j}]`;
        if (!d || typeof d !== 'object' || Array.isArray(d)) return E(q, '用 {label, value} 表示一行信息');
        unknown(d, ['label', 'value'], q);
        for (const k of ['label', 'value']) {
          if (typeof d[k] !== 'string' || !d[k].trim() || /[\r\n]/.test(d[k])) return E(`${q}.${k}`, '填写简短的单行文字；移除换行');
        }
        node.details.push({ label: d.label.trim(), value: d.value.trim() });
      });
    }
    if (node.group !== null && !groupIds.has(node.group)) {
      const s = closest(String(node.group), [...groupIds]);
      E(`${p}.group`, `节点 "${n.id}" 所属分组 "${node.group}" 不存在${s ? `（是不是 "${s}"？）` : ''}`);
      node.group = null;
    }
    const lw = wordCount(node.label), sw = wordCount(node.sub);
    if (lw > 4) W(`${p}.label`, `标签 "${node.label.replace(/\n/g, ' ')}" 有 ${lw} 个词：论文图里的模块名一般 1–3 个词（名词短语），解释性文字移到 caption`);
    if (sw > 4) W(`${p}.sub`, `sub "${node.sub.replace(/\n/g, ' ')}" 有 ${sw} 个词：sub 只放型号或符号（如 ViT-B/16、×N），说明移到 caption`);
    if (node.details.length) W(`${p}.details`, 'details 会把节点变成文字表格：删掉，或拆成几个带 icon/draw 的小节点，解释移到 caption');
    if (kind === 'op' && node.op.length > 2) W(`${p}.op`, '运算节点符号应为 1–2 个字符，如 + × ⊙ C σ');
    ir.nodes.push(node);
  });

  const seenEdges = new Set();
  (Array.isArray(input.edges) ? input.edges : []).forEach((e, i) => {
    const p = `$.edges[${i}]`;
    if (!e || typeof e !== 'object') return E(p, '边必须是对象');
    unknown(e, KEYS.edge, p);
    for (const end of ['from', 'to']) if (!nodeIds.has(e[end])) {
      const s = closest(String(e[end]), [...nodeIds]);
      return E(`${p}.${end}`, `${end} 指向的节点 "${e[end]}" 不存在${groupIds.has(e[end]) ? '（边只能连节点，不能连分组；请连到分组里的具体节点）' : ''}${s ? `（是不是 "${s}"？）` : ''}`);
    }
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) return;
    if (e.from === e.to) return E(p, `自环边 ${e.from} → ${e.to} 暂不支持`);
    const key = `${e.from}->${e.to}:${e.kind || 'flow'}`;
    if (seenEdges.has(key)) W(p, `重复的边 ${e.from} → ${e.to}`);
    seenEdges.add(key);
    ir.edges.push({ id: `e${i}`, from: e.from, to: e.to, kind: enumCheck(e.kind, EDGE_KINDS, `${p}.kind`, 'flow'), label: typeof e.label === 'string' ? e.label : '' });
  });

  // isolated nodes
  const touched = new Set(ir.edges.flatMap((e) => [e.from, e.to]));
  for (const n of ir.nodes) if (!touched.has(n.id) && n.kind !== 'note' && ir.nodes.length > 1) W(`$.nodes[${n.id}]`, `节点 "${n.id}" 没有任何连线，确认这是有意的`);
  if (ir.nodes.length > 40) W('$.nodes', `节点数 ${ir.nodes.length} 偏多：一张主图建议 ≤ 30 个节点，考虑拆成多个面板或合并细节`);

  return { ir: errors.length ? null : ir, errors, warnings };
}
