/* Oholio Slides — shared helpers, brand, icons, toasts, modals, popovers, menus */
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;
const uid = (p = '') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const APP_NAME = 'Oholio Slides';
const Native = window.oholio || null;
const isNative = () => !!Native;
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl+';
const QS = new URLSearchParams(location.search);
const MODE = QS.get('mode') || 'app';

/* the purple presentation icon, and the purples taken from it */
const BRAND = {
  mark: 'brand/logo-mark-ui.png',
  colors: { primary: '#7c3aed', secondary: '#9f5bfa', accent: '#c084fc', light: '#ede3ff', deep: '#5b21d6' },
};
const logoImg = (cls = 'logo-mark') => `<img class="${cls}" src="${BRAND.mark}" alt="" draggable="false">`;

function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) { if (sv == null) continue; if (sk.startsWith('--')) n.style.setProperty(sk, sv); else n.style[sk] = sv; }
    } else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (v === true) n.setAttribute(k, '');
    else n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    // icons come as SVG markup
    if (typeof kid === 'string' && kid.startsWith('<svg')) { n.insertAdjacentHTML('beforeend', kid); continue; }
    n.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return n;
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const deepClone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
function debounce(fn, ms) { let t; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.cancel = () => clearTimeout(t); f.flush = (...a) => { clearTimeout(t); fn(...a); }; return f; }
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- settings kept in this window (theme, recent fonts, zoom…) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('oslides:' + k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('oslides:' + k, JSON.stringify(v)); } catch (_) { /* storage unavailable */ } },
};

/* ---------- light and dark ---------- */
const Theme = {
  get() { return store.get('theme', 'system'); },
  apply(t = this.get()) {
    const r = document.documentElement;
    if (t === 'light' || t === 'dark') r.dataset.theme = t; else delete r.dataset.theme;
    r.dataset.resolved = this.resolved();
    document.dispatchEvent(new CustomEvent('themechange'));
  },
  set(t) { store.set('theme', t); this.apply(t); },
  resolved() { const t = this.get(); if (t === 'light' || t === 'dark') return t; return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; },
  toggle() { this.set(this.resolved() === 'dark' ? 'light' : 'dark'); },
};
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => Theme.apply());

