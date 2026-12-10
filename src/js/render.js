/* Oholio Slides — drawing a slide: one DOM renderer for the editor, thumbnails, the show, pictures and PDFs */
'use strict';

const SHAPES = [
  { id: 'rect', name: 'Rectangle' }, { id: 'roundRect', name: 'Rounded rectangle' }, { id: 'ellipse', name: 'Circle' },
  { id: 'triangle', name: 'Triangle' }, { id: 'rightTriangle', name: 'Right triangle' }, { id: 'diamond', name: 'Diamond' },
  { id: 'pentagon', name: 'Pentagon' }, { id: 'hexagon', name: 'Hexagon' }, { id: 'octagon', name: 'Octagon' },
  { id: 'star5', name: 'Star' }, { id: 'star8', name: 'Burst' }, { id: 'heart', name: 'Heart' },
  { id: 'arrowRight', name: 'Arrow right' }, { id: 'arrowLeft', name: 'Arrow left' }, { id: 'arrowUp', name: 'Arrow up' },
  { id: 'arrowDown', name: 'Arrow down' }, { id: 'chevron', name: 'Chevron' }, { id: 'parallelogram', name: 'Parallelogram' },
  { id: 'trapezoid', name: 'Trapezoid' }, { id: 'plus', name: 'Plus' }, { id: 'cross', name: 'Cross' },
  { id: 'speech', name: 'Speech bubble' }, { id: 'cloud', name: 'Cloud' }, { id: 'arch', name: 'Arch' },
  { id: 'pill', name: 'Pill' }, { id: 'donut', name: 'Ring' }, { id: 'banner', name: 'Banner' },
];
const MASKS = [
  { id: 'none', name: 'None' }, { id: 'roundRect', name: 'Rounded' }, { id: 'ellipse', name: 'Circle' }, { id: 'arch', name: 'Arch' },
  { id: 'hexagon', name: 'Hexagon' }, { id: 'diamond', name: 'Diamond' }, { id: 'triangle', name: 'Triangle' }, { id: 'star5', name: 'Star' },
  { id: 'heart', name: 'Heart' }, { id: 'pill', name: 'Pill' }, { id: 'speech', name: 'Bubble' }, { id: 'cloud', name: 'Cloud' },
];
const f2 = (n) => Math.round(n * 100) / 100;
function polyPath(pts) { return 'M' + pts.map((p) => f2(p[0]) + ' ' + f2(p[1])).join('L') + 'Z'; }
function starPts(cx, cy, ro, ri, n, rot = -90) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, a = (rot + (i * 180) / n) * DEG; pts.push([cx + Math.cos(a) * r.x, cy + Math.sin(a) * r.y]); }
  return pts;
}
function regPts(cx, cy, rx, ry, n, rot = -90) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = (rot + (i * 360) / n) * DEG; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return pts;
}
function roundRectPath(w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return `M0 0H${f2(w)}V${f2(h)}H0Z`;
  return `M${f2(r)} 0H${f2(w - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w)} ${f2(r)}V${f2(h - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w - r)} ${f2(h)}H${f2(r)}A${f2(r)} ${f2(r)} 0 0 1 0 ${f2(h - r)}V${f2(r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(r)} 0Z`;
}
/* every shape is a path in the element's own pixels */
function shapePath(kind, w, h, o = {}) {
  const cx = w / 2, cy = h / 2;
  switch (kind) {
    case 'rect': return `M0 0H${f2(w)}V${f2(h)}H0Z`;
    case 'roundRect': return roundRectPath(w, h, o.radius ?? Math.min(w, h) * 0.16);
    case 'pill': return roundRectPath(w, h, Math.min(w, h) / 2);
    case 'ellipse': return `M${f2(cx)} 0A${f2(cx)} ${f2(cy)} 0 1 1 ${f2(cx)} ${f2(h)}A${f2(cx)} ${f2(cy)} 0 1 1 ${f2(cx)} 0Z`;
    case 'donut': { const t = Math.min(w, h) * 0.22; return `M${f2(cx)} 0A${f2(cx)} ${f2(cy)} 0 1 1 ${f2(cx)} ${f2(h)}A${f2(cx)} ${f2(cy)} 0 1 1 ${f2(cx)} 0Z M${f2(cx)} ${f2(t)}A${f2(cx - t)} ${f2(cy - t)} 0 1 0 ${f2(cx)} ${f2(h - t)}A${f2(cx - t)} ${f2(cy - t)} 0 1 0 ${f2(cx)} ${f2(t)}Z`; }
    case 'triangle': return polyPath([[cx, 0], [w, h], [0, h]]);
    case 'rightTriangle': return polyPath([[0, 0], [w, h], [0, h]]);
    case 'diamond': return polyPath([[cx, 0], [w, cy], [cx, h], [0, cy]]);
    case 'pentagon': return polyPath(regPts(cx, cy * 1.05, cx, cy * 1.05, 5).map(([x, y]) => [x, Math.min(h, y)]));
    case 'hexagon': return polyPath([[w * 0.25, 0], [w * 0.75, 0], [w, cy], [w * 0.75, h], [w * 0.25, h], [0, cy]]);
    case 'octagon': { const a = Math.min(w, h) * 0.29; return polyPath([[a, 0], [w - a, 0], [w, a], [w, h - a], [w - a, h], [a, h], [0, h - a], [0, a]]); }
    case 'star5': return polyPath(starPts(cx, cy * 1.06, { x: cx, y: cy * 1.06 }, { x: cx * 0.4, y: cy * 0.42 }, 5));
    case 'star8': return polyPath(starPts(cx, cy, { x: cx, y: cy }, { x: cx * 0.72, y: cy * 0.72 }, 12));
    case 'heart': return `M${f2(cx)} ${f2(h)}C${f2(cx - w * 0.06)} ${f2(h * 0.86)} 0 ${f2(h * 0.62)} 0 ${f2(h * 0.3)}C0 ${f2(h * 0.1)} ${f2(w * 0.14)} 0 ${f2(w * 0.28)} 0C${f2(w * 0.4)} 0 ${f2(cx)} ${f2(h * 0.1)} ${f2(cx)} ${f2(h * 0.22)}C${f2(cx)} ${f2(h * 0.1)} ${f2(w * 0.6)} 0 ${f2(w * 0.72)} 0C${f2(w * 0.86)} 0 ${f2(w)} ${f2(h * 0.1)} ${f2(w)} ${f2(h * 0.3)}C${f2(w)} ${f2(h * 0.62)} ${f2(cx + w * 0.06)} ${f2(h * 0.86)} ${f2(cx)} ${f2(h)}Z`;
    case 'arrowRight': { const hw = Math.min(w * 0.45, h); return polyPath([[0, h * 0.28], [w - hw, h * 0.28], [w - hw, 0], [w, cy], [w - hw, h], [w - hw, h * 0.72], [0, h * 0.72]]); }
    case 'arrowLeft': { const hw = Math.min(w * 0.45, h); return polyPath([[w, h * 0.28], [hw, h * 0.28], [hw, 0], [0, cy], [hw, h], [hw, h * 0.72], [w, h * 0.72]]); }
    case 'arrowUp': { const hh = Math.min(h * 0.45, w); return polyPath([[w * 0.28, h], [w * 0.28, hh], [0, hh], [cx, 0], [w, hh], [w * 0.72, hh], [w * 0.72, h]]); }
    case 'arrowDown': { const hh = Math.min(h * 0.45, w); return polyPath([[w * 0.28, 0], [w * 0.28, h - hh], [0, h - hh], [cx, h], [w, h - hh], [w * 0.72, h - hh], [w * 0.72, 0]]); }
    case 'chevron': { const a = Math.min(w * 0.4, h * 0.5); return polyPath([[0, 0], [w - a, 0], [w, cy], [w - a, h], [0, h], [a, cy]]); }
    case 'parallelogram': { const a = w * 0.22; return polyPath([[a, 0], [w, 0], [w - a, h], [0, h]]); }
    case 'trapezoid': { const a = w * 0.2; return polyPath([[a, 0], [w - a, 0], [w, h], [0, h]]); }
    case 'plus': { const a = w * 0.33, b = h * 0.33; return polyPath([[a, 0], [w - a, 0], [w - a, b], [w, b], [w, h - b], [w - a, h - b], [w - a, h], [a, h], [a, h - b], [0, h - b], [0, b], [a, b]]); }
    case 'cross': { const t = Math.min(w, h) * 0.14; return polyPath([[t, 0], [cx, cy - t], [w - t, 0], [w, t], [cx + t, cy], [w, h - t], [w - t, h], [cx, cy + t], [t, h], [0, h - t], [cx - t, cy], [0, t]]); }
    case 'speech': { const r = Math.min(w, h * 0.8) * 0.16, bh = h * 0.8; return `M${f2(r)} 0H${f2(w - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w)} ${f2(r)}V${f2(bh - r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(w - r)} ${f2(bh)}H${f2(w * 0.38)}L${f2(w * 0.18)} ${f2(h)}L${f2(w * 0.22)} ${f2(bh)}H${f2(r)}A${f2(r)} ${f2(r)} 0 0 1 0 ${f2(bh - r)}V${f2(r)}A${f2(r)} ${f2(r)} 0 0 1 ${f2(r)} 0Z`; }
    case 'cloud': return `M${f2(w * 0.25)} ${f2(h * 0.9)}C${f2(w * 0.08)} ${f2(h * 0.9)} 0 ${f2(h * 0.74)} ${f2(w * 0.04)} ${f2(h * 0.6)}C${f2(w * 0.08)} ${f2(h * 0.46)} ${f2(w * 0.18)} ${f2(h * 0.42)} ${f2(w * 0.22)} ${f2(h * 0.43)}C${f2(w * 0.22)} ${f2(h * 0.22)} ${f2(w * 0.4)} ${f2(h * 0.08)} ${f2(w * 0.55)} ${f2(h * 0.14)}C${f2(w * 0.64)} ${f2(h * 0.02)} ${f2(w * 0.86)} ${f2(h * 0.1)} ${f2(w * 0.85)} ${f2(h * 0.34)}C${f2(w * 0.98)} ${f2(h * 0.38)} ${f2(w)} ${f2(h * 0.56)} ${f2(w * 0.97)} ${f2(h * 0.68)}C${f2(w * 0.94)} ${f2(h * 0.84)} ${f2(w * 0.84)} ${f2(h * 0.9)} ${f2(w * 0.76)} ${f2(h * 0.9)}Z`;
    case 'arch': { const r = w / 2; const top = Math.min(r, h); return `M0 ${f2(h)}V${f2(top)}A${f2(r)} ${f2(top)} 0 0 1 ${f2(w)} ${f2(top)}V${f2(h)}Z`; }
    case 'custom': {
      if (!o.cmds) return `M0 0H${f2(w)}V${f2(h)}H0Z`;
      return o.cmds.map((c) => {
        if (c[0] === 'Z') return 'Z';
        if (c[0] === 'A') return `A${f2(c[1] * w)} ${f2(c[2] * h)} 0 ${c[3]} ${c[4]} ${f2(c[5] * w)} ${f2(c[6] * h)}`;
        const pts = c.slice(1).map((v, i) => f2(v * (i % 2 ? h : w)));
        return c[0] + pts.join(' ');
      }).join('');
    }
    case 'banner': { const a = h * 0.5; return polyPath([[0, 0], [w, 0], [w - a * 0.6, cy], [w, h], [0, h], [a * 0.6, cy]]); }
    default: return `M0 0H${f2(w)}V${f2(h)}H0Z`;
  }
}

