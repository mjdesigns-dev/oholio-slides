/* Oholio Slides — the presentation model: slides, elements, themes, layouts, pictures and videos, undo */
'use strict';

const PT = 2;               // 1 pt of text = 2 slide pixels (a 1920-wide slide exports as a 13.33-inch PowerPoint slide)
const DOC_VERSION = 1;

const SIZES = [
  { id: 'wide', name: 'Widescreen', ratio: '16:9', w: 1920, h: 1080, icon: 'wide' },
  { id: 'standard', name: 'Standard', ratio: '4:3', w: 1440, h: 1080, icon: 'standard' },
  { id: 'square', name: 'Square', ratio: '1:1', w: 1080, h: 1080, icon: 'square' },
  { id: 'portrait', name: 'Portrait', ratio: '4:5', w: 1080, h: 1350, icon: 'portrait' },
  { id: 'story', name: 'Story', ratio: '9:16', w: 1080, h: 1920, icon: 'story' },
];

/* ---------- themes: colors and fonts that layouts and "Apply to all slides" use ---------- */
const THEMES = [
  { id: 'oholio', name: 'Light', bg: { type: 'color', color: '#ffffff' }, title: '#17161d', text: '#3d3b4a', accent: '#7c3aed', heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans', hw: 800 },
  { id: 'dark', name: 'Dark', bg: { type: 'color', color: '#111016' }, title: '#ffffff', text: '#c9c7d6', accent: '#a78bfa', heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans', hw: 800 },
  { id: 'violet', name: 'Violet Night', bg: { type: 'linear', from: '#1a1033', to: '#3b1d8f', angle: 135 }, title: '#ffffff', text: '#ddd3ff', accent: '#c084fc', heading: 'Plus Jakarta Sans', body: 'Plus Jakarta Sans', hw: 800 },
  { id: 'midnight', name: 'Midnight', bg: { type: 'color', color: '#0f0f14' }, title: '#ffffff', text: '#b9b8c6', accent: '#8b5cf6', heading: 'Montserrat', body: 'Inter', hw: 900 },
  { id: 'sunday', name: 'Sunday', bg: { type: 'color', color: '#f7f1e8' }, title: '#2b2118', text: '#5b4a3c', accent: '#b45309', heading: 'Playfair Display', body: 'Lato', hw: 700 },
  { id: 'ocean', name: 'Ocean', bg: { type: 'linear', from: '#0b3d91', to: '#1e88e5', angle: 160 }, title: '#ffffff', text: '#dbeafe', accent: '#7dd3fc', heading: 'Montserrat', body: 'Lato', hw: 700 },
  { id: 'bold', name: 'Bold', bg: { type: 'color', color: '#111111' }, title: '#ffffff', text: '#d4d4d4', accent: '#facc15', heading: 'Bebas Neue', body: 'Inter', hw: 400 },
  { id: 'forest', name: 'Forest', bg: { type: 'color', color: '#10261b' }, title: '#f1f5ef', text: '#c8d6cb', accent: '#7bd389', heading: 'DM Serif Display', body: 'Inter', hw: 400 },
  { id: 'paper', name: 'Paper', bg: { type: 'color', color: '#fafaf7' }, title: '#111827', text: '#4b5563', accent: '#0ea5e9', heading: 'Instrument Serif', body: 'Inter', hw: 400 },
  { id: 'sunrise', name: 'Sunrise', bg: { type: 'linear', from: '#ff9a62', to: '#ff4f81', angle: 135 }, title: '#ffffff', text: '#fff1ea', accent: '#fff3b0', heading: 'Poppins', body: 'Poppins', hw: 800 },
];
const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];
/* text colors that read well on a background: dark text on light slides, light text on dark ones */
function bgIsDark(bg) {
  if (!bg) return false;
  if (bg.type === 'image') return true; // words on photos are usually white
  const c = bg.type === 'linear' || bg.type === 'radial' ? bg.from : bg.color;
  return luminance(c || '#ffffff') < 0.45;
}
function themeForBg(bg) { return themeById(bgIsDark(bg) ? 'dark' : 'oholio'); }
/* new presentations start with white slides in light mode and dark slides in dark mode */
function startTheme() { return Theme.resolved() === 'dark' ? 'dark' : 'oholio'; }

function defaultTextStyle(over = {}) {
  return { font: 'Plus Jakarta Sans', size: 24, weight: 400, italic: false, underline: false, strike: false, color: '#17161d', align: 'left', valign: 'top', lh: 1.25, ls: 0, caps: 'none', ...over };
}
const paraHtml = (text, attrs = '') => String(text ?? '').split('\n').map((line) => `<p${attrs}>${esc(line) || '<br>'}</p>`).join('');

/* ---------- elements ---------- */
function baseEl(type, x, y, w, h, extra = {}) {
  return { id: uid('e'), type, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), rot: 0, opacity: 1, ...extra };
}
function makeText(x, y, w, h, text, style = {}, extra = {}) {
  return baseEl('text', x, y, w, h, { html: typeof text === 'string' && text.startsWith('<') ? text : paraHtml(text), style: defaultTextStyle(style), autoH: true, pad: 0, fill: null, ...extra });
}
function makeShape(shape, x, y, w, h, extra = {}) {
  return baseEl('shape', x, y, w, h, {
    shape, fill: { type: 'solid', color: '#8b5cf6' }, stroke: { color: '#5b21d6', width: 0, dash: 'solid' }, radius: shape === 'roundRect' ? 32 : 0,
    html: '', style: defaultTextStyle({ color: '#ffffff', align: 'center', valign: 'middle', size: 24 }), pad: 24, ...extra,
  });
}
function makeLine(x1, y1, x2, y2, extra = {}) {
  return { id: uid('e'), type: 'line', x1, y1, x2, y2, stroke: { color: '#17161d', width: 6, dash: 'solid' }, start: 'none', end: 'none', opacity: 1, ...extra };
}
function makeImage(media, x, y, w, h, extra = {}) {
  return baseEl('image', x, y, w, h, { media, fit: { zoom: 1, cx: 0.5, cy: 0.5 }, radius: 0, mask: 'none', stroke: { color: '#ffffff', width: 0 }, filter: {}, ...extra });
}
function makeVideo(media, x, y, w, h, extra = {}) {
  return baseEl('video', x, y, w, h, { media, fit: { zoom: 1, cx: 0.5, cy: 0.5 }, radius: 0, autoplay: true, loop: false, muted: false, ...extra });
}
function makeTable(rows, cols, x, y, w, h, style = {}) {
  const cells = [];
  for (let r = 0; r < rows; r++) { const row = []; for (let c = 0; c < cols; c++) row.push({ html: r === 0 ? `<p>Heading ${c + 1}</p>` : '<p><br></p>' }); cells.push(row); }
  return baseEl('table', x, y, w, h, {
    cells, colW: Array(cols).fill(1 / cols),
    style: { font: 'Plus Jakarta Sans', size: 18, color: '#17161d', header: true, headerFill: '#7c3aed', headerColor: '#ffffff', band: true, bandFill: '#f3eefe', fill: '#ffffff', border: '#e2dcef', borderW: 2, align: 'left', ...style },
  });
}
function makeChart(chart, x, y, w, h, extra = {}) {
  return baseEl('chart', x, y, w, h, {
    chart, cats: ['Jan', 'Feb', 'Mar', 'Apr'],
    series: [{ name: 'Series 1', values: [12, 19, 14, 24], color: '#7c3aed' }, { name: 'Series 2', values: [8, 11, 16, 13], color: '#c084fc' }],
    style: { font: 'Plus Jakarta Sans', size: 14, color: '#3d3b4a', legend: true, labels: false, grid: true },
    ...extra,
  });
}
function makeIcon(icon, x, y, size, color = '#7c3aed') {
  return baseEl('icon', x, y, size, size * (icon.height / icon.width || 1), { body: icon.body, vb: [icon.width, icon.height], color, name: icon.id || 'Icon' });
}

