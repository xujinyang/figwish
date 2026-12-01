// Local review server: blind human review of a round, then reveal + compare with AI judges.
//   figwish lab review [--port 7788]
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { LAB, P, ROOT, readJSON, listDirs, safeId } from '../paths.mjs';
import { DIMS, TAGS, VS_ORIGINAL } from '../rubric.mjs';
import { addReview, addNote, loadReviews, roundCandidates, shuffled, token } from '../judge.mjs';
import { aggregate, summaryMarkdown } from '../aggregate.mjs';
import { rejectPaper } from '../corpus.mjs';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.html': 'text/html; charset=utf-8' };
const json = (res, v, code = 200) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(v)); };
const body = (req) => new Promise((ok, bad) => { let b = ''; req.on('data', (d) => { b += d; if (b.length > 2e6) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { bad(e); } }); });
const fileUrl = (abs) => '/file/' + abs.slice(LAB.length + 1).split(sep).map(encodeURIComponent).join('/');

function listRounds() {
  return listDirs(P.round()).map((r) => {
    const m = readJSON(P.round(r, 'round.json'));
    if (!m) return null;
    const ready = m.papers.filter((id) => roundCandidates(r, id).length).length;
    return { round: r, kind: m.kind, createdAt: m.createdAt, papers: m.papers.length, ready };
  }).filter(Boolean).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function roundView(round, reviewer) {
  const meta = readJSON(P.round(round, 'round.json'));
  if (!meta) return null;
  const { reviews } = loadReviews(round);
  const papers = [];
  for (const id of meta.papers) {
    const paper = readJSON(join(P.corpus(safeId(id)), 'paper.json'));
    const cands = roundCandidates(round, id);
    if (!paper || !cands.length) continue;
    const order = shuffled(cands, `human:${reviewer}|${id}`);
    papers.push({
      id, title: paper.title, url: paper.url, license: paper.license, publishable: paper.publishable, split: paper.split,
      caption: paper.figure.caption, abstract: paper.abstract, method: paper.method,
      original: fileUrl(join(P.corpus(safeId(id)), paper.figure.file)),
      rejected: !!paper.rejected,
      done: cands.every((c) => reviews.some((r) => r.reviewer === `human:${reviewer}` && r.paper === id && r.candidate === c)),
      candidates: order.map((c, i) => {
        const mine = reviews.find((r) => r.reviewer === `human:${reviewer}` && r.paper === id && r.candidate === c);
        return { slot: String.fromCharCode(65 + i), token: token(round, id, c), img: fileUrl(P.round(round, safeId(id), c, 'view.png')) + `?v=${statSync(P.round(round, safeId(id), c, 'view.png')).mtimeMs | 0}`, mine: mine ? { scores: mine.scores, tags: mine.tags, comment: mine.comment, vsOriginal: mine.vsOriginal, best: mine.best } : null };
      }),
    });
  }
  return { round, kind: meta.kind, papers };
}

function reveal(round, paper) {
  const { reviews, notes } = loadReviews(round);
  return roundCandidates(round, paper).map((c) => ({
    token: token(round, paper, c), candidate: c,
    metrics: readJSON(P.round(round, safeId(paper), c, 'metrics.json'), null),
    notes: (() => { try { return readFileSync(P.round(round, safeId(paper), c, 'notes.md'), 'utf8').slice(0, 1500); } catch { return ''; } })(),
    ai: reviews.filter((r) => r.reviewerType === 'ai' && r.paper === paper && r.candidate === c).map((r) => ({ reviewer: r.reviewer, scores: r.scores, tags: r.tags, comment: r.comment, vsOriginal: r.vsOriginal, best: r.best,
      calib: notes.filter((n) => n.kind === 'calibrate' && n.paper === paper && n.candidate === c && n.aiReviewer === r.reviewer).pop()?.agree || null })),
  }));
}

// Comparison wall: per paper, the original and every round's figures side by side (oldest round first).
function wall() {
  const rounds = listRounds().filter((r) => r.kind === 'generate').reverse();
  const byPaper = new Map();
  for (const r of rounds) {
    const meta = readJSON(P.round(r.round, 'round.json'));
    const { reviews, notes } = loadReviews(r.round);
    for (const id of meta.papers) {
      const cands = roundCandidates(r.round, id);
      if (!cands.length) continue;
      if (!byPaper.has(id)) {
        const paper = readJSON(join(P.corpus(safeId(id)), 'paper.json'));
        if (!paper || paper.rejected) continue;
        byPaper.set(id, { id, title: paper.title, original: fileUrl(join(P.corpus(safeId(id)), paper.figure.file)), rows: [] });
      }
      const avg = (a) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : null);
      byPaper.get(id).rows.push({ round: r.round, engine: meta.engine, cells: cands.sort().map((c) => {
        const rs = reviews.filter((x) => x.paper === id && x.candidate === c && x.scores?.overall);
        const usable = notes.filter((n) => n.kind === 'usable' && n.paper === id && n.candidate === c).pop();
        const v = P.round(r.round, safeId(id), c, 'view.png');
        return { candidate: c, img: fileUrl(v) + `?v=${statSync(v).mtimeMs | 0}`, ai: avg(rs.filter((x) => x.reviewerType === 'ai').map((x) => x.scores.overall)),
          human: avg(rs.filter((x) => x.reviewerType === 'human').map((x) => x.scores.overall)), usable: usable ? usable.value : null,
          vsOriginal: rs.filter((x) => x.reviewerType === 'ai').map((x) => x.vsOriginal).filter(Boolean)[0] || null };
      }) });
    }
  }
  return [...byPaper.values()];
}

