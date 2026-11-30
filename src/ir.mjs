// Intent IR v0: what the figure MEANS. No coordinates, no sizes, no colors in hex.
// The agent writes this; figwish does layout, measurement, rendering and checks.

export const NODE_KINDS = ['module', 'input', 'output', 'tensor', 'op', 'loss', 'data', 'note'];
export const GLYPHS = ['views', 'grid', 'dialogue', 'geometry'];
const CARD_KINDS = ['module', 'input', 'output', 'data'];
export const STATES = ['frozen', 'trainable', 'shared'];
export const EDGE_KINDS = ['flow', 'skip', 'aux', 'shared', 'grad', 'cond'];
export const SKELETONS = ['pipeline', 'two-branch', 'encoder-decoder', 'teacher-student', 'fusion', 'train-infer', 'loop', 'other'];
export const TONE_NAMES = ['blue', 'orange', 'green', 'purple', 'teal', 'red', 'gray'];
export const WIDTHS = ['single', 'double', 'slide'];
export const DIRECTIONS = ['right', 'down'];

const KEYS = {
  root: ['$schema', 'brief', 'skeleton', 'figure', 'groups', 'nodes', 'edges', 'notes'],
  figure: ['width', 'direction', 'title', 'lang'],
  group: ['id', 'label', 'tone', 'parent', 'direction', 'style'],
  node: ['id', 'label', 'sub', 'kind', 'group', 'state', 'tone', 'op', 'tokens', 'emphasis', 'glyph', 'details'],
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
    };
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
    if (node.label.length > 40 && !node.label.includes('\n')) W(`${p}.label`, `标签过长（${node.label.length} 字符）：缩短，或用 \\n 分成两行，或把细节放进 sub`);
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