/* the box an element covers (lines are stored by their two ends) */
function elBox(e) {
  if (e.type === 'line') {
    const x = Math.min(e.x1, e.x2), y = Math.min(e.y1, e.y2);
    return { x, y, w: Math.max(1, Math.abs(e.x2 - e.x1)), h: Math.max(1, Math.abs(e.y2 - e.y1)) };
  }
  return { x: e.x, y: e.y, w: e.w, h: e.h };
}
function moveEl(e, dx, dy) {
  if (e.type === 'line') { e.x1 += dx; e.x2 += dx; e.y1 += dy; e.y2 += dy; }
  else { e.x += dx; e.y += dy; }
}
function setElBox(e, b) {
  if (e.type === 'line') {
    const o = elBox(e);
    const sx = o.w > 1 ? b.w / o.w : 1, sy = o.h > 1 ? b.h / o.h : 1;
    e.x1 = b.x + (e.x1 - o.x) * sx; e.x2 = b.x + (e.x2 - o.x) * sx;
    e.y1 = b.y + (e.y1 - o.y) * sy; e.y2 = b.y + (e.y2 - o.y) * sy;
    return;
  }
  e.x = b.x; e.y = b.y; e.w = Math.max(4, b.w); e.h = Math.max(4, b.h);
}
const ELEMENT_NAMES = { text: 'Text', shape: 'Shape', line: 'Line', image: 'Picture', video: 'Video', table: 'Table', chart: 'Chart', icon: 'Element' };
function elLabel(e) {
  if (e.name) return e.name;
  if ((e.type === 'text' || e.type === 'shape') && e.html) {
    const t = htmlToText(e.html).trim().split('\n')[0];
    if (t) return t.slice(0, 40);
  }
  if (e.type === 'image' && !e.media) return 'Picture placeholder';
  return ELEMENT_NAMES[e.type] || 'Element';
}
const _tdiv = document.createElement('div');
function htmlToText(html) {
  _tdiv.innerHTML = String(html || '').replace(/<\/p>/g, '</p>\n').replace(/<br\s*\/?>/g, '\n');
  return _tdiv.textContent.replace(/\n{2,}/g, '\n').replace(/\n$/, '');
}

