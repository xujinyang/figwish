// Layout v0.2 — two-level layout.
//   1. Inner: every top-level group is laid out on its own with ELK (nested groups, per-group direction).
//      Cross-group edges get entry/exit dummy nodes so ELK routes them around siblings to the border.
//   2. Macro: top-level units (groups or loose nodes) are layered by data flow; units in the same layer
//      are stacked and centred; inter-unit edges run in dedicated channels between layers;
//      feedback edges (grad, cycles) run in lanes outside the figure.
// The agent never supplies coordinates.
import ELK from 'elkjs/lib/elk.bundled.js';
import { FONT, SPACE, TONE_ORDER, ROUTE, CARD, VIS, PAGE } from './theme.mjs';
import { pictureSize, frameless } from './picture.mjs';
import { spineLayout } from './spine.mjs';
const useSpine = process.env.FIGWISH_LAYOUT !== 'elk';
import { measureAll } from './measure.mjs';
import { refineRoutes, attachCirclePorts, segmentHitsBox, simplify, routeSegments } from './routes.mjs';

const lines = (s) => (s ? String(s).split('\n') : []);
const { lane: LANE, layerGap: GAP_BASE, stackGap: STACK_GAP, outside: OUT_LANE } = ROUTE;

function nodeTextItems(n) {
  const items = [];
  for (const l of lines(n.label)) items.push({ text: l, size: n.kind === 'note' ? FONT.sub : FONT.label, weight: n.kind === 'module' || n.kind === 'loss' ? 600 : 500 });
  for (const l of lines(n.sub)) items.push({ text: l, size: FONT.sub, weight: 400 });
  for (const d of n.details) items.push({ text: d.label, size: FONT.sub, weight: 600 }, { text: d.value, size: FONT.sub, weight: 400 });
  return items;
}

function resolveTones(ir) {
  const byId = Object.fromEntries(ir.groups.map((g) => [g.id, g]));
  let k = 0;
  for (const g of ir.groups.filter((g) => !g.parent)) if (!g.tone) g.tone = TONE_ORDER[k++ % TONE_ORDER.length];
  const toneOf = (g) => g.tone || (g.parent ? toneOf(byId[g.parent]) : 'gray');
  for (const g of ir.groups) g.tone = toneOf(g);
  for (const n of ir.nodes) if (!n.tone) n.tone = n.group ? byId[n.group].tone : (ir.groups.length ? 'gray' : 'blue');
}

// Size of the picture part of a node (image / drawing / icon), or null.
export { pictureSize, frameless };

function measureNode(n, ws, horizontal = true) {
  const nl = lines(n.label).length, ns = lines(n.sub).length;
  const textW = Math.max(0, ...ws.slice(0, nl + ns));
  const lh = (s) => s * FONT.lineHeight;
  const textH = nl * lh(n.kind === 'note' ? FONT.sub : FONT.label) + ns * lh(FONT.sub) + (ns ? 2 : 0);
  const pic = pictureSize(n);
  if (pic && frameless(n)) {
    // In a left-to-right flow, mirror the caption height above the picture so arrows meet the picture's centre.
    const cap = textH ? VIS.captionGap + textH : 0, padTop = horizontal ? cap : 0;
    return { w: Math.ceil(Math.max(pic.w, textW) + 4), h: Math.ceil(padTop + pic.h + cap + 2), pic, textH, textW, padTop };
  }
  if (n.kind !== 'op' && n.shape === 'tall') {
    const iconH = (n.icon ? VIS.inlineIcon + 6 : 0) + (n.state ? 14 : 0);
    return { w: Math.ceil(Math.max(textH + 2 * SPACE.padY + 6, 28)), h: Math.ceil(Math.max(textW + 2 * SPACE.padX + iconH, VIS.tallMinH)), textH, textW, iconH };
  }
  if (pic && !n.glyph && !n.details.length) {
    return { w: Math.ceil(Math.max(pic.w, textW) + 2 * SPACE.padX), h: Math.ceil(pic.h + VIS.captionGap + textH + 2 * SPACE.padY), pic, textH, textW };
  }
  if (n.icon && !n.glyph && !n.details.length && n.kind !== 'op') {
    const w = textW + VIS.inlineIcon + 6 + 2 * SPACE.padX + (n.state ? 14 : 0) + (n.shape.startsWith('trapezoid') ? VIS.trap : 0);
    return { w: Math.ceil(Math.max(w, SPACE.minW)), h: Math.ceil(Math.max(textH, VIS.inlineIcon) + 2 * SPACE.padY + 2), textH, textW };
  }
  if (n.glyph || n.details.length) {
    const headingW = textW + (n.glyph ? CARD.icon + CARD.iconGap : 0) + (n.state ? 14 : 0);
    const keyW = Math.max(0, ...n.details.map((_, i) => ws[nl + ns + i * 2]));
    const valueW = Math.max(0, ...n.details.map((_, i) => ws[nl + ns + i * 2 + 1]));
    const detailW = n.details.length ? keyW + CARD.detailGap + valueW : 0;
    const detailH = n.details.length ? CARD.detailTop + n.details.length * lh(FONT.sub) : 0;
    const headH = Math.max(textH, n.glyph ? CARD.icon : 0);
    return { w: Math.ceil(Math.max(headingW, detailW, SPACE.minW) + 2 * SPACE.padX),
      h: Math.ceil(headH + detailH + 2 * SPACE.padY), keyW, headH };
  }
  let w, h;
  switch (n.kind) {
    case 'op': w = h = SPACE.opR * 2; break;
    case 'tensor': { const tw = n.tokens * SPACE.token + (n.tokens - 1) * SPACE.tokenGap; w = Math.max(tw, textW) + 8; h = SPACE.token + 5 + textH + 4; break; }
    case 'input': case 'output': case 'data': w = Math.max(textW + 2 * SPACE.padX, 40); h = Math.max(textH + 2 * SPACE.padY - 2, 24); break;
    case 'note': w = textW + 8; h = textH + 6; break;
    default: w = Math.max(textW + 2 * SPACE.padX + (n.state ? 14 : 0), SPACE.minW); h = Math.max(textH + 2 * SPACE.padY, SPACE.minH);
  }
  if (n.shape?.startsWith('trapezoid') && n.kind !== 'op') { w += VIS.trap; h += 6; }
  if (n.shape === 'pill') w += 8;
  return { w: Math.ceil(w), h: Math.ceil(h) };
}

