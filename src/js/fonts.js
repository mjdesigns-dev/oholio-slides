/* Oholio Slides — fonts: the same bundled families as Oholio Design, every font installed on this computer,
   and the font picker */
'use strict';

const BUNDLED_FONTS = [
  { name: 'Plus Jakarta Sans', cat: 'sans', weights: [400, 500, 600, 700, 800] },
  { name: 'Montserrat', cat: 'sans', weights: [400, 700, 900] },
  { name: 'Poppins', cat: 'sans', weights: [400, 600, 800] },
  { name: 'Inter', cat: 'sans', weights: [400, 600, 800] },
  { name: 'Raleway', cat: 'sans', weights: [400, 700, 900] },
  { name: 'Lato', cat: 'sans', weights: [400, 700, 900] },
  { name: 'Nunito', cat: 'sans', weights: [400, 800] },
  { name: 'Rubik', cat: 'sans', weights: [400, 700, 900] },
  { name: 'Josefin Sans', cat: 'sans', weights: [400, 700] },
  { name: 'Sora', cat: 'sans', weights: [400, 700] },
  { name: 'Space Grotesk', cat: 'sans', weights: [400, 700] },
  { name: 'Space Mono', cat: 'sans', weights: [400, 700] },
  { name: 'Unbounded', cat: 'display', weights: [400, 700] },
  { name: 'Syne', cat: 'display', weights: [700, 800] },
  { name: 'Big Shoulders Display', cat: 'display', weights: [700, 900] },
  { name: 'Bebas Neue', cat: 'display', weights: [400] },
  { name: 'Anton', cat: 'display', weights: [400] },
  { name: 'Oswald', cat: 'display', weights: [400, 700] },
  { name: 'Archivo Black', cat: 'display', weights: [400] },
  { name: 'Righteous', cat: 'display', weights: [400] },
  { name: 'Instrument Serif', cat: 'serif', weights: [400] },
  { name: 'Playfair Display', cat: 'serif', weights: [400, 700, 900] },
  { name: 'Bodoni Moda', cat: 'serif', weights: [400, 700, 900] },
  { name: 'DM Serif Display', cat: 'serif', weights: [400] },
  { name: 'Abril Fatface', cat: 'serif', weights: [400] },
  { name: 'Cinzel', cat: 'serif', weights: [400, 700] },
  { name: 'Lora', cat: 'serif', weights: [400, 700] },
  { name: 'Merriweather', cat: 'serif', weights: [400, 700] },
  { name: 'Pacifico', cat: 'script', weights: [400] },
  { name: 'Great Vibes', cat: 'script', weights: [400] },
  { name: 'Dancing Script', cat: 'script', weights: [400, 700] },
  { name: 'Caveat', cat: 'script', weights: [400, 700] },
  { name: 'Permanent Marker', cat: 'script', weights: [400] },
];
const CAT_FALLBACK = { sans: 'system-ui, sans-serif', display: 'Impact, system-ui, sans-serif', serif: 'Georgia, serif', script: 'cursive', local: 'system-ui, sans-serif' };
const WEIGHT_NAMES = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };

const Fonts = {
  local: new Map(),
  localState: 'idle',
  extra: [],
};
function fontInfo(name) {
  const b = BUNDLED_FONTS.find((f) => f.name === name) || Fonts.extra.find((f) => f.name === name);
  if (b) return b;
  const l = Fonts.local.get(name);
  if (l) return { name, cat: 'local', weights: [...l.weights].sort((a, c) => a - c), local: true, italic: l.italic };
  return { name, cat: 'local', weights: [400, 700] };
}
function fontFallback(name) { return CAT_FALLBACK[fontInfo(name).cat] || CAT_FALLBACK.sans; }
const fontStack = (name) => `"${String(name || 'Plus Jakarta Sans').replace(/"/g, '')}", ${fontFallback(name)}`;
function styleToWeight(style) {
  const s = String(style || '').toLowerCase().replace(/[\s_-]/g, '');
  if (/hairline|thin/.test(s)) return 100;
  if (/extralight|ultralight/.test(s)) return 200;
  if (/semibold|demibold|demi/.test(s)) return 600;
  if (/extrabold|ultrabold/.test(s)) return 800;
  if (/extrablack|ultrablack|black|heavy|ultra/.test(s)) return 900;
  if (/light/.test(s)) return 300;
  if (/bold/.test(s)) return 700;
  if (/medium/.test(s)) return 500;
  return 400;
}
async function loadLocalFonts() {
  if (!window.queryLocalFonts) { Fonts.localState = 'unsupported'; return false; }
  if (Fonts.localState === 'ready') return true;
  Fonts.localState = 'loading';
  try {
    const faces = await window.queryLocalFonts();
    const map = new Map();
    for (const f of faces) {
      const fam = f.family;
      if (!fam || fam.startsWith('.') || fam.startsWith('#')) continue;
      const e = map.get(fam) || { weights: new Set(), italic: false };
      const italic = /italic|oblique/i.test(f.style);
      if (italic) e.italic = true; else e.weights.add(styleToWeight(f.style));
      map.set(fam, e);
    }
    for (const [, e] of map) if (!e.weights.size) e.weights.add(400);
    Fonts.local = new Map([...map.entries()].sort((a, b) => a[0].localeCompare(b[0])));
    Fonts.localState = 'ready';
    return true;
  } catch (_) { Fonts.localState = 'denied'; return false; }
}
const _mc = document.createElement('canvas').getContext('2d');
function fontIsAvailable(name) {
  const probe = 'mmmmmmmmmmlli1WQ@#';
  return ['monospace', 'serif', 'sans-serif'].some((g) => {
    _mc.font = `48px ${g}`; const base = _mc.measureText(probe).width;
    _mc.font = `48px "${name}", ${g}`; return _mc.measureText(probe).width !== base;
  });
}
/* Satoshi (the Oholio interface font): the installed copy if there is one, otherwise fetched once from Fontshare */
async function initBrandFont() {
  if (fontIsAvailable('Satoshi')) { addExtraFont('Satoshi', [300, 400, 500, 700, 900]); document.documentElement.classList.add('has-satoshi'); return; }
  if (!Native?.getBrandFont) return;
  try {
    const res = await Native.getBrandFont();
    if (!res?.cssUrl) return;
    const link = el('link', { rel: 'stylesheet', href: res.cssUrl });
    await new Promise((r) => { link.onload = r; link.onerror = r; document.head.append(link); setTimeout(r, 4000); });
    await Promise.all([400, 500, 700, 900].map((w) => document.fonts.load(`${w} 16px Satoshi`).catch(() => null)));
    if (fontIsAvailable('Satoshi')) { addExtraFont('Satoshi', [300, 400, 500, 700, 900]); document.documentElement.classList.add('has-satoshi'); }
  } catch (_) { /* stays on the fallback interface font */ }
}
function addExtraFont(name, weights) {
  if (!Fonts.extra.some((f) => f.name === name) && !BUNDLED_FONTS.some((f) => f.name === name)) Fonts.extra.push({ name, cat: 'sans', weights });
}
function recentFonts() { return store.get('recentFonts', []); }
function pushRecentFont(name) { store.set('recentFonts', [name, ...recentFonts().filter((f) => f !== name)].slice(0, 6)); }