/* ---------- fills ---------- */
let _gradSeq = 0;
function svgFill(fill, defs) {
  if (!fill || fill.type === 'none') return 'none';
  if (fill.type === 'linear' || fill.type === 'radial') {
    const gid = 'g' + (++_gradSeq) + Math.random().toString(36).slice(2, 6);
    const stops = `<stop offset="0" stop-color="${esc(fill.from || '#ffffff')}"/><stop offset="1" stop-color="${esc(fill.to || '#000000')}"/>`;
    if (fill.type === 'radial') defs.push(`<radialGradient id="${gid}" cx="50%" cy="50%" r="70%">${stops}</radialGradient>`);
    else {
      const a = ((fill.angle ?? 135) - 90) * DEG, x = Math.cos(a) / 2, y = Math.sin(a) / 2;
      defs.push(`<linearGradient id="${gid}" x1="${f2(0.5 - x)}" y1="${f2(0.5 - y)}" x2="${f2(0.5 + x)}" y2="${f2(0.5 + y)}">${stops}</linearGradient>`);
    }
    return `url(#${gid})`;
  }
  return esc(fill.color || '#000000');
}
function cssFill(fill) {
  if (!fill || fill.type === 'none') return 'transparent';
  if (fill.type === 'linear') return `linear-gradient(${fill.angle ?? 135}deg, ${fill.from || '#fff'}, ${fill.to || '#000'})`;
  if (fill.type === 'radial') return `radial-gradient(circle at 50% 50%, ${fill.from || '#fff'}, ${fill.to || '#000'})`;
  return fill.color || 'transparent';
}
const dashArray = (dash, w) => (dash === 'dash' ? `${w * 3} ${w * 2}` : dash === 'dot' ? `0.01 ${w * 2}` : 'none');

