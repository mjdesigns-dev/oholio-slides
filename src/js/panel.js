/* Oholio Slides — the panel on the right: design options for whatever is selected, animations, transitions, layers */
'use strict';

const DEFAULT_SWATCHES = ['#ffffff', '#f4f4f5', '#a1a1aa', '#52525b', '#17161d', '#000000', '#7c3aed', '#a855f7', '#c084fc', '#ede3ff', '#5b21d6', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#facc15', '#22c55e', '#10b981', '#14b8a6', '#0ea5e9', '#3b82f6', '#1e3a8a', '#7c2d12', '#b45309'];

const Panel = {
  root: () => $('#edPanel'),
  render() {
    const root = this.root();
    if (!root || !Editor.doc) return;
    const keep = root.scrollTop;
    root.innerHTML = '';
    const tab = Editor.tab;
    if (tab === 'animate') this.renderAnimate(root);
    else if (tab === 'transition') this.renderTransition(root);
    else if (tab === 'layers') this.renderLayers(root);
    else this.renderDesign(root);
    root.scrollTop = keep;
  },
  head(title, sub) {
    return el('div', { class: 'panel-head' }, el('h3', {}, title), sub ? el('span', { class: 'panel-sub' }, sub) : null);
  },

  /* ---------- small controls (the same look as Oholio Design) ---------- */
  sec(title, ...kids) {
    return el('section', { class: 'sec' }, title ? el('h4', { class: 'sec-head' }, title) : null, el('div', { class: 'sec-body' }, ...kids));
  },
  slider({ label, min, max, step = 1, get, set, suffix = '', fmt }) {
    const v = get();
    const range = el('input', { type: 'range', class: 'range', min, max, step, value: v });
    const num = el('input', { type: 'number', class: 'num', min, max, step, value: fmt ? fmt(v) : v });
    const paint = () => range.style.setProperty('--p', ((range.value - min) / (max - min)) * 100 + '%');
    paint();
    range.addEventListener('input', () => { num.value = fmt ? fmt(+range.value) : range.value; paint(); set(+range.value, false); });
    range.addEventListener('change', () => set(+range.value, true));
    num.addEventListener('change', () => { const x = clamp(+num.value || 0, min, max); range.value = x; paint(); set(x, true); });
    num.addEventListener('keydown', (e) => e.stopPropagation());
    return el('div', { class: 'ctl ctl-slider' }, el('div', { class: 'ctl-top' }, el('label', {}, label), el('span', { class: 'num-wrap' }, num, suffix ? el('span', { class: 'suffix' }, suffix) : null)), range);
  },
  seg(options, get, set, cls = '') {
    const wrap = el('div', { class: 'seg ' + cls });
    const cur = get();
    for (const o of options) {
      const b = el('button', { class: 'seg-btn' + (o.id === cur ? ' on' : ''), title: o.title || o.label || '', type: 'button' });
      if (o.icon) b.innerHTML = icon(o.icon, 16); else b.textContent = o.label;
      b.onclick = () => { set(o.id); $$('.seg-btn', wrap).forEach((x) => x.classList.remove('on')); b.classList.add('on'); };
      wrap.append(b);
    }
    return wrap;
  },
  select(options, get, set) {
    const s = el('select', { class: 'select' });
    for (const o of options) s.append(el('option', { value: o.id, selected: String(o.id) === String(get()) || null }, o.name));
    s.addEventListener('change', () => set(s.value));
    return s;
  },
  toggle(label, get, set) {
    const inp = el('input', { type: 'checkbox', class: 'switch', checked: !!get() });
    inp.addEventListener('change', () => set(inp.checked));
    return el('label', { class: 'toggle-row' }, el('span', {}, label), inp);
  },
  field(label, ...kids) { return el('div', { class: 'ctl' }, el('div', { class: 'ctl-top' }, el('label', {}, label)), ...kids); },
  numbox(label, get, set, step = 1) {
    const inp = el('input', { type: 'number', class: 'num', step, value: Math.round(get() * 10) / 10 });
    inp.addEventListener('change', () => set(+inp.value || 0));
    inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') inp.blur(); });
    return el('label', { class: 'numbox' }, el('span', {}, label), inp);
  },
  color({ label, get, set, allowNone = false, compact = false }) {
    const sw = el('button', { class: 'swatch', type: 'button', title: 'Choose a color' });
    const hex = el('input', { class: 'hex', spellcheck: 'false', maxlength: 9 });
    const paint = () => {
      const v = get();
      if (!v || v === 'none') { sw.style.setProperty('--c', 'transparent'); sw.classList.add('is-none'); hex.value = 'None'; }
      else { sw.style.setProperty('--c', v); sw.classList.remove('is-none'); hex.value = v.toUpperCase(); }
    };
    paint();
    hex.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') hex.blur(); });
    hex.addEventListener('change', () => { const v = normHex(hex.value); if (v) { set(v, true); } paint(); });
    sw.addEventListener('click', () => this.colorPop(sw, get, (v, fin) => { set(v, fin); paint(); }, allowNone));
    const row = el('div', { class: 'color-row' }, sw, compact ? null : hex);
    return label ? el('div', { class: 'ctl' }, el('div', { class: 'ctl-top' }, el('label', {}, label)), row) : row;
  },
  docColors() {
    const set = new Set();
    const t = themeById(Editor.doc.theme?.id);
    for (const c of [t.title, t.text, t.accent]) set.add(c.toLowerCase());
    const json = JSON.stringify(Editor.doc.slides);
    for (const m of json.match(/#[0-9a-fA-F]{6}\b/g) || []) { set.add(m.toLowerCase()); if (set.size > 18) break; }
    return [...set];
  },
  colorPop(anchor, get, set, allowNone) {
    const box = el('div', { class: 'color-pop' });
    const native = el('input', { type: 'color', class: 'color-native-big', value: normHex(get()) || '#7c3aed' });
    native.addEventListener('input', () => set(native.value, false));
    native.addEventListener('change', () => set(native.value, true));
    const grid = (title, colors) => {
      const g = el('div', { class: 'swatch-grid' });
      for (const c of colors) {
        const b = el('button', { class: 'chip' + (String(get()).toLowerCase() === c ? ' on' : ''), style: { '--c': c }, title: c.toUpperCase() });
        b.onclick = () => { set(c, true); closePopover(); };
        g.append(b);
      }
      return el('div', {}, el('div', { class: 'pop-sub' }, title), g);
    };
    const tools = el('div', { class: 'color-tools' }, el('label', { class: 'btn btn-small' }, icon('palette', 15), 'Custom', native));
    if (window.EyeDropper) tools.append(el('button', { class: 'btn btn-small', onclick: async () => { try { const r = await new EyeDropper().open(); set(r.sRGBHex, true); closePopover(); } catch (_) { /* cancelled */ } } }, icon('adjust', 15), 'Pick'));
    if (allowNone) tools.append(el('button', { class: 'btn btn-small', onclick: () => { set(null, true); closePopover(); } }, icon('noFill', 15), 'None'));
    box.append(grid('In this presentation', this.docColors()), grid('Colors', DEFAULT_SWATCHES), tools);
    openPopover(anchor, box, { cls: 'pop-color', width: 252 });
  },

  /* ---------- making changes to the selection ---------- */
  mutate(fn, { commit = true, redraw = true } = {}) {
    const els = Editor.selected();
    els.forEach(fn);
    if (redraw) {
      for (const e of els) { Editor.renderEl(e.id); if (e.type === 'text' && e.autoH) Editor.measure(e); }
      Editor.renderOverlay();
      Editor.thumbSoon(Editor.cur);
    }
    if (commit === true) Editor.commit(); else if (commit === 'soon') Editor.commitSoon();
  },
  /* a text property: the selected words when editing with a selection, otherwise the whole box */
  textStyle(prop, value, cssProp, cssValue) {
    if ((Editor.editingId || Editor.editCell) && TextTools.hasRange()) {
      TextTools.apply(cssProp, cssValue ?? value);
      const host = TextTools.host();
      if (Editor.editingId) Editor.onTextInput(Editor.get(Editor.editingId), host);
      else { const ec = Editor.editCell; const e = Editor.get(ec.id); e.cells[ec.r][ec.c].html = cleanHtml(host.innerHTML); Editor.commitSoon(); }
      return;
    }
    const editing = Editor.editingId;
    const els = Editor.selected();
    for (const e of els) {
      if (!e.style) continue;
      e.style[prop] = value;
      if (cssProp && e.html) e.html = stripInline(e.html, cssProp);
      if (e.type === 'table') for (const row of e.cells) for (const c of row) c.html = stripInline(c.html, cssProp);
    }
    if (editing) {
      const n = Editor.node(editing), inner = n?.querySelector('.tx-in'), e = Editor.get(editing);
      if (inner && e) { applyCss(inner, textCss(e.style)); if (cssProp) inner.innerHTML = stripInline(inner.innerHTML, cssProp); Editor.onTextInput(e, inner); }
      for (const x of els) if (x.id !== editing) Editor.renderEl(x.id);
      Editor.renderOverlay();
    } else {
      for (const e of els) { Editor.renderEl(e.id); if (e.type === 'text' && e.autoH) Editor.measure(e); }
      Editor.renderOverlay(); Editor.thumbSoon(Editor.cur);
      Editor.commitSoon();
    }
  },
  syncGeometry() {
    const one = Editor.selected()[0];
    if (!one || Editor.sel.length !== 1) return;
    const b = elBox(one);
    for (const [k, v] of Object.entries({ x: b.x, y: b.y, w: b.w, h: b.h, rot: one.rot || 0 })) { const n = $(`#edPanel [data-geo="${k}"] input`); if (n && document.activeElement !== n) n.value = Math.round(v); }
  },

  /* ---------- Design tab ---------- */
  renderDesign(root) {
    const els = Editor.selected();
    if (!els.length) return this.slidePanel(root);
    if (els.length > 1) return this.multiPanel(root, els);
    const e = els[0];
    const name = ELEMENT_NAMES[e.type] || 'Element';
    root.append(this.head(e.type === 'image' && !e.media ? 'Picture placeholder' : name, e.locked ? 'Locked' : ''));
    if (e.locked) root.append(this.sec('', el('p', { class: 'help' }, 'This is locked so it can’t be moved by accident.'), el('button', { class: 'btn btn-block', onclick: () => Editor.toggleLock() }, icon('unlock', 16), 'Unlock')));
    switch (e.type) {
      case 'text': root.append(...this.textSections(e, true)); break;
      case 'shape': root.append(this.shapeSection(e), ...this.textSections(e, false)); break;
      case 'image': root.append(...this.imageSections(e)); break;
      case 'video': root.append(this.videoSection(e)); break;
      case 'line': root.append(this.lineSection(e)); break;
      case 'table': root.append(...this.tableSections(e)); break;
      case 'chart': root.append(...this.chartSections(e)); break;
      case 'icon': root.append(this.sec('Color', this.color({ get: () => e.color, set: (v, fin) => this.mutate((x) => { x.color = v; }, { commit: fin ? true : false }) }))); break;
      default: break;
    }
    if (['shape', 'image', 'icon', 'line', 'text'].includes(e.type)) root.append(this.shadowSection(e));
    root.append(this.arrangeSection(e), this.linkSection(e));
  },
  slidePanel(root) {
    const s = Editor.slide();
    root.append(this.head('Slide ' + (Editor.cur + 1), 'Nothing selected'));
    const bg = s.bg || { type: 'color', color: '#ffffff' };
    const setBg = (patch, fin = true) => { Object.assign(s.bg, patch); Editor.renderStage(); Editor.thumbSoon(Editor.cur); if (fin) Editor.commit(); };
    const kind = bg.type === 'image' ? 'image' : bg.type === 'linear' || bg.type === 'radial' ? 'gradient' : 'color';
    const body = [this.seg([{ id: 'color', label: 'Color' }, { id: 'gradient', label: 'Gradient' }, { id: 'image', label: 'Picture' }], () => kind, (k) => {
      if (k === 'color') s.bg = { type: 'color', color: bg.color || bg.from || '#ffffff' };
      if (k === 'gradient') s.bg = { type: 'linear', from: bg.from || bg.color || '#1a1033', to: bg.to || '#3b1d8f', angle: bg.angle ?? 135 };
      if (k === 'image') { s.bg = { type: 'image', media: bg.media || null, color: bg.color || '#000000', dim: bg.dim || 0 }; if (!s.bg.media) Insert.pickBackground(); }
      Editor.renderStage(); Editor.thumbSoon(Editor.cur); Editor.commit(); this.render();
    }, 'seg-fill')];
    if (kind === 'color') body.push(this.color({ get: () => s.bg.color, set: (v, fin) => setBg({ color: v || '#ffffff' }, fin) }));
    if (kind === 'gradient') {
      body.push(el('div', { class: 'grid2' }, this.color({ label: 'From', get: () => s.bg.from, set: (v, fin) => setBg({ from: v }, fin), compact: true }), this.color({ label: 'To', get: () => s.bg.to, set: (v, fin) => setBg({ to: v }, fin), compact: true })));
      body.push(this.seg([{ id: 'linear', label: 'Linear' }, { id: 'radial', label: 'Radial' }], () => s.bg.type, (t) => setBg({ type: t })));
      if (s.bg.type === 'linear') body.push(this.slider({ label: 'Angle', min: 0, max: 360, get: () => s.bg.angle ?? 135, set: (v, fin) => setBg({ angle: v }, fin), suffix: '°' }));
    }
    if (kind === 'image') {
      body.push(el('div', { class: 'row' }, el('button', { class: 'btn btn-small', onclick: () => Insert.pickBackground() }, icon('replace', 15), s.bg.media ? 'Replace' : 'Choose picture'),
        this.seg([{ id: 'cover', label: 'Fill' }, { id: 'contain', label: 'Fit' }], () => s.bg.fit || 'cover', (f) => setBg({ fit: f }))));
      body.push(this.slider({ label: 'Darken', min: 0, max: 90, get: () => Math.round((s.bg.dim || 0) * 100), set: (v, fin) => setBg({ dim: v / 100 }, fin), suffix: '%' }));
      body.push(this.slider({ label: 'Blur', min: 0, max: 40, get: () => s.bg.blur || 0, set: (v, fin) => setBg({ blur: v }, fin), suffix: 'px' }));
      body.push(this.color({ label: 'Behind the picture', get: () => s.bg.color, set: (v, fin) => setBg({ color: v }, fin) }));
    }
    body.push(el('button', { class: 'btn btn-small btn-block', onclick: () => {
      for (const o of Editor.doc.slides) if (o !== s) o.bg = deepClone(s.bg);
      Editor.commit(); Editor.renderSlideList(); toast('Background applied to every slide.', 'ok');
    } }, icon('duplicate', 15), 'Use on all slides'));
    root.append(this.sec('Background', ...body));
    root.append(this.sec('This slide',
      this.toggle('Hide in the show', () => s.hidden, () => Editor.toggleHidden()),
      el('div', { class: 'row' },
        el('button', { class: 'btn btn-small', onclick: () => Editor.duplicateSlide() }, icon('duplicate', 15), 'Duplicate'),
        el('button', { class: 'btn btn-small', onclick: () => Editor.deleteSlide() }, icon('trash', 15), 'Delete')),
      el('p', { class: 'help' }, `Slide size: ${Editor.doc.size.w} × ${Editor.doc.size.h}. `, el('button', { class: 'btn-link', onclick: () => Editor.slideSizeDialog() }, 'Change'))));
  },
  multiPanel(root, els) {
    root.append(this.head(`${els.length} selected`));
    const a = (id, ic, title) => el('button', { class: 'icon-btn', title, onclick: () => Editor.align(id) }, el('span', { html: icon(ic, 18) }));
    root.append(this.sec('Align',
      el('div', { class: 'btn-row' }, a('left', 'alignL', 'Align left'), a('centerH', 'alignCH', 'Align centers'), a('right', 'alignR', 'Align right'), a('top', 'alignT', 'Align top'), a('centerV', 'alignCV', 'Align middles'), a('bottom', 'alignB', 'Align bottom')),
      el('div', { class: 'btn-row' }, a('distH', 'distH', 'Space evenly across'), a('distV', 'distV', 'Space evenly down'),
        el('button', { class: 'btn btn-small', onclick: () => { Editor.align('centerH', true); Editor.align('centerV', true); } }, 'Center on slide'))));
    root.append(this.sec('Arrange', this.orderRow(),
      this.slider({ label: 'Transparency', min: 0, max: 100, get: () => Math.round((1 - (els[0].opacity ?? 1)) * 100), set: (v, fin) => this.mutate((x) => { x.opacity = 1 - v / 100; }, { commit: fin }), suffix: '%' }),
      el('div', { class: 'row' },
        el('button', { class: 'btn btn-small', onclick: () => Editor.duplicateSel() }, icon('duplicate', 15), 'Duplicate'),
        el('button', { class: 'btn btn-small', onclick: () => Editor.toggleLock() }, icon('lock', 15), els.every((x) => x.locked) ? 'Unlock' : 'Lock'),
        el('button', { class: 'btn btn-small', onclick: () => Editor.deleteSel() }, icon('trash', 15), 'Delete'))));
  },
  orderRow() {
    const b = (how, ic, t) => el('button', { class: 'icon-btn', title: t, onclick: () => Editor.arrange(how) }, el('span', { html: icon(ic, 18) }));
    return el('div', { class: 'btn-row' }, b('front', 'front', 'Bring to front'), b('forward', 'up', 'Bring forward'), b('backward', 'down', 'Send backward'), b('back', 'back', 'Send to back'));
  },

  textSections(e, isText) {
    const st = e.style || defaultTextStyle();
    const out = [];
    const fontBtn = el('button', { class: 'font-btn', type: 'button' }, el('span', { class: 'font-btn-name', style: { fontFamily: fontStack(st.font) } }, st.font), el('span', { class: 'font-btn-chev', html: icon('chevDown', 14) }));
    const docFonts = [...new Set(Editor.doc.slides.flatMap((s) => s.els.map((x) => x.style?.font).filter(Boolean)))];
    fontBtn.onclick = () => openFontMenu(fontBtn, st.font, (name) => { this.textStyle('font', name, 'font-family', fontStack(name)); this.render(); }, docFonts);
    const fi = fontInfo(st.font);
    const weights = fi.weights;
    const wSel = this.select((weights.includes(st.weight) ? weights : [...new Set([...weights, st.weight])].sort((a, b) => a - b)).map((w) => ({ id: w, name: (fi.names && fi.names[w]) || WEIGHT_NAMES[w] || w })), () => st.weight, (v) => this.textStyle('weight', +v, 'font-weight', String(v)));
    const size = el('input', { type: 'number', class: 'num size-num', min: 4, max: 400, step: 1, value: st.size });
    size.addEventListener('change', () => this.textStyle('size', clamp(+size.value || 24, 4, 400), 'font-size', clamp(+size.value || 24, 4, 400) * PT + 'px'));
    size.addEventListener('keydown', (k) => k.stopPropagation());
    const sizeStep = (d) => { const steps = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 96, 120, 144, 180, 240]; const v = +size.value || st.size; const n = d > 0 ? steps.find((x) => x > v) || v + 24 : [...steps].reverse().find((x) => x < v) || Math.max(4, v - 2); size.value = n; size.dispatchEvent(new Event('change')); };
    const sizeBox = el('div', { class: 'size-box' }, el('button', { class: 'icon-btn sm', title: 'Smaller', onclick: () => sizeStep(-1) }, el('span', { html: icon('minus', 14) })), size, el('button', { class: 'icon-btn sm', title: 'Bigger', onclick: () => sizeStep(1) }, el('span', { html: icon('plus', 14) })));
    const tb = (on, ic, title, fn) => { const b = el('button', { class: 'seg-btn' + (on ? ' on' : ''), title, type: 'button' }); b.innerHTML = icon(ic, 16); b.onclick = fn; return b; };
    const styleRow = el('div', { class: 'seg' },
      tb(st.weight >= 700, 'bold', `Bold (${MOD}B)`, () => {
        if (Editor.editingId && TextTools.hasRange()) { TextTools.command('bold'); Editor.onTextInput(Editor.get(Editor.editingId), TextTools.host()); return; }
        this.textStyle('weight', st.weight >= 700 ? 400 : 700, 'font-weight'); this.render();
      }),
      tb(st.italic, 'italic', `Italic (${MOD}I)`, () => { if (Editor.editingId && TextTools.hasRange()) { TextTools.command('italic'); Editor.onTextInput(Editor.get(Editor.editingId), TextTools.host()); return; } this.textStyle('italic', !st.italic, 'font-style'); this.render(); }),
      tb(st.underline, 'underline', `Underline (${MOD}U)`, () => { if (Editor.editingId && TextTools.hasRange()) { TextTools.command('underline'); Editor.onTextInput(Editor.get(Editor.editingId), TextTools.host()); return; } this.textStyle('underline', !st.underline, 'text-decoration'); this.render(); }),
      tb(st.strike, 'strike', 'Strikethrough', () => { if (Editor.editingId && TextTools.hasRange()) { TextTools.command('strikeThrough'); Editor.onTextInput(Editor.get(Editor.editingId), TextTools.host()); return; } this.textStyle('strike', !st.strike, 'text-decoration'); this.render(); }));
    const listKind = (() => { const m = /data-b="(bullet|number)"/.exec(e.html || ''); return m ? m[1] : 'none'; })();
    const setList = (kind) => {
      const host = Editor.editingId === e.id ? TextTools.host() : null;
      if (host) { TextTools.setList(host, kind === 'none' ? listKind : kind); Editor.onTextInput(e, host); }
      else {
        const d = document.createElement('div'); d.innerHTML = e.html || '';
        for (const p of $$(':scope > p', d)) { if (kind === 'none') { delete p.dataset.b; delete p.dataset.l; } else p.dataset.b = kind; }
        e.html = d.innerHTML; Editor.renderEl(e.id); if (e.autoH) Editor.measure(e); Editor.renderOverlay(); Editor.commit();
      }
      this.render();
    };
    out.push(this.sec(isText ? 'Text' : 'Text in the shape',
      fontBtn,
      el('div', { class: 'grid2' }, wSel, sizeBox),
      this.color({ get: () => st.color, set: (v, fin) => { this.textStyle('color', v, 'color'); } }),
      el('div', { class: 'row-split' }, styleRow,
        this.seg([{ id: 'none', label: 'Aa', title: 'As typed' }, { id: 'upper', label: 'AA', title: 'All capitals' }], () => (st.caps === 'upper' ? 'upper' : 'none'), (v) => this.textStyle('caps', v))),
      el('div', { class: 'row-split' },
        this.seg([{ id: 'left', icon: 'tAlignL', title: 'Left' }, { id: 'center', icon: 'tAlignC', title: 'Center' }, { id: 'right', icon: 'tAlignR', title: 'Right' }, { id: 'justify', icon: 'tAlignJ', title: 'Justify' }], () => st.align, (v) => this.textStyle('align', v)),
        this.seg([{ id: 'top', icon: 'vTop', title: 'Top' }, { id: 'middle', icon: 'vMid', title: 'Middle' }, { id: 'bottom', icon: 'vBot', title: 'Bottom' }], () => st.valign || 'top', (v) => { this.textStyle('valign', v); })),
      el('div', { class: 'row-split' },
        this.seg([{ id: 'none', label: 'No list' }, { id: 'bullet', icon: 'listBullet', title: 'Bullets' }, { id: 'number', icon: 'listNum', title: 'Numbers' }], () => listKind, setList),
        el('div', { class: 'seg' }, tb(false, 'indentLess', 'Less indent (⇧Tab)', () => this.indent(e, -1)), tb(false, 'indentMore', 'More indent (Tab)', () => this.indent(e, 1)))),
      this.slider({ label: 'Letter spacing', min: -10, max: 60, get: () => Math.round((st.ls || 0) * 100), set: (v) => this.textStyle('ls', v / 100) }),
      this.slider({ label: 'Line spacing', min: 0.7, max: 3, step: 0.05, get: () => st.lh || 1.25, set: (v) => this.textStyle('lh', v), fmt: (v) => v.toFixed(2) }),
    ));
    const fx = st.fx || (st.fx = {});
    const fxSet = (k, patch, fin = true) => { this.mutate((x) => { x.style.fx = x.style.fx || {}; x.style.fx[k] = { ...(x.style.fx[k] || {}), ...patch }; }, { commit: fin }); };
    const fxBlock = (k, label, ctls) => {
      const on = !!fx[k]?.on;
      const wrap = el('div', { class: 'fx-block' + (on ? ' on' : '') }, this.toggle(label, () => on, (v) => { fxSet(k, { on: v }); this.render(); }));
      if (on) wrap.append(el('div', { class: 'fx-body' }, ...ctls()));
      return wrap;
    };
    out.push(this.sec('Text effects',
      fxBlock('shadow', 'Shadow', () => [
        this.color({ get: () => fx.shadow.color || '#000000', set: (v, fin) => fxSet('shadow', { color: v }, fin) }),
        this.slider({ label: 'Blur', min: 0, max: 60, get: () => fx.shadow.blur ?? 12, set: (v, fin) => fxSet('shadow', { blur: v }, fin) }),
        this.slider({ label: 'Distance', min: 0, max: 40, get: () => fx.shadow.y ?? 6, set: (v, fin) => fxSet('shadow', { y: v, x: Math.round(v * 0.6) }, fin) }),
        this.slider({ label: 'Strength', min: 0, max: 100, get: () => Math.round((fx.shadow.opacity ?? 0.45) * 100), set: (v, fin) => fxSet('shadow', { opacity: v / 100 }, fin), suffix: '%' })]),
      fxBlock('outline', 'Outline', () => [
        this.color({ get: () => fx.outline.color || '#000000', set: (v, fin) => fxSet('outline', { color: v }, fin) }),
        this.slider({ label: 'Thickness', min: 1, max: 20, get: () => fx.outline.width ?? 3, set: (v, fin) => fxSet('outline', { width: v }, fin) })]),
      fxBlock('glow', 'Glow', () => [
        this.color({ get: () => fx.glow.color || '#c084fc', set: (v, fin) => fxSet('glow', { color: v }, fin) }),
        this.slider({ label: 'Size', min: 2, max: 60, get: () => fx.glow.blur ?? 18, set: (v, fin) => fxSet('glow', { blur: v }, fin) })]),
    ));
    if (isText) {
      out.push(this.sec('Box',
        this.color({ label: 'Background', allowNone: true, get: () => (e.fill && e.fill.type !== 'none' ? e.fill.color : null), set: (v, fin) => this.mutate((x) => { x.fill = v ? { type: 'solid', color: v } : null; if (v && !x.pad) x.pad = 24; }, { commit: fin }) }),
        e.fill ? this.slider({ label: 'Corners', min: 0, max: 120, get: () => e.radius || 0, set: (v, fin) => this.mutate((x) => { x.radius = v; }, { commit: fin }) }) : null,
        this.slider({ label: 'Padding', min: 0, max: 120, get: () => e.pad || 0, set: (v, fin) => this.mutate((x) => { x.pad = v; }, { commit: fin }) }),
        this.toggle('Grow with the text', () => e.autoH, (v) => this.mutate((x) => { x.autoH = v; }))));
    } else {
      out.push(this.sec('', this.slider({ label: 'Padding', min: 0, max: 120, get: () => e.pad ?? 24, set: (v, fin) => this.mutate((x) => { x.pad = v; }, { commit: fin }) })));
    }
    return out;
  },
  indent(e, dir) {
    const host = Editor.editingId === e.id ? TextTools.host() : null;
    if (host) { TextTools.indent(host, dir); Editor.onTextInput(e, host); return; }
    const d = document.createElement('div'); d.innerHTML = e.html || '';
    for (const p of $$(':scope > p', d)) { const l = clamp((+p.dataset.l || 0) + dir, 0, 4); if (l) p.dataset.l = l; else delete p.dataset.l; if (dir > 0 && !p.dataset.b) p.dataset.b = 'bullet'; }
    e.html = d.innerHTML; Editor.renderEl(e.id); if (e.autoH) Editor.measure(e); Editor.renderOverlay(); Editor.commit();
  },
  fillControls(e) {
    const f = e.fill || { type: 'none' };
    const kind = f.type === 'linear' || f.type === 'radial' ? 'gradient' : f.type === 'none' ? 'none' : 'solid';
    const out = [this.seg([{ id: 'solid', label: 'Solid' }, { id: 'gradient', label: 'Gradient' }, { id: 'none', label: 'None' }], () => kind, (k) => {
      this.mutate((x) => {
        const c = x.fill?.color || x.fill?.from || '#8b5cf6';
        x.fill = k === 'solid' ? { type: 'solid', color: c } : k === 'gradient' ? { type: 'linear', from: c, to: x.fill?.to || '#5b21d6', angle: 135 } : { type: 'none' };
      });
      this.render();
    }, 'seg-fill')];
    if (kind === 'solid') out.push(this.color({ get: () => e.fill.color, set: (v, fin) => this.mutate((x) => { x.fill = { type: 'solid', color: v }; }, { commit: fin }) }));
    if (kind === 'gradient') {
      out.push(el('div', { class: 'grid2' }, this.color({ label: 'From', compact: true, get: () => e.fill.from, set: (v, fin) => this.mutate((x) => { x.fill.from = v; }, { commit: fin }) }), this.color({ label: 'To', compact: true, get: () => e.fill.to, set: (v, fin) => this.mutate((x) => { x.fill.to = v; }, { commit: fin }) })));
      out.push(this.slider({ label: 'Angle', min: 0, max: 360, get: () => e.fill.angle ?? 135, set: (v, fin) => this.mutate((x) => { x.fill.angle = v; x.fill.type = 'linear'; }, { commit: fin }), suffix: '°' }));
    }
    return out;
  },
  shapeSection(e) {
    const pick = el('button', { class: 'shape-pick', type: 'button' }, el('span', { html: shapeIconSvg(e.shape, 22) }), el('span', {}, SHAPES.find((s) => s.id === e.shape)?.name || 'Shape'), el('span', { class: 'font-btn-chev', html: icon('chevDown', 14) }));
    pick.onclick = () => {
      const g = el('div', { class: 'shape-grid' });
      for (const s of SHAPES) { const b = el('button', { class: 'shape-tile' + (s.id === e.shape ? ' on' : ''), title: s.name, html: shapeIconSvg(s.id, 26) }); b.onclick = () => { this.mutate((x) => { x.shape = s.id; if (s.id === 'roundRect' && !x.radius) x.radius = 32; }); closePopover(); this.render(); }; g.append(b); }
      openPopover(pick, g, { cls: 'pop-shapes', width: 264 });
    };
    const sw = e.stroke || { color: '#000000', width: 0 };
    return this.sec('Shape', pick, ...this.fillControls(e),
      e.shape === 'roundRect' ? this.slider({ label: 'Corners', min: 0, max: Math.round(Math.min(e.w, e.h) / 2), get: () => e.radius || 0, set: (v, fin) => this.mutate((x) => { x.radius = v; }, { commit: fin }) }) : null,
      el('div', { class: 'sub-head' }, 'Border'),
      el('div', { class: 'row-split' }, this.color({ get: () => sw.color, set: (v, fin) => this.mutate((x) => { x.stroke = { ...(x.stroke || {}), color: v, width: x.stroke?.width || 4 }; }, { commit: fin }) }),
        this.seg([{ id: 'solid', label: '—', title: 'Solid' }, { id: 'dash', label: '- -', title: 'Dashed' }, { id: 'dot', label: '···', title: 'Dotted' }], () => sw.dash || 'solid', (v) => this.mutate((x) => { x.stroke = { ...(x.stroke || {}), dash: v, width: x.stroke?.width || 4 }; }))),
      this.slider({ label: 'Thickness', min: 0, max: 40, get: () => sw.width || 0, set: (v, fin) => this.mutate((x) => { x.stroke = { ...(x.stroke || { color: '#000000' }), width: v }; }, { commit: fin }) }));
  },
  shadowSection(e) {
    const sh = e.shadow || {};
    const set = (patch, fin = true) => this.mutate((x) => { x.shadow = { ...(x.shadow || {}), ...patch }; }, { commit: fin });
    const wrap = el('div', { class: 'fx-block' + (sh.on ? ' on' : '') }, this.toggle(e.type === 'text' ? 'Box shadow' : 'Shadow', () => sh.on, (v) => { set({ on: v }); this.render(); }));
    if (sh.on) wrap.append(el('div', { class: 'fx-body' },
      this.color({ get: () => sh.color || '#000000', set: (v, fin) => set({ color: v }, fin) }),
      this.slider({ label: 'Blur', min: 0, max: 80, get: () => sh.blur ?? 20, set: (v, fin) => set({ blur: v }, fin) }),
      this.slider({ label: 'Distance', min: 0, max: 60, get: () => sh.y ?? 10, set: (v, fin) => set({ y: v, x: Math.round(v * 0.6) }, fin) }),
      this.slider({ label: 'Strength', min: 0, max: 100, get: () => Math.round((sh.opacity ?? 0.35) * 100), set: (v, fin) => set({ opacity: v / 100 }, fin), suffix: '%' })));
    return this.sec('Effects', wrap);
  },
  imageSections(e) {
    const out = [];
    if (!e.media) {
      out.push(this.sec('', el('button', { class: 'btn btn-primary btn-block', onclick: () => Insert.pickImage(e.id) }, icon('upload', 16), 'Add a picture'), el('p', { class: 'help' }, 'Or drag a picture from your computer onto this placeholder.')));
    } else {
      out.push(this.sec('Picture',
        el('div', { class: 'row' },
          el('button', { class: 'btn btn-small', onclick: () => Insert.pickImage(e.id) }, icon('replace', 15), 'Replace'),
          el('button', { class: 'btn btn-small' + (Editor.cropId === e.id ? ' btn-primary' : ''), onclick: () => (Editor.cropId === e.id ? Editor.endCrop() : Editor.startCrop(e.id)) }, icon('crop', 15), Editor.cropId === e.id ? 'Done' : 'Move & crop')),
        this.slider({ label: 'Zoom', min: 100, max: 400, get: () => Math.round((e.fit?.zoom || 1) * 100), set: (v, fin) => this.mutate((x) => { x.fit = { ...(x.fit || { cx: 0.5, cy: 0.5 }), zoom: v / 100 }; }, { commit: fin }), suffix: '%' }),
        el('div', { class: 'row' },
          el('button', { class: 'btn btn-small', onclick: () => this.imageToBackground(e) }, icon('image', 15), 'Use as background'),
          el('button', { class: 'btn btn-small', title: 'Make the frame match the picture', onclick: () => { const m = Media.get(e.media); if (!m?.w) return; this.mutate((x) => { x.h = Math.round(x.w * m.h / m.w); x.fit = { zoom: 1, cx: 0.5, cy: 0.5 }; }); } }, icon('fit', 15), 'Original shape'))));
    }
    const mg = el('div', { class: 'mask-grid' });
    for (const m of MASKS) {
      const b = el('button', { class: 'mask-tile' + ((e.mask || 'none') === m.id ? ' on' : ''), title: m.name, html: m.id === 'none' ? icon('square', 20) : shapeIconSvg(m.id, 20) });
      b.onclick = () => { this.mutate((x) => { x.mask = m.id; }); this.render(); };
      mg.append(b);
    }
    const st = e.stroke || { color: '#ffffff', width: 0 };
    out.push(this.sec('Frame', mg,
      (!e.mask || e.mask === 'none' || e.mask === 'roundRect') ? this.slider({ label: 'Corners', min: 0, max: Math.round(Math.min(e.w, e.h) / 2), get: () => e.radius || 0, set: (v, fin) => this.mutate((x) => { x.radius = v; }, { commit: fin }) }) : null,
      el('div', { class: 'sub-head' }, 'Border'),
      this.color({ get: () => st.color, set: (v, fin) => this.mutate((x) => { x.stroke = { ...(x.stroke || {}), color: v, width: x.stroke?.width || 8 }; }, { commit: fin }) }),
      this.slider({ label: 'Thickness', min: 0, max: 60, get: () => st.width || 0, set: (v, fin) => this.mutate((x) => { x.stroke = { ...(x.stroke || { color: '#ffffff' }), width: v }; }, { commit: fin }) })));
    if (e.media) {
      const f = e.filter || {};
      const fs = (k, label, min, max, def, suffix = '%') => this.slider({ label, min, max, get: () => f[k] ?? def, set: (v, fin) => this.mutate((x) => { x.filter = { ...(x.filter || {}), [k]: v }; }, { commit: fin }), suffix });
      out.push(this.sec('Adjust',
        fs('bright', 'Brightness', 0, 200, 100), fs('contrast', 'Contrast', 0, 200, 100), fs('sat', 'Saturation', 0, 200, 100),
        fs('gray', 'Black and white', 0, 100, 0), fs('sepia', 'Warm (sepia)', 0, 100, 0), fs('blur', 'Blur', 0, 30, 0, 'px'),
        this.color({ label: 'Color tint', allowNone: true, get: () => f.tint || null, set: (v, fin) => this.mutate((x) => { x.filter = { ...(x.filter || {}), tint: v, tintA: x.filter?.tintA ?? 0.35 }; }, { commit: fin }) }),
        f.tint ? this.slider({ label: 'Tint strength', min: 0, max: 100, get: () => Math.round((f.tintA ?? 0.35) * 100), set: (v, fin) => this.mutate((x) => { x.filter.tintA = v / 100; }, { commit: fin }), suffix: '%' }) : null,
        el('button', { class: 'btn btn-small', onclick: () => { this.mutate((x) => { x.filter = {}; }); this.render(); } }, icon('refresh', 15), 'Reset')));
    }
    return out;
  },
  imageToBackground(e) {
    const s = Editor.slide();
    s.bg = { type: 'image', media: e.media, color: '#000000', dim: 0, fit: 'cover' };
    s.els = s.els.filter((x) => x.id !== e.id);
    s.anims = (s.anims || []).filter((a) => a.el !== e.id);
    Editor.sel = [];
    Editor.commit(); Editor.renderStage(); this.render();
  },
  videoSection(e) {
    return this.sec('Video',
      e.media ? el('button', { class: 'btn btn-small', onclick: () => Insert.pickImage(e.id) }, icon('replace', 15), 'Replace') : el('button', { class: 'btn btn-primary btn-block', onclick: () => Insert.pickImage(e.id) }, icon('upload', 16), 'Add a video'),
      this.toggle('Play when the slide shows', () => e.autoplay !== false, (v) => this.mutate((x) => { x.autoplay = v; }, { redraw: false })),
      this.toggle('Loop', () => !!e.loop, (v) => this.mutate((x) => { x.loop = v; }, { redraw: false })),
      this.toggle('Mute', () => !!e.muted, (v) => this.mutate((x) => { x.muted = v; }, { redraw: false })),
      this.slider({ label: 'Corners', min: 0, max: Math.round(Math.min(e.w, e.h) / 2), get: () => e.radius || 0, set: (v, fin) => this.mutate((x) => { x.radius = v; }, { commit: fin }) }),
      el('p', { class: 'help' }, 'In the show, click the video to pause or play it.'));
  },
  lineSection(e) {
    const st = e.stroke || {};
    const ends = [{ id: 'none', name: 'None' }, { id: 'arrow', name: 'Arrow' }, { id: 'dot', name: 'Dot' }, { id: 'bar', name: 'Bar' }];
    return this.sec('Line',
      this.color({ get: () => st.color || '#000000', set: (v, fin) => this.mutate((x) => { x.stroke = { ...(x.stroke || {}), color: v }; }, { commit: fin }) }),
      this.slider({ label: 'Thickness', min: 1, max: 60, get: () => st.width || 4, set: (v, fin) => this.mutate((x) => { x.stroke = { ...(x.stroke || {}), width: v }; }, { commit: fin }) }),
      this.seg([{ id: 'solid', label: 'Solid' }, { id: 'dash', label: 'Dashed' }, { id: 'dot', label: 'Dotted' }], () => st.dash || 'solid', (v) => this.mutate((x) => { x.stroke = { ...(x.stroke || {}), dash: v }; })),
      el('div', { class: 'grid2' }, this.field('Start', this.select(ends, () => e.start || 'none', (v) => this.mutate((x) => { x.start = v; }))), this.field('End', this.select(ends, () => e.end || 'none', (v) => this.mutate((x) => { x.end = v; })))));
  },
  tableSections(e) {
    const st = e.style;
    const ec = Editor.editCell && Editor.editCell.id === e.id ? Editor.editCell : null;
    const rows = e.cells.length, cols = e.cells[0]?.length || 0;
    const op = (fn) => { Editor.endCellEdit(); fn(); e.colW = e.colW.slice(0, e.cells[0].length); const sum = e.colW.reduce((a, b) => a + b, 0) || 1; e.colW = e.colW.map((w) => w / sum); Editor.commit(); Editor.renderEl(e.id); Editor.renderOverlay(); this.render(); };
    const r = ec ? ec.r : rows - 1, c = ec ? ec.c : cols - 1;
    const set = (k, v, fin = true) => this.mutate((x) => { x.style[k] = v; }, { commit: fin });
    return [
      this.sec('Rows and columns',
        el('p', { class: 'help' }, ec ? `Editing row ${r + 1}, column ${c + 1}. Tab moves to the next cell.` : 'Double-click a cell to type in it.'),
        el('div', { class: 'grid2' },
          el('button', { class: 'btn btn-small', onclick: () => op(() => e.cells.splice(r + 1, 0, e.cells[0].map(() => ({ html: '<p><br></p>' })))) }, icon('plus', 14), 'Row below'),
          el('button', { class: 'btn btn-small', onclick: () => op(() => { e.cells.forEach((row) => row.splice(c + 1, 0, { html: '<p><br></p>' })); e.colW.splice(c + 1, 0, 1 / cols); }) }, icon('plus', 14), 'Column right'),
          el('button', { class: 'btn btn-small', disabled: rows <= 1 || null, onclick: () => op(() => e.cells.splice(r, 1)) }, icon('minus', 14), 'Delete row'),
          el('button', { class: 'btn btn-small', disabled: cols <= 1 || null, onclick: () => op(() => { e.cells.forEach((row) => row.splice(c, 1)); e.colW.splice(c, 1); }) }, icon('minus', 14), 'Delete column'))),
      this.sec('Table style',
        this.toggle('Header row', () => st.header, (v) => set('header', v)),
        this.toggle('Banded rows', () => st.band, (v) => set('band', v)),
        el('div', { class: 'grid2' },
          this.color({ label: 'Header', compact: true, get: () => st.headerFill, set: (v, fin) => set('headerFill', v, fin) }),
          this.color({ label: 'Header text', compact: true, get: () => st.headerColor, set: (v, fin) => set('headerColor', v, fin) }),
          this.color({ label: 'Cells', compact: true, get: () => st.fill, set: (v, fin) => set('fill', v, fin) }),
          this.color({ label: 'Bands', compact: true, get: () => st.bandFill, set: (v, fin) => set('bandFill', v, fin) }),
          this.color({ label: 'Text', compact: true, get: () => st.color, set: (v, fin) => set('color', v, fin) }),
          this.color({ label: 'Lines', compact: true, get: () => st.border, set: (v, fin) => set('border', v, fin) })),
        this.slider({ label: 'Line thickness', min: 0, max: 10, get: () => st.borderW ?? 2, set: (v, fin) => set('borderW', v, fin) })),
      this.sec('Text',
        (() => { const b = el('button', { class: 'font-btn' }, el('span', { class: 'font-btn-name', style: { fontFamily: fontStack(st.font) } }, st.font), el('span', { class: 'font-btn-chev', html: icon('chevDown', 14) })); b.onclick = () => openFontMenu(b, st.font, (n) => { set('font', n); this.render(); }); return b; })(),
        this.slider({ label: 'Size', min: 6, max: 60, get: () => st.size, set: (v, fin) => set('size', v, fin), suffix: 'pt' }),
        this.seg([{ id: 'left', icon: 'tAlignL' }, { id: 'center', icon: 'tAlignC' }, { id: 'right', icon: 'tAlignR' }], () => st.align || 'left', (v) => set('align', v))),
    ];
  },
  chartSections(e) {
    const st = e.style;
    const kinds = el('div', { class: 'chart-kinds' });
    for (const k of CHART_KINDS) {
      const b = el('button', { class: 'chart-kind' + (e.chart === k.id ? ' on' : '') }, el('span', { html: chartKindIcon(k.id) }), el('span', {}, k.name));
      b.onclick = () => { this.mutate((x) => { x.chart = k.id; }); this.render(); };
      kinds.append(b);
    }
    const set = (k, v, fin = true) => this.mutate((x) => { x.style[k] = v; }, { commit: fin });
    const colors = el('div', { class: 'series-colors' });
    const pie = e.chart === 'pie' || e.chart === 'doughnut';
    if (pie) e.cats.forEach((c, i) => colors.append(el('div', { class: 'series-row' }, this.color({ compact: true, get: () => e.series[0].colors?.[i] || CHART_COLORS[i % CHART_COLORS.length], set: (v, fin) => this.mutate((x) => { x.series[0].colors = x.series[0].colors || x.cats.map((_, j) => CHART_COLORS[j % CHART_COLORS.length]); x.series[0].colors[i] = v; }, { commit: fin }) }), el('span', {}, c))));
    else e.series.forEach((s, i) => colors.append(el('div', { class: 'series-row' }, this.color({ compact: true, get: () => s.color || CHART_COLORS[i % CHART_COLORS.length], set: (v, fin) => this.mutate((x) => { x.series[i].color = v; }, { commit: fin }) }), el('span', {}, s.name))));
    return [
      this.sec('Chart', kinds, el('button', { class: 'btn btn-primary btn-block', onclick: () => this.openChartData() }, icon('table', 16), 'Edit data')),
      this.sec('Colors', colors),
      this.sec('Labels',
        this.toggle('Legend', () => st.legend !== false, (v) => set('legend', v)),
        this.toggle('Values on the chart', () => !!st.labels, (v) => set('labels', v)),
        pie ? null : this.toggle('Grid lines', () => st.grid !== false, (v) => set('grid', v)),
        this.color({ label: 'Text color', get: () => st.color, set: (v, fin) => set('color', v, fin) }),
        this.slider({ label: 'Text size', min: 6, max: 40, get: () => st.size || 14, set: (v, fin) => set('size', v, fin), suffix: 'pt' })),
    ];
  },
  openChartData() {
    const e = Editor.selected()[0];
    if (!e || e.type !== 'chart') return;
    const data = { cats: [...e.cats], series: deepClone(e.series) };
    const body = el('div', { class: 'chart-data' });
    const draw = () => {
      body.innerHTML = '';
      const t = el('table', { class: 'data-grid' });
      const head = el('tr', {}, el('th', {}, ''));
      data.series.forEach((s, si) => {
        const inp = el('input', { value: s.name });
        inp.oninput = () => { s.name = inp.value; };
        head.append(el('th', {}, inp, data.series.length > 1 ? el('button', { class: 'x-btn', title: 'Remove this series', onclick: () => { data.series.splice(si, 1); draw(); } }, '×') : null));
      });
      head.append(el('th', {}, el('button', { class: 'btn btn-small', onclick: () => { data.series.push({ name: 'Series ' + (data.series.length + 1), values: data.cats.map(() => 0), color: CHART_COLORS[data.series.length % CHART_COLORS.length] }); draw(); } }, '+ Series')));
      t.append(head);
      data.cats.forEach((c, ci) => {
        const ci0 = el('input', { value: c });
        ci0.oninput = () => { data.cats[ci] = ci0.value; };
        const tr = el('tr', {}, el('td', {}, ci0));
        data.series.forEach((s) => { const v = el('input', { type: 'number', value: s.values[ci] ?? 0 }); v.oninput = () => { s.values[ci] = +v.value || 0; }; tr.append(el('td', {}, v)); });
        tr.append(el('td', {}, data.cats.length > 1 ? el('button', { class: 'x-btn', title: 'Remove this row', onclick: () => { data.cats.splice(ci, 1); data.series.forEach((s) => s.values.splice(ci, 1)); draw(); } }, '×') : null));
        t.append(tr);
      });
      body.append(t, el('button', { class: 'btn btn-small', onclick: () => { data.cats.push('Item ' + (data.cats.length + 1)); data.series.forEach((s) => s.values.push(0)); draw(); } }, '+ Row'),
        el('p', { class: 'help' }, 'Tip: paste rows from a spreadsheet into the first box.'));
      const first = $('td input', t);
      first?.addEventListener('paste', (p) => {
        const txt = p.clipboardData.getData('text/plain');
        if (!/[\t\n]/.test(txt)) return;
        p.preventDefault();
        const rows = txt.trim().split(/\r?\n/).map((r) => r.split('\t'));
        if (rows[0].length < 2) return;
        const hasHead = rows[0].slice(1).some((x) => Number.isNaN(parseFloat(x)));
        const names = hasHead ? rows.shift().slice(1) : null;
        data.cats = rows.map((r) => r[0]);
        const n = Math.max(...rows.map((r) => r.length)) - 1;
        data.series = Array.from({ length: n }, (_, i) => ({ name: names?.[i] || data.series[i]?.name || 'Series ' + (i + 1), color: data.series[i]?.color || CHART_COLORS[i % CHART_COLORS.length], values: rows.map((r) => parseFloat(String(r[i + 1] || '0').replace(/[^\d.-]/g, '')) || 0) }));
        draw();
      });
    };
    draw();
    body.addEventListener('keydown', (k) => k.stopPropagation());
    openModal({ title: 'Chart data', body, wide: true, actions: [{ label: 'Cancel' }, { label: 'Apply', primary: true, onClick: () => { e.cats = data.cats; e.series = data.series; Editor.commit(); Editor.renderEl(e.id); Editor.renderOverlay(); this.render(); } }] });
  },
  arrangeSection(e) {
    const b = elBox(e);
    const geo = (k, label, get, set) => { const n = this.numbox(label, get, set); n.dataset.geo = k; return n; };
    const setBox = (patch) => { this.mutate((x) => { const bb = elBox(x); setElBox(x, { ...bb, ...patch }); if (x.type === 'text' && patch.h != null) x.autoH = false; }); };
    const a = (id, ic, title) => el('button', { class: 'icon-btn', title, onclick: () => Editor.align(id) }, el('span', { html: icon(ic, 18) }));
    return this.sec('Arrange',
      el('div', { class: 'grid2' },
        geo('x', 'X', () => b.x, (v) => setBox({ x: v })), geo('y', 'Y', () => b.y, (v) => setBox({ y: v })),
        geo('w', 'W', () => b.w, (v) => setBox({ w: Math.max(4, v) })), geo('h', 'H', () => b.h, (v) => setBox({ h: Math.max(4, v) }))),
      e.type !== 'line' ? el('div', { class: 'grid2' }, geo('rot', '↻', () => e.rot || 0, (v) => this.mutate((x) => { x.rot = ((v % 360) + 540) % 360 - 180; })),
        el('div', { class: 'btn-row' }, el('button', { class: 'icon-btn', title: 'Flip across', onclick: () => this.mutate((x) => { x.flipH = !x.flipH; }) }, el('span', { html: icon('flipH', 18) })), el('button', { class: 'icon-btn', title: 'Flip down', onclick: () => this.mutate((x) => { x.flipV = !x.flipV; }) }, el('span', { html: icon('flipV', 18) })))) : null,
      el('div', { class: 'sub-head' }, 'Position on the slide'),
      el('div', { class: 'btn-row' }, a('left', 'alignL', 'Left'), a('centerH', 'alignCH', 'Center'), a('right', 'alignR', 'Right'), a('top', 'alignT', 'Top'), a('centerV', 'alignCV', 'Middle'), a('bottom', 'alignB', 'Bottom')),
      el('div', { class: 'sub-head' }, 'Layer'),
      this.orderRow(),
      this.slider({ label: 'Transparency', min: 0, max: 100, get: () => Math.round((1 - (e.opacity ?? 1)) * 100), set: (v, fin) => this.mutate((x) => { x.opacity = 1 - v / 100; }, { commit: fin }), suffix: '%' }),
      el('div', { class: 'row' },
        el('button', { class: 'btn btn-small', onclick: () => Editor.duplicateSel() }, icon('duplicate', 15), 'Duplicate'),
        el('button', { class: 'btn btn-small', onclick: () => Editor.toggleLock() }, icon(e.locked ? 'unlock' : 'lock', 15), e.locked ? 'Unlock' : 'Lock'),
        el('button', { class: 'btn btn-small', onclick: () => Editor.deleteSel() }, icon('trash', 15), 'Delete')));
  },
  linkSection(e) {
    const kind = !e.link ? 'none' : e.link.startsWith('slide:') ? 'slide' : 'web';
    const body = [this.seg([{ id: 'none', label: 'None' }, { id: 'web', label: 'Website' }, { id: 'slide', label: 'Slide' }], () => kind, (k) => {
      this.mutate((x) => { x.link = k === 'none' ? null : k === 'web' ? (x.link && !x.link.startsWith('slide:') ? x.link : 'https://') : 'slide:' + (Editor.doc.slides[Math.min(Editor.cur + 1, Editor.doc.slides.length - 1)].id); }, { redraw: false });
      this.render();
    }, 'seg-fill')];
    if (kind === 'web') {
      const inp = el('input', { class: 'text-input', value: e.link, placeholder: 'https://example.com', spellcheck: 'false' });
      inp.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') inp.blur(); });
      inp.addEventListener('change', () => { let v = inp.value.trim(); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v; this.mutate((x) => { x.link = v || null; }, { redraw: false }); });
      body.push(inp);
    }
    if (kind === 'slide') body.push(this.select(Editor.doc.slides.map((s, i) => ({ id: 'slide:' + s.id, name: `Slide ${i + 1}: ${slideTitle(s)}` })), () => e.link, (v) => this.mutate((x) => { x.link = v; }, { redraw: false })));
    if (kind !== 'none') body.push(el('p', { class: 'help' }, 'In the show, clicking this opens the link.'));
    return this.sec('Link', ...body);
  },

  /* ---------- Animate tab ---------- */
  renderAnimate(root) {
    const s = Editor.slide();
    s.anims = s.anims || [];
    const one = Editor.sel.length === 1 ? Editor.selected()[0] : null;
    root.append(this.head('Animate', one ? elLabel(one) : 'Slide ' + (Editor.cur + 1)));
    if (one) {
      const mine = s.anims.filter((a) => a.el === one.id);
      if (mine.length) {
        const list = el('div', { class: 'anim-list' });
        for (const a of mine) list.append(this.animCard(a, one));
        root.append(this.sec('On this ' + (ELEMENT_NAMES[one.type] || 'element').toLowerCase(), list));
      }
      const kind = this._kind || 'in';
      const tiles = el('div', { class: 'anim-tiles' });
      for (const [id, def] of Object.entries(EFFECTS[kind])) {
        if (def.textOnly && one.type !== 'text' && one.type !== 'shape') continue;
        const mini = this.miniPreview(kind, id, 'left');
        const b = el('button', { class: 'anim-tile k-' + kind, title: `Add ${def.name}` }, mini.node, el('span', { class: 'anim-name' }, def.name));
        // hovering plays the effect in the button and on the slide
        b.onmouseenter = () => { mini.start(); this.previewEffect(one, { effect: id, kind, dir: 'left', dur: def.dur ?? (kind === 'emph' ? 800 : 600) }); };
        b.onmouseleave = () => mini.stop();
        b.onclick = () => {
          mini.stop();
          const a = { id: uid('a'), el: one.id, effect: id, kind, start: kind === 'in' ? 'enter' : 'click', dur: def.dur ?? (kind === 'emph' ? 800 : 600), delay: 0, dir: def.dirs ? 'left' : undefined };
          s.anims.push(a);
          s.anims = animSequence(s);
          Editor.commit(); Editor.renderThumb(Editor.cur); this.render();
          this.previewEffect(one, a);
        };
        tiles.append(b);
      }
      root.append(this.sec(mine.length ? 'Add another animation' : 'Add an animation',
        this.seg([{ id: 'in', label: 'Entrance' }, { id: 'emph', label: 'Emphasis' }, { id: 'out', label: 'Exit' }], () => kind, (k) => { this._kind = k; this.render(); }, 'seg-fill'),
        el('p', { class: 'help' }, kind === 'in' ? 'How it comes onto the slide. Hover to see it, click to add it.' : kind === 'emph' ? 'Draws attention while it’s on the slide. Hover to see it, click to add it.' : 'How it leaves the slide. Hover to see it, click to add it.'),
        tiles));
    } else {
      root.append(this.sec('', el('p', { class: 'help' }, 'Select something on the slide to animate it: text, a picture, a shape, anything.')));
    }
    // order on this slide
    const order = el('div', { class: 'anim-order' });
    const groups = buildSteps(s);
    let stepNo = 0;
    s.anims.forEach((a, i) => {
      const e = s.els.find((x) => x.id === a.el);
      if (!e) return;
      if (a.start === 'click') stepNo++;
      const step = a.start === 'click' ? el('span', { class: 'order-step' }, String(stepNo))
        : a.start === 'enter' ? el('span', { class: 'order-step auto', title: 'Plays when the slide appears', html: icon('play', 10) }) : el('span', { class: 'order-step' }, '');
      const row = el('div', { class: 'order-row' + (Editor.sel.includes(a.el) ? ' on' : ''), draggable: 'true', 'data-i': i },
        step,
        el('span', { class: 'order-kind k-' + a.kind }, KIND_NAMES[a.kind][0]),
        el('span', { class: 'order-name' }, el('b', {}, elLabel(e)), el('small', {}, `${animLabel(a)} · ${START_NAMES[a.start] || ''} · ${((effectDef(a)?.dur === 1 ? 0 : a.dur ?? 600) / 1000).toFixed(1)}s`)),
        el('button', { class: 'icon-btn sm', title: 'Earlier', onclick: (ev) => { ev.stopPropagation(); if (i > 0) { [s.anims[i - 1], s.anims[i]] = [s.anims[i], s.anims[i - 1]]; s.anims = animSequence(s); Editor.commit(); this.render(); } } }, el('span', { html: icon('up', 14) })),
        el('button', { class: 'icon-btn sm', title: 'Later', onclick: (ev) => { ev.stopPropagation(); if (i < s.anims.length - 1) { [s.anims[i + 1], s.anims[i]] = [s.anims[i], s.anims[i + 1]]; s.anims = animSequence(s); Editor.commit(); this.render(); } } }, el('span', { html: icon('down', 14) })));
      row.onclick = () => Editor.select([a.el]);
      row.ondragstart = (ev) => { ev.dataTransfer.setData('text/x-anim', String(i)); };
      row.ondragover = (ev) => ev.preventDefault();
      row.ondrop = (ev) => { ev.preventDefault(); const from = +ev.dataTransfer.getData('text/x-anim'); if (Number.isNaN(from) || from === i) return; const [m] = s.anims.splice(from, 1); s.anims.splice(i, 0, m); s.anims = animSequence(s); Editor.commit(); this.render(); };
      order.append(row);
    });
    if (!s.anims.length) order.append(el('p', { class: 'help' }, 'Animations you add show here in the order they play. Drag to reorder.'));
    root.append(this.sec(`Order on this slide${groups.length ? ` · ${groups.filter((g) => !g.auto).length} click${groups.filter((g) => !g.auto).length === 1 ? '' : 's'}` : ''}`, order,
      s.anims.length ? el('button', { class: 'btn btn-small btn-block', onclick: () => this.previewSlide() }, icon('play', 13), 'Preview this slide') : null));
  },
  /* a small "Aa" that acts out an effect, for the effect buttons and the animation cards */
  miniPreview(kind, effect, dir = 'left', durMs) {
    const def = EFFECTS[kind]?.[effect];
    const glyph = el('span', { class: 'mini-a' }, def?.special === 'type' ? 'Abc' : 'Aa');
    const node = el('span', { class: 'anim-mini' }, glyph);
    let on = false, anim = null, timer = 0;
    const W = 60, H = 34, ctx = { box: { x: 16, y: 7, w: 28, h: 20 }, W, H, u: 1.6 };
    const wait = (ms, fn) => { timer = setTimeout(() => { if (on) fn(); }, ms); };
    const reset = () => { try { anim?.cancel(); } catch (_) { /* done */ } anim = null; clearTimeout(timer); glyph.style.visibility = ''; glyph.textContent = def?.special === 'type' ? 'Abc' : 'Aa'; };
    const run = () => {
      if (!on || !def) return;
      reset();
      const dur = def.dur === 1 ? 1 : clamp(durMs ?? def.dur ?? (kind === 'emph' ? 800 : 650), 250, 1600);
      if (def.special === 'type') {
        glyph.textContent = '';
        const word = 'Abc';
        let i = 0;
        const tick = () => { if (!on) return; glyph.textContent = word.slice(0, ++i); if (i < word.length) timer = setTimeout(tick, Math.max(90, dur / 3)); else wait(700, run); };
        timer = setTimeout(tick, 200);
        return;
      }
      const go = () => {
        glyph.style.visibility = '';
        anim = glyph.animate(def.kf(dir, ctx), { duration: dur, easing: def.ease || EASE.smooth, fill: 'both' });
        anim.finished.then(() => {
          if (!on) return;
          if (kind === 'out') { glyph.style.visibility = 'hidden'; wait(450, run); } else wait(kind === 'in' ? 800 : 350, run);
        }).catch(() => {});
      };
      if (kind === 'in') { glyph.style.visibility = 'hidden'; wait(300, go); } else go();
    };
    return {
      node,
      start() { if (on) return; on = true; node.classList.add('playing'); run(); },
      stop() { on = false; node.classList.remove('playing'); reset(); },
    };
  },
  animCard(a, e) {
    const s = Editor.slide();
    const def = effectDef(a) || {};
    const upd = (patch, redraw = true) => { Object.assign(a, patch); s.anims = animSequence(s); Editor.commit(); if (redraw) this.render(); };
    const effects = Object.entries(EFFECTS[a.kind]).filter(([, d]) => !d.textOnly || e.type === 'text' || e.type === 'shape').map(([id, d]) => ({ id, name: d.name }));
    const mini = this.miniPreview(a.kind, a.effect, a.dir || 'left', a.dur);
    const play = () => { this.previewEffect(e, a); mini.stop(); mini.start(); setTimeout(() => mini.stop(), Math.max(1400, (a.dur || 600) + 900)); };
    const card = el('div', { class: 'anim-card k-' + a.kind },
      el('div', { class: 'anim-card-top' },
        mini.node,
        el('div', { class: 'anim-card-name' }, el('span', { class: 'anim-kind k-' + a.kind }, KIND_NAMES[a.kind]), el('b', {}, def.name || a.effect)),
        el('button', { class: 'icon-btn sm', title: 'Play it', onclick: play }, el('span', { html: icon('play', 13) })),
        el('button', { class: 'icon-btn sm danger', title: 'Remove', onclick: () => { s.anims = s.anims.filter((x) => x !== a); Editor.commit(); Editor.renderThumb(Editor.cur); this.render(); } }, el('span', { html: icon('close', 14) }))),
      this.field('Effect', this.select(effects, () => a.effect, (v) => { const d = EFFECTS[a.kind][v]; upd({ effect: v, dir: d.dirs ? a.dir || 'left' : undefined }); this.previewEffect(e, a); })),
      this.field('Starts', this.select(Object.entries(START_NAMES).map(([id, name]) => ({ id, name })), () => a.start, (v) => upd({ start: v }))));
    card.onmouseenter = () => mini.start();
    card.onmouseleave = () => mini.stop();
    if (def.dirs) card.append(this.field('Direction', this.seg([{ id: 'left', icon: 'arrowRight', title: 'From the left' }, { id: 'right', icon: 'arrowLeft', title: 'From the right' }, { id: 'top', icon: 'down', title: 'From the top' }, { id: 'bottom', icon: 'up', title: 'From the bottom' }], () => a.dir || 'left', (v) => { upd({ dir: v }); this.previewEffect(e, a); })));
    if (def.dur !== 1) card.append(this.slider({ label: 'How long it lasts', min: 0.1, max: 10, step: 0.1, get: () => (a.dur ?? 600) / 1000, set: (v, fin) => { a.dur = Math.round(v * 1000); if (fin) { Editor.commit(); this.previewEffect(e, a); } }, suffix: 's', fmt: (v) => v.toFixed(1) }));
    card.append(this.slider({ label: 'Wait before it starts', min: 0, max: 10, step: 0.1, get: () => (a.delay || 0) / 1000, set: (v, fin) => { a.delay = Math.round(v * 1000); if (fin) Editor.commit(); }, suffix: 's', fmt: (v) => v.toFixed(1) }));
    if (a.start === 'enter') card.append(el('p', { class: 'help' }, 'Plays by itself as soon as this slide appears in the show.'));
    return card;
  },
  previewEffect(e, a) {
    const n = Editor.node(e.id);
    if (!n || Editor.editingId) return;
    const layer = n.querySelector(':scope > .el-a');
    layer?.getAnimations().forEach((x) => x.cancel());
    const r = playEffect(n, { ...a }, { box: elBox(e), W: Editor.doc.size.w, H: Editor.doc.size.h });
    r.done.then(() => { if (layer) layer.style.visibility = 'visible'; });
  },
  async previewSlide() {
    const s = Editor.slide();
    const node = $('#stageInner .slide');
    if (!node) return;
    Editor.select([], true);
    const groups = buildSteps(s);
    applyVisibility(node, visibilityAfter(s, groups, 0));
    await sleep(350);
    for (const g of groups) { const r = playGroup(node, s, Editor.doc, g); await r.done; await sleep(g.auto ? 100 : 450); }
    await sleep(500);
    Editor.renderStage();
  },

  /* ---------- Transition tab ---------- */
  renderTransition(root) {
    const s = Editor.slide();
    const t = s.transition || (s.transition = { type: 'none', dur: 600, dir: 'left' });
    root.append(this.head('Transition', `Into slide ${Editor.cur + 1}`));
    const tiles = el('div', { class: 'trans-tiles' });
    for (const tr of TRANSITIONS) {
      const b = el('button', { class: 'trans-tile' + (t.type === tr.id ? ' on' : '') }, el('span', { class: 'trans-prev t-' + tr.id }, el('i'), el('i')), el('span', {}, tr.name));
      b.onclick = () => { t.type = tr.id; if (tr.dirs && !t.dir) t.dir = 'left'; Editor.commit(); Editor.renderThumb(Editor.cur); this.render(); if (tr.id !== 'none') this.previewTransition(); };
      tiles.append(b);
    }
    const def = TRANSITIONS.find((x) => x.id === t.type);
    root.append(this.sec('How this slide comes in', tiles,
      def?.dirs ? this.seg(DIRS.map((d) => ({ id: d.id, icon: { left: 'arrowLeft', right: 'arrowRight', top: 'up', bottom: 'down' }[d.id], title: d.name.replace('From', 'Toward').replace('left', 'the left').replace('right', 'the right') })), () => t.dir || 'left', (v) => { t.dir = v; Editor.commit(); this.previewTransition(); }) : null,
      t.type !== 'none' ? this.slider({ label: 'Duration', min: 0.2, max: 3, step: 0.1, get: () => (t.dur || 600) / 1000, set: (v, fin) => { t.dur = Math.round(v * 1000); if (fin) Editor.commit(); }, suffix: 's', fmt: (v) => v.toFixed(1) }) : null,
      el('div', { class: 'row' },
        t.type !== 'none' ? el('button', { class: 'btn btn-small', onclick: () => this.previewTransition() }, icon('play', 13), 'Preview') : null,
        el('button', { class: 'btn btn-small', onclick: () => { for (const o of Editor.doc.slides) o.transition = deepClone(t); Editor.commit(); Editor.renderSlideList(); toast('Transition applied to every slide.', 'ok'); } }, icon('duplicate', 15), 'Use on all slides'))));
    const adv = s.advance || 0;
    root.append(this.sec('Moving on',
      this.seg([{ id: 'click', label: 'On click' }, { id: 'auto', label: 'After a time' }], () => (adv ? 'auto' : 'click'), (v) => { s.advance = v === 'auto' ? (s.advance || 5) : 0; Editor.commit(); this.render(); }, 'seg-fill'),
      adv ? this.slider({ label: 'Go to the next slide after', min: 1, max: 120, get: () => adv, set: (v, fin) => { s.advance = v; if (fin) Editor.commit(); }, suffix: 's' }) : null,
      adv ? el('p', { class: 'help' }, 'Clicking still moves on. Great for announcement loops before a service.') : null,
      el('button', { class: 'btn btn-small btn-block', onclick: () => { for (const o of Editor.doc.slides) o.advance = s.advance || 0; Editor.commit(); toast(s.advance ? `Every slide moves on after ${s.advance} seconds.` : 'Every slide waits for a click.', 'ok'); } }, 'Use on all slides')));
    root.append(this.sec('Looping', this.toggle('Start over after the last slide', () => !!Editor.doc.loop, (v) => { Editor.doc.loop = v; Editor.commit(); })));
  },
  async previewTransition() {
    const s = Editor.slide();
    const prev = Editor.doc.slides[Editor.cur - 1] || null;
    const inner = $('#stageInner');
    if (!inner) return;
    Editor.select([], true);
    const box = el('div', { class: 'trans-stage' });
    const oldN = prev ? renderSlide(prev, Editor.doc, {}) : el('div', { class: 'slide', style: { width: Editor.doc.size.w + 'px', height: Editor.doc.size.h + 'px', background: '#000' } });
    const newN = renderSlide(s, Editor.doc, {});
    box.append(oldN, newN);
    inner.innerHTML = '';
    inner.append(box);
    await nextFrame();
    const r = runTransition(oldN, newN, s.transition);
    await r.done;
    await sleep(250);
    Editor.renderStage();
  },

  /* ---------- Layers tab ---------- */
  renderLayers(root) {
    const s = Editor.slide();
    root.append(this.head('Layers', `${s.els.length} on this slide`));
    const list = el('div', { class: 'layer-list' });
    [...s.els].reverse().forEach((e) => {
      const row = el('div', { class: 'layer-row' + (Editor.sel.includes(e.id) ? ' on' : '') + (e.hidden ? ' off' : ''), draggable: 'true', 'data-id': e.id },
        el('span', { class: 'layer-ic', html: icon({ text: 'text', shape: 'shape', line: 'line', image: 'image', video: 'video', table: 'table', chart: 'chart', icon: 'elements' }[e.type] || 'square', 16) }),
        el('span', { class: 'layer-name' }, elLabel(e)),
        el('button', { class: 'icon-btn sm', title: e.hidden ? 'Show' : 'Hide', onclick: (ev) => { ev.stopPropagation(); e.hidden = !e.hidden; Editor.commit(); Editor.renderStage(); this.render(); } }, el('span', { html: icon(e.hidden ? 'eyeOff' : 'eye', 15) })),
        el('button', { class: 'icon-btn sm', title: e.locked ? 'Unlock' : 'Lock', onclick: (ev) => { ev.stopPropagation(); e.locked = !e.locked; Editor.commit(); Editor.renderOverlay(); this.render(); } }, el('span', { html: icon(e.locked ? 'lock' : 'unlock', 15) })));
      row.onclick = (ev) => Editor.select(ev.shiftKey ? [...Editor.sel, e.id] : [e.id]);
      row.ondblclick = async () => { const n = await promptBox('Rename layer', 'Name', elLabel(e), 'Rename'); if (n != null) { e.name = n || undefined; Editor.commit(); this.render(); } };
      row.ondragstart = (ev) => ev.dataTransfer.setData('text/x-layer', e.id);
      row.ondragover = (ev) => ev.preventDefault();
      row.ondrop = (ev) => {
        ev.preventDefault();
        const id = ev.dataTransfer.getData('text/x-layer');
        if (!id || id === e.id) return;
        const from = s.els.findIndex((x) => x.id === id);
        const [m] = s.els.splice(from, 1);
        const to = s.els.findIndex((x) => x.id === e.id);
        s.els.splice(to + 1, 0, m);
        Editor.commit(); Editor.renderStage(); this.render();
      };
      list.append(row);
    });
    if (!s.els.length) list.append(el('p', { class: 'help' }, 'This slide is empty. Add text, media or shapes from the top bar.'));
    root.append(this.sec('Top to bottom', list, el('p', { class: 'help' }, 'Drag to change what sits in front. Double-click to rename.')));
  },
};

/* small pictures for the shape and chart pickers */
function shapeIconSvg(kind, size = 22) {
  const d = shapePath(kind, 20, 20, { radius: 5 });
  return `<svg width="${size}" height="${size}" viewBox="-2 -2 24 24"><path d="${d}" fill="currentColor" fill-opacity=".18" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill-rule="evenodd"/></svg>`;
}
function chartKindIcon(k) {
  const p = {
    column: 'M4 20V12 M9 20V6 M14 20V10 M19 20V4', bar: 'M4 5h10 M4 10h16 M4 15h7 M4 20h13',
    line: 'M3 17l5-6 4 3 4-7 5 4', area: 'M3 19V14l5-5 4 3 5-6 4 3v10z', pie: 'M12 3a9 9 0 1 0 9 9h-9z M14 2.5a8 8 0 0 1 7.5 7.5H14z', doughnut: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  }[k];
  return `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k === 'column' || k === 'bar' ? 2.6 : 1.7}" stroke-linecap="round" stroke-linejoin="round"><path d="${p}"/></svg>`;
}
function slideTitle(s) {
  const t = s.els.find((e) => e.role === 'title' && e.html) || s.els.find((e) => (e.type === 'text' || e.type === 'shape') && e.html && htmlToText(e.html).trim());
  return t ? htmlToText(t.html).trim().split('\n')[0].slice(0, 50) : 'Untitled slide';
}