/* ---------- icons: one 24px stroke set (shared with Oholio Design) ---------- */
const ICONS = {
  text: 'M5 7V4.5h14V7 M12 4.5v15 M9 19.5h6',
  media: 'M4 5h16v14H4z M4 16l4.5-4.5 4 4 3-3L20 17 M16 9.5a1.5 1.5 0 1 1-.01 0z',
  image: 'M4 5h16v14H4z M4 16l4.5-4.5 4 4 3-3L20 17 M16 9.5a1.5 1.5 0 1 1-.01 0z',
  video: 'M3.5 6h12v12h-12z M15.5 10.5l5-3v9l-5-3',
  shape: 'M3.5 10.5h8v8h-8z M21 8a4.5 4.5 0 1 1-9 0a4.5 4.5 0 1 1 9 0',
  elements: 'M7 3.5l4 7H3z M17.5 7a3.5 3.5 0 1 1-.01 0z M3.5 14.5h7v6h-7z M17.5 14l3.5 3.5-3.5 3.5-3.5-3.5z',
  sticker: 'M4 4h16v9l-7 7H4z M13 20v-4a3 3 0 0 1 3-3h4',
  chart: 'M4 20V10 M10 20V4 M16 20v-7 M3 20h18',
  table: 'M3.5 4.5h17v15h-17z M3.5 9.5h17 M3.5 14.5h17 M9.5 4.5v15 M15 4.5v15',
  link: 'M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2 M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2',
  line: 'M4 20L20 4',
  arrowLine: 'M4 20L20 4 M11 4h9v9',
  undo: 'M9 14L4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5 M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  eyeOff: 'M3 3l18 18 M10.6 5.1Q11.3 5 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1 M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6 M9.9 9.9a3 3 0 0 0 4.2 4.2',
  lock: 'M5 11h14v10H5z M8 11V7.5a4 4 0 0 1 8 0V11',
  unlock: 'M5 11h14v10H5z M8 11V7.5a4 4 0 0 1 7.6-1.8',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  pencil: 'M4 20h4L18.6 9.4a2.1 2.1 0 0 0-3-3L5 17v3z M13.8 8.2l3 3',
  duplicate: 'M8.5 8.5h11v11h-11z M15.5 8.5v-4h-11v11h4',
  trash: 'M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3',
  up: 'M12 19V5 M6 11l6-6 6 6',
  down: 'M12 5v14 M18 13l-6 6-6-6',
  download: 'M12 3.5v11.5 M7 10l5 5 5-5 M5 20.5h14',
  upload: 'M12 20.5V9 M7 14l5-5 5 5 M5 3.5h14',
  share: 'M12 3.5v12 M7.5 8L12 3.5 16.5 8 M5 12v8.5h14V12',
  arrowRight: 'M5 12h14 M13 6l6 6-6 6',
  arrowLeft: 'M19 12H5 M11 6l-6 6 6 6',
  sparkle: 'M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
  fit: 'M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5',
  tAlignL: 'M4 6h16 M4 10h10 M4 14h16 M4 18h10',
  tAlignC: 'M4 6h16 M7 10h10 M4 14h16 M7 18h10',
  tAlignR: 'M4 6h16 M10 10h10 M4 14h16 M10 18h10',
  tAlignJ: 'M4 6h16 M4 10h16 M4 14h16 M4 18h16',
  vTop: 'M4 4h16 M8 8h8 M8 12h8',
  vMid: 'M8 9h8 M8 15h8 M4 12h16',
  vBot: 'M4 20h16 M8 12h8 M8 16h8',
  listBullet: 'M9.5 6h10.5 M9.5 12h10.5 M9.5 18h10.5 M4 6a1 1 0 1 0 2 0a1 1 0 1 0-2 0 M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0 M4 18a1 1 0 1 0 2 0a1 1 0 1 0-2 0',
  listNum: 'M10 6h10 M10 12h10 M10 18h10 M4 4.5l1.5-1v5 M3.8 13.4a1.4 1.4 0 0 1 2.8.1c0 1.2-2.8 2-2.8 3.5h2.9',
  indentMore: 'M4 5h16 M11 10h9 M11 14h9 M4 19h16 M4 9.5l3.2 2.5L4 14.5',
  indentLess: 'M4 5h16 M11 10h9 M11 14h9 M4 19h16 M7.2 9.5L4 12l3.2 2.5',
  alignL: 'M4 3v18 M8 6.5h12v4H8z M8 13.5h7v4H8z',
  alignCH: 'M12 3v18 M5 6.5h14v4H5z M8 13.5h8v4H8z',
  alignR: 'M20 3v18 M4 6.5h12v4H4z M9 13.5h7v4H9z',
  alignT: 'M3 4h18 M6.5 8h4v12h-4z M13.5 8h4v7h-4z',
  alignCV: 'M3 12h18 M6.5 5h4v14h-4z M13.5 8h4v8h-4z',
  alignB: 'M3 20h18 M6.5 4h4v12h-4z M13.5 9h4v7h-4z',
  distH: 'M4 3v18 M20 3v18 M9.5 7h5v10h-5z',
  distV: 'M3 4h18 M3 20h18 M7 9.5h10v5H7z',
  flipH: 'M12 3v18 M8.5 7L3.5 12l5 5z M15.5 7l5 5-5 5z',
  flipV: 'M3 12h18 M7 8.5l5-5 5 5z M7 15.5l5 5 5-5z',
  front: 'M9 9h11v11H9z M4 15V4h11',
  back: 'M4 4h11v11H4z M9 20h11V9',
  close: 'M6 6l12 12 M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  sun: 'M12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8z M12 2.5v2 M12 19.5v2 M2.5 12h2 M19.5 12h2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M5.3 18.7l1.4-1.4 M17.3 6.7l1.4-1.4',
  folder: 'M3 6.5h6l2 2h10V19H3z',
  cloud: 'M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.6a4 4 0 0 1-.5 7.9z',
  cloudOk: 'M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.6a4 4 0 0 1-.5 7.9z M9.2 13.4l2 2 3.8-3.9',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z M17 21v-7H7v7 M7 3v5h8',
  back: 'M15 18l-6-6 6-6',
  cloudUp: 'M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 8.6a4 4 0 0 1-.5 7.9z M12 16v-5 M9.8 13l2.2-2.2 2.2 2.2',
  refresh: 'M20 11a8 8 0 0 0-14.3-4.9 M4 4.5v4h4 M4 13a8 8 0 0 0 14.3 4.9 M20 19.5v-4h-4',
  layers: 'M12 3.5l9 5-9 5-9-5z M3 13l9 5 9-5',
  search: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z M15.2 15.2L20 20',
  chevDown: 'M6 9l6 6 6-6',
  chevUp: 'M6 15l6-6 6 6',
  chevRight: 'M9 6l6 6-6 6',
  chevLeft: 'M15 6l-6 6 6 6',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  moreV: 'M12 5h.01 M12 12h.01 M12 19h.01',
  home: 'M3.5 11L12 4l8.5 7 M6 9.5V20h12V9.5',
  menu: 'M4 6.5h16 M4 12h16 M4 17.5h16',
  grid: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  list: 'M8.5 6h11.5 M8.5 12h11.5 M8.5 18h11.5 M4 6h.01 M4 12h.01 M4 18h.01',
  slides: 'M3 4.5h18v12H3z M8 20.5h8 M12 16.5v4',
  deck: 'M6 7.5h14v10H6z M3.5 5h14 M3.5 5v10',
  play: 'M7 4.5v15l12.5-7.5z',
  playCircle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M10 8.5v7l5.5-3.5z',
  pause: 'M7 5h3.5v14H7z M13.5 5H17v14h-3.5z',
  stop: 'M6 6h12v12H6z',
  present: 'M3 4h18 M4.5 4v10.5h15V4 M12 14.5V17 M8 20.5l4-3.5 4 3.5 M10 7.5v4.5l4-2.2z',
  phone: 'M7 2.5h10v19H7z M10.5 5.2h3 M11 18.5h2',
  monitor: 'M3 4.5h18v12H3z M8 20.5h8 M12 16.5v4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  palette: 'M12 3a9 9 0 1 0 0 18c1 0 1.6-.7 1.6-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.6-.4-1 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.4-4-7.9-9-7.9z M7.5 11.5a1 1 0 1 1-.01 0z M10.5 7.5a1 1 0 1 1-.01 0z M15 7.5a1 1 0 1 1-.01 0z',
  design: 'M12 3a9 9 0 1 0 0 18c1 0 1.6-.7 1.6-1.5 0-.4-.2-.8-.4-1.1-.3-.3-.4-.6-.4-1 0-.8.7-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.4-4-7.9-9-7.9z M7.5 11.5a1 1 0 1 1-.01 0z M10.5 7.5a1 1 0 1 1-.01 0z M15 7.5a1 1 0 1 1-.01 0z',
  animate: 'M4 17c3 0 4-10 8-10 M12 7c2.5 0 3 4 6 4 M3.5 20.5h17 M17 4.5l3 3-3 3',
  motion: 'M13 4.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15z M2.5 9h4.5 M3.5 12h3.5 M2.5 15h4.5',
  transition: 'M3.5 5.5h9v13h-9z M15.5 5.5h5 M15.5 18.5h5 M20.5 5.5v13 M10 12h8 M15.5 9.5L18 12l-2.5 2.5',
  notes: 'M6 3h9l4 4v14H6z M15 3v4h4 M9 12h7 M9 15h7 M9 18h4',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M12 9v4.5l2.5 1.5 M9.5 2.5h5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5.5l3.5 2',
  shadow: 'M4 4h11v11H4z M8 19h12V8',
  noFill: 'M4 4h16v16H4z M4 20L20 4',
  adjust: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 4.5v5 M9 14.5v5',
  crop: 'M6 2.5V18h15.5 M2.5 6H18v15.5',
  replace: 'M4 7.5h12 M12.5 4L16 7.5 12.5 11 M20 16.5H8 M11.5 13L8 16.5l3.5 3.5',
  pdf: 'M6 3h9l4 4v14H6z M15 3v4h4 M9 13h1.5a1.5 1.5 0 0 0 0-3H9v6 M14 10v6',
  ppt: 'M6 3h9l4 4v14H6z M15 3v4h4 M10 17v-6h2a2 2 0 0 1 0 4h-2',
  file: 'M6 3h9l4 4v14H6z M15 3v4h4',
  fileOpen: 'M3 6.5h6l2 2h10V19H3z M12 16v-5 M9.8 13l2.2-2.2 2.2 2.2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4.5 20.5a7.5 7.5 0 0 1 15 0',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
  square: 'M4 4h16v16H4z',
  portrait: 'M6 3h12v18H6z',
  wide: 'M2.5 6.5h19v11h-19z',
  standard: 'M3.5 5h17v14h-17z',
  story: 'M7.5 2.5h9v19h-9z',
  custom: 'M4 9V4h5 M20 15v5h-5 M4 15v5h5 M20 9V4h-5 M9 12h6 M12 9v6',
  qr: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2.5v2.5H14z M18 14h2 M14 19.5h2 M18 18v2.5h2.5 M7 7h.01 M17 7h.01 M7 17h.01',
  wifi: 'M2.5 9a14 14 0 0 1 19 0 M5.5 12.5a9.5 9.5 0 0 1 13 0 M8.8 16a5 5 0 0 1 6.4 0 M12 19.5h.01',
  black: 'M4 4h16v16H4z M4 4l16 16',
  bolt: 'M13 2.5L4.5 13.5h6.5l-1 8 8.5-11h-6.5z',
  type: 'M3 19L8 5l5 14 M5.1 14h5.8 M15 13.2a2.8 2.8 0 0 1 5.2 1.4V19 M20.2 16.4h-2.9a1.6 1.6 0 0 0 0 3.2c1.6 0 2.9-1.2 2.9-2.8',
  bold: 'M7 4.5h6a3.75 3.75 0 0 1 0 7.5H7z M7 12h7a3.75 3.75 0 0 1 0 7.5H7z',
  italic: 'M10 4.5h8 M6 19.5h8 M14 4.5l-4 15',
  underline: 'M7 4v7a5 5 0 0 0 10 0V4 M5 20.5h14',
  strike: 'M4 12h16 M16.5 6.5C15.8 5.3 14.2 4.5 12 4.5c-3 0-4.5 1.5-4.5 3.3 0 1.4.9 2.4 2.6 3 M7.5 17c.7 1.4 2.3 2.5 4.6 2.5 3 0 4.5-1.6 4.5-3.5 0-.8-.3-1.5-.8-2',
  caps: 'M3 18l4-12 4 12 M4.3 14h5.4 M13 18l4-12 4 12 M14.3 14h5.4',
  spacing: 'M4 4v16 M20 4v16 M8 15l4-8 4 8 M9.2 12.6h5.6',
  lineHeight: 'M10 6h10 M10 12h10 M10 18h10 M5 4v16 M3 6l2-2 2 2 M3 18l2 2 2-2',
  opacity: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 3v18 M12 7h5 M12 11h8 M12 15h7 M12 19h3',
  position: 'M12 3v18 M3 12h18 M12 3l-2.5 2.5 M12 3l2.5 2.5 M12 21l-2.5-2.5 M12 21l2.5-2.5 M3 12l2.5-2.5 M3 12l2.5 2.5 M21 12l-2.5-2.5 M21 12l-2.5 2.5',
  rotate: 'M4 12a8 8 0 1 0 2.5-5.8 M4 4v4.5h4.5',
  frame: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M8 15l2.5-2.5 2 2 1.5-1.5 2 2',
  fx: 'M5 4h14v16H5z M9 9h6 M9 12h6 M9 15h4',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 11v5 M12 8h.01',
  warn: 'M12 3.5l9.5 16.5h-19z M12 10v4.5 M12 17.5h.01',
  laser: 'M12 12m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0 M12 3v3 M12 18v3 M3 12h3 M18 12h3',
  pen: 'M12 19l7-7 2.5 2.5-7 7z M18 13l-1.5-7.5L3 2l3.5 13.5L14 17z M3 2l7.6 7.6',
  quote: 'M5 17c2-1.2 3-3.2 3-6V7H4v5h4 M14 17c2-1.2 3-3.2 3-6V7h-4v5h4',
  columns: 'M3.5 4.5h7v15h-7z M13.5 4.5h7v15h-7z',
  heading: 'M5 4v16 M15 4v16 M5 12h10 M18.5 20v-8l-2 1.5',
  title: 'M4 6.5h16 M7 11h10 M9 15.5h6',
  blank: 'M4 5h16v14H4z',
  section: 'M4 5h16v14H4z M7 12h10',
  imageText: 'M3.5 5h8v14h-8z M14 8h7 M14 12h7 M14 16h5',
  big: 'M4 5h16v14H4z M7 9.5h10 M7 13.5h6',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
  shuffle: 'M3 7h3.5c4 0 6.5 10 11 10H21 M3 17h3.5c1.6 0 3-1.5 4.2-3.5 M14 7h7 M18 4l3 3-3 3 M18 14l3 3-3 3',
  magic: 'M15 3v2.2 M15 8.8V11 M10.9 7h2.2 M16.9 7h2.2 M3 21l11-11',
  exit: 'M14 4.5h5.5v15H14 M10 8l-4 4 4 4 M6 12h10',
  zoomIn: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z M15.2 15.2L20 20 M10.5 8v5 M8 10.5h5',
  zoomOut: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z M15.2 15.2L20 20 M8 10.5h5',
  hidden: 'M4 5h16v14H4z M4 19L20 5',
};
function icon(name, size = 18, sw = 1.7) {
  const d = ICONS[name] || ICONS.more;
  const fillIt = name === 'play';
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fillIt ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
}