const ELK_BASE = {
  'elk.algorithm': 'layered',
  'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.spacing.nodeNodeBetweenLayers': String(SPACE.layerGap),
  'elk.spacing.nodeNode': String(SPACE.nodeGap),
  'elk.spacing.edgeNode': String(SPACE.edgeGap),
  'elk.spacing.edgeEdge': '7',
  'elk.layered.spacing.edgeNodeBetweenLayers': String(SPACE.edgeGap),
  'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER',
  'elk.layered.thoroughness': '30',
  'elk.json.edgeCoords': 'ROOT',
  'elk.json.shapeCoords': 'ROOT',
  'elk.spacing.edgeLabel': '3',
};

export async function layout(ir, page) {
  resolveTones(ir);
  // Number the stages (top-level titled panels) in model order, as papers do: "1 Encode  2 Fuse  3 Decode".
  const stages = ir.groups.filter((g) => !g.parent && g.label && g.style === 'panel');
  if (ir.figure.numbered ?? (stages.length >= 2 && !['two-branch', 'teacher-student', 'fusion'].includes(ir.skeleton))) stages.forEach((g, i) => { if (!/^\d+[.)]?\s/.test(g.label)) { g.num = i + 1; g.label = `${i + 1}  ${g.label}`; } });
  const elk = new ELK();
  const lh = (s) => s * FONT.lineHeight;
  const R = ir.figure.direction !== 'down';           // macro axis: main = x when R
  const groupById = Object.fromEntries(ir.groups.map((g) => [g.id, g]));
  const nodeById = Object.fromEntries(ir.nodes.map((n) => [n.id, n]));

  // ---------- measure
  const items = [];
  const slot = (it) => (items.push(it), items.length - 1);
  const nodeSlots = new Map(ir.nodes.map((n) => [n.id, nodeTextItems(n).map(slot)]));
  const groupSlots = new Map(ir.groups.map((g) => [g.id, g.label ? slot({ text: g.label, size: FONT.group, weight: 600 }) : -1]));
  const edgeSlots = new Map(ir.edges.map((e) => [e.id, e.label ? slot({ text: e.label, size: FONT.edge, weight: 400 }) : -1]));
  const widths = await measureAll(page, items);
  const flowDir = (n) => { let g = n.group ? groupById[n.group] : null; while (g && !g.direction) g = g.parent ? groupById[g.parent] : null; return g?.direction || ir.figure.direction; };
  const size = new Map(ir.nodes.map((n) => [n.id, measureNode(n, nodeSlots.get(n.id).map((i) => widths[i]), flowDir(n) !== 'down')]));
  const groupLabelW = (gid) => (groupSlots.get(gid) >= 0 ? widths[groupSlots.get(gid)] : 0);
  const labelDims = (e) => { const s = edgeSlots.get(e.id); return s >= 0 ? { w: Math.ceil(widths[s]) + 4, h: Math.ceil(lh(FONT.edge)) + 2 } : null; };

  // ---------- units
  const topGroup = (gid) => { while (groupById[gid].parent) gid = groupById[gid].parent; return gid; };
  const unitOf = (nid) => (nodeById[nid].group ? 'g:' + topGroup(nodeById[nid].group) : 'n:' + nid);
  const unitIds = [];
  for (const n of ir.nodes) { const u = unitOf(n.id); if (!unitIds.includes(u)) unitIds.push(u); }
  const uIndex = Object.fromEntries(unitIds.map((u, i) => [u, i]));

  // ---------- macro layering (DFS in model order breaks cycles)
  const macro = new Map(unitIds.map((u) => [u, new Set()]));
  for (const e of ir.edges) {
    if (e.kind === 'grad') continue;
    const a = unitOf(e.from), b = unitOf(e.to);
    if (a !== b) macro.get(a).add(b);
  }
  const state = {}, back = new Set();
  const dfs = (u) => {
    state[u] = 1;
    for (const v of [...macro.get(u)].sort((x, y) => uIndex[x] - uIndex[y])) {
      if (state[v] === 1) back.add(`${u}|${v}`);
      else if (!state[v]) dfs(v);
    }
    state[u] = 2;
  };
  for (const u of unitIds) if (!state[u]) dfs(u);
  const layer = Object.fromEntries(unitIds.map((u) => [u, 0]));
  for (let it = 0; it < unitIds.length; it++) for (const u of unitIds) for (const v of macro.get(u))
    if (!back.has(`${u}|${v}`) && layer[v] < layer[u] + 1) layer[v] = layer[u] + 1;

  // classify edges
  const inner = new Map(unitIds.map((u) => [u, []]));
  const cross = [];          // forward inter-unit edges
  const feedback = [];       // routed in outside lanes
  for (const e of ir.edges) {
    const a = unitOf(e.from), b = unitOf(e.to);
    if (a === b) inner.get(a).push(e);
    else if (e.kind === 'grad' || back.has(`${a}|${b}`) || layer[b] <= layer[a]) feedback.push(e);
    else cross.push(e);
  }

  // ---------- inner layouts (coordinates local to the unit)
  const units = {}, spineAlt = {};
  for (const u of unitIds) {
    if (u.startsWith('n:')) {
      const id = u.slice(2), s = size.get(id);
      units[u] = { id: u, nodes: [{ id, x: 0, y: 0, ...s }], groups: [], edges: [], box: { x: 0, y: 0, w: s.w, h: s.h }, exits: {}, entries: {} };
      continue;
    }
    const gid = u.slice(2), g = groupById[gid];
    // Stages that flow left to right with no nested groups use the spine layout (see spine.mjs).
    const stageIds = ir.nodes.filter((n) => n.group === gid).map((n) => n.id);
    const nested = ir.groups.some((x) => x.parent === gid);
    if (useSpine && R && !nested && stageIds.length >= 2 && stageIds.length <= 14) {
      const sl = spineLayout({ ids: stageIds, E: inner.get(u), size, outEdges: cross.filter((e) => unitOf(e.from) === u), inEdges: cross.filter((e) => unitOf(e.to) === u),
        labelDims, titleW: groupLabelW(gid), hasTitle: !!g.label });
      const unitSpine = { id: u, nodes: sl.nodes, groups: [{ id: gid, ...sl.box }], edges: sl.edges, box: sl.box, exits: sl.exits, entries: sl.entries, axisY: 0 };
      if ((g.direction || ir.figure.direction) !== 'down') { units[u] = unitSpine; continue; }
      spineAlt[u] = unitSpine;   // the agent asked for a vertical stage: keep both, decide by page width below
    }
    const pad = SPACE.groupPad, padTop = g.label ? SPACE.groupTitle + 6 : pad;
    const dirOf = (gg) => ((gg.direction || ir.figure.direction) === 'down' ? 'DOWN' : 'RIGHT');
    const compound = new Map();
    const mk = (gg) => ({ id: gg.id, children: [], edges: [], layoutOptions: {
      'elk.direction': dirOf(gg),
      'elk.padding': `[top=${gg.label ? SPACE.groupTitle + 6 : pad},left=${pad},bottom=${pad},right=${pad}]`,
      'elk.nodeSize.constraints': 'MINIMUM_SIZE',
      'elk.nodeSize.minimum': `(${Math.ceil(groupLabelW(gg.id) + 2 * pad)},20)`,
    } });
    const root = { id: gid, children: [], edges: [], layoutOptions: { ...ELK_BASE, 'elk.direction': dirOf(g), 'elk.padding': `[top=${padTop},left=${pad},bottom=${pad},right=${pad}]` } };
    compound.set(gid, root);
    const desc = ir.groups.filter((x) => x.id !== gid && topGroup(x.id) === gid);
    // parents before children
    const ordered = [];
    const addG = (x) => { if (ordered.includes(x)) return; if (x.parent && x.parent !== gid) addG(groupById[x.parent]); ordered.push(x); };
    desc.forEach(addG);
    for (const x of ordered) { const c = mk(x); compound.set(x.id, c); compound.get(x.parent).children.push(c); }
    for (const n of ir.nodes) if (n.group && topGroup(n.group) === gid) compound.get(n.group).children.push({ id: n.id, width: size.get(n.id).w, height: size.get(n.id).h });
    for (const e of inner.get(u)) {
      const rev = e.kind === 'grad';
      const ed = { id: e.id, sources: [rev ? e.to : e.from], targets: [rev ? e.from : e.to] };
      const ld = labelDims(e);
      if (ld) ed.labels = [{ id: `${e.id}_l`, text: e.label, width: ld.w, height: ld.h, layoutOptions: { 'elk.edgeLabels.placement': 'CENTER' } }];
      root.edges.push(ed);
    }
    // Entry/exit dummies offer a baseline route along the macro axis (when aligned;
    // otherwise ELK's first/last layer would sit on the wrong side)
    const aligned = (g.direction || ir.figure.direction) === ir.figure.direction;
    for (const e of aligned ? cross : []) {
      if (unitOf(e.from) === u) {
        root.children.push({ id: `__x_${e.id}`, width: 1, height: 1, layoutOptions: { 'elk.layered.layering.layerConstraint': 'LAST' } });
        root.edges.push({ id: `__xe_${e.id}`, sources: [e.from], targets: [`__x_${e.id}`] });
      }
      if (unitOf(e.to) === u) {
        root.children.push({ id: `__n_${e.id}`, width: 1, height: 1, layoutOptions: { 'elk.layered.layering.layerConstraint': 'FIRST' } });
        root.edges.push({ id: `__ne_${e.id}`, sources: [`__n_${e.id}`], targets: [e.to] });
      }
    }
    const out = await elk.layout(root);
    const nodes = [], groups = [], dummies = {};
    const walk = (el) => {
      for (const c of el.children || []) {
        if (c.id.startsWith('__')) dummies[c.id] = c;
        else if (compound.has(c.id)) { groups.push({ id: c.id, x: c.x, y: c.y, w: c.width, h: c.height }); walk(c); }
        else nodes.push({ ...size.get(c.id), id: c.id, x: c.x, y: c.y, w: c.width, h: c.height });
      }
    };
    walk(out);
    const allE = [];
    const collect = (el) => { for (const e of el.edges || []) allE.push(e); for (const c of el.children || []) collect(c); };
    collect(out);
    const pts = (le) => { const p = []; for (const s of le?.sections || []) { p.push([s.startPoint.x, s.startPoint.y]); for (const b of s.bendPoints || []) p.push([b.x, b.y]); p.push([s.endPoint.x, s.endPoint.y]); } return p; };
    // Bound real content, including edges/labels ELK may place outside the nodes' envelope.
    // Dummies must not reserve visible space.
    const innerIds = new Set(inner.get(u).map((e) => e.id));
    const visibleEdges = allE.filter((e) => innerIds.has(e.id));
    const labels = visibleEdges.flatMap((e) => e.labels || [])
      .filter((l) => Number.isFinite(l.x) && Number.isFinite(l.y))
      .map((l) => ({ x: l.x, y: l.y, w: l.width, h: l.height }));
    const routeBounds = visibleEdges.flatMap((e) => pts(e).map(([x, y]) => ({ x, y, w: 0, h: 0 })));
    const real = [...nodes, ...groups, ...labels, ...routeBounds];
    const minX = Math.min(...real.map((r) => r.x)), minY = Math.min(...real.map((r) => r.y));
    const maxX = Math.max(...real.map((r) => r.x + r.w)), maxY = Math.max(...real.map((r) => r.y + r.h));
    const box = { x: minX - pad, y: minY - padTop, w: maxX - minX + 2 * pad, h: maxY - minY + pad + padTop };
    box.w = Math.max(box.w, groupLabelW(gid) + 2 * pad);
    groups.unshift({ id: gid, ...box });
    const edges = inner.get(u).map((e) => {
      const le = allE.find((x) => x.id === e.id), p = pts(le);
      if (e.kind === 'grad') p.reverse();
      const lab = le?.labels?.[0];
      return { ...e, points: p, labelBox: lab ? { x: lab.x, y: lab.y, w: lab.width, h: lab.height } : null };
    });
    // exit path: from source node to the group border (clip at box edge on the main axis)
    const exits = {}, entries = {};
    for (const e of cross) {
      if (unitOf(e.from) === u) {
        const p = pts(allE.find((x) => x.id === `__xe_${e.id}`));
        exits[e.id] = clipToBox(p, box, R, 'end');
      }
      if (unitOf(e.to) === u) {
        const p = pts(allE.find((x) => x.id === `__ne_${e.id}`));
        entries[e.id] = clipToBox(p, box, R, 'start');
      }
    }
    units[u] = { id: u, nodes, groups, edges, box, exits, entries };
  }

  // Fit to the page: prefer horizontal spines (wide strip, short arrows), but switch vertical-by-request
  // stages back to their vertical layout, biggest saving first, while the figure is too wide to keep text >= 6pt.
  {
    const budget = (typeof ir.figure.width === 'number' ? ir.figure.width : PAGE[ir.figure.width] || PAGE.double) / ((PAGE.minFontPt / 0.75) / FONT.sub);
    const elkAlt = {};
    for (const u of Object.keys(spineAlt)) { elkAlt[u] = units[u]; units[u] = spineAlt[u]; }
    const totalW = () => unitIds.reduce((a, u) => a + units[u].box.w, 0) + GAP_BASE * (unitIds.length - 1);
    while (totalW() > budget) {
      let best = null, gain = 0;
      for (const u of Object.keys(spineAlt)) if (units[u] === spineAlt[u] && spineAlt[u].box.w - elkAlt[u].box.w > gain) { gain = spineAlt[u].box.w - elkAlt[u].box.w; best = u; }
      if (!best) break;
      units[best] = elkAlt[best];
    }
  }

  // ---------- macro placement (main axis = x when R)
  const M = (b) => (R ? { m: b.x, c: b.y, ms: b.w, cs: b.h } : { m: b.y, c: b.x, ms: b.h, cs: b.w });
  const nLayers = Math.max(0, ...Object.values(layer)) + 1;
  const byLayer = Array.from({ length: nLayers }, () => []);
  for (const u of unitIds) byLayer[layer[u]].push(u);
  // lanes per gap: forward edges entering layer L use gap L-1|L; long edges also use the gap after their source
  const gapLanes = Array(nLayers).fill(0);
  for (const e of cross) {
    const a = layer[unitOf(e.from)], b = layer[unitOf(e.to)];
    gapLanes[b]++;
    if (b - a > 1) gapLanes[a + 1]++;
  }
  const gapSize = (L) => GAP_BASE + Math.max(0, gapLanes[L] - 1) * LANE;
  const layerMain = [], layerSize = [];
  let cur = 0;
  for (let L = 0; L < nLayers; L++) {
    if (L > 0) cur += gapSize(L);
    layerMain[L] = cur;
    layerSize[L] = Math.max(...byLayer[L].map((u) => M(units[u].box).ms));
    cur += layerSize[L];
  }
  const stackSize = byLayer.map((us) => us.reduce((a, u) => a + M(units[u].box).cs, 0) + STACK_GAP * (us.length - 1));
  const maxStack = Math.max(...stackSize);
  // order units within a layer by barycentre of their predecessors (model order first layer)
  const placedC = {};
  const offset = {};
  for (let L = 0; L < nLayers; L++) {
    const us = byLayer[L];
    if (L > 0) {
      const bary = (u) => {
        const preds = cross.filter((e) => unitOf(e.to) === u).map((e) => placedC[unitOf(e.from)]).filter((v) => v !== undefined);
        return preds.length ? preds.reduce((a, b) => a + b, 0) / preds.length : uIndex[u] * 1e-3;
      };
      us.sort((a, b) => bary(a) - bary(b) || uIndex[a] - uIndex[b]);
    }
    let c = (maxStack - stackSize[L]) / 2;
    for (const u of us) {
      const b = M(units[u].box);
      // In top-down rows align peer panels/headings at the top; keep horizontal layer centering.
      const m = layerMain[L] + (R ? (layerSize[L] - b.ms) / 2 : 0);
      offset[u] = R ? [m - units[u].box.x, c - units[u].box.y] : [c - units[u].box.x, m - units[u].box.y];
      placedC[u] = c + b.cs / 2;
      c += b.cs + STACK_GAP;
    }
  }
  // A banner of stages (one panel per layer, left to right): give all panels the same top and bottom,
  // so titles line up and the figure reads as one strip.
  if (R && byLayer.every((us) => us.length === 1) && unitIds.filter((u) => u.startsWith('g:')).length >= 2) {
    for (const u of unitIds) { const b = units[u].box; offset[u][1] = -(units[u].axisY ?? (b.y + b.h / 2)); }
    const panels = unitIds.filter((u) => u.startsWith('g:') && groupById[u.slice(2)].style !== 'plain');
    const top = Math.min(...panels.map((u) => units[u].box.y + offset[u][1]));
    const bot = Math.max(...panels.map((u) => units[u].box.y + units[u].box.h + offset[u][1]));
    for (const u of panels) {
      const b = units[u].box, dy = b.y + offset[u][1] - top;
      b.y -= dy; b.h = bot - top;
      Object.assign(units[u].groups[0], { y: b.y, h: b.h });
    }
  }

  // ---------- assemble absolute geometry
  const tr = (u, [x, y]) => [x + offset[u][0], y + offset[u][1]];
  const trB = (u, b) => ({ ...b, x: b.x + offset[u][0], y: b.y + offset[u][1] });
  const nodes = [], groups = [], edges = [];
  for (const u of unitIds) {
    for (const n of units[u].nodes) nodes.push({ ...nodeById[n.id], ...trB(u, n) });
    for (const g of units[u].groups) {
      const gg = groupById[g.id];
      let depth = 0, p = gg.parent; while (p) { depth++; p = groupById[p].parent; }
      groups.push({ ...gg, ...trB(u, g), labelW: groupLabelW(g.id), depth });
    }
    for (const e of units[u].edges) edges.push({ ...e, points: e.points.map((p) => tr(u, p)), labelBox: e.labelBox ? trB(u, e.labelBox) : null });
  }
  const absNode = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const unitBoxAbs = Object.fromEntries(unitIds.map((u) => [u, trB(u, units[u].box)]));
  const obstacles = { nodes, groups, titles: groups.filter((g) => g.label).map((g) => ({
    x: g.x + SPACE.groupPad, y: g.y + 3, w: g.labelW, h: SPACE.groupTitle + 2,
  })) };
  const toMC = ([x, y]) => (R ? [x, y] : [y, x]);
  const fromMC = ([m, c]) => (R ? [m, c] : [c, m]);
  const sideStart = (n) => (R ? [n.x, n.y + n.h / 2] : [n.x + n.w / 2, n.y]);
  const sideEnd = (n) => (R ? [n.x + n.w, n.y + n.h / 2] : [n.x + n.w / 2, n.y + n.h]);

  // forward cross edges through channels
  const laneUsed = Array(nLayers).fill(0);
  const laneMain = (L) => {
    const gs = gapSize(L), start = layerMain[L] - gs;
    const k = laneUsed[L]++, n = Math.max(1, gapLanes[L]);
    return start + gs / 2 + (k - (n - 1) / 2) * LANE;
  };
  // sort so lanes don't cross needlessly: by target cross position
  const crossSorted = [...cross].sort((a, b) => toMC(sideStart(absNode[a.to]))[1] - toMC(sideStart(absNode[b.to]))[1]);
  for (const e of crossSorted) {
    const ua = unitOf(e.from), ub = unitOf(e.to);
    const ubA = unitBoxAbs[ua], ubB = unitBoxAbs[ub];
    const direct = (pt, border) => (R ? [pt, [border, pt[1]]] : [pt, [pt[0], border]]);
    const exitPath = units[ua].exits[e.id]?.length ? units[ua].exits[e.id].map((p) => tr(ua, p))
      : direct(sideEnd(absNode[e.from]), R ? ubA.x + ubA.w : ubA.y + ubA.h);
    const entryPath = units[ub].entries[e.id]?.length ? units[ub].entries[e.id].map((p) => tr(ub, p))
      : direct(sideStart(absNode[e.to]), R ? ubB.x : ubB.y).reverse();
    const P = toMC(exitPath[exitPath.length - 1]), Q = toMC(entryPath[0]);
    const La = layer[ua], Lb = layer[ub];
    let mid;
    if (Lb - La === 1) {
      const ch = laneMain(Lb);
      mid = Math.abs(P[1] - Q[1]) < 0.5 ? [] : [[ch, P[1]], [ch, Q[1]]];
    } else {
      // pass outside the intermediate layers' stacks
      const between = unitIds.filter((u) => layer[u] > La && layer[u] < Lb).map((u) => M(unitBoxAbs[u]));
      const lo = Math.min(...between.map((b) => b.c)) - 10, hi = Math.max(...between.map((b) => b.c + b.cs)) + 10;
      const lane = Math.abs((P[1] + Q[1]) / 2 - lo) <= Math.abs((P[1] + Q[1]) / 2 - hi) ? lo : hi;
      const chA = laneMain(La + 1), chB = laneMain(Lb);
      mid = [[chA, P[1]], [chA, lane], [chB, lane], [chB, Q[1]]];
    }
    const points = simplify([...exitPath, ...mid.map(fromMC), ...entryPath]);
    edges.push({ ...e, points, labelBox: null });
  }

  // feedback edges in lanes outside the content. Leave/arrive vertically when the way is clear,
  // otherwise step out sideways past the unit box first.
  const content = [...nodes.map((n) => M(n)), ...groups.map((g) => M(g))];
  const cMin = Math.min(...content.map((b) => b.c)), cMax = Math.max(...content.map((b) => b.c + b.cs));
  const nodeMC = nodes.map(M);
  const blocked = (seg) => nodeMC.some((b) => segHitsBox(seg, b));
  let lanesLow = 0, lanesHigh = 0, stepK = 0;
  const plan = (e, low) => {
    const lane = low ? cMin - OUT_LANE - LANE * lanesLow : cMax + OUT_LANE + LANE * lanesHigh;
    const a = M(absNode[e.from]), b = M(absNode[e.to]);
    const ua = M(unitBoxAbs[unitOf(e.from)]), ub = M(unitBoxAbs[unitOf(e.to)]);
    const edgeC = (x) => (low ? x.c : x.c + x.cs);
    // departure
    let dep;
    const vA = [[a.m + a.ms / 2, edgeC(a)], [a.m + a.ms / 2, lane]];
    if (!blocked(vA)) dep = vA;
    else { const sx = ua.m + ua.ms + 8 + LANE * stepK; dep = [[a.m + a.ms, a.c + a.cs / 2], [sx, a.c + a.cs / 2], [sx, lane]]; }
    // arrival
    let arr;
    const vB = [[b.m + b.ms / 2, lane], [b.m + b.ms / 2, edgeC(b)]];
    if (!blocked(vB)) arr = vB;
    else { const sx = ub.m - 8 - LANE * stepK; arr = [[sx, lane], [sx, b.c + b.cs / 2], [b.m, b.c + b.cs / 2]]; }
    const pts = [...dep, ...arr];
    let hits = 0;
    for (let i = 0; i < pts.length - 1; i++) if (blocked([pts[i], pts[i + 1]])) hits++;
    return { pts, hits, sideways: (dep.length > 2) + (arr.length > 2) };
  };
  for (const e of feedback) {
    const lo = plan(e, true), hi = plan(e, false);
    const pick = lo.hits !== hi.hits ? (lo.hits < hi.hits ? 'lo' : 'hi') : lo.sideways <= hi.sideways ? 'lo' : 'hi';
    const best = pick === 'lo' ? lo : hi;
    if (pick === 'lo') lanesLow++; else lanesHigh++;
    if (best.sideways) stepK++;
    const points = simplify(best.pts.map(fromMC));
    edges.push({ ...e, points, labelBox: null });
  }

  const routed = new Set([...cross, ...feedback].map((e) => e.id));
  refineRoutes(edges, routed, unitOf, unitBoxAbs, absNode, obstacles, R);
  for (const e of edges) e.points = attachCirclePorts(e.points, absNode[e.from], absNode[e.to]);
  // Picture nodes: the box is as wide as the caption; run arrows on to the picture itself.
  for (const n of nodes) if (n.pic && frameless(n)) n.picBox = { x: n.x + (n.w - n.pic.w) / 2, y: n.y + 1 + (n.padTop || 0), w: n.pic.w, h: n.pic.h };
  const toPicture = (p, q, n) => {
    const b = n?.picBox;
    if (!b) return p;
    if (Math.abs(p[1] - q[1]) < 0.5 && p[1] >= b.y && p[1] <= b.y + b.h) {
      if (p[0] <= b.x && q[0] <= p[0]) return [b.x, p[1]];
      if (p[0] >= b.x + b.w && q[0] >= p[0]) return [b.x + b.w, p[1]];
    }
    if (Math.abs(p[0] - q[0]) < 0.5 && p[0] >= b.x && p[0] <= b.x + b.w && p[1] <= b.y && q[1] <= p[1]) return [p[0], b.y];
    return p;
  };
  // If ELK put the port beside the caption instead of the picture, slide the last horizontal run
  // to the picture's centre line (moving the bend before it), or add a small jog.
  const snapY = (P, end, n) => {
    const b = n?.picBox;
    if (!b || P.length < 2) return;
    const i = end ? P.length - 1 : 0, j = end ? P.length - 2 : 1, k = end ? P.length - 3 : 2;
    const p = P[i], q = P[j];
    if (Math.abs(p[1] - q[1]) > 0.5 || (p[1] >= b.y + 2 && p[1] <= b.y + b.h - 2)) return;
    if (!(p[0] <= b.x + 0.5 || p[0] >= b.x + b.w - 0.5)) return;
    const cy = b.y + b.h / 2;
    if (P.length >= 3 && Math.abs(P[k][0] - q[0]) < 0.5) { p[1] = cy; q[1] = cy; return; }
    const mx = (p[0] + q[0]) / 2;
    const jog = [[mx, p[1]], [mx, cy]];
    p[1] = cy;
    if (end) P.splice(P.length - 1, 0, ...jog); else P.splice(1, 0, ...jog.reverse());
  };
  for (const e of edges) {
    const P = e.points;
    if (P.length < 2) continue;
    snapY(P, false, absNode[e.from]);
    snapY(P, true, absNode[e.to]);
    P[0] = toPicture(P[0], P[1], absNode[e.from]);
    P[P.length - 1] = toPicture(P[P.length - 1], P[P.length - 2], absNode[e.to]);
  }
  const labelBoxes = edges.filter((e) => !routed.has(e.id) && e.labelBox).map((e) => e.labelBox);
  const allSegments = edges.flatMap((e) => routeSegments(e.points));
  for (const e of edges) if (routed.has(e.id)) {
    e.labelBox = placeLabel(e.points, labelDims(e), obstacles, allSegments, labelBoxes);
    if (e.labelBox) labelBoxes.push(e.labelBox);
  }

  // ---------- normalise to positive coordinates with margin
  const xs = [], ys = [];
  for (const n of nodes) { xs.push(n.x, n.x + n.w); ys.push(n.y, n.y + n.h); }
  for (const g of groups) { xs.push(g.x, g.x + g.w); ys.push(g.y, g.y + g.h); }
  for (const e of edges) { for (const [x, y] of e.points) { xs.push(x); ys.push(y); } if (e.labelBox) { xs.push(e.labelBox.x, e.labelBox.x + e.labelBox.w); ys.push(e.labelBox.y, e.labelBox.y + e.labelBox.h); } }
  const m = SPACE.margin + 2;
  const dx = m - Math.min(...xs), dy = m - Math.min(...ys);
  const sh = (b) => ({ ...b, x: b.x + dx, y: b.y + dy });
  return {
    width: Math.ceil(Math.max(...xs) + dx + m),
    height: Math.ceil(Math.max(...ys) + dy + m),
    nodes: nodes.map(sh),
    groups: groups.map(sh).sort((a, b) => a.depth - b.depth),
    edges: edges.map((e) => ({ ...e, points: e.points.map(([x, y]) => [x + dx, y + dy]), labelBox: e.labelBox ? sh(e.labelBox) : null })),
    measured: !!page,
  };
}

