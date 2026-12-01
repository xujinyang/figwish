// CLI helpers for asset slots: list them with generation prompts, put a file into a slot, or generate a placeholder.
// A slot is a picture the figure needs ("robot-arm", "input-scene"). Users replace slots with their own material;
// image models only ever produce clearly marked placeholders.
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve, extname, basename } from 'node:path';
import { SLOT_EXTS, slotInfo } from './assets.mjs';

export const GEN_STYLE = 'Clean flat 3D illustration for a computer-science paper figure: one centered subject, soft pastel colors, gentle shading, plain white background, no text, no letters, no labels, no watermark.';

const readIntent = (p) => JSON.parse(readFileSync(p, 'utf8'));
const creditsPath = (base) => join(base, 'assets', 'CREDITS.json');
const readCredits = (base) => (existsSync(creditsPath(base)) ? JSON.parse(readFileSync(creditsPath(base), 'utf8')) : {});

export function listSlots(intentPath) {
  const base = dirname(resolve(intentPath));
  const spec = readIntent(intentPath);
  return (spec.nodes || []).filter((n) => n.slot).map((n) => {
    const s = slotInfo(n.slot, base);
    return { slot: n.slot, node: n.id, label: n.label || n.id, status: s.status, file: s.rel, prompt: n.prompt || `${n.label || n.slot}`, fullPrompt: `${n.prompt || n.label || n.slot}. ${GEN_STYLE}` };
  });
}

/** Write assets/requests.json + REQUESTS.md so any agent with an image tool can fill the slots. */
export function writeRequests(intentPath) {
  const base = dirname(resolve(intentPath));
  const slots = listSlots(intentPath);
  mkdirSync(join(base, 'assets'), { recursive: true });
  writeFileSync(join(base, 'assets', 'requests.json'), JSON.stringify(slots.map(({ slot, status, fullPrompt }) => ({ slot, status, prompt: fullPrompt, save_as: `assets/${slot}.png` })), null, 1));
  const md = `# 素材槽

每个槽是一张图里需要的图片。**正式使用前请换成你自己的真实素材**（实验截图、数据样例、渲染图等）：

    figwish asset set ${intentPath.replace(/\\/g, '/')} <槽名> <你的图片>

还没有素材时，可以用生图模型生成**占位图**（报告和图注会标注"AI 生成占位"）：
- 有 OpenAI Key：\`figwish asset gen ${intentPath.replace(/\\/g, '/')}\`
- Agent 自带生图工具（例如 Codex 的 image_gen）：按下表的提示逐个生成，再用 \`figwish asset set … --generated\` 放进槽里。

| 槽 | 状态 | 提示词 |
|---|---|---|
${slots.map((s) => `| ${s.slot} | ${s.status} | ${s.fullPrompt} |`).join('\n')}
`;
  writeFileSync(join(base, 'assets', 'REQUESTS.md'), md);
  return { slots, md: join(base, 'assets', 'REQUESTS.md') };
}

/** Downscale/encode an image with the browser so slots stay small enough to embed. */
async function shrink(buf, mime, maxSide = 512) {
  const { launch } = await import('./browser.mjs');
  const page = await launch();
  try {
    const out = await page.call(async (src, max) => {
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = src; });
      const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/png');
    }, `data:${mime};base64,${buf.toString('base64')}`, maxSide);
    return Buffer.from(out.split(',')[1], 'base64');
  } finally { await page.close(); }
}

export async function setSlot(intentPath, slot, file, { kind = 'user', source = '', prompt = '' } = {}) {
  const base = dirname(resolve(intentPath));
  if (!existsSync(file)) throw new Error(`找不到图片 ${file}`);
  const ext = extname(file).toLowerCase();
  if (!SLOT_EXTS.includes(ext)) throw new Error(`不支持的格式 ${ext}（png/jpg/webp/svg）`);
  mkdirSync(join(base, 'assets'), { recursive: true });
  for (const e of SLOT_EXTS) { const old = join(base, 'assets', `${slot}${e}`); if (existsSync(old)) unlinkSync(old); }
  let name;
  const buf = readFileSync(file);
  if (ext === '.svg' || buf.length < 300e3) { name = `${slot}${ext === '.jpeg' ? '.jpg' : ext}`; copyFileSync(file, join(base, 'assets', name)); }
  else { name = `${slot}.png`; writeFileSync(join(base, 'assets', name), await shrink(buf, ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg')); }
  const credits = readCredits(base);
  for (const e of SLOT_EXTS) delete credits[`${slot}${e}`];
  // a file fetched with `asset find` carries its licence along into the slot
  const srcCf = join(dirname(resolve(file)), 'CREDITS.json');
  const found = kind === 'user' && existsSync(srcCf) ? JSON.parse(readFileSync(srcCf, 'utf8'))[basename(file)] : null;
  if (found?.license) { credits[name] = { kind: 'openverse', ...found, setAt: new Date().toISOString() }; writeFileSync(creditsPath(base), JSON.stringify(credits, null, 1)); return join(base, 'assets', name); }
  credits[name] = { kind, source: source || (kind === 'user' ? 'provided by the author' : ''), ...(prompt ? { prompt } : {}), setAt: new Date().toISOString() };
  writeFileSync(creditsPath(base), JSON.stringify(credits, null, 1));
  return join(base, 'assets', name);
}

/** Generate placeholders with an OpenAI-compatible Images API (OPENAI_API_KEY, optional OPENAI_BASE_URL). */
export async function genSlots(intentPath, { only = null, model = process.env.FIGWISH_IMAGE_MODEL || 'gpt-image-2', force = false, log = console.log } = {}) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('没有 OPENAI_API_KEY。可以：设置环境变量后重试；或让带生图工具的 Agent 按 assets/REQUESTS.md 生成后用 figwish asset set … --generated 放入；或直接放入自己的素材');
  const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const done = [];
  for (const s of listSlots(intentPath)) {
    if (only && s.slot !== only) continue;
    if (s.status !== 'missing' && !force) { log(`  · ${s.slot} 已有素材（${s.status}），跳过（--force 覆盖）`); continue; }
    log(`  生成 ${s.slot} …`);
    const res = await fetch(`${baseUrl}/images/generations`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, prompt: s.fullPrompt, size: '1024x1024', n: 1 }), signal: AbortSignal.timeout(300000),
    });
    if (!res.ok) { log(`  ✗ ${s.slot}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`); continue; }
    const j = await res.json();
    const d = j.data?.[0];
    let buf = d?.b64_json ? Buffer.from(d.b64_json, 'base64') : d?.url ? Buffer.from(await (await fetch(d.url)).arrayBuffer()) : null;
    if (!buf) { log(`  ✗ ${s.slot}: 接口没有返回图片`); continue; }
    const tmp = join(dirname(resolve(intentPath)), 'assets', `.${s.slot}.gen.png`);
    mkdirSync(dirname(tmp), { recursive: true });
    writeFileSync(tmp, buf);
    const out = await setSlot(intentPath, s.slot, tmp, { kind: 'generated', source: model, prompt: s.fullPrompt });
    unlinkSync(tmp);
    done.push(out);
    log(`  ✓ ${s.slot} → ${out}（AI 生成占位图）`);
  }
  return done;
}
