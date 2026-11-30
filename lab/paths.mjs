// Where lab data lives. Default: a sibling folder of the repo (../figwish-lab), NOT inside it:
// agents run inside lab job folders, and a repo-level AGENTS.md would leak figwish into "bare" runs.
import { mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const LAB = resolve(process.env.FIGWISH_LAB || join(ROOT, '..', 'figwish-lab'));

export const P = {
  corpus: (id = '') => join(LAB, 'corpus', id),
  round: (r = '', ...rest) => join(LAB, 'rounds', r, ...rest),
  reviews: () => join(LAB, 'reviews'),
  evolve: (...rest) => join(LAB, 'evolve', ...rest),
};

export const ensureDir = (d) => { mkdirSync(d, { recursive: true }); return d; };
export const readJSON = (p, fallback) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return fallback; } };
export const writeJSON = (p, v) => { ensureDir(dirname(p)); writeFileSync(p, JSON.stringify(v, null, 2)); };
export const appendJSONL = (p, v) => { ensureDir(dirname(p)); appendFileSync(p, JSON.stringify(v) + '\n'); };
export const readJSONL = (p) => {
  if (!existsSync(p)) return [];
  return readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
};
export const listDirs = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []);
// arXiv ids contain '/' for old papers; keep folder names filesystem-safe.
export const safeId = (id) => id.replace(/[\\/]/g, '_');