/* ---------- background ---------- */
function renderBg(bg, doc) {
  const d = el('div', { class: 'slide-bg' });
  bg = bg || { type: 'color', color: '#ffffff' };
  if (bg.type === 'image' && bg.media) {
    d.style.background = bg.color || '#000';
    const img = el('div', { class: 'slide-bg-img' });
    img.style.backgroundImage = `url("${Media.url(bg.media)}")`;
    img.style.backgroundSize = bg.fit === 'contain' ? 'contain' : 'cover';
    if (bg.blur) { img.style.filter = `blur(${bg.blur}px)`; img.style.inset = `-${bg.blur * 2}px`; }
    d.append(img);
    if (bg.dim) d.append(el('div', { class: 'slide-bg-dim', style: { background: bg.dimColor || '#000000', opacity: bg.dim } }));
  } else d.style.background = cssFill(bg.type === 'image' ? { type: 'color', color: bg.color } : bg);
  return d;
}

/* ---------- text ---------- */
function textCss(st, extra = {}) {
  const s = st || defaultTextStyle();
  const css = {
    fontFamily: fontStack(s.font), fontSize: (s.size || 24) * PT + 'px', fontWeight: s.weight || 400, fontStyle: s.italic ? 'italic' : 'normal',
    color: s.color || '#000', textAlign: s.align || 'left', lineHeight: s.lh || 1.25, letterSpacing: (s.ls || 0) + 'em',
    textDecoration: [s.underline && 'underline', s.strike && 'line-through'].filter(Boolean).join(' ') || 'none',
    textTransform: s.caps === 'upper' ? 'uppercase' : s.caps === 'lower' ? 'lowercase' : s.caps === 'title' ? 'capitalize' : 'none',
    ...extra,
  };
  const fx = s.fx || {};
  const shadows = [];
  if (fx.shadow?.on) shadows.push(`${fx.shadow.x ?? 4}px ${fx.shadow.y ?? 6}px ${fx.shadow.blur ?? 12}px ${rgba(fx.shadow.color || '#000000', fx.shadow.opacity ?? 0.45)}`);
  if (fx.glow?.on) { const g = rgba(fx.glow.color || '#c084fc', fx.glow.opacity ?? 0.9); shadows.push(`0 0 ${fx.glow.blur ?? 18}px ${g}`, `0 0 ${(fx.glow.blur ?? 18) * 2}px ${g}`); }
  if (shadows.length) css.textShadow = shadows.join(', ');
  if (fx.outline?.on) { css.webkitTextStroke = `${fx.outline.width ?? 3}px ${fx.outline.color || '#000000'}`; css.paintOrder = 'stroke fill'; }
  return css;
}
function applyCss(node, css) { for (const [k, v] of Object.entries(css)) { if (v == null) continue; if (k === 'webkitTextStroke') node.style.webkitTextStroke = v; else if (k === 'paintOrder') node.style.paintOrder = v; else node.style[k] = v; } }
function textBlock(e, opts) {
  const st = e.style || defaultTextStyle();
  const tx = el('div', { class: 'tx' });
  tx.style.justifyContent = st.valign === 'middle' ? 'center' : st.valign === 'bottom' ? 'flex-end' : 'flex-start';
  const pad = e.pad ?? 0;
  tx.style.padding = typeof pad === 'number' ? pad + 'px' : pad;
  const inner = el('div', { class: 'tx-in' });
  applyCss(inner, textCss(st));
  const html = e.html || '';
  inner.innerHTML = html;
  if (opts.edit && !htmlToText(html).trim() && e.ph) { inner.dataset.ph = e.ph; inner.classList.add('is-empty'); }
  tx.append(inner);
  return tx;
}