/* the font menu (same as Oholio Design's) */
async function openFontMenu(anchor, current, choose, docFonts = []) {
  const wrap = el('div', { class: 'font-menu' });
  const search = el('input', { type: 'search', class: 'font-search', placeholder: 'Search fonts', 'aria-label': 'Search fonts', spellcheck: 'false' });
  const list = el('div', { class: 'font-list', role: 'listbox' });
  wrap.append(el('div', { class: 'font-search-wrap', html: icon('search', 15) }, search), list);
  const pop = openPopover(anchor, wrap, { cls: 'pop-fonts', width: 300 });
  const row = (name, sub) => {
    const r = el('button', { class: 'font-row' + (name === current ? ' on' : ''), role: 'option', 'data-font': name },
      el('span', { class: 'font-row-name', style: { fontFamily: fontStack(name) } }, name),
      sub ? el('span', { class: 'font-row-sub' }, sub) : null);
    r.addEventListener('click', () => { choose(name); pushRecentFont(name); closePopover(); });
    return r;
  };
  const render = () => {
    const q = search.value.trim().toLowerCase();
    const match = (n) => !q || n.toLowerCase().includes(q);
    list.innerHTML = '';
    const sec = (title, names, subFn) => {
      const items = [...new Set(names)].filter(match);
      if (!items.length) return;
      list.append(el('div', { class: 'font-sec' }, title));
      for (const n of items) list.append(row(n, subFn?.(n)));
    };
    if (!q) {
      sec('In this presentation', docFonts);
      sec('Recently used', recentFonts());
    }
    const wc = (n) => { const w = fontInfo(n).weights.length; return w > 1 ? `${w} weights` : ''; };
    sec('Oholio fonts', [...Fonts.extra.map((f) => f.name), ...BUNDLED_FONTS.map((f) => f.name)], wc);
    const localNames = [...Fonts.local.keys()].filter((n) => !BUNDLED_FONTS.some((b) => b.name === n));
    if (Fonts.localState === 'ready') sec(`On this computer · ${localNames.length}`, localNames, wc);
    else if (!q) {
      const txt = Fonts.localState === 'loading' ? 'Loading your installed fonts…'
        : Fonts.localState === 'denied' ? 'Oholio Slides wasn’t allowed to read your installed fonts.'
        : Fonts.localState === 'unsupported' ? 'Installed fonts aren’t available here.'
        : 'Show fonts installed on this computer';
      const b = el('button', { class: 'font-local-btn', disabled: Fonts.localState !== 'idle' && Fonts.localState !== 'denied' }, txt);
      b.addEventListener('click', async () => { Fonts.localState = 'idle'; b.textContent = 'Loading your installed fonts…'; await loadLocalFonts(); render(); });
      list.append(b);
    }
    if (!list.querySelector('.font-row')) list.append(el('div', { class: 'empty' }, `No fonts match “${search.value}”.`));
  };
  search.addEventListener('input', render);
  search.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { const first = list.querySelector('.font-row'); if (first) first.click(); }
    if (e.key === 'Escape') closePopover();
  });
  render();
  setTimeout(() => { search.focus(); list.querySelector('.font-row.on')?.scrollIntoView({ block: 'center' }); }, 20);
  if (Fonts.localState === 'idle' && window.queryLocalFonts) { await loadLocalFonts(); if (pop.isConnected) render(); }
}