/* ---------- slides ---------- */
function newSlide(doc, layout = 'content', theme = null) {
  const t = theme || themeById(doc.theme?.id);
  const s = { id: uid('s'), bg: deepClone(t.bg), els: [], anims: [], transition: { type: 'none', dur: 600, dir: 'left' }, advance: 0, notes: '' };
  s.els = layoutElements(layout, doc.size.w, doc.size.h, t);
  return s;
}
function layoutElements(layout, W, H, t) {
  const m = Math.round(Math.min(W, H) * 0.083);
  const title = (x, y, w, txt, size = 44, align = 'left', h = size * PT * 1.3) => makeText(x, y, w, h, txt, { font: t.heading, size, weight: t.hw, color: t.title, align, lh: 1.1 }, { role: 'title', ph: 'Add a title' });
  const body = (x, y, w, h, txt, size = 22, align = 'left', bullets = false) => makeText(x, y, w, h, bullets ? txt.split('\n').map((l) => `<p data-b="bullet">${esc(l)}</p>`).join('') : txt, { font: t.body, size, weight: 400, color: t.text, align, lh: 1.4 }, { role: 'body', ph: 'Add text', autoH: !bullets });
  const portrait = H > W * 1.05;
  switch (layout) {
    case 'title': {
      const big = portrait ? 56 : 66;
      const tt = title(m, H * 0.34, W - m * 2, 'Presentation title', big, 'center');
      const sub = body(m * 2, tt.y + tt.h + 24, W - m * 4, 60, 'Subtitle or presenter name', 26, 'center');
      sub.role = 'subtitle';
      return [tt, sub];
    }
    case 'section': {
      const bar = makeShape('rect', m, H * 0.42 - 26, 120, 10, { fill: { type: 'solid', color: t.accent }, stroke: { color: t.accent, width: 0 }, role: 'accent' });
      const tt = title(m, H * 0.42, W - m * 2, 'Section title', portrait ? 52 : 60, 'left');
      const sub = body(m, tt.y + tt.h + 16, W * 0.6, 50, 'A short description of this section', 24);
      sub.role = 'subtitle';
      return [bar, tt, sub];
    }
    case 'two': {
      const tt = title(m, m, W - m * 2, 'Slide title', 40);
      const gap = Math.round(m * 0.6), cw = (W - m * 2 - gap) / 2, top = tt.y + tt.h + 40, ch = H - top - m;
      return [tt, body(m, top, cw, ch, 'First point\nSecond point\nThird point', 22, 'left', true), body(m + cw + gap, top, cw, ch, 'First point\nSecond point\nThird point', 22, 'left', true)];
    }
    case 'imageText': {
      if (portrait) {
        const img = makeImage(null, 0, 0, W, H * 0.48, { role: 'picture' });
        const tt = title(m, H * 0.48 + m * 0.7, W - m * 2, 'Slide title', 40);
        return [img, tt, body(m, tt.y + tt.h + 24, W - m * 2, H * 0.3, 'Tell the story behind the picture in a sentence or two.', 22)];
      }
      const img = makeImage(null, 0, 0, Math.round(W * 0.48), H, { role: 'picture' });
      const x = W * 0.48 + m * 0.8, w = W - x - m;
      const tt = title(x, H * 0.3, w, 'Slide title', 40);
      return [img, tt, body(x, tt.y + tt.h + 24, w, H * 0.3, 'Tell the story behind the picture in a sentence or two.', 22)];
    }
    case 'quote': {
      const q = makeText(m * 1.5, H * 0.3, W - m * 3, H * 0.3, '“Write a quote or scripture verse here.”', { font: t.heading, size: portrait ? 40 : 46, weight: t.hw >= 700 ? 700 : 400, italic: false, color: t.title, align: 'center', lh: 1.25 }, { role: 'quote', ph: 'Add a quote' });
      const by = body(m * 2, q.y + q.h + 30, W - m * 4, 50, '— Name', 22, 'center');
      by.role = 'caption';
      return [q, by];
    }
    case 'big': {
      const n = makeText(m, H * 0.26, W - m * 2, H * 0.3, '87%', { font: t.heading, size: 120, weight: t.hw, color: t.accent, align: 'center', lh: 1 }, { role: 'title', ph: 'Add a number' });
      return [n, body(m * 2, n.y + n.h + 20, W - m * 4, 60, 'What this number means', 26, 'center')];
    }
    case 'blank': return [];
    case 'content':
    default: {
      const tt = title(m, m, W - m * 2, 'Slide title', 40);
      const top = tt.y + tt.h + 36;
      return [tt, body(m, top, W - m * 2, H - top - m, 'Your first point\nYour second point\nYour third point', 24, 'left', true)];
    }
  }
}
const LAYOUTS = [
  { id: 'title', name: 'Title', icon: 'title' },
  { id: 'content', name: 'Title and text', icon: 'list' },
  { id: 'section', name: 'Section', icon: 'section' },
  { id: 'two', name: 'Two columns', icon: 'columns' },
  { id: 'imageText', name: 'Picture and text', icon: 'imageText' },
  { id: 'quote', name: 'Quote or verse', icon: 'quote' },
  { id: 'big', name: 'Big number', icon: 'big' },
  { id: 'blank', name: 'Blank', icon: 'blank' },
];
function newDoc({ w = 1920, h = 1080, theme = startTheme() } = {}) {
  const t = themeById(theme);
  const doc = { v: DOC_VERSION, app: APP_NAME, size: { w, h }, theme: { id: t.id }, slides: [] };
  doc.slides.push(newSlide(doc, 'title', t));
  return doc;
}
function normalizeDoc(doc) {
  if (!doc || typeof doc !== 'object') throw new Error('This presentation can’t be read.');
  doc.v = doc.v || 1;
  doc.size = doc.size || { w: 1920, h: 1080 };
  doc.theme = doc.theme || { id: 'oholio' };
  doc.slides = Array.isArray(doc.slides) ? doc.slides : [];
  for (const s of doc.slides) {
    s.id = s.id || uid('s');
    s.els = Array.isArray(s.els) ? s.els : [];
    s.anims = Array.isArray(s.anims) ? s.anims.filter((a) => s.els.some((e) => e.id === a.el)) : [];
    s.transition = s.transition || { type: 'none', dur: 600, dir: 'left' };
    s.bg = s.bg || { type: 'color', color: '#ffffff' };
    s.notes = s.notes || '';
    for (const e of s.els) { e.id = e.id || uid('e'); if (e.opacity == null) e.opacity = 1; if (e.rot == null && e.type !== 'line') e.rot = 0; }
  }
  if (!doc.slides.length) doc.slides.push(newSlide(doc, 'blank'));
  return doc;
}
/* restyle a slide's texts and background for a theme (texts made by layouts know their role) */
function applyThemeToSlide(s, t) {
  s.bg = deepClone(t.bg);
  for (const e of s.els) {
    const st = e.style;
    if (e.type === 'text' && st) {
      const heading = e.role === 'title' || e.role === 'quote';
      st.font = heading ? t.heading : t.body;
      st.color = heading ? t.title : t.text;
      if (e.role === 'title' && e.style.color !== t.accent) st.weight = t.hw;
      if (e.html) e.html = e.html.replace(/\scolor:\s*[^;"]+;?/g, '').replace(/font-family:\s*[^;"]+;?/g, '');
    }
    if (e.role === 'accent' && e.fill) { e.fill.color = t.accent; if (e.stroke) e.stroke.color = t.accent; }
    if (e.type === 'table' && st) { st.font = t.body; st.headerFill = t.accent; st.color = t.text === '#3d3b4a' ? '#17161d' : st.color; }
    if (e.type === 'chart' && st) { st.font = t.body; st.color = luminance(t.bg.color || t.bg.from || '#ffffff') < 0.45 ? '#e9e7f3' : '#3d3b4a'; }
  }
}

