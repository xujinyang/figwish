// QA gate. Geometry is read back from the *rendered* SVG in the browser (ground truth),
// then checked by pure functions. Every finding carries a fix phrased in IR terms,
// so the agent edits intent, never coordinates.
import { PAGE, BUDGET } from './theme.mjs';
import { wordCount } from './ir.mjs';
import { routeConflicts, routeSegments } from './routes.mjs';

/** Runs inside the page. Extracts boxes of every semantic element from the live SVG DOM. */
export function extractInPage() {
  const svg = document.querySelector('svg');
  const root = svg.getScreenCTM().inverse();
  const bb = (el) => {
    const b = el.getBBox(), m = root.multiply(el.getScreenCTM());
    const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  const out = { width: +svg.getAttribute('width'), height: +svg.getAttribute('height'), nodes: [], groups: [], edges: [], texts: [] };
  for (const g of svg.querySelectorAll('[data-fw="node"]')) {
    const box = g.querySelector('[data-fw-box]');
    const pic = g.querySelector('[data-fw-pic]');
    out.nodes.push({ id: g.dataset.id, kind: g.dataset.kind, group: g.dataset.group || null, box: bb(box), pic: pic ? bb(pic) : null });
  }
  for (const g of svg.querySelectorAll('[data-fw="group"]')) out.groups.push({ id: g.dataset.id, box: bb(g.querySelector('[data-fw-box]')) });
  for (const g of svg.querySelectorAll('[data-fw="edge"]')) {
    const p = g.querySelector('path');
    const len = p.getTotalLength();
    const samples = [];
    for (let s = 0; s <= len; s += 1.5) { const q = p.getPointAtLength(s); samples.push([q.x, q.y]); }
    // The emitted path uses these centerline vertices to generate its rounded corners.
    const points = (g.dataset.fwRoute || '').split(' ').filter(Boolean).map((p) => p.split(',').map(Number));
    const termini = [p.getPointAtLength(0), p.getPointAtLength(len)].map((q) => [q.x, q.y]);
    out.edges.push({ id: g.dataset.id, from: g.dataset.from, to: g.dataset.to, kind: g.dataset.kind, length: len, samples, points, termini });
  }
  for (const t of svg.querySelectorAll('[data-fw-text]')) {
    if (!t.textContent.trim()) continue;
    out.texts.push({ owner: t.dataset.fwText, text: t.textContent, size: +t.getAttribute('font-size'), box: bb(t) });
  }
  return out;
}

/** Fallback when no browser: approximate the same structure from layout geometry. */
export function extractFromLayout(L) {
  const samplePoly = (P) => {
    const s = [];
    for (let i = 0; i < P.length - 1; i++) {
      const [ax, ay] = P[i], [bx, by] = P[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 1.5));
      for (let k = 0; k <= n; k++) s.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
    }
    return s;
  };
  return {
    width: L.width, height: L.height,
    nodes: L.nodes.map((n) => ({ id: n.id, kind: n.kind, group: n.group, box: { x: n.x, y: n.y, w: n.w, h: n.h }, pic: n.picBox || null })),
    groups: L.groups.map((g) => ({ id: g.id, box: { x: g.x, y: g.y, w: g.w, h: g.h } })),
    edges: L.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, kind: e.kind, length: e.points.reduce((sum, p, i, a) => i ? sum + Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) : sum, 0), samples: samplePoly(e.points), points: e.points, termini: [e.points[0], e.points.at(-1)] })),
    texts: [],
  };
}

const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const inside = (p, b, inset = 0) => p[0] > b.x + inset && p[0] < b.x + b.w - inset && p[1] > b.y + inset && p[1] < b.y + b.h - inset;
const contains = (outer, inner, tol = 0.6) => inner.x >= outer.x - tol && inner.y >= outer.y - tol && inner.x + inner.w <= outer.x + outer.w + tol && inner.y + inner.h <= outer.y + outer.h + tol;

