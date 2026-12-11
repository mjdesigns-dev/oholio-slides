/* Oholio Slides — the insert tools in the top bar: Text, Media, Shape, Elements, Chart, Table, Link */
'use strict';

const QUICK_ICONS = ['mdi:cross', 'mdi:church', 'mdi:book-open-variant', 'mdi:hands-pray', 'ph:heart-fill', 'ph:star-fill', 'mdi:music', 'mdi:microphone', 'ph:calendar-blank', 'ph:map-pin-fill', 'ph:phone-fill', 'ph:envelope-simple-fill', 'ph:arrow-right-bold', 'ph:check-circle-fill', 'ph:lightbulb-fill', 'ph:users-three-fill', 'mdi:baby-face-outline', 'ph:coffee-fill', 'mdi:dove', 'ph:sun-fill', 'ph:globe-hemisphere-west-fill', 'ph:gift-fill', 'mdi:youtube', 'mdi:instagram', 'mdi:facebook', 'ph:wifi-high-bold', 'ph:hand-heart-fill', 'mdi:fire'];

const Insert = {
  tool(id, anchor) {
    if (!Editor.doc) return;
    Editor.endEdit();
    if (id === 'text') return this.textMenu(anchor);
    if (id === 'photos') return Photos.open(anchor);
    if (id === 'shape') return this.shapeMenu(anchor);
    if (id === 'icons' || id === 'elements') return this.elementsMenu(anchor);
    if (id === 'chart') return this.chartMenu(anchor);
    if (id === 'table') return this.tableMenu(anchor);
    if (id === 'uploads') return Uploads.open(anchor);
    if (id === 'link') return this.link();
  },
  center(w, h, at) {
    const W = Editor.doc.size.w, H = Editor.doc.size.h;
    const cx = at ? at.x : W / 2, cy = at ? at.y : H / 2;
    let x = Math.round(clamp(cx - w / 2, -w / 2, W - w / 2)), y = Math.round(clamp(cy - h / 2, -h / 2, H - h / 2));
    // step new things down and right when something already sits in the same spot
    const taken = (px, py) => Editor.slide().els.some((e) => e.type !== 'line' && Math.abs(e.x - px) < 8 && Math.abs(e.y - py) < 8);
    for (let i = 0; i < 12 && !at && taken(x, y); i++) { x += 40; y += 40; }
    return { x, y };
  },
  themeText() { return themeForBg(Editor.slide()?.bg); },
  /* new text matches what's already on the slide when it can */
  text(kind = 'body') {
    const t = this.themeText();
    const W = Editor.doc.size.w;
    const s = Editor.slide();
    const bg = s.bg || {};
    const dark = luminance(bg.color || bg.from || '#ffffff') < 0.45 || bg.type === 'image';
    const ink = (c) => (dark && luminance(c) < 0.5 ? '#ffffff' : !dark && luminance(c) > 0.7 ? '#17161d' : c);
    const spec = {
      heading: { text: 'Add a heading', size: 54, weight: t.hw, font: t.heading, color: ink(t.title), w: W * 0.6 },
      sub: { text: 'Add a subheading', size: 32, weight: 600, font: t.body, color: ink(t.title), w: W * 0.5 },
      body: { text: 'Add a little bit of body text', size: 22, weight: 400, font: t.body, color: ink(t.text), w: W * 0.42 },
    }[kind];
    if (!fontInfo(spec.font).weights.includes(spec.weight)) spec.weight = fontInfo(spec.font).weights.reduce((a, b) => (Math.abs(b - spec.weight) < Math.abs(a - spec.weight) ? b : a));
    const h = spec.size * PT * 1.3;
    const p = this.center(spec.w, h);
    const e = makeText(p.x, p.y, spec.w, h, spec.text, { font: spec.font, size: spec.size, weight: spec.weight, color: spec.color, align: 'center', lh: 1.2 });
    Editor.addElement(e, { edit: true });
    requestAnimationFrame(() => { Editor.measure(e); Editor.renderOverlay(); });
  },
  textMenu(anchor) {
    const box = el('div', { class: 'text-pop' });
    const t = this.themeText();
    const b = (kind, label, css) => el('button', { class: 'text-add text-add-' + kind, style: css, onclick: () => { closePopover(); this.text(kind); } }, label);
    box.append(
      b('heading', 'Add a heading', { fontFamily: fontStack(t.heading), fontWeight: t.hw }),
      b('sub', 'Add a subheading', { fontFamily: fontStack(t.body) }),
      b('body', 'Add a little bit of body text', { fontFamily: fontStack(t.body) }),
      el('p', { class: 'help' }, 'Tip: press T to add text, and double-click any text to edit it.'));
    openPopover(anchor, box, { cls: 'pop-insert', width: 300, placement: 'below-center' });
  },
  /* ---------- media ---------- */
  mediaMenu(anchor) {
    const box = el('div', { class: 'media-pop' });
    box.append(el('button', { class: 'btn btn-primary btn-block', onclick: () => { closePopover(); this.pickFiles(); } }, icon('upload', 16), 'Upload from your computer'),
      el('p', { class: 'help' }, 'Pictures (JPG, PNG, GIF, WebP, SVG) and videos (MP4, MOV, WebM). You can also drag them onto the slide.'));
    const used = [...Media.map.values()].filter((m) => m.kind === 'image' || m.kind === 'video');
    if (used.length) {
      const g = el('div', { class: 'media-grid' });
      for (const m of used.slice(-24).reverse()) {
        const t = m.kind === 'video' ? el('video', { src: m.url + '#t=0.1', muted: true, preload: 'metadata' }) : el('img', { src: m.url, alt: '', draggable: 'false' });
        const b = el('button', { class: 'media-tile', title: 'Add again' }, t, m.kind === 'video' ? el('span', { class: 'media-badge', html: icon('play', 12) }) : null);
        b.onclick = () => { closePopover(); this.placeMedia(m.id); };
        g.append(b);
      }
      box.append(el('div', { class: 'pop-sub' }, 'In this presentation'), g);
    }
    openPopover(anchor, box, { cls: 'pop-insert', width: 320, placement: 'below-center' });
  },
  input(accept, multiple, cb) {
    const inp = el('input', { type: 'file', accept, multiple: multiple || null, style: { display: 'none' } });
    inp.onchange = () => { const files = [...inp.files]; inp.remove(); if (files.length) cb(files); };
    document.body.append(inp);
    inp.click();
  },
  pickFiles() { this.input('image/*,video/*,.pptx', true, (files) => this.files(files)); },
  pickImage(targetId) {
    const e = Editor.get(targetId);
    const accept = e?.type === 'video' ? 'video/*' : 'image/*,video/*';
    this.input(accept, false, async ([f]) => {
      const mime = f.type || mimeFromName(f.name);
      if (!/^(image|video)\//.test(mime)) return toast('That isn’t a picture or video Oholio Slides can use.', 'error');
      const bytes = await fileToBytes(f);
      const id = await Media.add(bytes, mime);
      Uploads.keep(bytes, f.name, mime, id);
      const x = Editor.get(targetId);
      if (!x) return;
      const m = Media.get(id);
      if (m.kind === 'video' && x.type === 'image') { x.type = 'video'; x.autoplay = true; }
      if (m.kind === 'image' && x.type === 'video') x.type = 'image';
      x.media = id; x.fit = { zoom: 1, cx: 0.5, cy: 0.5 };
      Editor.commit(); Editor.renderEl(x.id); Editor.renderOverlay(); Panel.render();
    });
  },
  pickBackground() {
    this.input('image/*', false, async ([f]) => {
      const mime = f.type || mimeFromName(f.name);
      if (!mime.startsWith('image/')) return toast('Pick a picture for the background.', 'error');
      const bytes = await fileToBytes(f);
      const id = await Media.add(bytes, mime);
      Uploads.keep(bytes, f.name, mime, id);
      const s = Editor.slide();
      s.bg = { type: 'image', media: id, color: s.bg?.color || '#000000', dim: s.bg?.dim || 0, fit: 'cover' };
      Editor.commit(); Editor.renderStage(); Panel.render();
    });
  },
  async files(files, at) {
    for (const f of files) {
      const name = f.name || '';
      if (/\.pptx$/i.test(name)) {
        if (await confirmBox('Add slides from PowerPoint?', `Add the slides from “${name}” to the end of this presentation?`, 'Add slides')) await PptxImport.appendFile(f);
        continue;
      }
      if (/\.(heic|heif)$/i.test(name)) { toast('HEIC photos from iPhones aren’t supported yet. Export them as JPG first.', 'error', 5000); continue; }
      const mime = f.type || mimeFromName(name);
      if (!/^(image|video)\//.test(mime)) { toast(`“${name}” isn’t a picture or video Oholio Slides can use.`, 'error'); continue; }
      // dropped on a picture placeholder: fill it
      const target = at && Editor.slide().els.slice().reverse().find((e) => (e.type === 'image' || e.type === 'video') && !e.locked && at.x >= e.x && at.x <= e.x + e.w && at.y >= e.y && at.y <= e.y + e.h);
      const bytes = await fileToBytes(f);
      const id = await Media.add(bytes, mime);
      Uploads.keep(bytes, name, mime, id);
      if (target && (!target.media || files.length === 1)) {
        const m = Media.get(id);
        target.type = m.kind === 'video' ? 'video' : 'image';
        target.media = id; target.fit = { zoom: 1, cx: 0.5, cy: 0.5 };
        Editor.commit(); Editor.renderEl(target.id); Editor.select([target.id]);
      } else this.placeMedia(id, at);
      at = at ? { x: at.x + 40, y: at.y + 40 } : null;
    }
  },
  placeMedia(id, at, extra = {}) {
    const m = Media.get(id);
    if (!m) return;
    // a selected empty picture frame gets filled instead
    const sel = Editor.selected();
    if (!at && sel.length === 1 && (sel[0].type === 'image' || sel[0].type === 'video') && !sel[0].media && !sel[0].locked) {
      const t = sel[0];
      t.type = m.kind === 'video' ? 'video' : 'image'; t.media = id; t.fit = { zoom: 1, cx: 0.5, cy: 0.5 };
      Object.assign(t, extra);
      Editor.commit(); Editor.renderEl(t.id); Editor.renderOverlay(); Panel.render();
      return t;
    }
    const W = Editor.doc.size.w, H = Editor.doc.size.h;
    const nw = m.w || 1200, nh = m.h || 800;
    const s = Math.min((W * 0.6) / nw, (H * 0.6) / nh, 1.5);
    const w = Math.round(nw * s), h = Math.round(nh * s);
    const p = this.center(w, h, at);
    const e = m.kind === 'video' ? makeVideo(id, p.x, p.y, w, h, extra) : makeImage(id, p.x, p.y, w, h, extra);
    Editor.addElement(e);
    return e;
  },
  /* ---------- shapes and lines ---------- */
  shapeMenu(anchor) {
    const box = el('div', { class: 'shape-pop' });
    const lines = el('div', { class: 'shape-grid' },
      el('button', { class: 'shape-tile', title: 'Line', html: icon('line', 24, 2), onclick: () => { closePopover(); this.line('none'); } }),
      el('button', { class: 'shape-tile', title: 'Arrow', html: icon('arrowLine', 24, 2), onclick: () => { closePopover(); this.line('arrow'); } }),
      el('button', { class: 'shape-tile', title: 'Dashed line', html: '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M4 20L20 4" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3" stroke-linecap="round"/></svg>', onclick: () => { closePopover(); this.line('none', 'dash'); } }));
    const g = el('div', { class: 'shape-grid' });
    for (const s of SHAPES) { const b = el('button', { class: 'shape-tile', title: s.name, html: shapeIconSvg(s.id, 26) }); b.onclick = () => { closePopover(); this.shape(s.id); }; g.append(b); }
    box.append(el('div', { class: 'pop-sub' }, 'Lines'), lines, el('div', { class: 'pop-sub' }, 'Shapes'), g);
    openPopover(anchor, box, { cls: 'pop-insert', width: 292, placement: 'below-center' });
  },
  shape(kind) {
    const t = this.themeText();
    const W = Editor.doc.size.w, H = Editor.doc.size.h;
    const sz = Math.round(Math.min(W, H) * 0.3);
    const wide = ['arrowRight', 'arrowLeft', 'chevron', 'parallelogram', 'trapezoid', 'pill', 'banner', 'speech'].includes(kind);
    const w = wide ? Math.round(sz * 1.6) : sz, h = ['arrowUp', 'arrowDown', 'arch'].includes(kind) ? Math.round(sz * 1.3) : sz;
    const p = this.center(w, h);
    const e = makeShape(kind, p.x, p.y, w, h, { fill: { type: 'solid', color: t.accent }, stroke: { color: t.accent, width: 0, dash: 'solid' } });
    e.style = defaultTextStyle({ font: t.body, color: luminance(t.accent) > 0.6 ? '#17161d' : '#ffffff', align: 'center', valign: 'middle', size: 24 });
    Editor.addElement(e);
  },
  line(end = 'none', dash = 'solid') {
    const W = Editor.doc.size.w, H = Editor.doc.size.h;
    const s = Editor.slide();
    const dark = luminance(s.bg?.color || s.bg?.from || '#ffffff') < 0.45 || s.bg?.type === 'image';
    const e = makeLine(W * 0.35, H / 2, W * 0.65, H / 2, { end, stroke: { color: dark ? '#ffffff' : '#17161d', width: 6, dash } });
    Editor.addElement(e);
  },
  /* ---------- elements: free icons (same library as Oholio Design) ---------- */
  elementsMenu(anchor) {
    const box = el('div', { class: 'icons-pop' });
    const input = el('input', { type: 'search', class: 'font-search', placeholder: 'Search icons: cross, music, calendar…', spellcheck: 'false' });
    const grid = el('div', { class: 'icon-grid' });
    const note = el('p', { class: 'help' });
    box.append(el('div', { class: 'font-search-wrap', html: icon('search', 15) }, input), grid, note);
    openPopover(anchor, box, { cls: 'pop-insert', width: 340, placement: 'below-center' });
    const show = async (ids) => {
      grid.innerHTML = '';
      if (!Native?.icons) { note.textContent = 'Icons need the desktop app.'; return; }
      const r = await Native.icons({ op: 'get', ids });
      if (!r.ok) { note.textContent = r.error; return; }
      note.textContent = '';
      for (const id of ids) {
        const ic = r.icons[id];
        if (!ic) continue;
        const b = el('button', { class: 'icon-tile', title: id.split(':')[1].replace(/-/g, ' '), html: `<svg viewBox="0 0 ${ic.width} ${ic.height}" width="28" height="28">${ic.body}</svg>` });
        b.onclick = () => { closePopover(); this.icon({ ...ic, id }); };
        grid.append(b);
      }
      if (!grid.children.length) note.textContent = 'No icons found. Try another word.';
    };
    let seq = 0;
    const search = debounce(async () => {
      const q = input.value.trim();
      const mine = ++seq;
      if (!q) return show(QUICK_ICONS);
      note.textContent = 'Searching…';
      const r = await Native?.icons({ op: 'search', q, limit: 64 });
      if (mine !== seq) return;
      if (!r?.ok) { note.textContent = r?.error || 'Search isn’t available.'; return; }
      show(r.icons.slice(0, 64));
    }, 300);
    input.addEventListener('input', search);
    input.addEventListener('keydown', (k) => k.stopPropagation());
    setTimeout(() => input.focus(), 30);
    show(QUICK_ICONS);
  },
  icon(ic) {
    const t = this.themeText();
    const size = Math.round(Math.min(Editor.doc.size.w, Editor.doc.size.h) * 0.18);
    const p = this.center(size, size);
    Editor.addElement(makeIcon(ic, p.x, p.y, size, t.accent));
  },
  /* ---------- charts and tables ---------- */
  chartMenu(anchor) {
    const box = el('div', { class: 'chart-kinds' });
    for (const k of CHART_KINDS) {
      const b = el('button', { class: 'chart-kind' }, el('span', { html: chartKindIcon(k.id) }), el('span', {}, k.name));
      b.onclick = () => { closePopover(); this.chart(k.id); };
      box.append(b);
    }
    openPopover(anchor, el('div', { class: 'chart-pop' }, el('div', { class: 'pop-sub' }, 'Add a chart'), box), { cls: 'pop-insert', width: 280, placement: 'below-center' });
  },
  chart(kind) {
    const W = Editor.doc.size.w, H = Editor.doc.size.h;
    const w = Math.round(W * 0.55), h = Math.round(H * 0.55);
    const p = this.center(w, h);
    const t = this.themeText();
    const e = makeChart(kind, p.x, p.y, w, h);
    const s = Editor.slide();
    const dark = luminance(s.bg?.color || s.bg?.from || '#ffffff') < 0.45;
    e.style.font = t.body; e.style.color = dark ? '#e9e7f3' : '#3d3b4a';
    e.series[0].color = t.accent;
    Editor.addElement(e);
    toast('Click Edit data in the panel to type your numbers.', 'info', 3000);
  },
  tableMenu(anchor) {
    const box = el('div', { class: 'table-pop' });
    const label = el('div', { class: 'pop-sub' }, 'Add a table');
    const g = el('div', { class: 'table-pick' });
    const N = 8;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const cell = el('button', { class: 'tp-cell', 'data-r': r, 'data-c': c });
      cell.onmouseenter = () => { $$('.tp-cell', g).forEach((x) => x.classList.toggle('on', +x.dataset.r <= r && +x.dataset.c <= c)); label.textContent = `${c + 1} × ${r + 1} table`; };
      cell.onclick = () => { closePopover(); this.table(r + 1, c + 1); };
      g.append(cell);
    }
    box.append(label, g);
    openPopover(anchor, box, { cls: 'pop-insert', placement: 'below-center' });
  },
  table(rows, cols) {
    rows = Math.max(2, rows);
    const W = Editor.doc.size.w;
    const w = Math.round(Math.min(W * 0.8, cols * 300)), rh = 64;
    const h = rows * rh;
    const p = this.center(w, h);
    const t = this.themeText();
    const e = makeTable(rows, cols, p.x, p.y, w, h, { font: t.body, headerFill: t.accent });
    Editor.addElement(e);
  },
  link() {
    if (!Editor.sel.length) { toast('Select some text, a picture or a shape first, then add a link to it.', 'info', 3600); return; }
    Editor.tab = 'design'; Editor.syncRail(); Panel.render();
    const root = Panel.root();
    const secs = $$('.sec', root);
    const linkSec = secs.find((s) => /Link/.test(s.querySelector('.sec-head')?.textContent || ''));
    if (linkSec) {
      linkSec.scrollIntoView({ behavior: 'smooth', block: 'center' });
      linkSec.classList.add('flash');
      setTimeout(() => linkSec.classList.remove('flash'), 1200);
      const web = $$('.seg-btn', linkSec).find((b) => b.textContent === 'Website');
      if (web && !Editor.selected()[0].link) web.click();
    }
  },
};


/* ---------- Uploads: every picture and video you've uploaded, for all your presentations ---------- */
const Uploads = {
  items: null,
  async keep(bytes, name, mime, mediaId) {
    if (!Native?.uploads) return;
    const m = Media.get(mediaId);
    try {
      const it = await Native.uploads({ op: 'add', data: bytes, name: name || 'Upload', mime, w: m?.w || 0, h: m?.h || 0 });
      if (this.items) { this.items = [it, ...this.items.filter((x) => x.id !== it.id)]; this.draw(); }
    } catch (err) { console.warn('Uploads:', err); }
  },
  q: '', sel: new Set(),
  // laid out like Photos: a search box at the top, every upload underneath (they're shared by all presentations)
  async open(anchor) {
    const box = el('div', { class: 'uploads-pop' });
    this.box = box;
    this.sel = new Set();
    const input = el('input', { type: 'search', class: 'font-search', placeholder: 'Search your uploads', value: this.q, spellcheck: 'false' });
    input.addEventListener('keydown', (k) => k.stopPropagation());
    input.addEventListener('input', () => { this.q = input.value; this.draw(); });
    box.append(
      el('div', { class: 'font-search-wrap', html: icon('search', 15) }, input),
      el('div', { class: 'photo-grid uploads-grid', id: 'uploadsGrid' }, el('p', { class: 'help wide' }, 'Loading…')),
      el('div', { class: 'photo-foot', id: 'uploadsFoot' }));
    openPopover(anchor, box, { cls: 'pop-insert pop-photos pop-uploads', width: 440, placement: 'below-center' });
    setTimeout(() => input.focus(), 30);
    try { this.items = (await Native.uploads({ op: 'list' })).items; } catch (err) { this.items = []; }
    this.draw();
  },
  shown() {
    const q = this.q.trim().toLowerCase();
    return (this.items || []).filter((it) => !q || (it.name || '').toLowerCase().includes(q) || (it.mime || '').toLowerCase().includes(q));
  },
  draw() {
    const g = this.box && this.box.isConnected ? $('#uploadsGrid', this.box) : null;
    if (!g) return;
    g.innerHTML = '';
    g.classList.toggle('selecting', this.sel.size > 0);
    const list = this.shown();
    if (!this.items?.length) g.append(el('div', { class: 'uploads-empty wide' }, icon('cloudUp', 28, 1.5), el('b', {}, 'Nothing uploaded yet'), el('span', {}, 'Click Upload to add pictures or videos. Everything you upload shows here in every presentation.')));
    else if (!list.length) g.append(el('p', { class: 'help wide' }, `No uploads match “${this.q}”.`));
    else {
      const cols = [el('div', { class: 'photo-col' }), el('div', { class: 'photo-col' })];
      const hgt = [0, 0];
      for (const it of list) {
        const video = /^video\//.test(it.mime);
        const ratio = it.w && it.h ? it.h / it.w : video ? 9 / 16 : 0.75;
        const k = hgt[0] <= hgt[1] ? 0 : 1;
        hgt[k] += ratio;
        const pic = video ? el('video', { src: it.url + '#t=0.1', muted: true, preload: 'metadata' }) : el('img', { src: it.url, alt: '', loading: 'lazy', draggable: 'false' });
        const on = this.sel.has(it.id);
        const card = el('div', { class: 'photo-card upload-card' + (on ? ' selected' : ''), role: 'button', tabindex: '0', title: it.name, style: { aspectRatio: it.w && it.h ? `${it.w} / ${it.h}` : video ? '16 / 9' : '4 / 3' } }, pic);
        if (!it.w && !video) pic.onload = () => { if (pic.naturalWidth) card.style.aspectRatio = `${pic.naturalWidth} / ${pic.naturalHeight}`; };
        if (video) card.append(el('span', { class: 'media-badge', html: icon('play', 12) }));
        const check = el('button', { class: 'card-check' + (on ? ' on' : ''), role: 'checkbox', 'aria-checked': on ? 'true' : 'false', title: on ? 'Unselect' : 'Select', html: icon('check', 13, 2.8) });
        check.onclick = (ev) => { ev.stopPropagation(); this.toggle(it.id); };
        const del = el('button', { class: 'tile-x', title: 'Delete this upload', html: icon('close', 13, 2.2) });
        del.onclick = (ev) => { ev.stopPropagation(); this.remove([it.id]); };
        card.append(check, del, el('span', { class: 'photo-by' }, it.name));
        card.onclick = () => { if (this.sel.size) this.toggle(it.id); else this.place(it, card); };
        cols[k].append(card);
      }
      g.append(...cols);
    }
    this.drawFoot();
  },
  drawFoot() {
    const f = this.box && $('#uploadsFoot', this.box);
    if (!f) return;
    f.innerHTML = '';
    const n = this.sel.size;
    if (n) {
      f.classList.add('sel-foot');
      f.append(el('b', {}, `${n} selected`),
        el('button', { class: 'btn-link', onclick: () => { for (const it of this.shown()) this.sel.add(it.id); this.draw(); } }, 'Select all'),
        el('span', { class: 'flex1' }),
        el('button', { class: 'btn btn-small', onclick: () => { this.sel.clear(); this.draw(); } }, 'Cancel'),
        el('button', { class: 'btn btn-small btn-danger', onclick: () => this.remove([...this.sel]) }, icon('trash', 14), 'Delete'));
      return;
    }
    f.classList.remove('sel-foot');
    const count = this.items?.length || 0;
    f.append(el('span', {}, count ? `${count} upload${count === 1 ? '' : 's'}` : ''),
      el('span', { class: 'flex1' }),
      el('button', { class: 'btn-link', onclick: () => Native?.uploads({ op: 'reveal' }) }, 'Show the folder'),
      el('button', { class: 'btn btn-primary btn-small', onclick: () => this.uploadOnly() }, icon('upload', 14), 'Upload'));
  },
  toggle(id) { if (this.sel.has(id)) this.sel.delete(id); else this.sel.add(id); this.draw(); },
  // adds files to Uploads without putting them on the slide
  uploadOnly() {
    Insert.input('image/*,video/*', true, async (files) => {
      let n = 0;
      for (const f of files) {
        const name = f.name || '';
        if (/\.(heic|heif)$/i.test(name)) { toast('HEIC photos from iPhones aren’t supported yet. Export them as JPG first.', 'error', 5000); continue; }
        const mime = f.type || mimeFromName(name);
        if (!/^(image|video)\//.test(mime)) { toast(`“${name}” isn’t a picture or video Oholio Slides can use.`, 'error'); continue; }
        const bytes = await fileToBytes(f);
        let w = 0, h = 0;
        if (mime.startsWith('image/')) { try { const bmp = await createImageBitmap(new Blob([bytes], { type: mime })); w = bmp.width; h = bmp.height; bmp.close?.(); } catch (_) { /* size unknown */ } }
        try {
          const it = await Native.uploads({ op: 'add', data: bytes, name: name || 'Upload', mime, w, h });
          this.items = [it, ...(this.items || []).filter((x) => x.id !== it.id)];
          n++;
        } catch (err) { toast(err.message || String(err), 'error'); }
      }
      this.draw();
      if (n) toast(`Added ${n} to Uploads. Click one to put it on the slide.`, 'ok', 3000);
    });
  },
  // no question asked: they go to the Trash, and slides already using them keep their own copy
  async remove(ids) {
    if (!ids.length) return;
    try { await Native.uploads({ op: 'removeMany', ids }); } catch (err) { toast(err.message || String(err), 'error'); return; }
    this.items = this.items.filter((x) => !ids.includes(x.id));
    for (const id of ids) this.sel.delete(id);
    this.draw();
    toast(`Deleted ${ids.length} upload${ids.length === 1 ? '' : 's'}. ${ids.length === 1 ? 'It’s' : 'They’re'} in the Trash, and slides using ${ids.length === 1 ? 'it' : 'them'} keep ${ids.length === 1 ? 'it' : 'them'}.`, 'ok', 3500);
  },
  async place(it, card) {
    if (this.placing) return;
    this.placing = true;
    card?.classList.add('loading');
    try {
      const r = await Native.uploads({ op: 'read', id: it.id });
      const id = await Media.add(r.data, r.mime || it.mime);
      closePopover();
      Insert.placeMedia(id, null, { name: it.name });
    } catch (err) { toast(err.message || String(err), 'error'); }
    finally { this.placing = false; card?.classList.remove('loading'); }
  },
};

/* ---------- Photos: free photos from Unsplash (the same library as Oholio Design's Photos) ---------- */
const PHOTO_SUGGEST = ['Worship', 'Church', 'Cross', 'Bible', 'Sunrise', 'Mountains', 'Light', 'Hands', 'Youth', 'Christmas', 'Easter', 'Nature'];
const Photos = {
  q: store.get('photoQ', ''), orient: 'all', items: [], page: 0, more: false, loading: false, seq: 0, placing: false,
  async open(anchor) {
    const box = el('div', { class: 'photos-pop' });
    this.box = box;
    openPopover(anchor, box, { cls: 'pop-insert pop-photos', width: 440, placement: 'below-center' });
    if (!Native?.photos) { box.append(el('p', { class: 'help' }, 'Photos need the desktop app.')); return; }
    const st = await Native.photos({ op: 'status' });
    if (!st.hasKey) return this.connect(box);
    this.drawSearch(box);
    if (!this.items.length) this.search(true);
    else this.drawGrid();
  },
  connect(box, msg) {
    box.innerHTML = '';
    const input = el('input', { class: 'text-input', placeholder: 'Paste your Unsplash Access Key', spellcheck: 'false' });
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') go(); });
    const err = el('p', { class: 'warn-box', hidden: true });
    const go = async () => {
      err.hidden = true;
      const r = await Native.photos({ op: 'setKey', key: input.value });
      if (!r.ok) { err.textContent = r.error; err.hidden = false; return; }
      toast('Unsplash is connected.', 'ok');
      this.drawSearch(box); this.search(true);
    };
    const fromDesign = async () => {
      err.hidden = true;
      const r = await Native.photos({ op: 'fromDesign' });
      if (!r.ok) { err.textContent = r.error + ' Follow the steps below instead.'; err.hidden = false; return; }
      toast('Using your Unsplash key from Oholio Design.', 'ok');
      this.drawSearch(box); this.search(true);
    };
    const link = el('button', { class: 'btn-link', onclick: () => Native.openExternal('https://unsplash.com/oauth/applications') }, 'unsplash.com/oauth/applications');
    box.append(...[
      el('div', { class: 'pop-head' }, el('b', {}, 'Connect Unsplash'), el('span', { class: 'flex1' }), el('span', { class: 'help' }, 'Free · once')),
      msg ? el('p', { class: 'warn-box' }, msg) : null,
      el('p', { class: 'help' }, 'Unsplash has millions of free photos you can use on slides, including for church and client work. It needs a free key the first time.'),
      el('button', { class: 'btn btn-block', onclick: fromDesign }, icon('refresh', 15), 'Use my key from Oholio Design'),
      el('div', { class: 'or-line' }, el('span', {}, 'or get a key (about two minutes)')),
      el('ol', { class: 'steps-list' },
        el('li', {}, 'Open ', link, ' and sign up or log in.'),
        el('li', {}, 'Click ', el('b', {}, 'New Application'), ', tick all the boxes and click ', el('b', {}, 'Accept terms'), '.'),
        el('li', {}, 'Name it ', el('b', {}, 'Oholio Slides'), ', type a short description (for example “Photos for my slides”) and click ', el('b', {}, 'Create application'), '.'),
        el('li', {}, 'Scroll to ', el('b', {}, 'Keys'), ' and copy the ', el('b', {}, 'Access Key'), ' (not the Secret key).'),
        el('li', {}, 'Paste it below and click ', el('b', {}, 'Connect'), '.')),
      el('div', { class: 'row nowrap' }, input, el('button', { class: 'btn btn-primary', onclick: go }, 'Connect')),
      err].filter(Boolean));
  },
  drawSearch(box) {
    box.innerHTML = '';
    const input = el('input', { type: 'search', class: 'font-search', placeholder: 'Search free photos', value: this.q, spellcheck: 'false' });
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') { this.q = input.value.trim(); store.set('photoQ', this.q); this.search(true); } });
    const chips = el('div', { class: 'chip-row' });
    for (const w of PHOTO_SUGGEST) chips.append(el('button', { class: 'word-chip', onclick: () => { input.value = w; this.q = w; store.set('photoQ', w); this.search(true); } }, w));
    box.append(
      el('div', { class: 'font-search-wrap', html: icon('search', 15) }, input),
      chips,
      Panel.seg([{ id: 'all', label: 'Any shape' }, { id: 'landscape', label: 'Wide' }, { id: 'portrait', label: 'Tall' }, { id: 'squarish', label: 'Square' }], () => this.orient, (v) => { this.orient = v; this.search(true); }, 'seg-fill'),
      el('div', { class: 'photo-grid', id: 'photoGrid' }),
      el('div', { class: 'photo-foot' }, el('span', {}, 'Photos from ', el('button', { class: 'btn-link', onclick: () => Native.openExternal('https://unsplash.com/?utm_source=oholio_slides&utm_medium=referral') }, 'Unsplash')),
        el('span', { class: 'flex1' }),
        el('button', { class: 'btn-link', onclick: () => Insert.pickFiles() }, 'Upload your own'),
        el('button', { class: 'btn-link', onclick: () => this.connect(box) }, 'Unsplash key')));
  },
  async search(reset) {
    if (reset) { this.items = []; this.page = 0; this.more = false; }
    const my = ++this.seq;
    this.loading = true; this.drawGrid();
    const r = await Native.photos({ op: 'search', q: this.q, page: this.page + 1, orient: this.orient === 'squarish' ? 'square' : this.orient });
    if (my !== this.seq) return;
    this.loading = false;
    if (r.needsKey) return this.connect(this.box);
    if (!r.ok) { this.error = r.error; this.drawGrid(); return; }
    this.error = '';
    this.page++; this.more = r.more;
    this.items.push(...r.items.filter((x) => !this.items.some((y) => y.id === x.id)));
    this.drawGrid();
  },
  drawGrid() {
    const g = this.box && this.box.isConnected ? $('#photoGrid', this.box) : null;
    if (!g) return;
    g.innerHTML = '';
    const cols = [el('div', { class: 'photo-col' }), el('div', { class: 'photo-col' })];
    const hgt = [0, 0];
    for (const it of this.items) {
      const k = hgt[0] <= hgt[1] ? 0 : 1;
      hgt[k] += it.h / it.w;
      const card = el('button', { class: 'photo-card', style: { aspectRatio: `${it.w} / ${it.h}`, background: it.color }, title: it.alt || '' },
        el('img', { src: it.thumb, alt: it.alt || '', loading: 'lazy', draggable: 'false' }),
        el('span', { class: 'photo-by' }, it.author));
      card.onclick = () => this.place(it, card);
      cols[k].append(card);
    }
    g.append(...cols);
    if (this.error) g.append(el('p', { class: 'warn-box wide' }, this.error));
    else if (this.loading) g.append(el('p', { class: 'help wide' }, 'Loading photos…'));
    else if (!this.items.length) g.append(el('p', { class: 'help wide' }, `No photos found${this.q ? ` for “${this.q}”` : ''}.`));
    else if (this.more) g.append(el('button', { class: 'btn btn-small wide', onclick: () => this.search(false) }, 'Load more'));
  },
  async place(it, card) {
    if (this.placing) return;
    this.placing = true;
    card?.classList.add('loading');
    try {
      const r = await Native.photos({ op: 'image', url: it.full, track: it.track });
      if (!r.ok) throw new Error(r.error);
      const id = await Media.add(r.bytes, (r.type || 'image/jpeg').split(';')[0]);
      closePopover();
      Insert.placeMedia(id, null, { name: `Photo by ${it.author} · Unsplash` });
    } catch (err) { toast(err.message || String(err), 'error', 5000); }
    finally { this.placing = false; card?.classList.remove('loading'); }
  },
};