/* ---------- toasts ---------- */
function toast(msg, kind = 'info', ms = 3400) {
  const host = $('#toasts');
  if (!host) return;
  const t = el('div', { class: 'toast toast-' + kind, role: 'status' }, msg);
  host.append(t);
  while (host.children.length > 3) host.firstChild.remove();
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, ms);
}

/* ---------- busy overlay ---------- */
function busy(on, label = 'Working…') {
  const b = $('#busy');
  if (!b) return;
  b.hidden = !on;
  const l = $('#busyLabel');
  if (l) l.textContent = label;
}

/* ---------- modal ---------- */
function openModal({ title, body, actions = [], wide = false, onClose, cls = '' }) {
  closeModal();
  closePopover();
  const back = el('div', { class: 'modal-back', id: 'modalBack' });
  const box = el('div', { class: 'modal' + (wide ? ' modal-wide' : '') + (cls ? ' ' + cls : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const head = el('div', { class: 'modal-head' }, el('h2', {}, title),
    el('button', { class: 'icon-btn', title: 'Close', 'aria-label': 'Close', onclick: () => closeModal(), html: icon('close') }));
  const bodyWrap = el('div', { class: 'modal-body' });
  if (typeof body === 'string') bodyWrap.innerHTML = body; else if (body) bodyWrap.append(body);
  const foot = el('div', { class: 'modal-foot' });
  for (const a of actions) {
    foot.append(el('button', { class: 'btn ' + (a.primary ? 'btn-primary' : a.danger ? 'btn-danger' : ''), onclick: async () => {
      const r = await a.onClick?.(bodyWrap);
      if (r !== false) closeModal();
    } }, a.label));
  }
  box.append(head, bodyWrap);
  if (actions.length) box.append(foot);
  back.append(box);
  back.addEventListener('pointerdown', (e) => { if (e.target === back) closeModal(); });
  back._onClose = onClose;
  document.body.append(back);
  const first = box.querySelector('input:not([type=range]):not([type=color]),select,button.btn-primary');
  setTimeout(() => first?.focus(), 30);
  return bodyWrap;
}
function closeModal() {
  const m = $('#modalBack');
  if (m) { const f = m._onClose; m.remove(); f?.(); }
}
function confirmBox(title, text, okLabel = 'OK', danger = false) {
  return new Promise((res) => {
    let done = false;
    openModal({
      title, body: el('p', { class: 'modal-text' }, text),
      actions: [
        { label: 'Cancel', onClick: () => { done = true; res(false); } },
        { label: okLabel, primary: !danger, danger, onClick: () => { done = true; res(true); } },
      ],
      onClose: () => { if (!done) res(false); },
    });
  });
}
function promptBox(title, label, value = '', okLabel = 'OK') {
  return new Promise((res) => {
    let done = false;
    const input = el('input', { class: 'text-input', value, spellcheck: 'false' });
    const body = el('div', { class: 'modal-field' }, el('label', {}, label), input);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { done = true; res(input.value.trim()); closeModal(); } });
    openModal({
      title, body,
      actions: [{ label: 'Cancel', onClick: () => { done = true; res(null); } }, { label: okLabel, primary: true, onClick: () => { done = true; res(input.value.trim()); } }],
      onClose: () => { if (!done) res(null); },
    });
    setTimeout(() => { input.focus(); input.select(); }, 40);
  });
}

/* ---------- popover (anchored floating panel) ---------- */
let _pop = null;
function closePopover() {
  if (!_pop) return false;
  const p = _pop; _pop = null;
  p.el.remove(); p.onClose?.();
  return true;
}
function openPopover(anchor, content, { placement = 'below', cls = '', onClose, width, x: px, y: py } = {}) {
  closePopover();
  const p = el('div', { class: 'popover ' + cls });
  if (width) p.style.width = width + 'px';
  p.append(content);
  document.body.append(p);
  const r = anchor ? anchor.getBoundingClientRect() : { left: px, right: px, top: py, bottom: py, width: 0, height: 0 };
  const pr = p.getBoundingClientRect();
  let x = r.left, y = placement === 'above' ? r.top - pr.height - 8 : r.bottom + 6;
  if (placement === 'right') { x = r.right + 8; y = r.top; }
  if (placement === 'left') { x = r.left - pr.width - 8; y = r.top; }
  if (placement === 'below-end') { x = r.right - pr.width; }
  if (placement === 'below-center') { x = r.left + r.width / 2 - pr.width / 2; }
  if (placement === 'above-center') { x = r.left + r.width / 2 - pr.width / 2; y = r.top - pr.height - 10; }
  x = clamp(x, 8, window.innerWidth - pr.width - 8);
  y = clamp(y, 8, window.innerHeight - pr.height - 8);
  p.style.left = x + 'px'; p.style.top = y + 'px';
  _pop = { el: p, anchor, onClose };
  return p;
}
document.addEventListener('pointerdown', (e) => {
  if (_pop && !_pop.el.contains(e.target) && !(_pop.anchor && _pop.anchor.contains(e.target))) closePopover();
}, true);

/* a simple menu of actions, at an anchor or at the pointer */
function openMenu(anchor, items, opts = {}) {
  const box = el('div', { class: 'menu', role: 'menu' });
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { box.append(el('div', { class: 'menu-sep' })); continue; }
    if (it.head) { box.append(el('div', { class: 'menu-head' }, it.head)); continue; }
    const b = el('button', { class: 'menu-item' + (it.danger ? ' danger' : '') + (it.on ? ' on' : ''), role: 'menuitem', disabled: it.disabled || null },
      it.icon ? el('span', { class: 'menu-ic', html: icon(it.icon, 16) }) : el('span', { class: 'menu-ic' }),
      el('span', { class: 'menu-label' }, it.label),
      it.badge ? el('span', { class: 'menu-badge' }) : null,
      it.key ? el('span', { class: 'menu-key' }, it.key) : null,
      it.sub ? el('span', { class: 'menu-key', html: icon('chevRight', 14) }) : null);
    b.addEventListener('click', (e) => {
      if (it.sub) { e.stopPropagation(); openMenu(b, it.sub, { placement: 'right' }); return; }
      closePopover(); it.onClick?.();
    });
    box.append(b);
  }
  return openPopover(anchor, box, { cls: 'pop-menu ' + (opts.cls || ''), placement: opts.placement || 'below', x: opts.x, y: opts.y, width: opts.width });
}

function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function timeAgo(t) {
  if (!t) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 50) return 'just now';
  if (s < 3600) return Math.round(s / 60) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  if (s < 86400 * 7) { const d = Math.round(s / 86400); return d === 1 ? 'yesterday' : d + ' days ago'; }
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
const mb = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');
async function sha1Hex(bytes) {
  const h = await crypto.subtle.digest('SHA-1', bytes);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
function fileToBytes(file) { return file.arrayBuffer().then((b) => new Uint8Array(b)); }
const safeName = (s) => String(s || 'Untitled').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim().slice(0, 100) || 'Untitled';

/* colors */
function hexToRgb(h) {
  h = String(h || '').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return { r: 0, g: 0, b: 0 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
function rgba(hex, a = 1) { const { r, g, b } = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function normHex(v) {
  let s = String(v || '').trim();
  const m = s.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (m) return rgbToHex(+m[1], +m[2], +m[3]);
  s = s.replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(s) ? '#' + s.toLowerCase() : null;
}
function luminance(hex) { const { r, g, b } = hexToRgb(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