function segCross(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

/** D: extracted geometry, ir: validated IR, opts: { width } */
export function runChecks(D, ir, { measured = true } = {}) {
  const errors = [], warnings = [], info = {};
  const E = (code, msg, fix, ids = []) => errors.push({ code, msg, fix, ids });
  const W = (code, msg, fix, ids = []) => warnings.push({ code, msg, fix, ids });
  const nodeBox = Object.fromEntries(D.nodes.map((n) => [n.id, n.box]));
  const picBox = Object.fromEntries(D.nodes.filter((n) => n.pic).map((n) => [n.id, n.pic]));
  const opIds = new Set(D.nodes.filter((n) => n.kind === 'op').map((n) => n.id));
  const groupBox = Object.fromEntries(D.groups.map((g) => [g.id, g.box]));
  const groupOf = Object.fromEntries(ir.groups.map((g) => [g.id, g]));
  const ancestors = (gid) => { const a = []; while (gid) { a.push(gid); gid = groupOf[gid]?.parent ?? null; } return a; };

  // 1. topology reconciliation: every intended edge is drawn
  for (const e of ir.edges) {
    const d = D.edges.find((x) => x.id === e.id);
    if (!d || d.length <= 0 || d.samples.length < 2) E('edge-missing', `边 ${e.from} → ${e.to} 没有被画出来`, '检查两端节点是否都存在；若跨多层分组，尝试减少嵌套', [e.from, e.to]);
  }
  for (const n of ir.nodes) if (!nodeBox[n.id]) E('node-missing', `节点 ${n.id} 没有被画出来`, '检查 id 与分组', [n.id]);

  // 2. node-node overlap
  for (let i = 0; i < D.nodes.length; i++) for (let j = i + 1; j < D.nodes.length; j++) {
    const a = D.nodes[i], b = D.nodes[j];
    if (inter(a.box, b.box) > 1) E('node-overlap', `节点 ${a.id} 与 ${b.id} 重叠`, '减少同一分组内节点数量或拆分分组', [a.id, b.id]);
  }

  // 3. membership: node inside its group, nested group inside its parent
  for (const n of ir.nodes) if (n.group && nodeBox[n.id] && groupBox[n.group] && !contains(groupBox[n.group], nodeBox[n.id]))
    E('outside-group', `节点 ${n.id} 超出了所属分组 ${n.group} 的边界`, '检查 group 字段是否写对', [n.id, n.group]);
  for (const g of ir.groups) if (g.parent && groupBox[g.id] && groupBox[g.parent] && !contains(groupBox[g.parent], groupBox[g.id]))
    E('outside-group', `分组 ${g.id} 超出了父分组 ${g.parent}`, '检查 parent 字段', [g.id, g.parent]);

  // 4. edge passes through a box that is not one of its ends
  for (const e of D.edges) {
    const ids = [e.from, e.to];
    for (const [i, id] of ids.entries()) {
      const b = nodeBox[id], p = e.termini?.[i];
      if (!b || !p) continue;
      const centerDistance = ([x, y]) => Math.hypot(x - b.x - b.w / 2, y - b.y - b.h / 2);
      const op = opIds.has(id), r = b.w / 2;
      // Circle ports use their visible contour; other shaped boxes are approximated.
      const pb = picBox[id];
      const onBorder = (bx) => inside(p, bx, -1.6) && !inside(p, bx, 1.6);
      const attached = op ? Math.abs(centerDistance(p) - r) <= 0.8 : onBorder(b) || (pb && onBorder(pb));
      if (!attached) E('edge-unattached', `连线 ${e.from} → ${e.to} 没有接到节点 ${id} 的边界`,
        '核对 from / to；尝试把相关节点放进同一分组或调整分组 direction', ids);
      else if (e.samples.some((q) => op ? centerDistance(q) < r - 1.5 : inside(q, pb || b, 1.5))) E('edge-through-terminal', `连线 ${e.from} → ${e.to} 折回穿过了自身端点 ${id}`,
        '调整端点的分组归属或 direction，把回路与正向主线分开', ids);
    }
    const ends = new Set(ids);
    const s = e.samples.slice(2, -2);
    for (const n of D.nodes) {
      if (ends.has(n.id)) continue;
      if (s.some((p) => inside(p, n.box, 1.5))) E('edge-through-node', `连线 ${e.from} → ${e.to} 穿过了节点 ${n.id}`, `把 ${n.id} 放进不同分组、调整 edges 的书写顺序，或改 figure.direction`, [e.from, e.to, n.id]);
    }
    for (const t of D.texts) if (t.owner.startsWith('group:')) {
      const gid = t.owner.slice(6);
      if (s.some((p) => inside(p, t.box, 0.5))) W('edge-through-label', `连线 ${e.from} → ${e.to} 压住了分组标题 "${t.text}"`, `缩短分组 ${gid} 的 label`, [gid]);
    }
  }

  // 5. text checks (only with real measurement)
  if (measured) {
    for (const t of D.texts) {
      const [kind, id] = [t.owner.split(':')[0], t.owner.slice(t.owner.indexOf(':') + 1)];
      if (kind === 'node' && nodeBox[id]) {
        const n = D.nodes.find((x) => x.id === id);
        const inset = ['tensor', 'note', 'op'].includes(n.kind) ? -0.5 : 1;
        const b = nodeBox[id], ib = { x: b.x + inset, y: b.y + inset, w: b.w - 2 * inset, h: b.h - 2 * inset };
        if (!contains(ib, t.box, 0.8)) E('text-overflow', `节点 ${id} 的文字 "${t.text}" 溢出边框`, `缩短 ${id} 的 label，或用 \\n 换行`, [id]);
      }
      if (kind === 'group' && groupBox[id] && !contains(groupBox[id], t.box, 0.8)) E('text-overflow', `分组 ${id} 的标题 "${t.text}" 超出分组`, `缩短分组 ${id} 的 label`, [id]);
      if (kind === 'group') for (const n of D.nodes) if (inter(t.box, n.box) > 0.5) E('label-collision', `分组标题 "${t.text}" 压住了节点 ${n.id}`, `缩短分组 ${id} 的 label`, [id, n.id]);
    }
    const detailOwners = new Set(ir.nodes.filter((n) => n.details?.length).map((n) => 'node:' + n.id));
    for (let i = 0; i < D.texts.length; i++) for (let j = i + 1; j < D.texts.length; j++) {
      const a = D.texts[i], b = D.texts[j];
      if (a.owner === b.owner && !detailOwners.has(a.owner)) continue;
      if (inter(a.box, b.box) > 1) E('text-collision', `文字 "${a.text}" 与 "${b.text}" 重叠`, '缩短其中一个标签，或删掉不必要的边标签', []);
    }
    for (const t of D.texts) if (t.owner.startsWith('edge:')) for (const n of D.nodes) if (inter(t.box, n.box) > 1)
      W('edge-label-on-node', `边标签 "${t.text}" 压住了节点 ${n.id}`, '缩短或删除该边标签', [n.id]);
    for (const t of D.texts) if (t.owner.startsWith('edge:')) for (const g of D.groups) if (inter(t.box, g.box) > 1 && !contains(g.box, t.box, 0))
      W('edge-label-on-border', `边标签 "${t.text}" 压在分组 ${g.id} 的边框上`, '缩短该边标签，或把它挪到节点的 sub 里', [g.id]);
  }

  // 6. bounds
  const all = [...D.nodes.map((n) => n.box), ...D.groups.map((g) => g.box), ...D.texts.map((t) => t.box)];
  for (const b of all) if (b.x < -0.5 || b.y < -0.5 || b.x + b.w > D.width + 0.5 || b.y + b.h > D.height + 0.5) { E('out-of-bounds', '有元素超出画布', '这是 figwish 的缺陷，请提交 issue', []); break; }

  // 7. effective font size at the target column width
  const target = typeof ir.figure.width === 'number' ? ir.figure.width : PAGE[ir.figure.width];
  const scale = Math.min(1, target / D.width);
  const minPx = Math.min(...(D.texts.length ? D.texts.map((t) => t.size) : [9]));
  const effPt = +(minPx * scale * 0.75).toFixed(2);
  info.scaleToColumn = +scale.toFixed(3);
  info.effectiveMinFontPt = effPt;
  const tooWide = `图的自然宽度 ${D.width}px，缩放到 ${ir.figure.width} 栏后最小字号只有 ${effPt}pt`;
  const wideFix = ir.figure.direction === 'right' ? '改 figure.direction 为 "down"、用分组 direction 让局部纵向排列、合并次要节点，或拆成多面板' : '合并次要节点、缩短标签，或拆成多面板';
  if (effPt < PAGE.hardMinFontPt) E('font-too-small', tooWide, wideFix);
  else if (effPt < PAGE.minFontPt) W('font-small', tooWide, wideFix);

  // 8. readability metrics
  const segs = D.edges.map((e) => { const s = []; for (let i = 0; i + 4 < e.samples.length; i += 4) s.push([e.samples[i], e.samples[i + 4]]); return { e, s }; });
  let crossings = 0;
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const A = segs[i], B = segs[j];
    // edges sharing an endpoint legitimately meet there; only count crossings away from the shared node
    const shared = [A.e.from, A.e.to].filter((x) => x === B.e.from || x === B.e.to);
    const nearShared = (p) => shared.some((id) => { const b = nodeBox[id]; return b && p[0] > b.x - 12 && p[0] < b.x + b.w + 12 && p[1] > b.y - 12 && p[1] < b.y + b.h + 12; });
    let hit = false;
    for (const [a, b] of A.s) { if (nearShared(a) || nearShared(b)) continue; for (const [c, d] of B.s) if (!nearShared(c) && !nearShared(d) && segCross(a, b, c, d)) { hit = true; break; } if (hit) break; }
    if (hit) crossings++;
  }
  info.edgeCrossings = crossings;
  const routes = D.edges.filter((e) => e.points?.length >= 2).map((e) => ({ e, s: routeSegments(e.points) }));
  let routeCrossings = 0, overlaps = 0, bends = 0;
  const overlapIds = new Set();
  for (let i = 0; i < routes.length; i++) {
    const A = routes[i];
    bends += Math.max(0, A.s.length - 1);
    for (let j = i + 1; j < routes.length; j++) {
      const B = routes[j];
      const k = routeConflicts(A.e, B.e, A.s, B.s);
      routeCrossings += k.crossing;
      overlaps += k.overlap;
      if (k.overlap) for (const id of [A.e.from, A.e.to, B.e.from, B.e.to]) overlapIds.add(id);
    }
  }
  info.routeCrossingPairs = routeCrossings;
  info.routeOverlapPairs = overlaps;
  info.routeBends = bends;
  info.totalEdgeLength = +D.edges.reduce((sum, e) => sum + e.length, 0).toFixed(1);
  if (overlaps >= 2) W('overlapping-routes', `${overlaps} 对连线共用无关联的线段，箭头可能难以追踪`,
    '把紧耦合的节点放在同一分组，或调整相关分组的 direction；检查是否误写了重复的边', [...overlapIds]);
  if (crossings > Math.max(2, ir.edges.length / 4)) W('many-crossings', `连线交叉 ${crossings} 处`, '调整 nodes 与 edges 的书写顺序（按数据流顺序书写），或把相关节点放进同一分组', []);
  info.size = { width: D.width, height: D.height, aspect: +(D.width / D.height).toFixed(2) };
  info.counts = { nodes: ir.nodes.length, groups: ir.groups.length, edges: ir.edges.length };
  if (D.height * scale > (ir.figure.width === 'single' ? 4 : 5.5) * 96) W('too-tall', `缩放到栏宽后高度约 ${(D.height * scale / 96).toFixed(1)} 英寸，偏高`, '若是方法主图，考虑 direction="right" 或拆成多面板', []);

  // 9. visual budget: papers show things, not paragraphs
  const words = measured && D.texts.length ? D.texts.reduce((a, t) => a + wordCount(t.text), 0)
    : ir.nodes.reduce((a, n) => a + wordCount(n.label) + wordCount(n.sub) + n.details.reduce((s, d) => s + wordCount(d.label) + wordCount(d.value), 0), 0)
      + ir.groups.reduce((a, g) => a + wordCount(g.label), 0) + ir.edges.reduce((a, e) => a + wordCount(e.label), 0);
  const hasVis = (n) => n.icon || n.image.length || n.draw || n.kind === 'tensor' || n.glyph;
  const visuals = ir.nodes.filter(hasVis).length;
  info.words = words;
  info.visuals = visuals;
  const wordy = [...ir.nodes].map((n) => [n.id, wordCount(n.label) + wordCount(n.sub) + n.details.length * 3]).sort((a, b) => b[1] - a[1]).slice(0, 4).map((x) => x[0]);
  const textFix = '图上只留名词短语：label 1–3 个词，sub 只放型号/符号，删掉 details 和不必要的边标签；解释写进顶层 caption 字段（进图注，不画在图上）';
  if (words > BUDGET.wordsError) E('text-heavy', `图上有 ${words} 个词，读者会觉得是一页文字（论文方法图通常 20–45 个词）`, textFix, wordy);
  else if (words > BUDGET.wordsWarn) W('text-heavy', `图上有 ${words} 个词，偏多（论文方法图通常 20–45 个词）`, textFix, wordy);
  const dataLike = ir.nodes.filter((n) => ['input', 'output', 'data', 'tensor'].includes(n.kind));
  const visFix = '给输入/输出/中间数据画出"它长什么样"：照片用 figwish asset find 下载后写 image，特征/token/深度/掩码/点云/文档/代码等用 draw，人和智能体等用 icon（figwish icons 查看）';
  if (!visuals && ir.nodes.length >= 3) E('no-visual', '图里没有任何示意元素（照片、示意图、图标），整张图只有文字方框', visFix, dataLike.map((n) => n.id));
  else if (dataLike.length >= 2 && dataLike.filter(hasVis).length < Math.ceil(dataLike.length / 2)) W('few-visuals', `${dataLike.length} 个数据节点里只有 ${dataLike.filter(hasVis).length} 个有示意元素`, visFix, dataLike.filter((n) => !hasVis(n)).map((n) => n.id));
  if (ir.nodes.length > BUDGET.nodesWarn) W('too-many-nodes', `${ir.nodes.length} 个节点，主线不够简明`, '合并次要步骤，一张方法图建议 6–14 个节点，3–4 个阶段；细节放到 caption 或附录图', []);
  if (ir.edges.length > BUDGET.edgesWarn) W('too-many-edges', `${ir.edges.length} 条连线`, '只画主数据流和最关键的一条反馈，辅助关系用分组表达', []);
  if (typeof ir.figure.width !== 'number' && ir.figure.width !== 'single' && D.width / D.height < 1.5) W('not-wide', `宽高比 ${(D.width / D.height).toFixed(2)}：通栏方法图一般是从左到右的横条（宽高比 2–5）`, '用 figure.direction="right"，把阶段作为从左到右的顶层分组，组内也尽量 direction="right" 或只放 2–3 行', []);

  // dedupe identical messages
  const uniq = (arr) => arr.filter((x, i) => arr.findIndex((y) => y.msg === x.msg) === i);
  return { pass: errors.length === 0, errors: uniq(errors), warnings: uniq(warnings), info, measured };
}
