// Orthogonal candidates for joining units. ELK still lays out all intra-unit edges.
import { ROUTE } from './theme.mjs';

const EPS = 0.02;
const eq = (a, b) => Math.abs(a - b) < EPS;
const same = (a, b) => eq(a[0], b[0]) && eq(a[1], b[1]);
const length = ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const along = (a, b, c) => (eq(a[0], b[0]) && eq(b[0], c[0]) && (b[1] - a[1]) * (c[1] - b[1]) >= 0)
  || (eq(a[1], b[1]) && eq(b[1], c[1]) && (b[0] - a[0]) * (c[0] - b[0]) >= 0);

export function simplify(points) {
  const p = [];
  for (const c of points) {
    if (p.length && same(p.at(-1), c)) continue;
    if (p.length >= 2 && along(p.at(-2), p.at(-1), c)) p.pop();
    p.push(c);
  }
  return p;
}

export function routeSegments(points) {
  const p = simplify(points);
  return p.slice(1).map((b, i) => [p[i], b]);
}

// Routes are orthogonal. Strict interior; touching a boundary is permitted.
export function segmentHitsBox([[ax, ay], [bx, by]], b, pad = 0) {
  return Math.max(ax, bx) > b.x - pad + EPS && Math.min(ax, bx) < b.x + b.w + pad - EPS
    && Math.max(ay, by) > b.y - pad + EPS && Math.min(ay, by) < b.y + b.h + pad - EPS;
}

const delta = (p, q) => [q[0] - p[0], q[1] - p[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const radius = (v) => Math.hypot(v[0], v[1]);
const advance = (p, v, t) => [p[0] + v[0] * t, p[1] + v[1] * t];

function commonPrefix(a, b, runs) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const [p, q] = a[i], [r, s] = b[i];
    if (!same(p, r)) return;
    const v = delta(p, q), w = delta(r, s), l = radius(v), m = radius(w);
    if (Math.abs(cross(v, w)) > EPS * Math.min(l, m) || dot(v, w) <= 0) return;
    runs.push([p, advance(p, v, Math.min(l, m) / l)]);
    if (!same(q, s)) return; // a branch turns before the other route
  }
}

function sharedRuns(A, B, as, bs) {
  const runs = [];
  if (A.from === B.from) commonPrefix(as, bs, runs);
  const reverse = (segments) => segments.slice().reverse().map(([p, q]) => [q, p]);
  if (A.to === B.to) commonPrefix(reverse(as), reverse(bs), runs);
  return runs;
}

function contains([p, q], x) {
  if (x[0] < Math.min(p[0], q[0]) - EPS || x[0] > Math.max(p[0], q[0]) + EPS
    || x[1] < Math.min(p[1], q[1]) - EPS || x[1] > Math.max(p[1], q[1]) + EPS) return false;
  const v = delta(p, q);
  return Math.abs(cross(v, delta(p, x))) <= EPS * radius(v);
}

/** Count at most one crossing and one overlap per pair, excluding legitimate shared runs. */
export function routeConflicts(A, B, as = routeSegments(A.points), bs = routeSegments(B.points)) {
  const runs = sharedRuns(A, B, as, bs);
  let crossing = 0, overlap = 0;
  for (const [p, q] of as) for (const [r, s] of bs) {
    // A quick bounds check also excludes most segment pairs during search.
    if ([0, 1].some((i) => Math.max(p[i], q[i]) < Math.min(r[i], s[i]) - EPS
      || Math.max(r[i], s[i]) < Math.min(p[i], q[i]) - EPS)) continue;
    const v = delta(p, q), w = delta(r, s), d = delta(p, r);
    const k = cross(v, w), l = radius(v), m = radius(w);
    if (Math.abs(k) > EPS * Math.min(l, m)) {
      const t = cross(d, w) / k, u = cross(d, v) / k;
      if (t < -EPS / l || t > 1 + EPS / l || u < -EPS / m || u > 1 + EPS / m) continue;
      const point = advance(p, v, t);
      if (runs.some((run) => contains(run, point))) continue;
      if ((A.from === B.from && same(A.points[0], point) && same(B.points[0], point))
        || (A.to === B.to && same(A.points.at(-1), point) && same(B.points.at(-1), point))) continue;
      crossing = 1;
    } else {
      if (Math.abs(cross(v, d)) > EPS * l) continue;
      const from = dot(v, d) / l, to = dot(v, delta(p, s)) / l;
      const lo = Math.max(0, Math.min(from, to)), hi = Math.min(l, Math.max(from, to));
      if (hi - lo <= 1) continue;
      const a = advance(p, v, lo / l), b = advance(p, v, hi / l);
      // Differently styled edges must stay distinguishable even at shared endpoints.
      if (A.kind !== B.kind || !runs.some((run) => contains(run, a) && contains(run, b))) overlap = 1;
    }
  }
  return { crossing, overlap };
}

