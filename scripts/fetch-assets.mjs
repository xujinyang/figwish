// Rebuild assets/icons from public, permissively licensed icon sets.
//   node scripts/fetch-assets.mjs
// Fluent UI Emoji (flat, colour)  — MIT, © Microsoft Corporation — https://github.com/microsoft/fluentui-emoji
// Tabler Icons (outline, mono)    — MIT, © Paweł Kuna          — https://github.com/tabler/tabler-icons
// Every icon keeps its source and license in assets/icons/manifest.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'assets', 'icons');

// name -> Fluent emoji folder (flat). "@" marks the Default/ skin-tone subfolder.
const FLUENT = {
  // people & agents
  person: '@Person', man: '@Man', woman: '@Woman', user: 'Bust in silhouette', users: 'Busts in silhouette',
  'speaking-head': 'Speaking head', 'raising-hand': '@Person raising hand', technologist: '@Woman technologist',
  scientist: '@Woman scientist', teacher: '@Woman teacher', student: '@Woman student', 'office-worker': '@Man office worker',
  doctor: '@Health worker', worker: '@Factory worker', farmer: '@Farmer', detective: '@Detective', walking: '@Person walking facing right',
  running: '@Person running facing right', 'thumbs-up': '@Thumbs up', 'thumbs-down': '@Thumbs down', writing: '@Writing hand',
  pointing: '@Backhand index pointing right', robot: 'Robot', 'robot-arm': 'Mechanical arm', 'robot-leg': 'Mechanical leg', brain: 'Brain',
  // documents & data
  document: 'Page facing up', page: 'Page with curl', memo: 'Memo', scroll: 'Scroll', book: 'Open book', books: 'Books', notebook: 'Notebook',
  ledger: 'Ledger', clipboard: 'Clipboard', folder: 'File folder', 'open-folder': 'Open file folder', 'file-cabinet': 'File cabinet',
  'card-box': 'Card file box', 'index-dividers': 'Card index dividers', bookmark: 'Bookmark tabs', notepad: 'Spiral notepad', label: 'Label',
  package: 'Package', 'bar-chart': 'Bar chart', 'chart-up': 'Chart increasing', 'chart-down': 'Chart decreasing', abacus: 'Abacus',
  letters: 'Input latin letters', numbers: 'Input numbers', symbols: 'Input symbols', 'floppy-disk': 'Floppy disk', disk: 'Computer disk', dvd: 'Optical disk',
  // media & sensing
  image: 'Framed picture', camera: 'Camera', 'camera-flash': 'Camera with flash', 'video-camera': 'Video camera', 'movie-camera': 'Movie camera',
  film: 'Film frames', clapper: 'Clapper board', microphone: 'Microphone', 'studio-mic': 'Studio microphone', speaker: 'Speaker high volume',
  headphone: 'Headphone', music: 'Musical notes', eye: 'Eye', ear: '@Ear', television: 'Television', palette: 'Artist palette', paintbrush: 'Paintbrush',
  // dialogue & reasoning
  speech: 'Speech balloon', thought: 'Thought balloon', 'anger-bubble': 'Right anger bubble', question: 'Red question mark', idea: 'Light bulb',
  sparkles: 'Sparkles', star: 'Star', 'glowing-star': 'Glowing star', target: 'Bullseye', trophy: 'Trophy', puzzle: 'Puzzle piece', dice: 'Game die',
  joystick: 'Joystick', 'video-game': 'Video game', check: 'Check mark button', cross: 'Cross mark', warning: 'Warning', 'no-entry': 'No entry',
  prohibited: 'Prohibited', 'stop-sign': 'Stop sign', repeat: 'Repeat button', shuffle: 'Shuffle tracks button', refresh: 'Counterclockwise arrows button',
  recycle: 'Recycling symbol', balance: 'Balance scale', hourglass: 'Hourglass done', stopwatch: 'Stopwatch', timer: 'Timer clock', bell: 'Bell',
  // compute & tools
  laptop: 'Laptop', desktop: 'Desktop computer', phone: 'Mobile phone', keyboard: 'Keyboard', mouse: 'Computer mouse', gear: 'Gear',
  tools: 'Hammer and wrench', wrench: 'Wrench', toolbox: 'Toolbox', 'nut-bolt': 'Nut and bolt', ruler: 'Straight ruler', 'triangle-ruler': 'Triangular ruler',
  link: 'Link', lock: 'Locked', key: 'Key', shield: 'Shield', magnet: 'Magnet', battery: 'Battery', plug: 'Electric plug', lightning: 'High voltage',
  globe: 'Globe with meridians', antenna: 'Antenna bars', 'satellite-dish': 'Satellite antenna', satellite: 'Satellite', cloud: 'Cloud',
  fire: 'Fire', snowflake: 'Snowflake', droplet: 'Droplet', wave: 'Water wave', sun: 'Sun', pin: 'Round pushpin', pushpin: 'Pushpin',
  // science & medicine
  atom: 'Atom symbol', dna: 'Dna', microscope: 'Microscope', telescope: 'Telescope', 'test-tube': 'Test tube', 'petri-dish': 'Petri dish',
  alembic: 'Alembic', pill: 'Pill', syringe: 'Syringe', stethoscope: 'Stethoscope', xray: 'X-ray', thermometer: 'Thermometer', lungs: 'Lungs',
  heart: 'Anatomical heart', tooth: 'Tooth', bone: 'Bone', footprints: 'Footprints', 'graduation-cap': 'Graduation cap',
  // world & scenes
  car: 'Automobile', 'car-front': 'Oncoming automobile', truck: 'Delivery truck', helicopter: 'Helicopter', 'traffic-light': 'Vertical traffic light',
  road: 'Motorway', railway: 'Railway track', city: 'Cityscape', building: 'Office building', house: 'House', bank: 'Bank', 'shopping-cart': 'Shopping cart',
  money: 'Money bag', map: 'World map', mountain: 'Mountain', 'snow-mountain': 'Snow-capped mountain', landscape: 'Sunrise over mountains', park: 'National park',
};