/* ---------- each element ---------- */
function renderEl(e, doc, opts = {}) {
  const box = elBox(e);
  const node = el('div', { class: `el el-${e.type}`, 'data-id': e.id });
  node.style.left = box.x + 'px'; node.style.top = box.y + 'px';
  node.style.width = box.w + 'px'; node.style.height = box.h + 'px';
  const tf = [];
  if (e.rot) tf.push(`rotate(${e.rot}deg)`);
  if (e.flipH) tf.push('scaleX(-1)');
  if (e.flipV) tf.push('scaleY(-1)');
  if (tf.length) node.style.transform = tf.join(' ');
  if (e.hidden && !opts.edit) node.style.display = 'none';
  if (e.hidden && opts.edit) node.classList.add('is-hidden');
  if (e.link && opts.present) node.classList.add('has-link');
  const a = el('div', { class: 'el-a' });
  const body = el('div', { class: 'el-body' });
  if (e.opacity != null && e.opacity < 1) body.style.opacity = e.opacity;
  a.append(body);
  node.append(a);
  try {
    switch (e.type) {
      case 'text': renderTextEl(e, body, opts); break;
      case 'shape': renderShapeEl(e, body, opts); break;
      case 'line': renderLineEl(e, body, box); break;
      case 'image': renderImageEl(e, body, opts); break;
      case 'video': renderVideoEl(e, body, opts); break;
      case 'table': renderTableEl(e, body, opts); break;
      case 'chart': body.innerHTML = chartSvg(e); break;
      case 'icon': renderIconEl(e, body); break;
      default: break;
    }
  } catch (err) { console.warn('Element', e.type, err); }
  return node;
}
function boxShadow(sh) {
  if (!sh?.on) return '';
  return `drop-shadow(${sh.x ?? 6}px ${sh.y ?? 10}px ${sh.blur ?? 20}px ${rgba(sh.color || '#000000', sh.opacity ?? 0.35)})`;
}
function renderTextEl(e, body, opts) {
  if (e.fill && e.fill.type !== 'none') {
    body.style.background = cssFill(e.fill);
    body.style.borderRadius = (e.radius || 0) + 'px';
  }
  if (e.stroke?.width) body.style.boxShadow = `inset 0 0 0 ${e.stroke.width}px ${e.stroke.color}`;
  if (e.shadow?.on) body.style.filter = boxShadow(e.shadow);
  body.append(textBlock(e, opts));
}
function renderShapeEl(e, body, opts) {
  const w = e.w, h = e.h;
  const defs = [];
  const fill = svgFill(e.fill, defs);
  const sw = e.stroke?.width || 0;
  const d = shapePath(e.shape, w, h, { radius: e.radius, cmds: e.cmds });
  const svg = `<svg class="shape-svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="visible"><defs>${defs.join('')}</defs>`
    + `<path d="${d}" fill="${fill}" fill-rule="evenodd" ${sw ? `stroke="${esc(e.stroke.color || '#000')}" stroke-width="${sw}" stroke-dasharray="${dashArray(e.stroke.dash, sw)}" stroke-linecap="round" stroke-linejoin="round"` : ''}/></svg>`;
  body.innerHTML = svg;
  if (e.shadow?.on) body.style.filter = boxShadow(e.shadow);
  if (e.html || opts.edit) body.append(textBlock({ ...e, ph: e.ph || '' }, opts));
}
function arrowHead(kind, x, y, ang, w, color) {
  const s = Math.max(10, w * 3.2);
  if (kind === 'arrow') {
    const p = (dx, dy) => [x + Math.cos(ang) * dx - Math.sin(ang) * dy, y + Math.sin(ang) * dx + Math.cos(ang) * dy];
    const a = p(0, 0), b = p(-s, -s * 0.55), c = p(-s, s * 0.55);
    return `<path d="M${f2(a[0])} ${f2(a[1])}L${f2(b[0])} ${f2(b[1])}L${f2(c[0])} ${f2(c[1])}Z" fill="${color}"/>`;
  }
  if (kind === 'dot') return `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(s * 0.42)}" fill="${color}"/>`;
  if (kind === 'bar') { const dx = -Math.sin(ang) * s * 0.6, dy = Math.cos(ang) * s * 0.6; return `<path d="M${f2(x - dx)} ${f2(y - dy)}L${f2(x + dx)} ${f2(y + dy)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round"/>`; }
  return '';
}
function renderLineEl(e, body, box) {
  const w = e.stroke?.width || 4, color = esc(e.stroke?.color || '#000');
  const x1 = e.x1 - box.x, y1 = e.y1 - box.y, x2 = e.x2 - box.x, y2 = e.y2 - box.y;
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const s = Math.max(10, w * 3.2);
  const trimEnd = e.end === 'arrow' ? s * 0.8 : 0, trimStart = e.start === 'arrow' ? s * 0.8 : 0;
  const lx1 = x1 + Math.cos(ang) * trimStart, ly1 = y1 + Math.sin(ang) * trimStart;
  const lx2 = x2 - Math.cos(ang) * trimEnd, ly2 = y2 - Math.sin(ang) * trimEnd;
  body.innerHTML = `<svg class="line-svg" width="${box.w}" height="${box.h}" overflow="visible"><path d="M${f2(lx1)} ${f2(ly1)}L${f2(lx2)} ${f2(ly2)}" stroke="${color}" stroke-width="${w}" stroke-linecap="${e.dash === 'dot' || e.stroke?.dash === 'dot' ? 'round' : 'butt'}" stroke-dasharray="${dashArray(e.stroke?.dash, w)}" fill="none"/>`
    + arrowHead(e.end, x2, y2, ang, w, color) + arrowHead(e.start, x1, y1, ang + Math.PI, w, color) + '</svg>';
  if (e.shadow?.on) body.style.filter = boxShadow(e.shadow);
}
/* where the picture sits inside its frame: covers the frame, zoomed and moved by fit */
function imageLayout(e, nat) {
  const nw = nat?.w || 1000, nh = nat?.h || 1000;
  const fit = e.fit || { zoom: 1, cx: 0.5, cy: 0.5 };
  const s = Math.max(e.w / nw, e.h / nh) * (fit.zoom || 1);
  const dw = nw * s, dh = nh * s;
  let left = e.w / 2 - fit.cx * dw, top = e.h / 2 - fit.cy * dh;
  left = Math.min(0, Math.max(e.w - dw, left)); top = Math.min(0, Math.max(e.h - dh, top));
  return { left, top, width: dw, height: dh, scale: s };
}
function imageFilterCss(f = {}) {
  const p = [];
  if (f.bright != null && f.bright !== 100) p.push(`brightness(${f.bright}%)`);
  if (f.contrast != null && f.contrast !== 100) p.push(`contrast(${f.contrast}%)`);
  if (f.sat != null && f.sat !== 100) p.push(`saturate(${f.sat}%)`);
  if (f.gray) p.push(`grayscale(${f.gray}%)`);
  if (f.sepia) p.push(`sepia(${f.sepia}%)`);
  if (f.hue) p.push(`hue-rotate(${f.hue}deg)`);
  if (f.blur) p.push(`blur(${f.blur}px)`);
  return p.join(' ');
}
function maskClip(e) {
  if (!e.mask || e.mask === 'none') return e.radius ? null : null;
  return `path('${shapePath(e.mask, e.w, e.h, { radius: e.radius || Math.min(e.w, e.h) * 0.12 })}')`;
}
function renderImageEl(e, body, opts) {
  const frame = el('div', { class: 'img-frame' });
  const clip = maskClip(e);
  if (clip) frame.style.clipPath = clip;
  else if (e.radius) frame.style.borderRadius = e.radius + 'px';
  if (e.shadow?.on) body.style.filter = boxShadow(e.shadow);
  const m = e.media ? Media.get(e.media) : null;
  if (!m) {
    frame.classList.add('img-empty');
    if (opts.edit) frame.innerHTML = `<div class="img-ph">${icon('image', 44, 1.4)}<span>Double-click to add a picture</span></div>`;
    body.append(frame);
    return;
  }
  const L = imageLayout(e, m);
  const img = el('img', { src: m.url, draggable: 'false', alt: '' });
  Object.assign(img.style, { left: L.left + 'px', top: L.top + 'px', width: L.width + 'px', height: L.height + 'px' });
  const fc = imageFilterCss(e.filter);
  if (fc) img.style.filter = fc;
  frame.append(img);
  if (e.filter?.tint) frame.append(el('div', { class: 'img-tint', style: { background: e.filter.tint, opacity: e.filter.tintA ?? 0.35 } }));
  if (e.stroke?.width) {
    if (clip) {
      // the frame is clipped to the same shape, so a double-width stroke shows its inner half
      const svg = `<svg class="img-stroke" width="${e.w}" height="${e.h}"><path d="${shapePath(e.mask, e.w, e.h, { radius: e.radius || Math.min(e.w, e.h) * 0.12 })}" fill="none" stroke="${esc(e.stroke.color)}" stroke-width="${e.stroke.width * 2}"/></svg>`;
      frame.insertAdjacentHTML('beforeend', svg);
    } else frame.style.boxShadow = `inset 0 0 0 ${e.stroke.width}px ${e.stroke.color}`;
  }
  body.append(frame);
}
function renderVideoEl(e, body, opts) {
  const frame = el('div', { class: 'img-frame' });
  const clip = maskClip(e);
  if (clip) frame.style.clipPath = clip; else if (e.radius) frame.style.borderRadius = e.radius + 'px';
  const m = e.media ? Media.get(e.media) : null;
  if (!m) { frame.classList.add('img-empty'); body.append(frame); return; }
  const L = imageLayout(e, m);
  const v = el('video', { src: m.url + '#t=0.1', preload: 'auto', playsinline: true });
  v.muted = !opts.present || !!e.muted;
  v.loop = !!e.loop;
  Object.assign(v.style, { left: L.left + 'px', top: L.top + 'px', width: L.width + 'px', height: L.height + 'px' });
  frame.append(v);
  if (opts.edit) frame.append(el('div', { class: 'video-badge', html: icon('play', 16) }));
  body.append(frame);
}
function renderTableEl(e, body, opts) {
  const st = e.style || {};
  const t = el('table', { class: 'tbl' });
  t.style.fontFamily = fontStack(st.font);
  t.style.fontSize = (st.size || 18) * PT + 'px';
  t.style.color = st.color || '#17161d';
  const cg = el('colgroup');
  for (const w of e.colW || []) cg.append(el('col', { style: { width: (w * 100).toFixed(3) + '%' } }));
  t.append(cg);
  const bw = st.borderW ?? 2, bc = st.border || '#ddd';
  (e.cells || []).forEach((row, r) => {
    const tr = el('tr');
    row.forEach((c, ci) => {
      const td = el('td', { 'data-r': r, 'data-c': ci });
      const head = st.header && r === 0;
      td.style.background = c.fill || (head ? st.headerFill : (st.band && r % 2 === 0 && r > 0 ? st.bandFill : st.fill)) || 'transparent';
      td.style.color = c.color || (head ? st.headerColor : st.color);
      td.style.fontWeight = head ? 700 : 400;
      td.style.textAlign = c.align || st.align || 'left';
      td.style.border = `${bw}px solid ${bc}`;
      td.style.padding = `${Math.round((st.size || 18) * 0.55)}px ${Math.round((st.size || 18) * 0.9)}px`;
      const inner = el('div', { class: 'td-in', html: c.html || '<p><br></p>' });
      td.append(inner);
      tr.append(td);
    });
    t.append(tr);
  });
  body.append(t);
}
function renderIconEl(e, body) {
  const [vw, vh] = e.vb || [24, 24];
  body.innerHTML = `<svg class="icon-svg" width="100%" height="100%" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none" style="color:${esc(e.color || '#000')}">${e.body || ''}</svg>`;
  if (e.shadow?.on) body.style.filter = boxShadow(e.shadow);
}