// ELK assigns points on the operator's enclosing square. Extend a terminal leg
// to the visible circumference so arrowheads meet the operator, not empty space.
export function attachCirclePorts(points, from, to) {
  if (points.length < 2 || (from.kind !== 'op' && to.kind !== 'op')) return points;
  const p = [...points];
  for (const [shape, i, neighbour] of [[from, 0, 1], [to, p.length - 1, p.length - 2]]) {
    if (shape.kind !== 'op') continue;
    const a = p[i], center = [shape.x + shape.w / 2, shape.y + shape.h / 2], r = shape.w / 2;
    const offset = delta(center, a), distance = radius(offset);
    if (Math.abs(distance - r) < EPS) continue;
    const leg = delta(p[neighbour], a), n = radius(leg);
    const dir = n > EPS ? leg.map((v) => v / n) : [0, 0];
    const proj = dot(offset, dir), disc = proj * proj - distance * distance + r * r;
    const hit = disc >= 0 && n > EPS ? -proj - Math.sqrt(disc) : NaN;
    p[i] = Number.isFinite(hit) && hit >= 0 ? advance(a, dir, hit)
      : distance > EPS ? advance(center, offset, r / distance) : [center[0] + r, center[1]];
  }
  return p;
}

const port = (b, side, fraction) => side < 2
  ? [[b.x + (side === 0 ? b.w : 0), b.y + b.h * fraction], [side === 0 ? 1 : -1, 0]]
  : [[b.x + b.w * fraction, b.y + (side === 2 ? b.h : 0)], [0, side === 2 ? 1 : -1]];