// Monochrome technical glyphs, recoloured to the node's tone at render time.
const TABLER = [
  'database', 'server', 'cpu', 'stack-2', 'stack-3', 'layers-subtract', 'box', 'cube', 'cube-3d-sphere', 'cylinder', 'vector', 'vector-triangle',
  'grid-dots', 'table', 'filter', 'adjustments', 'chart-dots', 'chart-line', 'chart-bar', 'chart-scatter', 'chart-histogram', 'binary-tree',
  'binary-tree-2', 'hierarchy', 'hierarchy-2', 'sitemap', 'affiliate', 'topology-star-3', 'network', 'route', 'git-merge', 'git-branch', 'arrows-split',
  'arrows-join', 'arrows-shuffle', 'arrow-loop-right', 'refresh', 'repeat', 'search', 'zoom-scan', 'scan', 'focus-2', 'eye', 'photo', 'photo-scan',
  'video', 'movie', 'microphone', 'wave-sine', 'wave-square', 'volume', 'file-text', 'file-code', 'code', 'braces', 'brackets', 'terminal-2',
  'message', 'messages', 'message-chatbot', 'robot', 'brain', 'bulb', 'sparkles', 'wand', 'math-function', 'math', 'sum', 'percentage', 'scale',
  'target', 'trophy', 'checks', 'circle-check', 'circle-x', 'alert-triangle', 'lock', 'key', 'shield-check', 'user', 'users', 'world', 'map-pin',
  'map', 'car', 'drone', 'building', 'home', 'tree', 'mountain', 'sun', 'cloud', 'flame', 'snowflake', 'atom', 'dna', 'microscope', 'heartbeat',
  'clock', 'hourglass', 'calendar', 'settings', 'tool', 'puzzle', 'link', 'plug', 'bolt', 'battery', 'device-desktop', 'device-laptop', 'device-mobile',
  'world-www', 'api', 'cloud-computing', 'tournament', 'list-details', 'list-numbers', 'layout-grid', 'components', 'shape', 'polygon', 'point',
  'line', 'ruler', 'crop', 'mask', 'blur', 'contrast', 'color-swatch', 'texture', 'ripple', 'gauge', 'ladder', 'stairs', 'versions', 'replace',
];

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (r.ok) return await r.text(); if (r.status === 404) return null; } catch {}
    await new Promise((s) => setTimeout(s, 800));
  }
  return null;
}

const slug = (s) => s.toLowerCase().replace(/ /g, '_');
const clean = (svg) => svg.replace(/<\?xml[^>]*>/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim();

mkdirSync(join(OUT, 'color'), { recursive: true });
mkdirSync(join(OUT, 'line'), { recursive: true });
const manifest = { color: {}, line: {} };
const missing = [];
for (const [name, folder] of Object.entries(FLUENT)) {
  const def = folder.startsWith('@'), f = def ? folder.slice(1) : folder;
  const path = `assets/${f}/${def ? 'Default/' : ''}Flat/${slug(f)}_flat${def ? '_default' : ''}.svg`;
  const svg = await get(`https://cdn.jsdelivr.net/gh/microsoft/fluentui-emoji@main/${encodeURI(path)}`);
  if (!svg) { missing.push(name); continue; }
  writeFileSync(join(OUT, 'color', `${name}.svg`), clean(svg));
  manifest.color[name] = { source: 'Fluent UI Emoji', path, license: 'MIT' };
}
for (const name of TABLER) {
  const svg = await get(`https://cdn.jsdelivr.net/npm/@tabler/icons@3.19.0/icons/outline/${name}.svg`);
  if (!svg) { missing.push(`line:${name}`); continue; }
  writeFileSync(join(OUT, 'line', `${name}.svg`), clean(svg));
  manifest.line[name] = { source: 'Tabler Icons 3.19.0', path: `icons/outline/${name}.svg`, license: 'MIT' };
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`color ${Object.keys(manifest.color).length}, line ${Object.keys(manifest.line).length}, missing: ${missing.join(', ') || 'none'}`);
