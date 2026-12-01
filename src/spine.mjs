// Spine layout for one stage (a top-level group laid out left to right) — how CS method figures are drawn:
// the stage's main chain sits on one horizontal line ("spine"); side inputs sit above the spine node they feed,
// side outputs below the node that produces them ("satellites"), joined by short vertical arrows.
// Spines of neighbouring stages share one baseline, so arrows between stages are straight.
import { SPACE } from './theme.mjs';

const H_GAP = 26, V_GAP = 18, SAT_GAP = 10, LANE = 7;

/**
 * ids: node ids of the stage in model order; E: edges inside the stage; size: Map id -> {w,h,...};
 * crossIn / crossOut: Set of node ids with edges from earlier / to later units; feedOut/feedIn: node ids with feedback edges.
 * labelDims(e) -> {w,h}|null. Returns the unit structure used by layout.mjs (local coordinates, spine at y = 0).
 */
export function spineLayout({ ids, E, size, outEdges, inEdges, labelDims, titleW, hasTitle }) {
  const crossIn = new Set(inEdges.map((e) => e.to)), crossOut = new Set(outEdges.map((e) => e.from));
  // In a spine the arrows meet pictures at their centre line directly, so drop the blank band that
  // measureNode reserves above captioned pictures; _axis = distance from the node top to its arrow line.
  const memo = new Map();
  const SZ = (id) => { if (memo.has(id)) return memo.get(id); const s = size.get(id); const v = s.padTop ? { ...s, h: s.h - s.padTop, padTop: 0, _axis: 1 + s.pic.h / 2 } : { ...s, _axis: s.h / 2 }; memo.set(id, v); return v; };
  const idx = Object.fromEntries(ids.map((id, i) => [id, i]));
  const flow = E.filter((e) => e.kind !== 'grad');
  // break cycles in model order
  const succ = new Map(ids.map((id) => [id, []]));
  const back = new Set();
  const st = {};
  const dfs = (v) => { st[v] = 1; for (const e of flow.filter((e) => e.from === v).sort((a, b) => idx[a.to] - idx[b.to])) { if (st[e.to] === 1) back.add(e.id); else if (!st[e.to]) dfs(e.to); } st[v] = 2; };
  for (const id of ids) if (!st[id]) dfs(id);
  const fwd = flow.filter((e) => !back.has(e.id));
  for (const e of fwd) succ.get(e.from).push(e.to);
  const preds = new Map(ids.map((id) => [id, fwd.filter((e) => e.to === id).map((e) => e.from)]));

  // longest path, preferring to start where the stage is entered and end where it is left
  const topo = [];
  const seen = new Set();
  const visit = (v) => { if (seen.has(v)) return; seen.add(v); for (const p of preds.get(v)) visit(p); topo.push(v); };
  ids.forEach(visit);
  const best = new Map(), from = new Map();
  for (const v of topo) {
    let b = 1 + (crossIn.has(v) ? 0.6 : 0) + (preds.get(v).length ? 0 : 0.1), f = null;
    for (const p of preds.get(v)) if (best.get(p) + 1 > b || (best.get(p) + 1 === b && f !== null && idx[p] < idx[f])) { b = best.get(p) + 1; f = p; }
    best.set(v, b); from.set(v, f);
  }
  let end = null, endScore = -1;
  for (const v of ids) { const s = best.get(v) + (crossOut.has(v) ? 0.6 : 0) + (succ.get(v).length ? 0 : 0.05); if (s > endScore) { endScore = s; end = v; } }
  let spine = [];
  for (let v = end; v; v = from.get(v)) spine.unshift(v);
  const column = !E.length && ids.length >= 2;
  if (column) spine = [ids[0]];
  const onSpine = new Set(spine);

  // satellites: anchor = nearest spine node through stage edges; above if upstream of it, else below
  const adj = new Map(ids.map((id) => [id, []]));
  for (const e of E) { adj.get(e.from).push({ to: e.to, up: true }); adj.get(e.to).push({ to: e.from, up: false }); }
  const sat = new Map();   // id -> { anchor, side, depth, parent }
  const queue = spine.map((s) => ({ id: s, anchor: s, depth: 0, side: null }));
  const visited = new Set(spine);
  while (queue.length) {
    const cur = queue.shift();
    for (const { to, up } of adj.get(cur.id).sort((a, b) => idx[a.to] - idx[b.to])) {
      if (visited.has(to)) continue;
      visited.add(to);
      // `up` here means edge cur -> to; a node that feeds into the spine sits above, a node fed by it below
      const side = cur.side || (up ? 'bottom' : 'top');
      const s = { anchor: cur.anchor, side, depth: cur.depth + 1, parent: cur.id };
      sat.set(to, s);
      queue.push({ id: to, ...s });
    }
  }
  const pos = new Map();
  if (column) {
    // parallel items: one centred column, arrow line through the middle item
    let y = 0;
    const tot = ids.reduce((a, id) => a + SZ(id).h, 0) + V_GAP * 0.6 * (ids.length - 1);
    const W = Math.max(...ids.map((id) => SZ(id).w));
    for (const id of ids) { const m = SZ(id); pos.set(id, { x: (W - m.w) / 2, y: y - tot / 2, w: m.w, h: m.h, axis: m._axis }); y += m.h + V_GAP * 0.6; }
  }
  // nodes not connected inside the stage: next to where they leave (exit side) or enter (entry side)
  for (const id of ids) if (!column && !visited.has(id)) {
    if (crossOut.has(id) && !crossIn.has(id)) sat.set(id, { anchor: spine[spine.length - 1], side: 'top', depth: 1, parent: null });
    else if (crossIn.has(id)) sat.set(id, { anchor: spine[0], side: 'top', depth: 1, parent: null });
    else sat.set(id, { anchor: spine[Math.min(spine.length - 1, Math.max(0, spine.findIndex((s) => idx[s] > idx[id]) - 1))] || spine[0], side: 'bottom', depth: 1, parent: null });
  }

  // rows of satellites per (anchor, side, depth)
  const rows = new Map();
  for (const [id, s] of sat) { const k = `${s.anchor}|${s.side}|${s.depth}`; if (!rows.has(k)) rows.set(k, []); rows.get(k).push(id); }
  for (const r of rows.values()) r.sort((a, b) => idx[a] - idx[b]);
  const rowW = (r) => r.reduce((a, id) => a + SZ(id).w, 0) + SAT_GAP * (r.length - 1);
  const rowH = (r) => Math.max(...r.map((id) => SZ(id).h));

  // columns along the spine
  const colW = spine.map((s) => Math.max(SZ(s).w, ...[...rows.entries()].filter(([k]) => k.startsWith(s + '|')).map(([, r]) => rowW(r))));
  const spineEdge = (a, b) => E.find((e) => e.from === a && e.to === b) || E.find((e) => e.from === b && e.to === a);
  let x = 0;
  (column ? [] : spine).forEach((s, j) => {
    if (j > 0) { const e = spineEdge(spine[j - 1], s), ld = e && e.label ? labelDims(e) : null; x += Math.max(H_GAP, ld ? ld.w + 10 : 0); }
    const n = SZ(s);
    pos.set(s, { x: x + (colW[j] - n.w) / 2, y: -n._axis, w: n.w, h: n.h, axis: n._axis });
    // satellites, stacked outward
    for (const side of ['top', 'bottom']) {
      let edgeY = side === 'top' ? -n._axis : n.h - n._axis;
      for (let d = 1; ; d++) {
        const r = rows.get(`${s}|${side}|${d}`);
        if (!r) break;
        const h = rowH(r), gapV = V_GAP + Math.max(0, ...r.map((id) => { const e = E.find((e) => (e.from === id || e.to === id) && e.label); return e ? 8 : 0; }));
        const yTop = side === 'top' ? edgeY - gapV - h : edgeY + gapV;
        let rx = x + (colW[j] - rowW(r)) / 2;
        for (const id of r) { const m = SZ(id); pos.set(id, { x: rx, y: yTop + (h - m.h) / 2, w: m.w, h: m.h, axis: m._axis }); rx += m.w + SAT_GAP; }
        edgeY = side === 'top' ? yTop : yTop + h;
      }
    }
    x += colW[j];
  });

  // ---------- routes
  const P = (id) => pos.get(id);
  const cx = (b) => b.x + b.w / 2, cy = (b) => b.y + (b.axis ?? b.h / 2);
  const all = [...pos.values()];
  let top = Math.min(...all.map((b) => b.y)), bot = Math.max(...all.map((b) => b.y + b.h));
  let laneTop = 0, laneBot = 0;
  const edges = [];
  const spineIdx = Object.fromEntries(spine.map((s, i) => [s, i]));
  for (const e of E) {
    const a = P(e.from), b = P(e.to);
    let pts;
    const sa = spineIdx[e.from], sb = spineIdx[e.to];
    if (sa !== undefined && sb !== undefined && sb === sa + 1) pts = [[a.x + a.w, 0], [b.x, 0]];
    else if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 8 && (a.y + a.h <= b.y || b.y + b.h <= a.y)) {
      // vertically stacked: straight vertical through the overlap of their x-ranges
      const xx = (Math.max(a.x, b.x) + Math.min(a.x + a.w, b.x + b.w)) / 2;
      pts = a.y + a.h <= b.y ? [[xx, a.y + a.h], [xx, b.y]] : [[xx, a.y], [xx, b.y + b.h]];
    } else {
      // anything else goes round the outside on a lane: forward edges over the top, backward edges underneath
      const forward = cx(b) >= cx(a);
      const useTop = forward && e.kind !== 'aux' && e.kind !== 'grad';
      if (useTop) { laneTop++; const ly = top - LANE * laneTop - 4; pts = [[cx(a), a.y], [cx(a), ly], [cx(b), ly], [cx(b), b.y]]; }
      else { laneBot++; const ly = bot + LANE * laneBot + 4; pts = [[cx(a), a.y + a.h], [cx(a), ly], [cx(b), ly], [cx(b), b.y + b.h]]; }
    }
    if (e.kind === 'grad') pts = pts.slice();   // drawn source -> target already
    let labelBox = null;
    const ld = e.label ? labelDims(e) : null;
    if (ld) {
      // beside the longest segment
      let k = 0, L = -1;
      for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); if (l > L) { L = l; k = i; } }
      const [p, q] = [pts[k], pts[k + 1]], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      labelBox = Math.abs(p[1] - q[1]) < 0.5 ? { x: mx - ld.w / 2, y: my - ld.h - 1, w: ld.w, h: ld.h } : { x: mx + 3, y: my - ld.h / 2, w: ld.w, h: ld.h };
    }
    edges.push({ ...e, points: pts, labelBox });
  }
  top -= laneTop ? LANE * laneTop + 6 : 0;
  bot += laneBot ? LANE * laneBot + 6 : 0;
  for (const e of edges) if (e.labelBox) { top = Math.min(top, e.labelBox.y); bot = Math.max(bot, e.labelBox.y + e.labelBox.h); }

  // ---------- exits and entries (to the left/right border, joining the macro channels), then the box
  const minX = Math.min(...all.map((b) => b.x)), maxX = Math.max(...all.map((b) => b.x + b.w));
  const pad = SPACE.groupPad, padTop = hasTitle ? SPACE.groupTitle + 6 : pad;
  const xR = maxX + pad + 4, xL = minX - pad - 4;
  const clearRight = (b) => all.every((o) => o === b || o.x + o.w <= b.x + b.w + 0.5 || o.y + o.h <= cy(b) - 1 || o.y >= cy(b) + 1);
  const clearLeft = (b) => all.every((o) => o === b || o.x >= b.x - 0.5 || o.y + o.h <= cy(b) - 1 || o.y >= cy(b) + 1);
  const exits = {}, entries = {};
  let lt = 0, lb = 0;
  const T0 = top, B0 = bot;
  for (const e of outEdges) {
    const b = P(e.from);
    if (clearRight(b)) { exits[e.id] = [[b.x + b.w, cy(b)], [xR, cy(b)]]; continue; }
    if ((sat.get(e.from)?.side || 'bottom') === 'top') { lt++; const ly = T0 - LANE * lt - 2; exits[e.id] = [[cx(b), b.y], [cx(b), ly], [xR, ly]]; top = Math.min(top, ly - 2); }
    else { lb++; const ly = B0 + LANE * lb + 2; exits[e.id] = [[cx(b), b.y + b.h], [cx(b), ly], [xR, ly]]; bot = Math.max(bot, ly + 2); }
  }
  for (const e of inEdges) {
    const b = P(e.to);
    if (clearLeft(b)) { entries[e.id] = [[xL, cy(b)], [b.x, cy(b)]]; continue; }
    if ((sat.get(e.to)?.side || 'top') === 'top') { lt++; const ly = T0 - LANE * lt - 2; entries[e.id] = [[xL, ly], [cx(b), ly], [cx(b), b.y]]; top = Math.min(top, ly - 2); }
    else { lb++; const ly = B0 + LANE * lb + 2; entries[e.id] = [[xL, ly], [cx(b), ly], [cx(b), b.y + b.h]]; bot = Math.max(bot, ly + 2); }
  }
  const box = { x: xL, y: top - padTop, w: Math.max(xR - xL, titleW + 2 * pad), h: bot - top + padTop + pad };
  const nodes = ids.map((id) => { const { axis, ...b } = P(id); return { ...SZ(id), id, ...b }; });
  return { nodes, edges, box, exits, entries, axisY: 0, spine };
}