/* ---------- pictures and videos ----------
   Kept once per presentation, named by their content (the same picture added twice is stored once).
   The window holds them as blob URLs; the bytes go to the app once so it can save them in the file. */
const Media = {
  map: new Map(),
  sent: new Set(),
  clear() { for (const m of this.map.values()) try { URL.revokeObjectURL(m.url); } catch (_) { /* gone */ } this.map.clear(); this.sent.clear(); },
  url(id) { return this.map.get(id)?.url || ''; },
  get(id) { return this.map.get(id) || null; },
  put(id, mime, bytes, sent = false) {
    if (this.map.has(id)) { if (sent) this.sent.add(id); return this.map.get(id); }
    const blob = new Blob([bytes], { type: mime });
    const m = { id, mime, bytes, url: URL.createObjectURL(blob), kind: mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : 'image', w: 0, h: 0 };
    this.map.set(id, m);
    if (sent) this.sent.add(id);
    return m;
  },
  async add(bytes, mime) {
    if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
    const id = 'm_' + (await sha1Hex(bytes)).slice(0, 20);
    const m = this.put(id, mime || 'application/octet-stream', bytes);
    if (!m.w) await this.measure(m);
    return id;
  },
  async measure(m) {
    try {
      if (m.kind === 'video') {
        await new Promise((res) => {
          const v = document.createElement('video');
          v.preload = 'metadata'; v.muted = true; v.src = m.url;
          v.onloadedmetadata = () => { m.w = v.videoWidth; m.h = v.videoHeight; m.dur = v.duration; res(); };
          v.onerror = () => res();
          setTimeout(res, 8000);
        });
      } else {
        const img = new Image();
        img.src = m.url;
        await img.decode();
        m.w = img.naturalWidth; m.h = img.naturalHeight;
      }
    } catch (_) { m.w = m.w || 800; m.h = m.h || 600; }
    return m;
  },
  load(list, sent = true) { for (const it of list || []) this.put(it.id, it.mime, it.data, sent); },
  async measureAll() { await Promise.all([...this.map.values()].filter((m) => !m.w).map((m) => this.measure(m))); },
  unsent(doc) {
    const refs = new Set(JSON.stringify(doc).match(/m_[a-z0-9]{6,64}/g) || []);
    return [...refs].filter((id) => this.map.has(id) && !this.sent.has(id)).map((id) => { const m = this.map.get(id); return { id, mime: m.mime, data: m.bytes }; });
  },
};
function mimeFromName(name) {
  const ext = String(name || '').split('.').pop().toLowerCase();
  return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', tif: 'image/tiff', tiff: 'image/tiff', emf: 'image/x-emf', wmf: 'image/x-wmf' }[ext] || '';
}

/* ---------- undo ---------- */
class History {
  constructor(limit = 120) { this.stack = []; this.i = -1; this.limit = limit; }
  reset(snap) { this.stack = [snap]; this.i = 0; }
  push(snap) {
    if (this.stack[this.i] === snap) return false;
    this.stack = this.stack.slice(0, this.i + 1);
    this.stack.push(snap);
    if (this.stack.length > this.limit) this.stack.shift();
    this.i = this.stack.length - 1;
    return true;
  }
  undo() { if (this.i <= 0) return null; this.i--; return this.stack[this.i]; }
  redo() { if (this.i >= this.stack.length - 1) return null; this.i++; return this.stack[this.i]; }
  get canUndo() { return this.i > 0; }
  get canRedo() { return this.i < this.stack.length - 1; }
}