/* ---------- charts (drawn as SVG; exported to PowerPoint as real charts) ---------- */
const CHART_KINDS = [
  { id: 'column', name: 'Column' }, { id: 'bar', name: 'Bar' }, { id: 'line', name: 'Line' },
  { id: 'area', name: 'Area' }, { id: 'pie', name: 'Pie' }, { id: 'doughnut', name: 'Doughnut' },
];
const CHART_COLORS = ['#7c3aed', '#c084fc', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#ec4899'];
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
function chartSvg(e) {
  const W = e.w, H = e.h, st = e.style || {};
  const fs = (st.size || 14) * PT, col = esc(st.color || '#444'), font = esc(fontStack(st.font));
  const series = (e.series || []).filter((s) => s && Array.isArray(s.values));
  const cats = e.cats || [];
  const color = (s, i) => esc(s.color || CHART_COLORS[i % CHART_COLORS.length]);
  let out = `<svg class="chart-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}" font-size="${fs}" fill="${col}">`;
  const legendH = st.legend !== false ? fs * 2 : 0;
  // legend
  const kind = e.chart || 'column';
  const pie = kind === 'pie' || kind === 'doughnut';
  const legendItems = pie ? cats.map((c, i) => ({ name: c, color: esc(series[0]?.colors?.[i] || CHART_COLORS[i % CHART_COLORS.length]) })) : series.map((s, i) => ({ name: s.name, color: color(s, i) }));
  if (legendH) {
    let x = 0; const items = [];
    for (const it of legendItems) { const tw = String(it.name || '').length * fs * 0.56 + fs * 2.2; items.push({ ...it, x, tw }); x += tw; }
    let lx = Math.max(0, (W - x) / 2);
    for (const it of items) { out += `<rect x="${f2(lx + it.x)}" y="${f2(H - fs * 1.3)}" width="${f2(fs * 0.9)}" height="${f2(fs * 0.9)}" rx="${f2(fs * 0.2)}" fill="${it.color}"/><text x="${f2(lx + it.x + fs * 1.3)}" y="${f2(H - fs * 0.45)}">${esc(it.name)}</text>`; }
  }
  const PH = H - legendH;
  if (pie) {
    const vals = (series[0]?.values || []).map((v) => Math.max(0, +v || 0));
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    const r = Math.min(W, PH) / 2 - fs * 0.5, cx = W / 2, cy = PH / 2;
    const ri = kind === 'doughnut' ? r * 0.55 : 0;
    let a0 = -Math.PI / 2;
    vals.forEach((v, i) => {
      const a1 = a0 + (v / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a, rr) => `${f2(cx + Math.cos(a) * rr)} ${f2(cy + Math.sin(a) * rr)}`;
      const c = esc(series[0]?.colors?.[i] || CHART_COLORS[i % CHART_COLORS.length]);
      if (v >= total) out += `<circle cx="${cx}" cy="${cy}" r="${f2(r)}" fill="${c}"/>${ri ? `<circle cx="${cx}" cy="${cy}" r="${f2(ri)}" fill="var(--chart-hole, #fff)"/>` : ''}`;
      else if (ri) out += `<path d="M${p(a0, r)}A${f2(r)} ${f2(r)} 0 ${large} 1 ${p(a1, r)}L${p(a1, ri)}A${f2(ri)} ${f2(ri)} 0 ${large} 0 ${p(a0, ri)}Z" fill="${c}"/>`;
      else out += `<path d="M${cx} ${cy}L${p(a0, r)}A${f2(r)} ${f2(r)} 0 ${large} 1 ${p(a1, r)}Z" fill="${c}"/>`;
      if (st.labels && v > 0) { const am = (a0 + a1) / 2, lr = ri ? (r + ri) / 2 : r * 0.62; out += `<text x="${f2(cx + Math.cos(am) * lr)}" y="${f2(cy + Math.sin(am) * lr + fs * 0.35)}" text-anchor="middle" fill="#fff" font-weight="700">${Math.round((v / total) * 100)}%</text>`; }
      a0 = a1;
    });
    return out + '</svg>';
  }
  const all = series.flatMap((s) => s.values.map((v) => +v || 0));
  const max = niceMax(Math.max(0, ...all)), min = Math.min(0, ...all);
  const horiz = kind === 'bar';
  const labW = horiz ? Math.min(W * 0.3, Math.max(...cats.map((c) => String(c).length), 3) * fs * 0.58 + fs) : String(max).length * fs * 0.62 + fs;
  const x0 = labW, y0 = fs * 0.6, pw = W - x0 - fs * 0.6, ph = PH - y0 - fs * 1.9;
  const ticks = 4;
  for (let i = 0; i <= ticks; i++) {
    const v = min + ((max - min) * i) / ticks;
    const lbl = Math.abs(v) >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : f2(v);
    if (horiz) {
      const x = x0 + (pw * i) / ticks;
      if (st.grid !== false) out += `<line x1="${f2(x)}" y1="${y0}" x2="${f2(x)}" y2="${f2(y0 + ph)}" stroke="${col}" stroke-opacity=".15" stroke-width="2"/>`;
      out += `<text x="${f2(x)}" y="${f2(y0 + ph + fs * 1.3)}" text-anchor="middle" fill-opacity=".75">${lbl}</text>`;
    } else {
      const y = y0 + ph - (ph * i) / ticks;
      if (st.grid !== false) out += `<line x1="${x0}" y1="${f2(y)}" x2="${f2(x0 + pw)}" y2="${f2(y)}" stroke="${col}" stroke-opacity=".15" stroke-width="2"/>`;
      out += `<text x="${f2(x0 - fs * 0.5)}" y="${f2(y + fs * 0.35)}" text-anchor="end" fill-opacity=".75">${lbl}</text>`;
    }
  }
  const n = Math.max(1, cats.length), sN = Math.max(1, series.length);
  const val = (v) => ((+v || 0) - min) / (max - min || 1);
  if (kind === 'line' || kind === 'area') {
    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => [x0 + (pw * (i + 0.5)) / n, y0 + ph - val(v) * ph]);
      if (!pts.length) return;
      const d = 'M' + pts.map((p) => f2(p[0]) + ' ' + f2(p[1])).join('L');
      if (kind === 'area') out += `<path d="${d}L${f2(pts[pts.length - 1][0])} ${f2(y0 + ph)}L${f2(pts[0][0])} ${f2(y0 + ph)}Z" fill="${color(s, si)}" fill-opacity=".35"/>`;
      out += `<path d="${d}" fill="none" stroke="${color(s, si)}" stroke-width="${f2(fs * 0.3)}" stroke-linejoin="round" stroke-linecap="round"/>`;
      for (const p of pts) out += `<circle cx="${f2(p[0])}" cy="${f2(p[1])}" r="${f2(fs * 0.33)}" fill="${color(s, si)}"/>`;
      if (st.labels) s.values.forEach((v, i) => { out += `<text x="${f2(pts[i][0])}" y="${f2(pts[i][1] - fs * 0.7)}" text-anchor="middle" font-weight="700">${esc(v)}</text>`; });
    });
  } else {
    const band = (horiz ? ph : pw) / n, bw = (band * 0.72) / sN;
    series.forEach((s, si) => s.values.forEach((v, i) => {
      const t = val(v), z = val(0);
      if (horiz) {
        const y = y0 + band * i + band * 0.14 + bw * si, x = x0 + Math.min(t, z) * pw, w = Math.abs(t - z) * pw;
        out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(Math.max(1, w))}" height="${f2(bw * 0.92)}" rx="${f2(Math.min(8, bw * 0.2))}" fill="${color(s, si)}"/>`;
        if (st.labels) out += `<text x="${f2(x + w + fs * 0.4)}" y="${f2(y + bw * 0.46 + fs * 0.35)}" font-weight="700">${esc(v)}</text>`;
      } else {
        const x = x0 + band * i + band * 0.14 + bw * si, y = y0 + ph - Math.max(t, z) * ph, h = Math.abs(t - z) * ph;
        out += `<rect x="${f2(x)}" y="${f2(y)}" width="${f2(bw * 0.92)}" height="${f2(Math.max(1, h))}" rx="${f2(Math.min(8, bw * 0.2))}" fill="${color(s, si)}"/>`;
        if (st.labels) out += `<text x="${f2(x + bw * 0.46)}" y="${f2(y - fs * 0.4)}" text-anchor="middle" font-weight="700">${esc(v)}</text>`;
      }
    }));
  }
  cats.forEach((c, i) => {
    if (horiz) out += `<text x="${f2(x0 - fs * 0.5)}" y="${f2(y0 + (ph * (i + 0.5)) / n + fs * 0.35)}" text-anchor="end">${esc(c)}</text>`;
    else out += `<text x="${f2(x0 + (pw * (i + 0.5)) / n)}" y="${f2(y0 + ph + fs * 1.3)}" text-anchor="middle">${esc(c)}</text>`;
  });
  out += `<line x1="${x0}" y1="${f2(horiz ? y0 : y0 + ph - val(0) * ph)}" x2="${f2(horiz ? x0 : x0 + pw)}" y2="${f2(y0 + ph - (horiz ? 0 : val(0) * ph))}" stroke="${col}" stroke-opacity=".5" stroke-width="2"/>`;
  return out + '</svg>';
}