export function startReviewServer({ port = 7788 } = {}) {
  const page = readFileSync(join(ROOT, 'lab', 'review', 'index.html'), 'utf8');
  const server = createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (u.pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page); }
      if (parts[0] === 'file') {
        const abs = resolve(LAB, normalize(parts.slice(1).join('/')));
        if (!abs.startsWith(LAB + sep) || !existsSync(abs)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': MIME[extname(abs).toLowerCase()] || 'application/octet-stream', 'cache-control': 'max-age=3600' });
        return createReadStream(abs).pipe(res);
      }
      if (u.pathname === '/wall') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(readFileSync(join(ROOT, 'lab', 'review', 'wall.html'), 'utf8')); }
      if (u.pathname === '/api/wall') return json(res, wall());
      if (req.method === 'POST' && u.pathname === '/api/usable') {
        const b = await body(req);
        addNote({ kind: 'usable', round: b.round, paper: b.paper, candidate: b.candidate, value: b.value === null ? null : !!b.value, reviewer: `human:${String(b.reviewer || 'anon').slice(0, 40)}` });
        return json(res, { ok: true });
      }
      if (u.pathname === '/api/meta') return json(res, { dims: DIMS, tags: TAGS, vsOriginal: VS_ORIGINAL, lab: LAB, rounds: listRounds() });
      if (parts[0] === 'api' && parts[1] === 'round' && parts[2]) {
        const v = roundView(parts[2], u.searchParams.get('reviewer') || 'anon');
        return v ? json(res, v) : json(res, { error: 'no round' }, 404);
      }
      if (parts[0] === 'api' && parts[1] === 'reveal') return json(res, reveal(parts[2], parts[3]));
      if (parts[0] === 'api' && parts[1] === 'summary') { const s = aggregate(parts[2]); return json(res, { summary: s, markdown: summaryMarkdown(s) }); }
      if (req.method === 'POST' && u.pathname === '/api/review') {
        const b = await body(req);
        const reviewer = String(b.reviewer || '').trim().slice(0, 40);
        if (!reviewer) return json(res, { error: '请先填写评审人' }, 400);
        const cands = roundCandidates(b.round, b.paper);
        const byToken = Object.fromEntries(cands.map((c) => [token(b.round, b.paper, c), c]));
        let n = 0;
        for (const it of b.items || []) {
          const cand = byToken[it.token];
          if (!cand) continue;
          addReview({ ...it, round: b.round, paper: b.paper, candidate: cand, reviewer: `human:${reviewer}`, reviewerType: 'human', best: b.best === it.token });
          n++;
        }
        return json(res, { saved: n, reveal: reveal(b.round, b.paper) });
      }
      if (req.method === 'POST' && u.pathname === '/api/calibrate') {
        const b = await body(req);
        addNote({ kind: 'calibrate', round: b.round, paper: b.paper, candidate: b.candidate, aiReviewer: b.aiReviewer, agree: b.agree, note: String(b.note || '').slice(0, 1000), reviewer: `human:${b.reviewer}` });
        return json(res, { ok: true });
      }
      if (req.method === 'POST' && u.pathname === '/api/flag') {
        const b = await body(req);
        addNote({ kind: 'paper-flag', round: b.round, paper: b.paper, reason: String(b.reason || '').slice(0, 500), reviewer: `human:${b.reviewer}` });
        if (b.reject) rejectPaper(b.paper, b.reason);
        return json(res, { ok: true });
      }
      res.writeHead(404); res.end();
    } catch (e) { json(res, { error: String(e.message || e) }, 500); }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