/** Keep the part of an ELK route that lies inside the unit box; end exactly on the border (main axis). */
function clipToBox(p, box, R, which) {
  if (!p.length) return p;
  const inside = ([x, y]) => x >= box.x - 0.5 && x <= box.x + box.w + 0.5 && y >= box.y - 0.5 && y <= box.y + box.h + 0.5;
  const pts = which === 'end' ? p : [...p].reverse();
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (inside(pts[i])) { out.push(pts[i]); continue; }
    // segment leaves the box: cut at the border
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    let t = 1;
    if (bx > box.x + box.w) t = Math.min(t, (box.x + box.w - ax) / (bx - ax));
    if (bx < box.x) t = Math.min(t, (box.x - ax) / (bx - ax));
    if (by > box.y + box.h) t = Math.min(t, (box.y + box.h - ay) / (by - ay));
    if (by < box.y) t = Math.min(t, (box.y - ay) / (by - ay));
    out.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    break;
  }
  // make sure the route ends on the main-axis border so it can join the channel
  const last = out[out.length - 1];
  if (R) { const bx = which === 'end' ? box.x + box.w : box.x; if (Math.abs(last[0] - bx) > 0.5) out.push([bx, last[1]]); }
  else { const by = which === 'end' ? box.y + box.h : box.y; if (Math.abs(last[1] - by) > 0.5) out.push([last[0], by]); }
  return which === 'end' ? out : out.reverse();
}

