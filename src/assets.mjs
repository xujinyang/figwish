// Visual assets: bundled open-licence icons, local images, and a search over openly licensed photos.
// Icons: assets/icons/color (Fluent UI Emoji, MIT) and assets/icons/line (Tabler, MIT).
// Images are embedded into the SVG as data URIs so the figure stays a single self-contained file.
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, extname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ICONS = join(ROOT, 'assets', 'icons');

let _index = null;
export function iconIndex() {
  if (_index) return _index;
  const list = (d) => (existsSync(join(ICONS, d)) ? readdirSync(join(ICONS, d)).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4)) : []);
  _index = { color: list('color'), line: list('line') };
  return _index;
}

/** "robot" → colour icon; "line:database" → mono icon; plain name falls back to the line set. */
export function resolveIcon(name) {
  if (typeof name !== 'string') return null;
  const idx = iconIndex();
  if (name.startsWith('line:')) return idx.line.includes(name.slice(5)) ? { set: 'line', name: name.slice(5) } : null;
  if (name.startsWith('color:')) return idx.color.includes(name.slice(6)) ? { set: 'color', name: name.slice(6) } : null;
  if (idx.color.includes(name)) return { set: 'color', name };
  if (idx.line.includes(name)) return { set: 'line', name };
  return null;
}

export function suggestIcons(name, n = 5) {
  const idx = iconIndex();
  const all = [...idx.color, ...idx.line.map((x) => `line:${x}`)];
  const q = String(name).toLowerCase().replace(/^line:|^color:/, '');
  const hit = all.filter((x) => x.includes(q) || q.includes(x.replace(/^line:/, '')));
  return hit.slice(0, n);
}

const _svgCache = new Map();
/** Returns markup for an icon drawn in box (x, y, size). Line icons take the given colour. */
export function iconMarkup(ref, x, y, size, color = '#3A4048') {
  const key = `${ref.set}/${ref.name}`;
  let src = _svgCache.get(key);
  if (!src) { src = readFileSync(join(ICONS, ref.set, `${ref.name}.svg`), 'utf8'); _svgCache.set(key, src); }
  const vb = (src.match(/viewBox="([^"]+)"/) || [, '0 0 32 32'])[1];
  let inner = src.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  // ids inside icons (gradients, clips) must stay unique when the same icon appears twice
  const uid = `i${(iconMarkup.n = (iconMarkup.n || 0) + 1)}`;
  inner = inner.replace(/id="([^"]+)"/g, `id="${uid}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${uid}-$1)`).replace(/href="#([^"]+)"/g, `href="#${uid}-$1"`);
  if (ref.set === 'line') inner = inner.replace(/currentColor/g, color);
  const lineAttrs = ref.set === 'line' ? ` fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"` : '';
  return `<svg data-fw-icon="${ref.set}:${ref.name}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${size}" height="${size}" viewBox="${vb}"${lineAttrs} overflow="visible">${inner}</svg>`;
}

// ---------- images
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };

