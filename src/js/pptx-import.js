/* Oholio Slides — reading PowerPoint (.pptx) files: slides, layouts and masters, text, shapes, pictures,
   videos, tables, charts, backgrounds, speaker notes, transitions and animations */
'use strict';

const EMU_PX = 6350; // 914400 EMU per inch ÷ 144 px per inch
const NS = {
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  c: 'http://schemas.openxmlformats.org/drawingml/2006/chart',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
};
const PRESET_COLORS = { white: '#ffffff', black: '#000000', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', gray: '#808080', grey: '#808080', orange: '#ffa500', purple: '#800080', silver: '#c0c0c0', navy: '#000080', ltGray: '#d3d3d3', dkGray: '#a9a9a9' };
const GEOM_MAP = {
  rect: 'rect', roundRect: 'roundRect', snipRoundRect: 'roundRect', round1Rect: 'roundRect', round2SameRect: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rtTriangle: 'rightTriangle',
  diamond: 'diamond', pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star5: 'star5', star6: 'star5', star7: 'star5', star8: 'star8', star10: 'star8', star12: 'star8', star16: 'star8', star24: 'star8',
  heart: 'heart', rightArrow: 'arrowRight', leftArrow: 'arrowLeft', upArrow: 'arrowUp', downArrow: 'arrowDown', chevron: 'chevron', homePlate: 'chevron', parallelogram: 'parallelogram',
  trapezoid: 'trapezoid', plus: 'plus', mathPlus: 'plus', mathMultiply: 'cross', wedgeRoundRectCallout: 'speech', wedgeRectCallout: 'speech', wedgeEllipseCallout: 'speech', cloudCallout: 'cloud', cloud: 'cloud',
  donut: 'donut', flowChartProcess: 'rect', flowChartAlternateProcess: 'roundRect', flowChartDecision: 'diamond', flowChartConnector: 'ellipse', flowChartTerminator: 'pill', flowChartDelay: 'arch', ribbon2: 'banner', ribbon: 'banner',
  flowChartPredefinedProcess: 'rect', flowChartInputOutput: 'parallelogram', snip1Rect: 'rect', snip2SameRect: 'rect', plaque: 'roundRect', frame: 'rect', bevel: 'rect', can: 'rect', cube: 'rect',
};

const PptxImport = {
  /* ---------- small XML helpers ---------- */
  kids(n, name) { return n ? [...n.children].filter((c) => c.localName === name) : []; },
  kid(n, name) { return n ? [...n.children].find((c) => c.localName === name) || null : null; },
  path(n, ...names) { let x = n; for (const nm of names) { x = this.kid(x, nm); if (!x) return null; } return x; },
  attr(n, a, d = null) { if (!n) return d; const v = n.getAttribute(a); return v == null ? d : v; },
  num(n, a, d = 0) { const v = this.attr(n, a); return v == null ? d : +v; },
  rid(n, a = 'embed') { return n ? n.getAttributeNS(NS.r, a) || n.getAttribute('r:' + a) : null; },
  async xml(path) {
    const f = this.zip.file(path);
    if (!f) return null;
    return new DOMParser().parseFromString(await f.async('string'), 'application/xml');
  },
  async rels(path) {
    const dir = path.replace(/[^/]+$/, ''), base = path.split('/').pop();
    const doc = await this.xml(`${dir}_rels/${base}.rels`);
    const out = {};
    if (!doc) return out;
    for (const r of doc.getElementsByTagName('Relationship')) {
      const t = r.getAttribute('Target');
      out[r.getAttribute('Id')] = { type: (r.getAttribute('Type') || '').split('/').pop(), target: r.getAttribute('TargetMode') === 'External' ? t : this.resolve(dir, t), external: r.getAttribute('TargetMode') === 'External' };
    }
    return out;
  },
  resolve(dir, t) {
    if (t.startsWith('/')) return t.slice(1);
    const parts = (dir + t).split('/');
    const out = [];
    for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); }
    return out.join('/');
  },
  relOf(rels, type) { return Object.values(rels).find((r) => r.type === type); },

  /* ---------- colors ---------- */
  color(n, ctx) {
    if (!n) return null;
    const c = [...n.children].find((x) => /Clr$/.test(x.localName));
    if (!c) return null;
    let hex = null;
    if (c.localName === 'srgbClr') hex = '#' + this.attr(c, 'val', '000000');
    else if (c.localName === 'schemeClr') {
      let v = this.attr(c, 'val');
      if (v === 'phClr' && ctx.phClr) hex = ctx.phClr;
      else { v = (ctx.clrMap && ctx.clrMap[v]) || v; hex = this.theme.colors[v] || '#000000'; }
    } else if (c.localName === 'sysClr') hex = '#' + this.attr(c, 'lastClr', this.attr(c, 'val') === 'window' ? 'FFFFFF' : '000000');
    else if (c.localName === 'prstClr') hex = PRESET_COLORS[this.attr(c, 'val')] || '#000000';
    else if (c.localName === 'scrgbClr') hex = rgbToHex(this.num(c, 'r') / 1000 * 2.55, this.num(c, 'g') / 1000 * 2.55, this.num(c, 'b') / 1000 * 2.55);
    else if (c.localName === 'hslClr') hex = hslHex(this.num(c, 'hue') / 60000, this.num(c, 'sat') / 100000, this.num(c, 'lum') / 100000);
    if (!hex) return null;
    let alpha = 1;
    let { r, g, b } = hexToRgb(hex);
    for (const m of c.children) {
      const v = this.num(m, 'val') / 100000;
      if (m.localName === 'alpha') alpha = v;
      else if (m.localName === 'lumMod' || m.localName === 'lumOff') {
        const [h, s, l] = rgbHsl(r, g, b);
        const nl = m.localName === 'lumMod' ? l * v : l + v;
        ({ r, g, b } = hexToRgb(hslHex(h, s, clamp(nl, 0, 1))));
      } else if (m.localName === 'tint' || m.localName === 'shade') {
        // PowerPoint mixes tints and shades in linear light, so a 75% tint of black is a mid gray
        const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
        const srgb = (c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
        const f = m.localName === 'tint' ? (c) => srgb(lin(c) * v + (1 - v)) : (c) => srgb(lin(c) * v);
        r = f(r); g = f(g); b = f(b);
      }
    }
    return { hex: rgbToHex(r, g, b), alpha };
  },
  fillOf(spPr, ctx, styleNode) {
    if (spPr) {
      if (this.kid(spPr, 'noFill')) return { type: 'none' };
      const sf = this.kid(spPr, 'solidFill');
      if (sf) { const c = this.color(sf, ctx); return c ? { type: 'solid', color: c.hex, alpha: c.alpha } : null; }
      const gf = this.kid(spPr, 'gradFill');
      if (gf) {
        const stops = this.kids(this.kid(gf, 'gsLst'), 'gs').map((g) => ({ pos: this.num(g, 'pos') / 100000, c: this.color(g, ctx) })).filter((x) => x.c).sort((a, b) => a.pos - b.pos);
        if (stops.length) {
          const lin = this.kid(gf, 'lin');
          return { type: this.kid(gf, 'path') ? 'radial' : 'linear', from: stops[0].c.hex, to: stops[stops.length - 1].c.hex, angle: lin ? Math.round(this.num(lin, 'ang') / 60000 + 90) % 360 : 180 };
        }
      }
      const bf = this.kid(spPr, 'blipFill');
      if (bf) return { type: 'blip', node: bf };
      if (this.kid(spPr, 'grpFill') && ctx.grpFill) return ctx.grpFill;
    }
    if (styleNode) {
      const fr = this.path(styleNode, 'fillRef');
      if (fr && this.num(fr, 'idx') > 0) { const c = this.color(fr, ctx); if (c) return { type: 'solid', color: c.hex, alpha: c.alpha }; }
    }
    return null;
  },
  lineOf(spPr, ctx, styleNode) {
    const ln = spPr && this.kid(spPr, 'ln');
    let color = null, width = null, none = false, dash = 'solid';
    if (ln) {
      if (this.kid(ln, 'noFill')) none = true;
      const sf = this.kid(ln, 'solidFill');
      if (sf) color = this.color(sf, ctx)?.hex;
      if (ln.hasAttribute('w')) width = this.num(ln, 'w') / EMU_PX;
      const pd = this.kid(ln, 'prstDash');
      if (pd) { const v = this.attr(pd, 'val'); dash = /dot/i.test(v) && !/dash/i.test(v) ? 'dot' : v === 'solid' ? 'solid' : 'dash'; }
    }
    if (!none && !color && styleNode) {
      const lr = this.path(styleNode, 'lnRef');
      if (lr && this.num(lr, 'idx') > 0) { const c = this.color(lr, ctx); if (c) color = c.hex; if (width == null) width = [0, 0.75, 1.5, 2.25][this.num(lr, 'idx')] * 2 || 2; }
    }
    if (none || !color) return null;
    return { color, width: Math.max(0.5, width ?? 1.5), dash, head: this.attr(this.kid(ln, 'headEnd'), 'type'), tail: this.attr(this.kid(ln, 'tailEnd'), 'type') };
  },

  /* ---------- the whole file ---------- */
  async parse(bytes, { fitTo } = {}) {
    this.zip = await JSZip.loadAsync(bytes);
    const pres = await this.xml('ppt/presentation.xml');
    if (!pres) throw new Error('This file isn’t a PowerPoint presentation (.pptx).');
    const presRels = await this.rels('ppt/presentation.xml');
    const sz = pres.getElementsByTagNameNS(NS.p, 'sldSz')[0];
    const cx = sz ? +sz.getAttribute('cx') : 12192000, cy = sz ? +sz.getAttribute('cy') : 6858000;
    let W = Math.round(cx / EMU_PX), H = Math.round(cy / EMU_PX);
    this.scale = 1;
    if (fitTo) { this.scale = Math.min(fitTo.w / W, fitTo.h / H); this.offX = (fitTo.w - W * this.scale) / 2; this.offY = (fitTo.h - H * this.scale) / 2; W = fitTo.w; H = fitTo.h; }
    else { this.offX = 0; this.offY = 0; }
    this.defaultText = pres.getElementsByTagNameNS(NS.p, 'defaultTextStyle')[0] || null;
    this.cache = new Map();
    this.media = new Map();
    const ids = [...pres.getElementsByTagNameNS(NS.p, 'sldId')];
    const slides = [];
    this.theme = { colors: {}, major: 'Calibri Light', minor: 'Calibri' };
    let n = 0;
    for (const s of ids) {
      const rel = presRels[this.rid(s, 'id')];
      if (!rel) continue;
      n++;
      if (this.onProgress) this.onProgress(n, ids.length);
      try { slides.push(await this.slide(rel.target, s.getAttribute('show') === '0')); } catch (err) { console.warn('Slide', rel.target, err); slides.push({ id: uid('s'), bg: { type: 'color', color: '#ffffff' }, els: [], anims: [], transition: { type: 'none', dur: 600 }, notes: '' }); }
    }
    return { size: { w: W, h: H }, slides };
  },
  async part(path) {
    if (this.cache.has(path)) return this.cache.get(path);
    const p = (async () => ({ doc: await this.xml(path), rels: await this.rels(path), path }))();
    this.cache.set(path, p);
    return p;
  },
  async loadTheme(masterRels) {
    const t = this.relOf(masterRels, 'theme');
    if (!t) return;
    const th = await this.part(t.target);
    const doc = th.doc;
    if (!doc) return;
    const cs = doc.getElementsByTagNameNS(NS.a, 'clrScheme')[0];
    const colors = {};
    if (cs) for (const c of cs.children) { const col = [...c.children][0]; if (!col) continue; colors[c.localName] = col.localName === 'sysClr' ? '#' + (col.getAttribute('lastClr') || '000000') : '#' + (col.getAttribute('val') || '000000'); }
    const fs = doc.getElementsByTagNameNS(NS.a, 'fontScheme')[0];
    const major = fs && this.attr(this.path(fs, 'majorFont', 'latin'), 'typeface');
    const minor = fs && this.attr(this.path(fs, 'minorFont', 'latin'), 'typeface');
    this.theme = { colors, major: major || 'Calibri Light', minor: minor || 'Calibri', fmt: doc.getElementsByTagNameNS(NS.a, 'fmtScheme')[0] || null };
  },
  font(tf) {
    if (!tf) return null;
    if (tf === '+mj-lt' || tf === '+mj-ea') return this.theme.major;
    if (tf === '+mn-lt' || tf === '+mn-ea') return this.theme.minor;
    return tf;
  },
  clrMapOf(node) {
    const m = node && (this.kid(node, 'clrMap') || this.path(node, 'clrMapOvr', 'overrideClrMapping'));
    if (!m) return null;
    const out = {};
    for (const a of m.attributes) out[a.name] = a.value;
    return out;
  },
  async slide(path, hidden) {
    const sl = await this.part(path);
    const layoutRel = this.relOf(sl.rels, 'slideLayout');
    const lay = layoutRel ? await this.part(layoutRel.target) : null;
    const masterRel = lay && this.relOf(lay.rels, 'slideMaster');
    const mas = masterRel ? await this.part(masterRel.target) : null;
    if (mas) await this.loadTheme(mas.rels);
    const sRoot = sl.doc.documentElement, lRoot = lay?.doc?.documentElement, mRoot = mas?.doc?.documentElement;
    const clrMap = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', ...(this.clrMapOf(mRoot) || {}), ...(this.clrMapOf(lRoot) || {}), ...(this.clrMapOf(sRoot) || {}) };
    const ctx = { clrMap, slide: sl, layout: lay, master: mas, idMap: {}, phIndex: this.phIndex(lay, mas) };
    const out = { id: uid('s'), bg: { type: 'color', color: '#ffffff' }, els: [], anims: [], transition: { type: 'none', dur: 600, dir: 'left' }, advance: 0, notes: '', hidden: hidden || undefined };
    out.bg = (await this.background(sRoot, sl, ctx)) || (lRoot && await this.background(lRoot, lay, ctx)) || (mRoot && await this.background(mRoot, mas, ctx)) || { type: 'color', color: this.theme.colors[clrMap.bg1] || '#ffffff' };
    // master and layout artwork (logos, bars), then the slide's own content
    const showMaster = this.attr(sRoot, 'showMasterSp') !== '0' && this.attr(lRoot, 'showMasterSp') !== '0';
    if (mRoot && showMaster) await this.tree(this.path(mRoot, 'cSld', 'spTree'), { ...ctx, part: mas, level: 'master' }, out.els);
    if (lRoot && this.attr(sRoot, 'showMasterSp') !== '0') await this.tree(this.path(lRoot, 'cSld', 'spTree'), { ...ctx, part: lay, level: 'layout' }, out.els);
    await this.tree(this.path(sRoot, 'cSld', 'spTree'), { ...ctx, part: sl, level: 'slide' }, out.els);
    // notes
    const nr = this.relOf(sl.rels, 'notesSlide');
    if (nr) {
      const np = await this.part(nr.target);
      if (np.doc) {
        const body = [...np.doc.getElementsByTagNameNS(NS.p, 'sp')].find((sp) => { const ph = sp.getElementsByTagNameNS(NS.p, 'ph')[0]; return ph && (ph.getAttribute('type') === 'body' || (!ph.getAttribute('type') && ph.getAttribute('idx') === '1')); });
        if (body) out.notes = [...body.getElementsByTagNameNS(NS.a, 'p')].map((p) => [...p.getElementsByTagNameNS(NS.a, 't')].map((t) => t.textContent).join('')).join('\n').trim();
      }
    }
    // transition
    const tr = this.kid(sRoot, 'transition') || this.altKid(sRoot, 'transition');
    if (tr) {
      const kind = [...tr.children].find((c) => c.namespaceURI === NS.p || c.namespaceURI?.includes('powerpoint'));
      const name = kind?.localName || '';
      const map = { fade: 'fade', push: 'push', wipe: 'wipe', cover: 'cover', pull: 'uncover', zoom: 'zoom', dissolve: 'fade', split: 'wipe', randomBar: 'fade', flip: 'flip', fly: 'push', reveal: 'uncover', morph: 'fade', vortex: 'zoom', ferris: 'push', gallery: 'push', conveyor: 'push', pan: 'push', switch: 'flip', prism: 'push', doors: 'wipe', window: 'zoom', shred: 'fade', ripple: 'zoom', glitter: 'fade', honeycomb: 'fade', flash: 'fade', vortex2: 'zoom' };
      const t = map[name] || (name ? 'fade' : 'none');
      const d = this.attr(kind, 'dir');
      out.transition = { type: t, dur: this.attr(tr, 'dur') ? +this.attr(tr, 'dur') : ({ fast: 400, med: 700, slow: 1000 }[this.attr(tr, 'spd')] || 700), dir: { l: 'left', r: 'right', u: 'top', d: 'bottom' }[d] || 'left' };
      if (this.attr(name === 'fade' ? kind : null, 'thruBlk') === '1' || this.attr(kind, 'thruBlk') === 'true') out.transition.type = 'dissolve';
      if (tr.hasAttribute('advTm')) out.advance = Math.max(1, Math.round(+tr.getAttribute('advTm') / 1000));
    }
    out.anims = this.animations(sRoot, ctx);
    return out;
  },
  altKid(root, name) {
    for (const ac of this.kids(root, 'AlternateContent')) {
      for (const branch of [...ac.children]) { const k = this.kid(branch, name); if (k) return k; }
    }
    return null;
  },
  phIndex(lay, mas) {
    const index = (part) => {
      const out = [];
      if (!part?.doc) return out;
      for (const sp of part.doc.getElementsByTagNameNS(NS.p, 'sp')) {
        const ph = sp.getElementsByTagNameNS(NS.p, 'ph')[0];
        if (ph) out.push({ type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx'), sp });
      }
      for (const pic of part.doc.getElementsByTagNameNS(NS.p, 'pic')) {
        const ph = pic.getElementsByTagNameNS(NS.p, 'ph')[0];
        if (ph) out.push({ type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx'), sp: pic });
      }
      return out;
    };
    return { layout: index(lay), master: index(mas) };
  },
  findPh(list, type, idx) {
    const norm = (t) => (t === 'ctrTitle' ? 'title' : t === 'subTitle' || t === 'obj' ? 'body' : t);
    return (idx != null && list.find((p) => p.idx === idx)) || list.find((p) => p.type === type) || list.find((p) => norm(p.type) === norm(type)) || null;
  },
  async background(root, part, ctx) {
    const bg = this.path(root, 'cSld', 'bg');
    if (!bg) return null;
    const pr = this.kid(bg, 'bgPr');
    if (pr) {
      const f = this.fillOf(pr, ctx);
      if (!f || f.type === 'none') return null;
      if (f.type === 'solid') return { type: 'color', color: f.color };
      if (f.type === 'linear' || f.type === 'radial') return { type: f.type, from: f.from, to: f.to, angle: f.angle };
      if (f.type === 'blip') { const id = await this.blipMedia(f.node, part); if (id) return { type: 'image', media: id, color: '#000000', fit: 'cover' }; }
      return null;
    }
    const ref = this.kid(bg, 'bgRef');
    if (ref) {
      const c = this.color(ref, ctx);
      const idx = this.num(ref, 'idx');
      // theme background fills (1001+): solid ones come through; pictures and gradients from the theme are rarely used
      if (idx >= 1001 && this.theme.fmt) {
        const list = this.theme.fmt.getElementsByTagNameNS(NS.a, 'bgFillStyleLst')[0];
        const item = list && [...list.children][idx - 1001];
        if (item) {
          const f = this.fillOf({ children: [item], getAttribute: () => null }, { ...ctx, phClr: c?.hex });
          if (f?.type === 'solid') return { type: 'color', color: f.color };
          if (f?.type === 'linear' || f?.type === 'radial') return { type: f.type, from: f.from, to: f.to, angle: f.angle };
        }
      }
      if (c) return { type: 'color', color: c.hex };
    }
    return null;
  },
  async blipMedia(blipFill, part) {
    const blip = this.kid(blipFill, 'blip');
    const rid = this.rid(blip, 'embed');
    const rel = rid && part.rels[rid];
    if (!rel || rel.external) return null;
    return this.mediaFor(rel.target);
  },
  async mediaFor(target) {
    if (this.media.has(target)) return this.media.get(target);
    const f = this.zip.file(target);
    if (!f) return null;
    let mime = mimeFromName(target);
    let bytes = await f.async('uint8array');
    if (mime === 'image/x-emf' || mime === 'image/x-wmf' || mime === 'image/tiff') { this.media.set(target, null); return null; } // pictures browsers can't show
    if (!mime) mime = 'image/png';
    const id = await Media.add(bytes, mime);
    this.media.set(target, id);
    return id;
  },

  /* ---------- shapes ---------- */
  xf(spPr, ctx) {
    const xfrm = spPr && this.kid(spPr, 'xfrm');
    if (!xfrm) return null;
    const off = this.kid(xfrm, 'off'), ext = this.kid(xfrm, 'ext');
    if (!off || !ext) return null;
    let x = this.num(off, 'x') / EMU_PX, y = this.num(off, 'y') / EMU_PX, w = this.num(ext, 'cx') / EMU_PX, h = this.num(ext, 'cy') / EMU_PX;
    // inside groups: map the child coordinates into the slide
    if (ctx.grp) { const g = ctx.grp; x = g.x + (x - g.cx) * g.sx; y = g.y + (y - g.cy) * g.sy; w *= g.sx; h *= g.sy; }
    const s = this.scale;
    return { x: x * s + this.offX, y: y * s + this.offY, w: w * s, h: h * s, rot: this.num(xfrm, 'rot') / 60000, flipH: this.attr(xfrm, 'flipH') === '1', flipV: this.attr(xfrm, 'flipV') === '1' };
  },
  async tree(spTree, ctx, out) {
    if (!spTree) return;
    for (const n of [...spTree.children]) {
      try { await this.node(n, ctx, out); } catch (err) { console.warn('Shape', n.localName, err); }
    }
  },
  async node(n, ctx, out) {
    switch (n.localName) {
      case 'sp': return this.sp(n, ctx, out);
      case 'pic': return this.pic(n, ctx, out);
      case 'cxnSp': return this.cxn(n, ctx, out);
      case 'grpSp': {
        const gp = this.kid(n, 'grpSpPr');
        const xfrm = gp && this.kid(gp, 'xfrm');
        if (!xfrm) return this.tree(n, ctx, out);
        const off = this.kid(xfrm, 'off'), ext = this.kid(xfrm, 'ext'), co = this.kid(xfrm, 'chOff'), ce = this.kid(xfrm, 'chExt');
        let gx = this.num(off, 'x') / EMU_PX, gy = this.num(off, 'y') / EMU_PX, gw = this.num(ext, 'cx') / EMU_PX, gh = this.num(ext, 'cy') / EMU_PX;
        if (ctx.grp) { const g = ctx.grp; gx = g.x + (gx - g.cx) * g.sx; gy = g.y + (gy - g.cy) * g.sy; gw *= g.sx; gh *= g.sy; }
        const cw = this.num(ce, 'cx') / EMU_PX || 1, ch = this.num(ce, 'cy') / EMU_PX || 1;
        const grp = { x: gx, y: gy, cx: this.num(co, 'x') / EMU_PX, cy: this.num(co, 'y') / EMU_PX, sx: gw / cw, sy: gh / ch };
        const grpFill = this.fillOf(gp, ctx);
        return this.tree(n, { ...ctx, grp, grpFill: grpFill && grpFill.type !== 'blip' ? grpFill : ctx.grpFill }, out);
      }
      case 'graphicFrame': return this.frame(n, ctx, out);
      case 'AlternateContent': {
        const choice = this.kid(n, 'Choice'), fb = this.kid(n, 'Fallback');
        const before = out.length;
        if (choice) await this.tree(choice, ctx, out);
        if (out.length === before && fb) await this.tree(fb, ctx, out);
        return;
      }
      default: return;
    }
  },
  phOf(n) {
    const nv = this.kid(n, 'nvSpPr') || this.kid(n, 'nvPicPr') || this.kid(n, 'nvGraphicFramePr');
    const ph = nv && this.path(nv, 'nvPr', 'ph');
    return ph ? { type: this.attr(ph, 'type', 'body'), idx: this.attr(ph, 'idx') } : null;
  },
  cNvPr(n) { const nv = this.kid(n, 'nvSpPr') || this.kid(n, 'nvPicPr') || this.kid(n, 'nvCxnSpPr') || this.kid(n, 'nvGraphicFramePr'); return nv && this.kid(nv, 'cNvPr'); },
  /* the placeholder chain: this shape, then the matching one in the layout, then in the master */
  chain(n, ctx) {
    const ph = this.phOf(n);
    const list = [n];
    if (!ph) return { ph: null, list };
    if (ctx.level === 'slide') { const l = this.findPh(ctx.phIndex.layout, ph.type, ph.idx); if (l) list.push(l.sp); }
    if (ctx.level !== 'master') { const m = this.findPh(ctx.phIndex.master, ph.type, ctx.level === 'slide' && list[1] ? this.phOf(list[1])?.idx : ph.idx); if (m) list.push(m.sp); }
    return { ph, list };
  },
  async sp(n, ctx, out) {
    const { ph, list } = this.chain(n, ctx);
    // placeholders on layouts and masters are prompts for the slide, not artwork
    if (ph && ctx.level !== 'slide') return;
    if (ph && ['dt', 'ftr', 'sldNum'].includes(ph.type) && !this.hasText(n)) return;
    const spPr = this.kid(n, 'spPr');
    let box = null;
    for (const s of list) { box = this.xf(this.kid(s, 'spPr'), ctx); if (box) break; }
    if (!box) return;
    const style = this.kid(n, 'style');
    const cnv = this.cNvPr(n);
    const geomNode = list.map((s) => this.kid(this.kid(s, 'spPr'), 'prstGeom') || this.kid(this.kid(s, 'spPr'), 'custGeom')).find(Boolean);
    let fill = this.fillOf(spPr, ctx, style);
    if (!fill && ph) for (const s of list.slice(1)) { fill = this.fillOf(this.kid(s, 'spPr'), ctx, this.kid(s, 'style')); if (fill) break; }
    const line = this.lineOf(spPr, ctx, style);
    const hasText = this.hasText(n);
    const txt = hasText || ph ? await this.text(n, list, ctx, ph) : null;
    const prst = geomNode?.localName === 'prstGeom' ? this.attr(geomNode, 'prst', 'rect') : geomNode ? 'custom' : 'rect';
    const visibleFill = fill && fill.type !== 'none';
    const base = { rot: box.rot || 0, flipH: box.flipH || undefined, flipV: box.flipV || undefined };
    const opacity = fill?.alpha != null && fill.alpha < 1 && !hasText ? fill.alpha : 1;
    if (fill?.type === 'blip' && !hasText) {
      const id = await this.blipMedia(fill.node, ctx.part);
      if (!id) return;
      const e = makeImage(id, box.x, box.y, box.w, box.h, base);
      if (prst !== 'rect' && GEOM_MAP[prst]) e.mask = GEOM_MAP[prst];
      this.place(e, cnv, ctx, out);
      return;
    }
    if (!visibleFill && !line && !hasText) {
      if (ph && ctx.level === 'slide' && txt) {
        // an empty placeholder: an empty text box that prompts like PowerPoint does
        const e = makeText(box.x, box.y, box.w, box.h, '', txt.style, { autoH: false, pad: txt.pad, ph: ph.type === 'title' || ph.type === 'ctrTitle' ? 'Click to add title' : ph.type === 'subTitle' ? 'Click to add subtitle' : 'Click to add text', role: ph.type === 'title' || ph.type === 'ctrTitle' ? 'title' : 'body', ...base });
        e.html = '<p><br></p>';
        this.place(e, cnv, ctx, out);
      }
      return;
    }
    let e;
    if (!visibleFill && !line && prst === 'rect' || (!visibleFill && !line && hasText)) {
      e = makeText(box.x, box.y, box.w, box.h, txt.html, txt.style, { autoH: !!txt.autoFit, pad: txt.pad, ...base });
      if (ph) e.role = ph.type === 'title' || ph.type === 'ctrTitle' ? 'title' : 'body';
    } else {
      let kind = GEOM_MAP[prst] || (prst === 'custom' ? 'custom' : 'rect');
      e = makeShape(kind, box.x, box.y, box.w, box.h, base);
      if (kind === 'custom') { const cmds = this.custPath(geomNode); if (cmds) e.cmds = cmds; else e.shape = 'rect'; }
      if (prst === 'roundRect' || prst === 'round2SameRect' || prst === 'round1Rect' || prst === 'flowChartAlternateProcess' || prst === 'plaque') {
        const gd = geomNode && [...geomNode.getElementsByTagNameNS(NS.a, 'gd')].find((g) => g.getAttribute('name') === 'adj' || g.getAttribute('name') === 'adj1');
        const adj = gd ? +String(gd.getAttribute('fmla')).replace(/\D/g, '') : 16667;
        e.radius = Math.round(Math.min(box.w, box.h) * adj / 100000);
      }
      e.fill = visibleFill ? (fill.type === 'solid' ? { type: 'solid', color: fill.color } : fill.type === 'blip' ? { type: 'solid', color: '#cccccc' } : { type: fill.type, from: fill.from, to: fill.to, angle: fill.angle }) : { type: 'none' };
      e.stroke = line ? { color: line.color, width: Math.round(line.width * this.scale * 10) / 10, dash: line.dash } : { color: '#000000', width: 0, dash: 'solid' };
      if (txt) { e.html = txt.html; e.style = txt.style; e.pad = txt.pad; } else { e.html = ''; }
      if (opacity < 1) e.opacity = opacity;
    }
    this.place(e, cnv, ctx, out);
  },
  place(e, cnv, ctx, out) {
    if (cnv && this.attr(cnv, 'hidden') === '1') e.hidden = true;
    if (cnv && ctx.level === 'slide') ctx.idMap[this.attr(cnv, 'id')] = e.id;
    const name = cnv && this.attr(cnv, 'name');
    if (ctx.level !== 'slide') e.locked = true; // layout and master artwork stays put, like in PowerPoint
    const hl = cnv && this.kid(cnv, 'hlinkClick');
    if (hl) { const rel = ctx.part.rels[this.rid(hl, 'id')]; if (rel?.external && /^https?:/i.test(rel.target)) e.link = rel.target; }
    if (name && ctx.level === 'slide' && !/^(TextBox|Rectangle|Title|Content|Text|Subtitle|Picture|Oval|Straight|Table|Chart|Google Shape)/i.test(name)) e.name = name.slice(0, 60);
    out.push(e);
  },
  hasText(n) {
    const tb = this.kid(n, 'txBody');
    if (!tb) return false;
    return [...tb.getElementsByTagNameNS(NS.a, 't')].some((t) => t.textContent.trim());
  },
  custPath(geom) {
    const pl = this.kid(geom, 'pathLst');
    const paths = this.kids(pl, 'path');
    if (!paths.length) return null;
    const cmds = [];
    for (const p of paths) {
      const pw = this.num(p, 'w') || 1, ph = this.num(p, 'h') || 1;
      let cx = 0, cy = 0;
      const pt = (n) => [this.num(n, 'x') / pw, this.num(n, 'y') / ph];
      for (const c of p.children) {
        const pts = this.kids(c, 'pt');
        if (c.localName === 'moveTo') { const [x, y] = pt(pts[0]); cmds.push(['M', x, y]); cx = x; cy = y; }
        else if (c.localName === 'lnTo') { const [x, y] = pt(pts[0]); cmds.push(['L', x, y]); cx = x; cy = y; }
        else if (c.localName === 'cubicBezTo') { const a = pt(pts[0]), b = pt(pts[1]), d = pt(pts[2]); cmds.push(['C', ...a, ...b, ...d]); cx = d[0]; cy = d[1]; }
        else if (c.localName === 'quadBezTo') { const a = pt(pts[0]), d = pt(pts[1]); cmds.push(['Q', ...a, ...d]); cx = d[0]; cy = d[1]; }
        else if (c.localName === 'arcTo') {
          const wr = this.num(c, 'wR') / pw, hr = this.num(c, 'hR') / ph, st = this.num(c, 'stAng') / 60000 * DEG, sw = this.num(c, 'swAng') / 60000 * DEG;
          const ox = cx - wr * Math.cos(st), oy = cy - hr * Math.sin(st);
          const ex = ox + wr * Math.cos(st + sw), ey = oy + hr * Math.sin(st + sw);
          cmds.push(['A', wr, hr, Math.abs(sw) > Math.PI ? 1 : 0, sw > 0 ? 1 : 0, ex, ey]); cx = ex; cy = ey;
        } else if (c.localName === 'close') cmds.push(['Z']);
      }
    }
    return cmds.length ? cmds : null;
  },

  /* ---------- text ---------- */
  lvlProps(lstStyle, lvl) { return lstStyle ? this.kid(lstStyle, `lvl${lvl + 1}pPr`) : null; },
  async text(n, list, ctx, ph) {
    const tb = this.kid(n, 'txBody');
    // where inherited text settings come from, most specific first
    const lsts = list.map((s) => this.path(s, 'txBody', 'lstStyle')).filter(Boolean);
    const bodyPrs = list.map((s) => this.path(s, 'txBody', 'bodyPr')).filter(Boolean);
    const mRoot = ctx.master?.doc?.documentElement;
    const txStyles = mRoot && this.kid(mRoot, 'txStyles');
    const cat = !ph ? null : (ph.type === 'title' || ph.type === 'ctrTitle') ? 'titleStyle' : ['body', 'subTitle', 'obj'].includes(ph.type) || (ph.type === 'body') ? 'bodyStyle' : 'otherStyle';
    if (cat && txStyles) lsts.push(this.kid(txStyles, cat));
    else if (!ph && this.defaultText) lsts.push(this.defaultText);
    if (!ph && txStyles) lsts.push(this.kid(txStyles, 'otherStyle'));
    const bp = (attr) => { for (const b of bodyPrs) if (b.hasAttribute(attr)) return b.getAttribute(attr); return null; };
    const anchor = bp('anchor');
    const ins = (a, d) => { const v = bp(a); return Math.round(((v == null ? d : +v) / EMU_PX) * this.scale); };
    const pad = `${ins('tIns', 45720)}px ${ins('rIns', 91440)}px ${ins('bIns', 45720)}px ${ins('lIns', 91440)}px`;
    const fit = bodyPrs.map((b) => this.kid(b, 'normAutofit')).find(Boolean);
    const fontScale = fit && fit.hasAttribute('fontScale') ? +fit.getAttribute('fontScale') / 100000 : 1;
    const lnRed = fit && fit.hasAttribute('lnSpcReduction') ? +fit.getAttribute('lnSpcReduction') / 100000 : 0;
    const autoFit = !!bodyPrs.map((b) => this.kid(b, 'spAutoFit')).find(Boolean);
    const style = this.kid(n, 'style');
    const fontRefColor = style ? this.color(this.kid(style, 'fontRef'), ctx)?.hex : null;
    const paras = tb ? this.kids(tb, 'p') : [];
    const look = (lvl, kind, attr, sub) => {
      for (const l of lsts) {
        const p = this.lvlProps(l, lvl);
        if (!p) continue;
        const node = kind === 'p' ? p : this.kid(p, 'defRPr');
        if (!node) continue;
        if (sub) { const s = this.kid(node, sub); if (s) return s; continue; }
        if (node.hasAttribute(attr)) return node.getAttribute(attr);
      }
      return null;
    };
    const runProps = (rPr, lvl, pPr) => {
      const def = pPr && this.kid(pPr, 'defRPr');
      const get = (a) => { if (rPr && rPr.hasAttribute(a)) return rPr.getAttribute(a); if (def && def.hasAttribute(a)) return def.getAttribute(a); return look(lvl, 'r', a); };
      const sub = (s) => (rPr && this.kid(rPr, s)) || (def && this.kid(def, s)) || look(lvl, 'r', null, s);
      const sz = get('sz');
      const fillN = sub('solidFill');
      const col = fillN ? this.color(fillN, ctx)?.hex : fontRefColor || this.theme.colors[ctx.clrMap.tx1] || '#000000';
      const latin = sub('latin');
      return {
        size: Math.round(((sz ? +sz / 100 : 18) * fontScale * this.scale) * 10) / 10,
        weight: get('b') === '1' || get('b') === 'true' ? 700 : 400,
        italic: get('i') === '1' || get('i') === 'true',
        underline: !!get('u') && get('u') !== 'none',
        strike: !!get('strike') && get('strike') !== 'noStrike',
        color: col,
        font: this.font(latin && this.attr(latin, 'typeface')) || (cat === 'titleStyle' ? this.theme.major : this.theme.minor),
        caps: get('cap') === 'all' ? 'upper' : 'none',
        spc: get('spc') ? +get('spc') / 100 : 0,
      };
    };
    const items = [];
    let first = null;
    for (const p of paras) {
      const pPr = this.kid(p, 'pPr');
      const lvl = pPr && pPr.hasAttribute('lvl') ? +pPr.getAttribute('lvl') : 0;
      const pget = (a) => (pPr && pPr.hasAttribute(a) ? pPr.getAttribute(a) : look(lvl, 'p', a));
      const psub = (s) => (pPr && this.kid(pPr, s)) || look(lvl, 'p', null, s);
      const algn = pget('algn');
      let bullet = null;
      if (!psub('buNone')) { if (psub('buAutoNum')) bullet = 'number'; else if (psub('buChar') || psub('buBlip')) bullet = 'bullet'; }
      if (pPr && this.kid(pPr, 'buNone')) bullet = null;
      const ls = psub('lnSpc');
      let lh = null;
      if (ls) { const pct = this.kid(ls, 'spcPct'), pts = this.kid(ls, 'spcPts'); if (pct) lh = (+pct.getAttribute('val') / 100000) * 1.2 * (1 - lnRed); else if (pts) lh = { pts: +pts.getAttribute('val') / 100 }; }
      const sb = psub('spcBef'), spBefore = sb && this.kid(sb, 'spcPts') ? +this.kid(sb, 'spcPts').getAttribute('val') / 100 : 0;
      const runs = [];
      for (const r of p.children) {
        if (r.localName === 'r' || r.localName === 'fld') {
          const t = this.kid(r, 't');
          const props = runProps(this.kid(r, 'rPr'), lvl, pPr);
          const hl = this.kid(this.kid(r, 'rPr'), 'hlinkClick');
          let href = null;
          if (hl) { const rel = ctx.part.rels[this.rid(hl, 'id')]; if (rel?.external) href = rel.target; }
          runs.push({ text: t ? t.textContent : '', props, href });
        } else if (r.localName === 'br') runs.push({ br: true });
      }
      const endProps = runProps(this.kid(p, 'endParaRPr'), lvl, pPr);
      if (!first) first = runs.find((x) => x.text)?.props || null;
      items.push({ runs, lvl, algn, bullet, lh, spBefore, endProps });
    }
    if (!first) first = items[0]?.endProps || runProps(null, 0, null);
    const base = { font: first.font, size: first.size, weight: first.weight, italic: first.italic, underline: first.underline, strike: first.strike, color: first.color, caps: first.caps, ls: first.spc && first.size ? Math.round((first.spc / first.size) * 100) / 100 : 0 };
    const al = items[0]?.algn;
    base.align = al === 'ctr' ? 'center' : al === 'r' ? 'right' : al === 'just' ? 'justify' : 'left';
    base.valign = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top';
    const lh0 = items.find((i) => i.lh)?.lh;
    base.lh = typeof lh0 === 'number' ? Math.round(lh0 * 100) / 100 : lh0?.pts ? Math.round((lh0.pts / base.size) * 100) / 100 : 1.2 * (1 - lnRed);
    // paragraphs → html, with only the differences from the base written on each run
    let html = '';
    for (const it of items) {
      const attrs = [];
      if (it.bullet) attrs.push(`data-b="${it.bullet}"`);
      if (it.lvl) attrs.push(`data-l="${Math.min(4, it.lvl)}"`);
      const pst = [];
      const a = it.algn === 'ctr' ? 'center' : it.algn === 'r' ? 'right' : it.algn === 'just' ? 'justify' : it.algn ? 'left' : null;
      if (a && a !== base.align) pst.push(`text-align:${a}`);
      if (it.spBefore && html) pst.push(`margin-top:${Math.round(it.spBefore * PT * this.scale)}px`);
      if (pst.length) attrs.push(`style="${pst.join(';')}"`);
      let inner = '';
      for (const r of it.runs) {
        if (r.br) { inner += '<br>'; continue; }
        if (!r.text) continue;
        const d = r.props, css = [];
        if (d.font !== base.font) css.push(`font-family:${esc(fontStack(d.font))}`);
        if (Math.abs(d.size - base.size) > 0.05) css.push(`font-size:${Math.round(d.size * PT * 10) / 10}px`);
        if (d.weight !== base.weight) css.push(`font-weight:${d.weight}`);
        if (d.italic !== base.italic) css.push(`font-style:${d.italic ? 'italic' : 'normal'}`);
        if (d.color !== base.color) css.push(`color:${d.color}`);
        const deco = [d.underline && 'underline', d.strike && 'line-through'].filter(Boolean).join(' ');
        if (deco !== [base.underline && 'underline', base.strike && 'line-through'].filter(Boolean).join(' ')) css.push(`text-decoration:${deco || 'none'}`);
        if (d.caps !== base.caps) css.push(`text-transform:${d.caps === 'upper' ? 'uppercase' : 'none'}`);
        let t = esc(r.text);
        if (css.length) t = `<span style="${css.join(';').replace(/"/g, '&quot;')}">${t}</span>`;
        if (r.href && /^https?:/i.test(r.href)) t = `<a href="${esc(r.href)}">${t}</a>`;
        inner += t;
      }
      html += `<p${attrs.length ? ' ' + attrs.join(' ') : ''}>${inner || '<br>'}</p>`;
    }
    return { html: html || '<p><br></p>', style: defaultTextStyle(base), pad, autoFit };
  },

  /* ---------- pictures, videos, lines ---------- */
  async pic(n, ctx, out) {
    const { ph, list } = this.chain(n, ctx);
    if (ph && ctx.level !== 'slide') return;
    let box = null;
    for (const s of list) { box = this.xf(this.kid(s, 'spPr'), ctx); if (box) break; }
    if (!box) return;
    const bf = this.kid(n, 'blipFill');
    const cnv = this.cNvPr(n);
    // video?
    const nvPr = this.path(n, 'nvPicPr', 'nvPr');
    const vid = nvPr && (this.kid(nvPr, 'videoFile') || [...nvPr.getElementsByTagName('*')].find((x) => x.localName === 'media'));
    if (vid) {
      const rid = this.rid(vid, 'embed') || this.rid(vid, 'link');
      const rel = rid && ctx.part.rels[rid];
      if (rel && !rel.external) {
        const mime = mimeFromName(rel.target);
        if (/^video\//.test(mime)) {
          const f = this.zip.file(rel.target);
          if (f) {
            const id = await Media.add(await f.async('uint8array'), mime);
            const e = makeVideo(id, box.x, box.y, box.w, box.h, { rot: box.rot || 0, autoplay: true });
            this.place(e, cnv, ctx, out);
            return;
          }
        }
      }
    }
    const id = bf && await this.blipMedia(bf, ctx.part);
    if (!id) return;
    const e = makeImage(id, box.x, box.y, box.w, box.h, { rot: box.rot || 0, flipH: box.flipH || undefined, flipV: box.flipV || undefined });
    const src = this.kid(bf, 'srcRect');
    const m = Media.get(id);
    if (src && m?.w) {
      const l = this.num(src, 'l') / 100000, t = this.num(src, 't') / 100000, r = this.num(src, 'r') / 100000, b = this.num(src, 'b') / 100000;
      const vw = Math.max(0.01, 1 - l - r), vh = Math.max(0.01, 1 - t - b);
      const baseS = Math.max(box.w / m.w, box.h / m.h);
      const zx = (box.w / (vw * m.w)) / baseS, zy = (box.h / (vh * m.h)) / baseS;
      e.fit = { zoom: Math.max(1, Math.min(zx, zy)), cx: clamp(l + vw / 2, 0, 1), cy: clamp(t + vh / 2, 0, 1) };
    }
    const geom = this.path(n, 'spPr', 'prstGeom');
    const prst = geom && this.attr(geom, 'prst');
    if (prst && prst !== 'rect' && GEOM_MAP[prst]) {
      e.mask = GEOM_MAP[prst];
      if (e.mask === 'roundRect') { e.mask = 'none'; e.radius = Math.round(Math.min(box.w, box.h) * 0.16); }
    }
    const line = this.lineOf(this.kid(n, 'spPr'), ctx, this.kid(n, 'style'));
    if (line) e.stroke = { color: line.color, width: Math.round(line.width) };
    const alpha = this.kid(this.kid(bf, 'blip'), 'alphaModFix');
    if (alpha) e.opacity = this.num(alpha, 'amt', 100000) / 100000;
    this.place(e, cnv, ctx, out);
  },
  async cxn(n, ctx, out) {
    const box = this.xf(this.kid(n, 'spPr'), ctx);
    if (!box) return;
    const line = this.lineOf(this.kid(n, 'spPr'), ctx, this.kid(n, 'style')) || { color: '#000000', width: 2, dash: 'solid' };
    let x1 = box.x, y1 = box.y, x2 = box.x + box.w, y2 = box.y + box.h;
    if (box.flipH) [x1, x2] = [x2, x1];
    if (box.flipV) [y1, y2] = [y2, y1];
    if (box.rot) {
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2, a = box.rot * DEG;
      const rotP = (x, y) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)];
      [x1, y1] = rotP(x1, y1); [x2, y2] = rotP(x2, y2);
    }
    const end = (t) => (!t || t === 'none' ? 'none' : t === 'oval' ? 'dot' : 'arrow');
    const e = makeLine(Math.round(x1), Math.round(y1), Math.round(x2), Math.round(y2), { stroke: { color: line.color, width: Math.max(1, Math.round(line.width * this.scale * 10) / 10), dash: line.dash }, start: end(line.head), end: end(line.tail) });
    this.place(e, this.cNvPr(n), ctx, out);
  },

  /* ---------- tables and charts ---------- */
  async frame(n, ctx, out) {
    const xfrm = this.kid(n, 'xfrm');
    const box = this.xf({ children: xfrm ? [xfrm] : [] }, ctx);
    if (!box) return;
    const gd = this.path(n, 'graphic', 'graphicData');
    if (!gd) return;
    const tbl = this.kid(gd, 'tbl');
    if (tbl) return this.table(tbl, box, n, ctx, out);
    const chart = [...gd.children].find((c) => c.localName === 'chart');
    if (chart) return this.chart(chart, box, n, ctx, out);
    // SmartArt and other diagrams: PowerPoint keeps a drawn copy, which reads as shapes
    const rel = [...gd.getElementsByTagName('*')].map((x) => this.rid(x, 'dm')).find(Boolean);
    if (rel) {
      const dataRel = ctx.part.rels[rel];
      if (dataRel) {
        const drawRel = Object.values(ctx.part.rels).find((r) => r.type === 'diagramDrawing' && r.target.replace(/drawing/i, '') === dataRel.target.replace(/data/i, '')) || Object.values(ctx.part.rels).find((r) => r.type === 'diagramDrawing');
        if (drawRel) {
          const dp = await this.part(drawRel.target);
          const tree = dp.doc && [...dp.doc.getElementsByTagName('*')].find((x) => x.localName === 'spTree');
          if (tree) {
            const grp = { x: (box.x - this.offX) / this.scale, y: (box.y - this.offY) / this.scale, cx: 0, cy: 0, sx: 1, sy: 1 };
            const from = out.length;
            await this.tree(tree, { ...ctx, part: dp, grp, level: 'diagram' }, out);
            if (ctx.level === 'slide') out.slice(from).forEach((e) => { delete e.locked; });
          }
        }
      }
    }
  },
  async table(tbl, box, n, ctx, out) {
    const cols = this.kids(this.kid(tbl, 'tblGrid'), 'gridCol').map((c) => this.num(c, 'w'));
    const total = cols.reduce((a, b) => a + b, 0) || 1;
    const rows = this.kids(tbl, 'tr');
    const tblPr = this.kid(tbl, 'tblPr');
    const cells = [];
    let fontSize = 18, color = '#17161d', font = this.theme.minor, headerFill = null, firstFill = null;
    rows.forEach((tr, ri) => {
      const row = [];
      for (const tc of this.kids(tr, 'tc')) {
        const tcPr = this.kid(tc, 'tcPr');
        const f = this.fillOf(tcPr, ctx);
        const fake = { children: [tc.querySelector ? tc : tc], localName: 'sp' };
        const paras = this.kids(this.kid(tc, 'txBody'), 'p');
        let html = '';
        for (const p of paras) {
          const text = [...p.getElementsByTagNameNS(NS.a, 't')].map((t) => esc(t.textContent)).join('');
          html += `<p>${text || '<br>'}</p>`;
          const r = p.getElementsByTagNameNS(NS.a, 'rPr')[0];
          if (r && r.hasAttribute('sz') && ri === 1) fontSize = +r.getAttribute('sz') / 100 * this.scale;
          const sf = r && this.kid(r, 'solidFill');
          if (sf && ri === 1) color = this.color(sf, ctx)?.hex || color;
          const lat = r && this.kid(r, 'latin');
          if (lat) font = this.font(this.attr(lat, 'typeface')) || font;
        }
        void fake;
        const cell = { html: html || '<p><br></p>' };
        if (f?.type === 'solid') cell.fill = f.color;
        if (ri === 0 && f?.type === 'solid') headerFill = f.color;
        if (ri === 1 && f?.type === 'solid') firstFill = f.color;
        row.push(cell);
      }
      cells.push(row);
    });
    if (!cells.length || !cells[0].length) return;
    const width = Math.max(...cells.map((r) => r.length));
    cells.forEach((r) => { while (r.length < width) r.push({ html: '<p><br></p>' }); });
    const a1 = this.theme.colors.accent1 || '#7c3aed';
    const mix = (hex, t) => { const c = hexToRgb(hex); return rgbToHex(c.r + (255 - c.r) * t, c.g + (255 - c.g) * t, c.b + (255 - c.b) * t); };
    const styled = !!this.kid(tblPr, 'tableStyleId') || (!headerFill && !firstFill);
    const e = makeTable(cells.length, width, box.x, box.y, box.w, box.h, {
      font, size: Math.round(fontSize), color, header: this.attr(tblPr, 'firstRow') === '1', band: this.attr(tblPr, 'bandRow') === '1',
      headerFill: headerFill || (styled ? a1 : '#7c3aed'), headerColor: '#ffffff', fill: firstFill || (styled ? mix(a1, 0.8) : '#ffffff'), bandFill: styled ? mix(a1, 0.9) : '#f3eefe',
      border: styled ? '#ffffff' : '#d4d4d8', borderW: styled ? 2 : 1,
    });
    e.cells = cells;
    e.colW = cols.length === width ? cols.map((c) => c / total) : Array(width).fill(1 / width);
    this.place(e, this.cNvPr(n), ctx, out);
  },
  async chart(node, box, n, ctx, out) {
    const rel = ctx.part.rels[this.rid(node, 'id')];
    if (!rel) return;
    const cp = await this.part(rel.target);
    const doc = cp.doc;
    if (!doc) return;
    const plot = doc.getElementsByTagNameNS(NS.c, 'plotArea')[0];
    if (!plot) return;
    const kinds = { barChart: 'column', bar3DChart: 'column', lineChart: 'line', line3DChart: 'line', areaChart: 'area', area3DChart: 'area', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'doughnut' };
    const ch = [...plot.children].find((c) => kinds[c.localName]);
    if (!ch) return;
    let kind = kinds[ch.localName];
    if (kind === 'column') { const bd = this.kid(ch, 'barDir'); if (bd && this.attr(bd, 'val') === 'bar') kind = 'bar'; }
    const cache = (nd) => {
      const c = nd && ([...nd.getElementsByTagNameNS(NS.c, 'strCache')][0] || [...nd.getElementsByTagNameNS(NS.c, 'numCache')][0]);
      if (!c) return [];
      return [...c.getElementsByTagNameNS(NS.c, 'pt')].sort((a, b) => +a.getAttribute('idx') - +b.getAttribute('idx')).map((p) => p.textContent.trim());
    };
    const series = [];
    let cats = [];
    for (const ser of this.kids(ch, 'ser')) {
      const name = cache(this.kid(ser, 'tx'))[0] || this.kid(ser, 'tx')?.textContent?.trim() || `Series ${series.length + 1}`;
      if (!cats.length) cats = cache(this.kid(ser, 'cat'));
      const vals = cache(this.kid(ser, 'val')).map((v) => +v || 0);
      const sp = this.kid(ser, 'spPr');
      const f = sp && this.fillOf(sp, ctx);
      const colors = this.kids(ser, 'dPt').map((d) => { const ff = this.fillOf(this.kid(d, 'spPr'), ctx); return ff?.type === 'solid' ? ff.color : null; });
      const accent = (i) => this.theme.colors['accent' + ((i % 6) + 1)] || CHART_COLORS[i % CHART_COLORS.length];
      const pieChart = kind === 'pie' || kind === 'doughnut';
      series.push({ name, values: vals, color: f?.type === 'solid' ? f.color : accent(series.length), colors: colors.some(Boolean) || pieChart ? vals.map((_, i) => colors[i] || accent(i)) : undefined });
    }
    if (!series.length) return;
    if (!cats.length) cats = series[0].values.map((_, i) => String(i + 1));
    const e = makeChart(kind, box.x, box.y, box.w, box.h);
    e.cats = cats; e.series = series;
    e.style.font = this.theme.minor;
    e.style.legend = !!doc.getElementsByTagNameNS(NS.c, 'legend')[0];
    this.place(e, this.cNvPr(n), ctx, out);
  },

  /* ---------- animations ---------- */
  animations(root, ctx) {
    const timing = this.kid(root, 'timing');
    if (!timing) return [];
    const out = [];
    const ctns = [...timing.getElementsByTagNameNS(NS.p, 'cTn')].filter((c) => c.hasAttribute('presetClass'));
    const entr = { 1: 'appear', 10: 'fade', 2: 'fly', 3: 'wipe', 22: 'wipe', 23: 'zoom', 53: 'zoom', 21: 'wipe', 16: 'wipe', 42: 'rise', 47: 'rise', 37: 'rise', 26: 'drop', 8: 'spin', 31: 'spin', 45: 'blur', 9: 'fade', 55: 'zoom' };
    const exit = { 1: 'disappear', 10: 'fade', 2: 'fly', 22: 'wipe', 23: 'zoom', 53: 'zoom', 42: 'sink', 47: 'sink', 8: 'spin' };
    const emph = { 26: 'pulse', 6: 'grow', 32: 'wiggle', 8: 'spin', 27: 'flash', 35: 'flash', 36: 'wiggle', 34: 'bounce' };
    const subDir = { 8: 'left', 2: 'right', 1: 'top', 4: 'bottom' };
    for (const c of ctns) {
      const cls = c.getAttribute('presetClass');
      const kind = cls === 'entr' ? 'in' : cls === 'exit' ? 'out' : cls === 'emph' ? 'emph' : null;
      if (!kind) continue;
      const tgt = c.getElementsByTagNameNS(NS.p, 'spTgt')[0];
      const elId = tgt && ctx.idMap[tgt.getAttribute('spid')];
      if (!elId) continue;
      const pid = +c.getAttribute('presetID');
      const effect = (kind === 'in' ? entr : kind === 'out' ? exit : emph)[pid] || (kind === 'in' ? 'fade' : kind === 'out' ? 'fade' : 'pulse');
      const nt = c.getAttribute('nodeType');
      const durs = [...c.getElementsByTagNameNS(NS.p, 'cTn')].map((x) => +x.getAttribute('dur')).filter((d) => d > 1);
      const delayC = this.kid(this.kid(c, 'stCondLst'), 'cond');
      const a = { id: uid('a'), el: elId, effect, kind, start: nt === 'withEffect' ? 'with' : nt === 'afterEffect' ? 'after' : 'click', dur: durs.length ? Math.max(...durs) : 500, delay: delayC && +delayC.getAttribute('delay') > 0 ? +delayC.getAttribute('delay') : 0 };
      if (EFFECTS[kind][effect]?.dirs) a.dir = subDir[+c.getAttribute('presetSubtype')] || 'left';
      out.push(a);
    }
    return out;
  },

  /* ---------- entry points ---------- */
  async importNew(bytes, name) {
    // where the new presentation goes (it's also kept in Oholio Slides); the .pptx itself is never changed
    const where = await App.chooseSave(String(name || 'Presentation').replace(/\.pptx$/i, ''), 'Save the presentation made from this PowerPoint');
    if (!where) return;
    busy(true, 'Reading the PowerPoint file…');
    try {
      Media.clear();
      this.onProgress = (i, n) => busy(true, `Reading slide ${i} of ${n}…`);
      const r = await this.parse(bytes);
      const doc = normalizeDoc({ v: DOC_VERSION, app: APP_NAME, size: r.size, theme: { id: 'oholio' }, slides: r.slides });
      const media = [...Media.map.values()].map((m) => ({ id: m.id, mime: m.mime, data: m.bytes }));
      busy(true, 'Saving…');
      const entry = await Native.lib({ op: 'create', name: where.name, link: where.path, json: JSON.stringify(doc), media });
      busy(false);
      await App.openDeck(entry);
      if (entry.linkError) toast(entry.linkError, 'error', 7000);
      const skipped = [...this.media.values()].filter((v) => v === null).length;
      toast(`Opened ${doc.slides.length} slide${doc.slides.length === 1 ? '' : 's'} from PowerPoint.${skipped ? ` ${skipped} picture${skipped === 1 ? '' : 's'} in an old Windows format (EMF/WMF) couldn’t be shown.` : ''} Your original file wasn’t changed.`, 'ok', 6000);
    } catch (err) {
      busy(false);
      console.error(err);
      toast('That PowerPoint file couldn’t be read: ' + (err.message || err), 'error', 7000);
    } finally { this.onProgress = null; this.zip = null; this.cache = null; }
  },
  async appendFile(file) {
    busy(true, 'Reading the PowerPoint file…');
    try {
      const r = await this.parse(await fileToBytes(file), { fitTo: Editor.doc.size });
      Editor.doc.slides.splice(Editor.cur + 1, 0, ...r.slides);
      Editor.cur = Editor.cur + 1;
      Editor.commit(); Editor.renderAll();
      busy(false);
      toast(`Added ${r.slides.length} slides from PowerPoint.`, 'ok');
    } catch (err) { busy(false); toast('That PowerPoint file couldn’t be read: ' + (err.message || err), 'error', 7000); }
    finally { this.zip = null; this.cache = null; }
  },
};

/* color math */
function rgbHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  return [h * 360, s, l];
}
function hslHex(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (!s) return rgbToHex(l * 255, l * 255, l * 255);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return rgbToHex(f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255);
}