/** Axis-aligned segment [[m,c],[m,c]] vs box {m,c,ms,cs} (strict interior, 1px inset). */
function segHitsBox([[am, ac], [bm, bc]], b) {
  const m0 = Math.min(am, bm), m1 = Math.max(am, bm), c0 = Math.min(ac, bc), c1 = Math.max(ac, bc);
  return m1 > b.m + 1 && m0 < b.m + b.ms - 1 && c1 > b.c + 1 && c0 < b.c + b.cs - 1;
}

/** Put an edge label beside one of its segments, choosing the spot with the fewest collisions:
 *  nodes (worst), group borders, then prefer horizontal and long segments. */
function placeLabel(P, dims, obs, segments = [], labelBoxes = []) {
  if (!dims || P.length < 2) return null;
  const ov = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const within = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  let best = null, bestScore = Infinity;
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b] = [P[i], P[i + 1]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 4) continue;
    const horizontal = Math.abs(a[1] - b[1]) < 0.5;
    for (const t of [0.5, 0.3, 0.7]) {
      const mx = a[0] + (b[0] - a[0]) * t, my = a[1] + (b[1] - a[1]) * t;
      const cands = horizontal
        ? [{ x: mx - dims.w / 2, y: my - dims.h - 1, w: dims.w, h: dims.h }, { x: mx - dims.w / 2, y: my + 1, w: dims.w, h: dims.h }]
        : [{ x: mx + 3, y: my - dims.h / 2, w: dims.w, h: dims.h }, { x: mx - 3 - dims.w, y: my - dims.h / 2, w: dims.w, h: dims.h }];
      for (const c of cands) {
        let s = 0;
        for (const n of obs.nodes) s += ov(c, n) > 0.5 ? 1000 : 0;
        for (const t of [...obs.titles, ...labelBoxes]) if (ov(c, t) > 0.5) s += 800;
        for (const seg of segments) if (segmentHitsBox(seg, c)) s += 150;
        for (const g of obs.groups) if (ov(c, g) > 0.5 && !within(c, g)) s += 100;
        s += (horizontal ? 0 : 20) + (len < dims.w + 6 ? 30 : 0) - Math.min(len, 200) / 20 + Math.abs(t - 0.5) * 10;
        if (s < bestScore) { bestScore = s; best = c; }
      }
    }
  }
  return best;
}