export function refineRoutes(edges, routed, unitOf, boxes, nodes, obs, right) {
  // Bound the search for large layouts. The original lane routing remains the fallback.
  if (edges.length > 64 || obs.nodes.length > 50) return;
  const { portLead, clearance, bendCost, crossingCost, overlapCost } = ROUTE;
  const fixedLabels = edges.filter((e) => !routed.has(e.id) && e.labelBox).map((e) => e.labelBox);
  const routeObs = [...obs.titles, ...fixedLabels];
  const axis = right ? 0 : 1;
  const segments = new Map(edges.map((e) => [e.id, routeSegments(e.points)]));
  const options = new Map();
  for (const e of edges) if (routed.has(e.id)) {
    const a = nodes[e.from], b = nodes[e.to], ua = unitOf(e.from), ub = unitOf(e.to);
    const otherUnits = Object.keys(boxes).filter((u) => u !== ua && u !== ub).map((u) => boxes[u]);
    const blockers = obs.nodes.filter((n) => n.id !== e.from && n.id !== e.to);
    const nearest = [a, b, boxes[ua], boxes[ub], ...otherUnits];
    const rails = [0, 1].map((i) => {
      const k = i ? 'y' : 'x', sz = i ? 'h' : 'w';
      const lo = Math.min(...nearest.map((r) => r[k])), hi = Math.max(...nearest.map((r) => r[k] + r[sz]));
      return [...new Set([...nearest.flatMap((r) => [r[k] - clearance, r[k] + r[sz] + clearance]), lo - ROUTE.outside, hi + ROUTE.outside])];
    });
    const forward = b[right ? 'x' : 'y'] > a[right ? 'x' : 'y'];
    const portPenalty = (p, q) => {
      if (!forward) return 0;
      const k = right ? 'x' : 'y', sz = right ? 'w' : 'h';
      const terminalPenalty = (pt, desired, wrong) => eq(pt[axis], desired) ? 0 : eq(pt[axis], wrong) ? ROUTE.backPortCost : ROUTE.sidePortCost;
      return terminalPenalty(p, a[k] + a[sz], a[k]) + terminalPenalty(q, b[k], b[k] + b[sz]);
    };
    const proposed = [];
    const pointKey = new Set();
    const offer = (points, backwards, original = false) => {
      const p = simplify(points);
      const ss = routeSegments(p);
      if (ss.length === 0) return;
      const key = p.map((q) => q.map((z) => z.toFixed(2)).join(',')).join(';');
      if (pointKey.has(key)) return;
      pointKey.add(key);
      let cost = backwards + portPenalty(p[0], p.at(-1)) + (ss.length - 1) * bendCost;
      for (let i = 0; i < ss.length; i++) {
        const s = ss[i];
        if (!original && (!eq(s[0][0], s[1][0]) && !eq(s[0][1], s[1][1]))) return;
        if (!original && i > 0 && (s[1][0] - s[0][0]) * (ss[i - 1][1][0] - ss[i - 1][0][0]) + (s[1][1] - s[0][1]) * (ss[i - 1][1][1] - ss[i - 1][0][1]) < -EPS) return;
        const hits = blockers.some((n) => segmentHitsBox(s, n, original ? -0.6 : 1.2))
          || (i > 0 && segmentHitsBox(s, a, -0.2)) || (i < ss.length - 1 && segmentHitsBox(s, b, -0.2));
        if (hits && !original) return;
        cost += length(s) + (hits ? 10000 : 0);
        if (routeObs.some((n) => segmentHitsBox(s, n, 0.4))) cost += 180;
        if (otherUnits.some((n) => segmentHitsBox(s, n, -0.5))) cost += 100;
      }
      proposed.push({ points: p, ss, cost });
    };
    const original = e.points;
    offer(original, 0, true);
    // Three ports per side. Try straight, L, and single-corridor Z paths; no arbitrary coordinates in the intent.
    for (const sa of [0, 1, 2, 3]) for (const sb of [0, 1, 2, 3]) {
      const fractions = (node) => node.kind === 'op' ? [0.5] : [0.5, 0.28, 0.72];
      for (const frac of fractions(a)) for (const qfrac of fractions(b)) {
        const [p, pa] = port(a, sa, frac), [q, qa] = port(b, sb, qfrac);
        const u = p.map((x, i) => x + portLead * pa[i]), v = q.map((x, i) => x + portLead * qa[i]);
        const penalty = (frac !== 0.5 ? 1 : 0) + (qfrac !== 0.5 ? 1 : 0);
        if (eq(u[0], v[0]) || eq(u[1], v[1])) offer([p, u, v, q], penalty);
        offer([p, u, [u[0], v[1]], v, q], penalty);
        offer([p, u, [v[0], u[1]], v, q], penalty);
        for (const i of [axis, 1 - axis]) for (const rail of [(u[i] + v[i]) / 2, ...rails[i]]) {
          const x = [...u], y = [...v]; x[i] = y[i] = rail;
          offer([p, u, x, y, v, q], penalty);
        }
      }
    }
    options.set(e.id, proposed.sort((a, b) => a.cost - b.cost));
  }
  // Evaluate against the already-complete graph, not an empty canvas. A second sweep can
  // reuse corridors vacated by earlier edges. Compare against the current option each time.
  const coordinate = right ? 'x' : 'y';
  const returns = new Set(edges.filter((e) => e.kind === 'grad' || routed.has(e.id) && nodes[e.from][coordinate] > nodes[e.to][coordinate]).map((e) => e.id));
  for (const order of [edges, [...edges].reverse()]) for (const e of order) if (options.has(e.id)) {
    let best, score = Infinity;
    for (const opt of options.get(e.id)) {
      if (opt.cost >= score) break;
      let s = opt.cost;
      for (const other of edges) if (other !== e) {
        const { crossing, overlap } = routeConflicts({ ...e, points: opt.points }, other, opt.ss, segments.get(other.id));
        const weight = returns.has(e.id) !== returns.has(other.id) ? ROUTE.feedbackCrossingFactor : 1;
        s += crossing * crossingCost * weight + overlap * overlapCost;
        if (s >= score) break;
      }
      if (s < score) { best = opt; score = s; }
    }
    if (best) { e.points = best.points; segments.set(e.id, best.ss); }
  }
}