/* ---------- a whole slide ---------- */
function renderSlide(slide, doc, opts = {}) {
  const s = el('div', { class: 'slide' + (opts.edit ? ' slide-edit' : '') });
  s.style.width = doc.size.w + 'px';
  s.style.height = doc.size.h + 'px';
  s.append(renderBg(slide.bg, doc));
  const layer = el('div', { class: 'slide-els' });
  for (const e of slide.els) layer.append(renderEl(e, doc, opts));
  s.append(layer);
  return s;
}
/* a slide drawn small: the real slide, scaled down */
function slideThumb(slide, doc, width) {
  const sc = width / doc.size.w;
  const wrap = el('div', { class: 'thumb-wrap' });
  wrap.style.width = width + 'px';
  wrap.style.height = Math.round(doc.size.h * sc) + 'px';
  const s = renderSlide(slide, doc, { thumb: true });
  s.style.transform = `scale(${sc})`;
  s.style.transformOrigin = '0 0';
  wrap.append(s);
  return wrap;
}
/* wait until the pictures and fonts of a drawn slide are ready (pictures, thumbnails, PDFs) */
async function settleSlide(node, timeout = 8000) {
  const imgs = $$('img', node).map((i) => (i.complete ? i.decode().catch(() => null) : new Promise((r) => { i.onload = i.onerror = r; })));
  const vids = $$('video', node).map((v) => new Promise((r) => { if (v.readyState >= 2) return r(); v.addEventListener('loadeddata', r, { once: true }); v.addEventListener('error', r, { once: true }); }));
  const bgs = $$('.slide-bg-img', node).map((d) => { const m = /url\("(.+)"\)/.exec(d.style.backgroundImage); if (!m) return null; const i = new Image(); i.src = m[1]; return i.decode().catch(() => null); });
  await Promise.race([Promise.all([...imgs, ...vids, ...bgs, document.fonts.ready]), sleep(timeout)]);
  await nextFrame();
}