function imageSize(buf, ext) {
  try {
    if (ext === '.png') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    if (ext === '.gif') return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    if (ext === '.jpg' || ext === '.jpeg') {
      let i = 2;
      while (i < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
        i += 2 + len;
      }
    }
    if (ext === '.webp' && buf.toString('ascii', 12, 16) === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (ext === '.svg') {
      const s = buf.toString('utf8', 0, 2000);
      const vb = s.match(/viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"/);
      if (vb) return { w: +vb[1], h: +vb[2] };
    }
  } catch {}
  return { w: 4, h: 3 };
}

/** Load a local image relative to the intent file. Returns { href, w, h } or { error }. */
export function loadImage(p, baseDir = '.') {
  const file = resolve(baseDir, p);
  const ext = extname(file).toLowerCase();
  if (!MIME[ext]) return { error: `不支持的图片格式 ${ext}（用 png/jpg/webp/svg）` };
  if (!existsSync(file)) return { error: `找不到图片 ${p}（相对于 intent.json 所在目录）` };
  const buf = readFileSync(file);
  if (buf.length > 1.5e6) return { error: `图片 ${p} 太大（${(buf.length / 1e6).toFixed(1)} MB）：用 figwish asset find 下载的缩略图，或先压缩到 300 KB 以内` };
  return { href: `data:${MIME[ext]};base64,${buf.toString('base64')}`, ...imageSize(buf, ext), file };
}

// ---------- asset slots: assets/<slot>.{png,jpg,jpeg,webp,svg} next to the intent; provenance in assets/CREDITS.json
export const SLOT_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];
export function slotInfo(slot, baseDir = '.') {
  for (const ext of SLOT_EXTS) {
    const rel = `assets/${slot}${ext}`, file = resolve(baseDir, rel);
    if (existsSync(file)) {
      const cf = resolve(baseDir, 'assets', 'CREDITS.json');
      const c = existsSync(cf) ? JSON.parse(readFileSync(cf, 'utf8'))[`${slot}${ext}`] : null;
      return { status: c?.kind || (c?.license ? 'openverse' : 'user'), file, rel, credit: c };
    }
  }
  return { status: 'missing', file: null, rel: null };
}

// ---------- open-licence image search (Openverse: CC0 / public domain / CC BY by default)
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'img';

export async function findImages(query, { n = 4, licenses = 'cc0,pdm,by', outDir = 'assets', log = console.log } = {}) {
  const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&license=${licenses}&page_size=${Math.min(20, n * 3)}&mature=false`;
  const res = await fetch(url, { headers: { 'User-Agent': 'figwish/0.2 (open-source figure tool)' }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Openverse 搜索失败：HTTP ${res.status}`);
  const data = await res.json();
  mkdirSync(outDir, { recursive: true });
  const creditsFile = join(outDir, 'CREDITS.json');
  const credits = existsSync(creditsFile) ? JSON.parse(readFileSync(creditsFile, 'utf8')) : {};
  const got = [];
  for (const r of data.results || []) {
    if (got.length >= n) break;
    const thumb = r.thumbnail || `https://api.openverse.org/v1/images/${r.id}/thumb/`;
    try {
      const img = await fetch(thumb, { headers: { 'User-Agent': 'figwish/0.2' }, signal: AbortSignal.timeout(30000) });
      if (!img.ok) continue;
      const type = img.headers.get('content-type') || '';
      const ext = type.includes('png') ? '.png' : type.includes('webp') ? '.webp' : '.jpg';
      const buf = Buffer.from(await img.arrayBuffer());
      if (buf.length < 2000) continue;
      const name = `${slug(query)}-${got.length + 1}${ext}`;
      writeFileSync(join(outDir, name), buf);
      const lic = `${(r.license || '').toUpperCase()}${r.license_version ? ' ' + r.license_version : ''}`;
      credits[name] = { title: r.title, creator: r.creator, license: lic, source: r.foreign_landing_url, attribution: r.attribution || null };
      got.push({ file: join(outDir, name), name, ...credits[name], ...imageSize(buf, ext) });
      log(`  ${name}  ${lic.padEnd(8)} ${String(r.title || '').slice(0, 60)}${r.creator ? ` — ${r.creator}` : ''}`);
    } catch {}
  }
  writeFileSync(creditsFile, JSON.stringify(credits, null, 1));
  return got;
}

/** Credits for images used by an intent (CC BY needs attribution in the caption). */
export function creditsFor(paths, baseDir) {
  const out = [];
  for (const p of paths) {
    const file = resolve(baseDir, p);
    const cf = join(dirname(file), 'CREDITS.json');
    if (!existsSync(cf)) continue;
    const c = JSON.parse(readFileSync(cf, 'utf8'))[basename(file)];
    if (c) out.push({ image: p, ...c });
  }
  return out;
}
