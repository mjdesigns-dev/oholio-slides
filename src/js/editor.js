/* Oholio Slides — the editor: slide list, canvas, selecting, moving, resizing, rotating, editing text */
'use strict';

const Editor = {
  entry: null, doc: null, cur: 0, sel: [], zoom: 1, fit: true,
  hist: new History(), dirty: false, saving: false, savePending: false,
  editingId: null, editCell: null, cropId: null, clipboard: null, tab: 'design',
  built: false, thumbTimers: new Map(),

  /* ---------- open and close ---------- */
  async open(entry, deck) {
    this.build();
    if (entry.notice) setTimeout(() => toast(entry.notice, entry.linkLost ? 'error' : 'ok', 7000), 400);
    Media.clear();
    Media.load(deck.media, true);
    await Media.measureAll();
    this.entry = entry;
    this.doc = normalizeDoc(JSON.parse(deck.json));
    this.cur = 0; this.sel = []; this.editingId = null; this.cropId = null;
    this.hist.reset(JSON.stringify(this.doc));
    this.dirty = false;
    $('#docName').value = entry.name || 'Untitled presentation';
    App.show('editor');
    this.fit = true;
    this.renderAll();
    this.updateSaveState();
    this.sendIdle();
    requestAnimationFrame(() => this.zoomFit());
    // texts that grow with their words: measure them now the fonts are in
    document.fonts.ready.then(() => { if (this.doc) { this.remeasureAll(); } });
  },
  async close() {
    this.endEdit(); this.endCrop();
    await this.flush();
    this.entry = null; this.doc = null;
    Native?.remoteIdle(null);
  },
  async flush() { this.scheduleSave.cancel?.(); if (this.autosave && (this.dirty || this.savePending)) await this.save(); },
  slide() { return this.doc?.slides[this.cur]; },
  get(id) { return this.slide()?.els.find((e) => e.id === id); },
  selected() { const s = this.slide(); return s ? this.sel.map((id) => s.els.find((e) => e.id === id)).filter(Boolean) : []; },
  node(id) { return $(`#stageInner .slide-els > .el[data-id="${CSS.escape(id)}"]`); },

  /* ---------- the screen ---------- */
  build() {
    if (this.built) return;
    this.built = true;
    const tools = [
      ['text', 'Text', 'text'], ['photos', 'Photos', 'image'], ['shape', 'Shape', 'shape'], ['icons', 'Icons', 'star'],
      ['chart', 'Chart', 'chart'], ['table', 'Table', 'table'], ['uploads', 'Uploads', 'cloudUp'],
    ];
    const root = $('#editor');
    root.innerHTML = `
      <header class="ed-top">
        <div class="ed-left">
          <div class="ed-left-top">
            <button class="icon-btn menu-btn" id="edMenu" title="Menu" aria-label="Menu">${icon('menu', 20)}</button>
            <button class="autosave-pill" id="autosavePill" role="switch" title="Turn auto-save on or off"><span class="as-switch"><i></i></span><span>Auto-save</span></button>
            <button class="icon-btn save-btn" id="saveNow" title="Save now (${MOD}S)" aria-label="Save now">${icon('save', 17)}</button>
          </div>
          <div class="ed-title">
            <button class="icon-btn back-btn" id="edBack" title="Back to the dashboard" aria-label="Back to the dashboard">${icon('back', 18, 2)}</button>
            <input id="docName" class="doc-name" aria-label="Presentation name" spellcheck="false" autocomplete="off">
            <button class="doc-sub" id="saveState" title="Saved automatically"></button>
          </div>
        </div>
        <div class="ed-right">
          <button class="icon-btn" id="undoBtn" title="Undo (${MOD}Z)" aria-label="Undo">${icon('undo')}</button>
          <button class="icon-btn" id="redoBtn" title="Redo (${MOD}⇧Z)" aria-label="Redo">${icon('redo')}</button>
          <button class="icon-btn" id="edTheme" title="Light and dark" aria-label="Light and dark"></button>
          <span class="tb-sep"></span>
          <button class="btn btn-outline" id="exportBtn">${icon('share', 17)}<span>Export</span></button>
          <div class="present-split">
            <button class="btn-present" id="presentBtn" title="Present (${MOD}↵)">${icon('play', 15)}<span>Present</span></button>
            <button class="btn-present-more" id="presentMore" title="More ways to present" aria-label="More ways to present">${icon('chevDown', 16, 2)}</button>
          </div>
        </div>
      </header>
      <div class="ed-body">
        <aside class="ed-slides" id="edSlides">
          <button class="add-slide" id="addSlide">${icon('plus', 17, 2)}<span>Add Slide</span></button>
          <div class="slide-list" id="slideList" tabindex="0" aria-label="Slides"></div>
        </aside>
        <main class="ed-main">
          <div class="canvas-wrap" id="canvasWrap">
            <div class="ed-canvas" id="edCanvas">
              <div class="stage" id="stage">
                <div class="stage-inner" id="stageInner"></div>
              </div>
            </div>
            <div class="overlay-clip" id="overlayClip"><div class="overlay" id="overlay"></div></div>
            <nav class="board-pill" id="edRail" aria-label="Add things and design">
              ${tools.map(([id, label, ic]) => `<button class="rail-dot pill-tool" data-tool="${id}" aria-label="${label}">${icon(ic, 19)}<span>${label}</span></button>`).join('')}
              <i class="pill-sep"></i>
              <button class="rail-dot" data-tab="design" aria-label="Design">${icon('design', 19)}<span>Design</span></button>
              <button class="rail-dot" data-tab="animate" aria-label="Animate">${icon('motion', 19)}<span>Animate</span></button>
              <button class="rail-dot" data-tab="transition" aria-label="Transition">${icon('transition', 19)}<span>Transition</span></button>
              <button class="rail-dot" data-tab="layers" aria-label="Layers">${icon('layers', 19)}<span>Layers</span></button>
            </nav>
          </div>
          <div class="notes-panel" id="notesPanel" hidden>
            <textarea id="notesInput" placeholder="Speaker notes: what you want to say on this slide. Only you see these, in the presenter view and on your phone." spellcheck="true"></textarea>
          </div>
          <footer class="ed-bottom">
            <button class="chip-btn" id="notesBtn">${icon('notes', 15)}<span>Notes</span></button>
            <span class="ed-count" id="edCount"></span>
            <div class="zoom-pill">
              <button class="icon-btn sm" id="zoomOut" title="Zoom out" aria-label="Zoom out">${icon('minus', 16)}</button>
              <button class="zoom-label" id="zoomLabel" title="Fit slide">100%</button>
              <button class="icon-btn sm" id="zoomIn" title="Zoom in" aria-label="Zoom in">${icon('plus', 16)}</button>
              <button class="icon-btn sm" id="zoomFit" title="Fit slide (${MOD}0)" aria-label="Fit slide">${icon('fit', 16)}</button>
            </div>
          </footer>
        </main>
        <aside class="ed-panel" id="edPanel"></aside>
      </div>`;
    $('#autosavePill').onclick = () => this.setAutosave(!this.autosave);
    $('#saveNow').onclick = () => { this.endEdit(); this.save(true); };
    $('#edBack').onclick = () => App.goHome();
    this.syncAutosave();
    $('#edMenu').onclick = (e) => this.fileMenu(e.currentTarget);
    $('#docName').addEventListener('change', () => this.rename($('#docName').value));
    $('#docName').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); e.stopPropagation(); });
    $('#saveState').onclick = () => this.save(true);
    $$('.pill-tool', root).forEach((b) => b.addEventListener('click', () => Insert.tool(b.dataset.tool, b)));
    $('#undoBtn').onclick = () => this.undo();
    $('#redoBtn').onclick = () => this.redo();
    $('#edTheme').onclick = () => Theme.toggle();
    $('#exportBtn').onclick = () => Exporter.dialog();
    $('#presentBtn').onclick = () => Player.start(this.cur);
    $('#presentMore').onclick = (e) => Player.menu(e.currentTarget);
    $('#addSlide').onclick = (e) => this.layoutMenu(e.currentTarget);
    $('#notesBtn').onclick = () => this.toggleNotes();
    $('#notesInput').addEventListener('input', () => { const s = this.slide(); if (s) { s.notes = $('#notesInput').value; this.commitSoon(); } });
    $('#notesInput').addEventListener('keydown', (e) => e.stopPropagation());
    $('#zoomIn').onclick = () => this.setZoom(this.zoom * 1.2);
    $('#zoomOut').onclick = () => this.setZoom(this.zoom / 1.2);
    $('#zoomFit').onclick = () => this.zoomFit();
    $('#zoomLabel').onclick = (e) => openMenu(e.currentTarget, [
      { label: 'Fit slide', onClick: () => this.zoomFit() }, '-',
      ...[50, 75, 100, 150, 200].map((z) => ({ label: z + '%', onClick: () => this.setZoom(z / 100) })),
    ], { placement: 'above' });
    $$('.rail-dot[data-tab]', root).forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.tab; Panel.render(); this.syncRail(); }));
    this.syncRail();
    this.bindStage();
    this.bindSlideList();
    new ResizeObserver(() => { if (this.fit && this.doc) this.zoomFit(); else this.renderOverlay(); }).observe($('#edCanvas'));
    document.addEventListener('themechange', () => { $('#edTheme').innerHTML = icon(Theme.resolved() === 'dark' ? 'sun' : 'moon'); });
    $('#edTheme').innerHTML = icon(Theme.resolved() === 'dark' ? 'sun' : 'moon');
    if (store.get('notesOpen', false)) $('#notesPanel').hidden = false;
  },
  syncRail() { $$('#edRail .rail-dot[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab)); },
  fileMenu(anchor) {
    openMenu(anchor, [
      { label: 'New slide', icon: 'plus', key: MOD + '⇧N', onClick: () => this.addSlide() },
      { label: 'New slide with a layout…', icon: 'grid', onClick: () => this.layoutMenu($('#addSlide')) },
      '-',
      { label: this.entry?.template ? 'Your templates' : 'Your presentations', icon: 'home', key: MOD + '⇧H', onClick: () => App.goHome() },
      { label: 'New presentation', icon: 'slides', key: MOD + 'N', onClick: () => App.newDeck() },
      { label: 'Open…', icon: 'fileOpen', key: MOD + 'O', onClick: () => App.openFile() },
      { label: 'Save', icon: 'cloudUp', key: MOD + 'S', onClick: () => this.save(true) },
      { label: 'Save As…', icon: 'save', key: MOD + '⇧S', onClick: () => this.saveAs() },
      { label: this.autosave ? 'Turn auto-save off' : 'Turn auto-save on', icon: 'refresh', onClick: () => this.setAutosave(!this.autosave) },
      '-',
      { label: this.entry?.template ? 'Save as a new template…' : 'Save as template…', icon: 'deck', onClick: () => this.saveAsTemplate() },
      { label: this.entry?.template ? 'Duplicate template' : 'Duplicate presentation', icon: 'duplicate', onClick: () => App.duplicateDeck(this.entry) },
      { label: 'Slide size…', icon: 'custom', onClick: () => this.slideSizeDialog() },
      ...(this.entry?.template ? [] : this.entry?.link && !this.entry?.linkLost ? [
        { label: `Show in ${this.entry.linkFolder || 'your folder'}`, icon: 'folder', onClick: () => Native?.lib({ op: 'revealLink', id: this.entry.id }) },
        { label: 'Save to a different folder…', icon: 'fileOpen', onClick: () => this.chooseLink() },
      ] : [{ label: this.entry?.linkLost ? 'Save to a different folder…' : 'Also save to a folder…', icon: 'fileOpen', onClick: () => this.chooseLink() }]),
      { label: 'Show in Oholio Slides folder', icon: 'folder', onClick: () => Native?.lib({ op: 'reveal', id: this.entry.id }) },
      '-',
      { label: 'Export…', icon: 'share', key: MOD + 'E', onClick: () => Exporter.dialog() },
      { label: 'Phone remote…', icon: 'phone', onClick: () => Remote.dialog() },
      { label: 'Settings', icon: 'settings', onClick: () => App.goHome('settings') },
    ], { width: 270 });
  },
  /* auto-save: on, every change is saved within a second or two; off, Save (⌘S) saves, and leaving asks */
  autosave: store.get('autosave', true),
  setAutosave(on) {
    this.autosave = !!on;
    store.set('autosave', this.autosave);
    this.syncAutosave();
    if (this.autosave && this.dirty) this.save();
    toast(this.autosave ? 'Auto-save is on. Changes save as you go.' : `Auto-save is off. Press ${MOD}S to save.`, 'info', 2600);
  },
  syncAutosave() {
    const p = $('#autosavePill');
    if (!p) return;
    p.classList.toggle('on', this.autosave);
    p.setAttribute('aria-checked', this.autosave ? 'true' : 'false');
    this.updateSaveState();
  },
  /* before leaving a presentation with auto-save off: save, don't save, or stay */
  async confirmLeave() {
    if (!this.doc || this.autosave || !this.dirty) return true;
    return new Promise((resolve) => {
      let done = false;
      const name = $('#docName').value || 'this presentation';
      openModal({
        title: 'Save your changes?', body: el('p', { class: 'modal-text' }, `“${name}” has changes that aren’t saved, because auto-save is off.`),
        actions: [
          { label: 'Don’t save', onClick: () => { done = true; this.discard(); resolve(true); } },
          { label: 'Cancel', onClick: () => { done = true; resolve(false); } },
          { label: 'Save', primary: true, onClick: async () => { done = true; await this.save(); resolve(true); } },
        ],
        onClose: () => { if (!done) resolve(false); },
      });
    });
  },
  /* Save As: the presentation as it is now becomes a new file somewhere else (and in Oholio Slides), and
     you keep working on the new one. The original stays as it was last saved. */
  async saveAs() {
    if (!this.doc || !this.entry || !Native) return;
    const base = ($('#docName').value || '').trim() || this.entry.name || 'Untitled presentation';
    const where = await App.chooseSave(base, 'Save As');
    if (!where) return;
    try {
      this.endEdit();
      if (this.autosave && this.dirty) await this.save();
      const media = Media.unsent(this.doc);
      await Native.deckPush({ id: this.entry.id, json: JSON.stringify(this.doc), media });
      media.forEach((m) => Media.sent.add(m.id));
      const r = await Native.lib({ op: 'saveAs', id: this.entry.id, name: where.name, link: where.path });
      this.discard();
      await App.openDeck(r);
      if (r.linkError) toast(r.linkError, 'error', 7000);
      else toast(`Saved as “${r.name}”${r.linkLabel ? ` in ${r.linkLabel}` : ''}. You’re working on the new one now.`, 'ok', 4500);
    } catch (err) { toast('Couldn’t save it there: ' + (err.message || err), 'error', 7000); }
  },
  /* the file was renamed or moved in Finder: show its new name */
  renamedOutside(e) {
    if (!this.entry || this.entry.id !== e.id) return;
    if (!e.link) { delete this.entry.link; delete this.entry.linkLabel; delete this.entry.linkFolder; }
    if (!e.linkLost) delete this.entry.linkLost;
    this.entry = { ...this.entry, ...e };
    if (e.notice) toast(e.notice, e.linkLost ? 'error' : 'ok', 7000);
    const n = $('#docName');
    if (n && document.activeElement !== n) n.value = e.name;
    this.updateSaveState();
    this.sendIdle?.();
  },
  /* the presentation's own copy in a folder the person picks (saved along with the app's copy) */
  async chooseLink() {
    if (!this.entry || !Native) return;
    const where = await App.chooseSave($('#docName').value || this.entry.name, 'Choose where to save this presentation');
    if (!where) return;
    try {
      await this.sync();
      const r = await Native.lib({ op: 'setLink', id: this.entry.id, link: where.path, name: where.name });
      this.entry = { ...this.entry, ...r };
      $('#docName').value = this.entry.name;
      if (this.autosave) await this.save();
      this.updateSaveState();
      toast(`Saved in ${r.linkLabel}. From now on it saves there and in Oholio Slides.`, 'ok', 4500);
    } catch (err) { toast(err.message || String(err), 'error', 7000); }
  },
  /* keep this design to start new presentations from: it shows under Templates on the dashboard */
  async saveAsTemplate() {
    if (!this.doc || !this.entry || !Native) return;
    const base = ($('#docName').value || '').trim() || 'Untitled';
    const name = await promptBox('Save as template', 'Template name', this.entry.template ? base + ' copy' : base, 'Save template');
    if (!name) return;
    try {
      this.endEdit();
      // hand the app the presentation as it is right now (without saving the file if auto-save is off)
      const media = Media.unsent(this.doc);
      await Native.deckPush({ id: this.entry.id, json: JSON.stringify(this.doc), media });
      media.forEach((m) => Media.sent.add(m.id));
      const t = await Native.lib({ op: 'saveTemplate', id: this.entry.id, name });
      toast(`Saved “${t.name}” as a template. It’s under Templates on the dashboard.`, 'ok', 4500);
    } catch (err) { toast('Couldn’t save the template: ' + (err.message || err), 'error', 6000); }
  },
  discard() { this.dirty = false; this.savePending = false; this.scheduleSave.cancel(); },
  /* the app's copy for presenting and exporting, without writing the file when auto-save is off */
  async sync() {
    if (!this.doc || !this.entry || !Native) return;
    if (this.autosave) return this.save();
    const json = JSON.stringify(this.doc);
    const media = Media.unsent(this.doc);
    await Native.deckPush({ id: this.entry.id, json, media });
    media.forEach((m) => Media.sent.add(m.id));
  },
  layoutMenu(anchor) {
    const box = el('div', { class: 'layout-pop' }, el('div', { class: 'pop-title' }, 'Choose a layout'));
    const grid = el('div', { class: 'layout-grid' });
    const cur = this.slide();
    const t = cur ? themeForBg(cur.bg) : themeById(startTheme());
    for (const L of LAYOUTS) {
      const s = { id: 'x', bg: deepClone(cur ? cur.bg : t.bg), els: layoutElements(L.id, this.doc.size.w, this.doc.size.h, t), anims: [] };
      const b = el('button', { class: 'layout-card' }, slideThumb(s, this.doc, 132), el('span', {}, L.name));
      b.onclick = () => { closePopover(); this.addSlide(L.id); };
      grid.append(b);
    }
    box.append(grid);
    openPopover(anchor, box, { placement: 'right', cls: 'pop-layouts' });
  },

  /* ---------- rendering ---------- */
  renderAll() { this.renderSlideList(); this.renderStage(); Panel.render(); this.updateUndo(); },
  renderStage() {
    const inner = $('#stageInner');
    const s = this.slide();
    inner.innerHTML = '';
    if (!s) return;
    const node = renderSlide(s, this.doc, { edit: true });
    inner.append(node);
    inner.style.width = this.doc.size.w + 'px';
    inner.style.height = this.doc.size.h + 'px';
    this.applyZoom();
    $('#notesInput').value = s.notes || '';
    $('#edCount').textContent = `Slide ${this.cur + 1} of ${this.doc.slides.length}`;
    // a text being edited stays in edit mode after a redraw
    if (this.editingId) { const id = this.editingId; this.editingId = null; if (this.get(id)) this.startEdit(id, { keepCaret: true }); }
    this.renderOverlay();
  },
  renderEl(id) {
    const e = this.get(id);
    const old = this.node(id);
    if (!e || !old) return this.renderStage();
    if (this.editingId === id) return; // the live text is the source while editing
    old.replaceWith(renderEl(e, this.doc, { edit: true }));
  },
  refresh(ids) {
    for (const id of ids || this.sel) this.renderEl(id);
    this.renderOverlay();
    this.thumbSoon(this.cur);
  },
  renderSlideList() {
    const list = $('#slideList');
    list.innerHTML = '';
    this.doc.slides.forEach((s, i) => list.append(this.slideItem(s, i)));
    // a plus at the end of the list adds a slide too
    const h = Math.round(this.thumbW() * this.doc.size.h / this.doc.size.w);
    list.append(el('button', { class: 'slide-plus', title: 'New slide', style: { height: Math.min(h, 120) + 'px' }, onclick: () => this.addSlide('content', this.doc.slides.length) }, icon('plus', 22, 2)));
    this.markCurrent();
  },
  thumbW() { const l = $('#slideList'); return Math.max(110, Math.round((l?.clientWidth || 216) - 46)); },
  slideItem(s, i) {
    const item = el('div', { class: 'slide-item' + (s.hidden ? ' is-hidden' : ''), 'data-i': i, draggable: 'true' },
      el('span', { class: 'slide-num' }, String(i + 1)),
      el('div', { class: 'slide-thumb' }, slideThumb(s, this.doc, this.thumbW())),
      s.hidden ? el('span', { class: 'slide-hidden-badge', html: icon('eyeOff', 13), title: 'Hidden in the show' }) : null,
      (s.anims?.length || (s.transition && s.transition.type !== 'none')) ? el('span', { class: 'slide-anim-badge', html: icon('motion', 12), title: 'Has animations or a transition' }) : null);
    return item;
  },
  renderThumb(i) {
    const s = this.doc?.slides[i];
    const old = $(`#slideList .slide-item[data-i="${i}"]`);
    if (!s || !old) return;
    old.replaceWith(this.slideItem(s, i));
    this.markCurrent();
  },
  thumbSoon(i) {
    clearTimeout(this.thumbTimers.get(i));
    this.thumbTimers.set(i, setTimeout(() => this.renderThumb(i), 260));
  },
  markCurrent() {
    $$('#slideList .slide-item').forEach((n) => n.classList.toggle('on', +n.dataset.i === this.cur));
    const on = $('#slideList .slide-item.on');
    on?.scrollIntoView({ block: 'nearest' });
  },
  goSlide(i) {
    if (!this.doc) return;
    i = clamp(i, 0, this.doc.slides.length - 1);
    if (i === this.cur) return;
    this.endEdit(); this.endCrop();
    this.cur = i; this.sel = [];
    this.renderStage(); this.markCurrent(); Panel.render();
    this.sendIdle();
  },
  sendIdle() {
    if (!this.doc || !this.entry) return;
    Native?.remoteIdle({ deckId: this.entry.id, title: $('#docName').value, slide: this.cur, total: this.doc.slides.length });
  },

  /* ---------- zoom ---------- */
  zoomFit() {
    const c = $('#edCanvas');
    if (!c || !this.doc) return;
    // room around the slide, and the pill menu across the top of the board
    const padX = 56, padY = 36, top = parseFloat(getComputedStyle(c).paddingTop) || 0;
    const z = Math.min((c.clientWidth - padX * 2) / this.doc.size.w, (c.clientHeight - top - padY * 2) / this.doc.size.h);
    this.zoom = clamp(z, 0.05, 4);
    this.fit = true;
    this.applyZoom();
  },
  setZoom(z) { this.zoom = clamp(z, 0.05, 4); this.fit = false; this.applyZoom(); },
  applyZoom() {
    if (!this.doc) return;
    const st = $('#stage'), inner = $('#stageInner');
    st.style.width = this.doc.size.w * this.zoom + 'px';
    st.style.height = this.doc.size.h * this.zoom + 'px';
    inner.style.transform = `scale(${this.zoom})`;
    inner.style.setProperty('--z', this.zoom);
    $('#zoomLabel').textContent = Math.round(this.zoom * 100) + '%';
    this.renderOverlay();
  },
  toSlide(cx, cy) { const r = $('#stage').getBoundingClientRect(); return { x: (cx - r.left) / this.zoom, y: (cy - r.top) / this.zoom }; },

  /* ---------- the selection overlay ---------- */
  placeOverlay() {
    const ov = $('#overlay'), st = $('#stage'), wrap = $('#canvasWrap');
    if (!ov || !st || !wrap) return;
    const a = st.getBoundingClientRect(), b = wrap.getBoundingClientRect();
    ov.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
  },
  renderOverlay() {
    const ov = $('#overlay');
    if (!ov) return;
    this.placeOverlay();
    ov.innerHTML = '';
    if (!this.doc) return;
    const z = this.zoom;
    const els = this.selected();
    if (this.cropId) { this.renderCropOverlay(ov); return; }
    if (!els.length) return;
    const one = els.length === 1 ? els[0] : null;
    if (one && one.type === 'line') {
      const ln = el('div', { class: 'sel-line' });
      const len = Math.hypot(one.x2 - one.x1, one.y2 - one.y1) * z, ang = Math.atan2(one.y2 - one.y1, one.x2 - one.x1);
      Object.assign(ln.style, { left: one.x1 * z + 'px', top: one.y1 * z + 'px', width: len + 'px', transform: `rotate(${ang}rad)` });
      ov.append(ln);
      for (const [k, x, y] of [['p1', one.x1, one.y1], ['p2', one.x2, one.y2]]) ov.append(el('div', { class: 'handle handle-pt', 'data-h': k, style: { left: x * z + 'px', top: y * z + 'px' } }));
      return;
    }
    if (one) {
      const b = elBox(one);
      const box = el('div', { class: 'sel-box' + (one.locked ? ' locked' : '') + (this.editingId === one.id ? ' editing' : '') });
      Object.assign(box.style, { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px', transform: one.rot ? `rotate(${one.rot}deg)` : '' });
      if (!one.locked && this.editingId !== one.id) {
        const hs = one.type === 'text' ? ['nw', 'ne', 'se', 'sw', 'e', 'w', ...(one.autoH ? [] : ['n', 's'])] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
        for (const h of hs) box.append(el('div', { class: 'handle handle-' + h, 'data-h': h }));
        box.append(el('div', { class: 'handle-rot', 'data-h': 'rot', title: 'Rotate', html: icon('rotate', 13, 2.2) }));
      }
      if (one.locked) box.append(el('div', { class: 'lock-badge', html: icon('lock', 12, 2) }));
      ov.append(box);
      return;
    }
    for (const e of els) {
      const b = elBox(e);
      const o = el('div', { class: 'sel-outline' });
      Object.assign(o.style, { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
      ov.append(o);
    }
    const g = this.groupBox(els);
    const box = el('div', { class: 'sel-box sel-group' });
    Object.assign(box.style, { left: g.x * z + 'px', top: g.y * z + 'px', width: g.w * z + 'px', height: g.h * z + 'px' });
    for (const h of ['nw', 'ne', 'se', 'sw']) box.append(el('div', { class: 'handle handle-' + h, 'data-h': h }));
    ov.append(box);
  },
  groupBox(els) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const e of els) {
      const b = rotatedBounds(e);
      x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h);
    }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  },
  showGuides(lines) {
    const ov = $('#overlay');
    $$('.guide', ov).forEach((n) => n.remove());
    const z = this.zoom;
    for (const g of lines || []) {
      const n = el('div', { class: 'guide ' + (g.v ? 'guide-v' : 'guide-h') });
      if (g.v) Object.assign(n.style, { left: g.p * z + 'px', top: g.a * z + 'px', height: (g.b - g.a) * z + 'px' });
      else Object.assign(n.style, { top: g.p * z + 'px', left: g.a * z + 'px', width: (g.b - g.a) * z + 'px' });
      ov.append(n);
    }
  },

  /* ---------- pointer: select, move, resize, rotate, marquee ---------- */
  bindStage() {
    const canvas = $('#edCanvas');
    canvas.addEventListener('pointerdown', (ev) => this.onDown(ev));
    canvas.addEventListener('scroll', () => this.placeOverlay());
    $('#overlayClip').addEventListener('pointerdown', (ev) => this.onDown(ev));
    canvas.addEventListener('dblclick', (ev) => this.onDbl(ev));
    canvas.addEventListener('contextmenu', (ev) => this.onContext(ev));
    canvas.addEventListener('wheel', (ev) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      ev.preventDefault();
      this.setZoom(this.zoom * (ev.deltaY < 0 ? 1.08 : 1 / 1.08));
    }, { passive: false });
    canvas.addEventListener('dragover', (ev) => { if ([...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); canvas.classList.add('drop'); } });
    canvas.addEventListener('dragleave', () => canvas.classList.remove('drop'));
    canvas.addEventListener('drop', (ev) => {
      canvas.classList.remove('drop');
      const files = [...(ev.dataTransfer.files || [])];
      if (!files.length) return;
      ev.preventDefault();
      const p = this.toSlide(ev.clientX, ev.clientY);
      Insert.files(files, p);
    });
  },
  hitEl(target) {
    const n = target.closest?.('#stageInner .slide-els > .el');
    return n ? this.get(n.dataset.id) : null;
  },
  onDown(ev) {
    if (ev.button !== 0 || !this.doc) return;
    const h = ev.target.closest('.handle, .handle-rot');
    if (this.cropId) {
      if (ev.target.closest('.crop-zone')) return this.cropDrag(ev);
      this.endCrop();
    }
    if (h) { ev.preventDefault(); return this.handleDrag(ev, h.dataset.h); }
    const e = this.hitEl(ev.target);
    // clicks inside the text being edited place the caret
    if (this.editingId && e && e.id === this.editingId) return;
    if (this.editCell && ev.target.closest('.td-in[contenteditable="true"]')) return;
    if (this.editingId || this.editCell) this.endEdit();
    if (!e) {
      if (!ev.shiftKey) this.select([]);
      return this.marquee(ev);
    }
    ev.preventDefault();
    $('#edCanvas').focus?.();
    if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('#edCanvas')) document.activeElement.blur();
    if (ev.shiftKey || ev.metaKey || ev.ctrlKey) {
      this.select(this.sel.includes(e.id) ? this.sel.filter((x) => x !== e.id) : [...this.sel, e.id]);
      return;
    }
    if (!this.sel.includes(e.id)) this.select([e.id]);
    this.moveDrag(ev);
  },
  select(ids, quiet) {
    const s = this.slide();
    this.sel = (ids || []).filter((id) => s?.els.some((e) => e.id === id));
    this.renderOverlay();
    if (!quiet) Panel.render();
  },
  moveDrag(ev) {
    const els = this.selected().filter((e) => !e.locked);
    if (!els.length) return;
    const start = this.toSlide(ev.clientX, ev.clientY);
    const orig = els.map((e) => deepClone(e));
    const g0 = this.groupBox(els);
    const others = this.slide().els.filter((e) => !this.sel.includes(e.id) && !e.hidden);
    let moved = false, dup = false;
    const W = this.doc.size.w, H = this.doc.size.h;
    const onMove = (m) => {
      const p = this.toSlide(m.clientX, m.clientY);
      let dx = p.x - start.x, dy = p.y - start.y;
      if (!moved && Math.hypot(dx * this.zoom, dy * this.zoom) < 3) return;
      if (!moved && m.altKey && !dup) { dup = true; this.duplicateInPlace(); }
      moved = true;
      if (m.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      // snapping to the slide and to other things
      const snap = snapBox({ x: g0.x + dx, y: g0.y + dy, w: g0.w, h: g0.h }, others, W, H, 7 / this.zoom);
      dx += snap.dx; dy += snap.dy;
      this.showGuides(snap.lines);
      this.selected().forEach((e, i) => {
        const o = orig[i];
        if (!o) return;
        if (e.type === 'line') { e.x1 = o.x1 + dx; e.x2 = o.x2 + dx; e.y1 = o.y1 + dy; e.y2 = o.y2 + dy; }
        else { e.x = Math.round(o.x + dx); e.y = Math.round(o.y + dy); }
        const n = this.node(e.id);
        if (n) { const b = elBox(e); n.style.left = b.x + 'px'; n.style.top = b.y + 'px'; }
      });
      this.renderOverlay();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      this.showGuides([]);
      if (moved) { this.commit(); Panel.syncGeometry(); }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  },
  handleDrag(ev, h) {
    const els = this.selected();
    if (!els.length) return;
    const start = this.toSlide(ev.clientX, ev.clientY);
    const W = this.doc.size.w, H = this.doc.size.h;
    if (els.length === 1 && els[0].type === 'line') {
      const e = els[0];
      const onMove = (m) => {
        let p = this.toSlide(m.clientX, m.clientY);
        const fx = h === 'p1' ? e.x2 : e.x1, fy = h === 'p1' ? e.y2 : e.y1;
        if (m.shiftKey) {
          const ang = Math.round(Math.atan2(p.y - fy, p.x - fx) / (Math.PI / 4)) * (Math.PI / 4), len = Math.hypot(p.x - fx, p.y - fy);
          p = { x: fx + Math.cos(ang) * len, y: fy + Math.sin(ang) * len };
        }
        if (h === 'p1') { e.x1 = Math.round(p.x); e.y1 = Math.round(p.y); } else { e.x2 = Math.round(p.x); e.y2 = Math.round(p.y); }
        this.renderEl(e.id); this.renderOverlay();
      };
      return this.dragLoop(onMove);
    }
    if (h === 'rot') {
      const e = els[0];
      const b = elBox(e), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const onMove = (m) => {
        const p = this.toSlide(m.clientX, m.clientY);
        let a = Math.atan2(p.y - cy, p.x - cx) / DEG + 90;
        if (m.shiftKey) a = Math.round(a / 15) * 15;
        else for (const s of [0, 90, 180, 270, 360, -90]) if (Math.abs(a - s) < 3) a = s;
        a = ((Math.round(a) % 360) + 360) % 360;
        e.rot = a > 180 ? a - 360 : a;
        const n = this.node(e.id);
        if (n) n.style.transform = renderTransform(e);
        this.renderOverlay();
        this.showTip(m, `${Math.round(e.rot)}°`);
      };
      return this.dragLoop(onMove, () => this.showTip(null));
    }
    const hx = h.includes('e') ? 1 : h.includes('w') ? -1 : 0;
    const hy = h.includes('s') ? 1 : h.includes('n') ? -1 : 0;
    if (els.length > 1) {
      const g = this.groupBox(els);
      const orig = els.map((e) => deepClone(e));
      const ax = hx > 0 ? g.x : g.x + g.w, ay = hy > 0 ? g.y : g.y + g.h;
      const onMove = (m) => {
        const p = this.toSlide(m.clientX, m.clientY);
        const s = Math.max(0.05, Math.max(Math.abs(p.x - ax) / g.w, Math.abs(p.y - ay) / g.h));
        els.forEach((e, i) => scaleElFrom(e, orig[i], ax, ay, s));
        els.forEach((e) => this.renderEl(e.id));
        this.renderOverlay();
      };
      return this.dragLoop(onMove);
    }
    const e = els[0];
    const o = deepClone(e);
    const th = (e.rot || 0) * DEG, cos = Math.cos(th), sin = Math.sin(th);
    const cx0 = o.x + o.w / 2, cy0 = o.y + o.h / 2;
    const axl = -hx * o.w / 2, ayl = -hy * o.h / 2;
    const ax = cx0 + axl * cos - ayl * sin, ay = cy0 + axl * sin + ayl * cos;
    const corner = hx !== 0 && hy !== 0;
    const keepDefault = corner && (e.type === 'image' || e.type === 'video' || e.type === 'icon' || e.type === 'text' || (e.type === 'shape' && false));
    const textScale = e.type === 'text' && corner;
    const onMove = (m) => {
      const p = this.toSlide(m.clientX, m.clientY);
      const vx = (p.x - ax) * cos + (p.y - ay) * sin, vy = -(p.x - ax) * sin + (p.y - ay) * cos;
      let nw = hx ? Math.max(8, hx * vx) : o.w, nh = hy ? Math.max(8, hy * vy) : o.h;
      if (corner && (keepDefault !== m.shiftKey)) {
        const s = Math.max(nw / o.w, nh / o.h);
        nw = o.w * s; nh = o.h * s;
      }
      // snap edges to the slide when not rotated
      if (!e.rot && !m.altKey) {
        const t = 7 / this.zoom;
        if (hx > 0 && Math.abs(ax + nw - W) < t) nw = W - ax;
        if (hx < 0 && Math.abs(ax - nw) < t) nw = ax;
        if (hy > 0 && Math.abs(ay + nh - H) < t) nh = H - ay;
        if (hy < 0 && Math.abs(ay - nh) < t) nh = ay;
      }
      const clx = hx ? hx * nw / 2 : 0, cly = hy ? hy * nh / 2 : 0;
      const ncx = (hx ? ax : cx0) + (hx ? clx * cos : 0) - (hy ? cly * sin : 0);
      const ncy = (hy ? ay : cy0) + (hx ? clx * sin : 0) + (hy ? cly * cos : 0);
      // with a side handle on a rotated element, the center follows the axis being resized
      let cxN = ncx, cyN = ncy;
      if (!hx && hy) { cxN = ax + cly * -sin; cyN = ay + cly * cos; }
      if (hx && !hy) { cxN = ax + clx * cos; cyN = ay + clx * sin; }
      e.w = Math.round(nw); e.h = Math.round(nh);
      e.x = Math.round(cxN - nw / 2); e.y = Math.round(cyN - nh / 2);
      if (textScale) {
        const s = nw / o.w;
        e.style.size = Math.max(4, Math.round(o.style.size * s * 10) / 10);
        if (o.html !== e.html) e.html = o.html;
        e.html = scaleInlineSizes(o.html, s);
      }
      if (e.type === 'text' && (hy && !hx)) e.autoH = false;
      if (e.type === 'chart' || e.type === 'shape' || e.type === 'table') e.html = e.html; // redraw at the new size
      this.renderEl(e.id);
      if (e.type === 'text' && e.autoH) this.measure(e);
      this.renderOverlay();
      this.showTip(m, `${e.w} × ${e.h}`);
    };
    this.dragLoop(onMove, () => this.showTip(null));
  },
  dragLoop(onMove, onEnd) {
    let moved = false;
    const mv = (m) => { moved = true; onMove(m); };
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      onEnd?.();
      if (moved) { this.commit(); Panel.syncGeometry(); }
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  },
  showTip(m, text) {
    let t = $('#dragTip');
    if (!m) { t?.remove(); return; }
    if (!t) { t = el('div', { class: 'drag-tip', id: 'dragTip' }); document.body.append(t); }
    t.textContent = text;
    t.style.left = m.clientX + 14 + 'px'; t.style.top = m.clientY + 16 + 'px';
  },
  marquee(ev) {
    const start = this.toSlide(ev.clientX, ev.clientY);
    const base = ev.shiftKey ? [...this.sel] : [];
    let box = null;
    const onMove = (m) => {
      const p = this.toSlide(m.clientX, m.clientY);
      const r = { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) };
      if (!box) { box = el('div', { class: 'marquee' }); $('#overlay').append(box); }
      const z = this.zoom;
      Object.assign(box.style, { left: r.x * z + 'px', top: r.y * z + 'px', width: r.w * z + 'px', height: r.h * z + 'px' });
      const hit = this.slide().els.filter((e) => !e.locked && intersects(rotatedBounds(e), r)).map((e) => e.id);
      this.sel = [...new Set([...base, ...hit])];
      $$('.sel-outline', $('#overlay')).forEach((n) => n.remove());
      for (const e of this.selected()) {
        const b = elBox(e), o = el('div', { class: 'sel-outline' });
        Object.assign(o.style, { left: b.x * z + 'px', top: b.y * z + 'px', width: b.w * z + 'px', height: b.h * z + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
        $('#overlay').append(o);
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      box?.remove();
      this.select(this.sel);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  },
  onDbl(ev) {
    const e = this.hitEl(ev.target);
    if (!e || e.locked) return;
    if (e.type === 'text' || e.type === 'shape') { this.select([e.id]); this.startEdit(e.id, { at: ev }); }
    else if (e.type === 'image') { if (!e.media) Insert.pickImage(e.id); else this.startCrop(e.id); }
    else if (e.type === 'video' && !e.media) Insert.pickImage(e.id);
    else if (e.type === 'table') { const td = ev.target.closest('td'); if (td) this.editTableCell(e.id, +td.dataset.r, +td.dataset.c); }
    else if (e.type === 'chart') { this.select([e.id]); this.tab = 'design'; Panel.render(); this.syncRail(); Panel.openChartData?.(); }
  },
  onContext(ev) {
    ev.preventDefault();
    const e = this.hitEl(ev.target);
    if (e && !this.sel.includes(e.id)) this.select([e.id]);
    const has = this.sel.length > 0;
    openMenu(null, has ? [
      { label: 'Cut', key: MOD + 'X', onClick: () => { this.copy(); this.deleteSel(); } },
      { label: 'Copy', key: MOD + 'C', onClick: () => this.copy() },
      { label: 'Paste', key: MOD + 'V', disabled: !this.clipboard, onClick: () => this.paste() },
      { label: 'Duplicate', key: MOD + 'D', onClick: () => this.duplicateSel() },
      { label: 'Delete', key: '⌫', onClick: () => this.deleteSel(), danger: true },
      '-',
      { label: 'Bring to front', onClick: () => this.arrange('front') },
      { label: 'Bring forward', onClick: () => this.arrange('forward') },
      { label: 'Send backward', onClick: () => this.arrange('backward') },
      { label: 'Send to back', onClick: () => this.arrange('back') },
      '-',
      { label: this.selected().every((x) => x.locked) ? 'Unlock' : 'Lock', onClick: () => this.toggleLock() },
      { label: 'Animate…', icon: 'motion', onClick: () => { this.tab = 'animate'; Panel.render(); this.syncRail(); } },
      e?.type === 'image' && e.media ? { label: 'Use as slide background', onClick: () => Panel.imageToBackground(e) } : null,
    ] : [
      { label: 'Paste', key: MOD + 'V', disabled: !this.clipboard, onClick: () => this.paste() },
      { label: 'Select all', key: MOD + 'A', onClick: () => this.select(this.slide().els.filter((x) => !x.locked).map((x) => x.id)) },
      '-',
      { label: 'Slide background…', onClick: () => { this.tab = 'design'; this.select([]); this.syncRail(); } },
      { label: 'Transition…', onClick: () => { this.tab = 'transition'; Panel.render(); this.syncRail(); } },
    ], { x: ev.clientX, y: ev.clientY });
  },

  /* ---------- editing text ---------- */
  startEdit(id, { at, keepCaret, selectAll } = {}) {
    const e = this.get(id);
    if (!e || (e.type !== 'text' && e.type !== 'shape')) return;
    if (this.editingId && this.editingId !== id) this.endEdit();
    let n = this.node(id);
    if (!n) return;
    let inner = n.querySelector('.tx-in');
    if (!inner) { this.renderEl(id); n = this.node(id); inner = n?.querySelector('.tx-in'); if (!inner) return; }
    this.editingId = id;
    n.classList.add('editing');
    inner.classList.remove('is-empty');
    if (!htmlToText(e.html || '').trim()) { inner.innerHTML = e.html && e.html.startsWith('<p') ? e.html : '<p><br></p>'; }
    inner.contentEditable = 'true';
    inner.spellcheck = true;
    document.execCommand('defaultParagraphSeparator', false, 'p');
    inner.focus({ preventScroll: true });
    if (!keepCaret) {
      const sel = getSelection();
      let range = null;
      if (at && document.caretRangeFromPoint) range = document.caretRangeFromPoint(at.clientX, at.clientY);
      if (!range || !inner.contains(range.startContainer) || selectAll || (e.ph && !htmlToText(e.html || '').trim())) {
        range = document.createRange();
        range.selectNodeContents(inner);
        if (!selectAll && !(e.ph && !htmlToText(e.html || '').trim())) range.collapse(false);
      }
      sel.removeAllRanges(); sel.addRange(range);
    }
    inner.oninput = () => this.onTextInput(e, inner);
    inner.onkeydown = (k) => this.onTextKey(k, e, inner);
    inner.onpaste = (p) => {
      p.preventDefault();
      const t = (p.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n');
      document.execCommand('insertText', false, t);
    };
    inner.onblur = () => setTimeout(() => {
      if (this.editingId !== id) return;
      const a = document.activeElement;
      if (a && (a.closest('#edPanel') || a.closest('.popover') || a.closest('.modal'))) return;
      if (a === inner) return;
      this.endEdit();
    }, 120);
    this.renderOverlay();
    Panel.render();
  },
  onTextInput(e, inner) {
    e.html = cleanHtml(inner.innerHTML);
    if (e.type === 'text' && e.autoH) this.measure(e);
    this.renderOverlay();
    this.thumbSoon(this.cur);
    this.commitSoon();
  },
  onTextKey(k, e, inner) {
    const mod = k.metaKey || k.ctrlKey;
    if (k.key === 'Escape') { k.preventDefault(); this.endEdit(); return; }
    if (k.key === 'Tab') { k.preventDefault(); TextTools.indent(inner, k.shiftKey ? -1 : 1); this.onTextInput(e, inner); return; }
    if (mod && /^[biu]$/i.test(k.key)) {
      k.preventDefault();
      document.execCommand('styleWithCSS', false, false);
      document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[k.key.toLowerCase()]);
      this.onTextInput(e, inner);
      Panel.render();
      return;
    }
    if (mod && k.key.toLowerCase() === 'z') { k.preventDefault(); this.endEdit(); k.shiftKey ? this.redo() : this.undo(); return; }
    k.stopPropagation();
  },
  endEdit() {
    if (this.editCell) return this.endCellEdit();
    const id = this.editingId;
    if (!id) return;
    this.editingId = null;
    const e = this.get(id);
    const n = this.node(id);
    const inner = n?.querySelector('.tx-in');
    if (e && inner) {
      e.html = cleanHtml(inner.innerHTML);
      if (!htmlToText(e.html).trim() && e.type === 'text' && !e.ph) {
        // an empty text box made by the Text tool goes away
        this.slide().els = this.slide().els.filter((x) => x.id !== id);
        this.slide().anims = (this.slide().anims || []).filter((a) => a.el !== id);
        this.sel = this.sel.filter((x) => x !== id);
      }
      if (e.type === 'text' && e.autoH) this.measure(e);
    }
    getSelection()?.removeAllRanges();
    this.commit();
    this.renderStage();
    Panel.render();
  },
  /* height of a text box that grows with its words */
  measure(e) {
    const n = this.node(e.id);
    const inner = n?.querySelector('.tx-in');
    if (!inner) return;
    const pad = typeof e.pad === 'number' ? e.pad * 2 : 0;
    const h = Math.ceil(inner.offsetHeight + pad);
    if (h > 0 && Math.abs(h - e.h) > 1) {
      e.h = h;
      n.style.height = h + 'px';
    }
  },
  remeasureAll() {
    const s = this.slide();
    if (!s) return;
    let changed = false;
    for (const e of s.els) if (e.type === 'text' && e.autoH) { const h0 = e.h; this.measure(e); if (e.h !== h0) changed = true; }
    if (changed) { this.renderOverlay(); }
  },

  /* ---------- tables: editing a cell ---------- */
  editTableCell(id, r, c) {
    const e = this.get(id);
    if (!e) return;
    this.select([id], true);
    const td = this.node(id)?.querySelector(`td[data-r="${r}"][data-c="${c}"] .td-in`);
    if (!td) return;
    this.editCell = { id, r, c };
    td.contentEditable = 'true';
    td.focus();
    const range = document.createRange(); range.selectNodeContents(td); range.collapse(false);
    getSelection().removeAllRanges(); getSelection().addRange(range);
    const save = () => { const cell = e.cells[r]?.[c]; if (cell) cell.html = cleanHtml(td.innerHTML); this.thumbSoon(this.cur); this.commitSoon(); };
    td.oninput = save;
    td.onpaste = (p) => { p.preventDefault(); document.execCommand('insertText', false, p.clipboardData.getData('text/plain')); };
    td.onkeydown = (k) => {
      if (k.key === 'Tab') {
        k.preventDefault(); save();
        const cols = e.cells[0].length, rows = e.cells.length;
        let i = r * cols + c + (k.shiftKey ? -1 : 1);
        if (i >= rows * cols) { e.cells.push(e.cells[0].map(() => ({ html: '<p><br></p>' }))); this.endCellEdit(); this.renderEl(id); i = rows * cols; }
        else this.endCellEdit();
        i = clamp(i, 0, e.cells.length * cols - 1);
        this.editTableCell(id, Math.floor(i / cols), i % cols);
        return;
      }
      if (k.key === 'Escape') { k.preventDefault(); this.endCellEdit(); return; }
      k.stopPropagation();
    };
    td.onblur = () => setTimeout(() => { if (this.editCell && this.editCell.id === id && this.editCell.r === r && this.editCell.c === c && document.activeElement !== td && !document.activeElement?.closest('#edPanel')) this.endCellEdit(); }, 120);
    Panel.render();
  },
  endCellEdit() {
    const ec = this.editCell;
    if (!ec) return;
    this.editCell = null;
    const e = this.get(ec.id);
    const td = this.node(ec.id)?.querySelector(`td[data-r="${ec.r}"][data-c="${ec.c}"] .td-in`);
    if (e && td && e.cells[ec.r]?.[ec.c]) e.cells[ec.r][ec.c].html = cleanHtml(td.innerHTML);
    if (td) td.contentEditable = 'false';
    // the table grows to fit its rows
    const n = this.node(ec.id);
    const t = n?.querySelector('table');
    if (e && t && t.offsetHeight > e.h) e.h = t.offsetHeight;
    this.commit();
    this.renderEl(ec.id);
    this.renderOverlay();
  },

  /* ---------- pictures: moving and zooming inside the frame ---------- */
  startCrop(id) {
    const e = this.get(id);
    if (!e || e.type !== 'image' || !e.media) return;
    this.endEdit();
    this.cropId = id;
    this.select([id], true);
    this.renderOverlay();
    Panel.render();
    toast('Drag to move the picture inside its frame. Use Zoom in the panel. Press Enter when done.', 'info', 4200);
  },
  endCrop() {
    if (!this.cropId) return;
    this.cropId = null;
    this.renderOverlay();
    Panel.render();
  },
  renderCropOverlay(ov) {
    const e = this.get(this.cropId);
    const m = e && Media.get(e.media);
    if (!m) { this.cropId = null; return; }
    const z = this.zoom, L = imageLayout(e, m);
    const wrap = el('div', { class: 'crop-wrap' });
    Object.assign(wrap.style, { left: e.x * z + 'px', top: e.y * z + 'px', width: e.w * z + 'px', height: e.h * z + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
    const ghost = el('img', { class: 'crop-ghost', src: m.url, draggable: 'false' });
    Object.assign(ghost.style, { left: L.left * z + 'px', top: L.top * z + 'px', width: L.width * z + 'px', height: L.height * z + 'px' });
    const zone = el('div', { class: 'crop-zone' });
    Object.assign(zone.style, { left: L.left * z + 'px', top: L.top * z + 'px', width: L.width * z + 'px', height: L.height * z + 'px' });
    wrap.append(ghost, el('div', { class: 'crop-frame' }), zone);
    ov.append(wrap);
  },
  cropDrag(ev) {
    ev.preventDefault();
    const e = this.get(this.cropId);
    const m = Media.get(e.media);
    const L = imageLayout(e, m);
    const f0 = { ...(e.fit || { zoom: 1, cx: 0.5, cy: 0.5 }) };
    const sx = ev.clientX, sy = ev.clientY;
    const th = -(e.rot || 0) * DEG;
    const onMove = (mv) => {
      let dx = (mv.clientX - sx) / this.zoom, dy = (mv.clientY - sy) / this.zoom;
      const rx = dx * Math.cos(th) - dy * Math.sin(th), ry = dx * Math.sin(th) + dy * Math.cos(th);
      e.fit = { ...f0, cx: clamp(f0.cx - rx / L.width, 0, 1), cy: clamp(f0.cy - ry / L.height, 0, 1) };
      // keep the picture covering the frame
      const L2 = imageLayout(e, m);
      e.fit.cx = (e.w / 2 - L2.left) / L2.width; e.fit.cy = (e.h / 2 - L2.top) / L2.height;
      this.renderEl(e.id); this.renderOverlay();
    };
    this.dragLoop(onMove);
  },

  /* ---------- changes, undo, saving ---------- */
  commit() {
    if (!this.doc) return;
    this.commitSoon.cancel();
    if (this.hist.push(JSON.stringify(this.doc))) { this.dirty = true; this.updateSaveState(); if (this.autosave) this.scheduleSave(); }
    this.thumbSoon(this.cur);
    this.updateUndo();
  },
  restore(snap) {
    this.doc = normalizeDoc(JSON.parse(snap));
    this.cur = clamp(this.cur, 0, this.doc.slides.length - 1);
    this.sel = this.sel.filter((id) => this.get(id));
    this.editingId = null; this.cropId = null;
    this.renderAll();
    this.dirty = true; this.updateSaveState(); if (this.autosave) this.scheduleSave();
  },
  undo() { this.endEdit(); const s = this.hist.undo(); if (s) this.restore(s); this.updateUndo(); },
  redo() { this.endEdit(); const s = this.hist.redo(); if (s) this.restore(s); this.updateUndo(); },
  updateUndo() { const u = $('#undoBtn'), r = $('#redoBtn'); if (u) u.disabled = !this.hist.canUndo; if (r) r.disabled = !this.hist.canRedo; },
  updateSaveState(state) {
    const b = $('#saveState');
    if (!b || !this.doc) return;
    const n = this.doc.slides.length;
    const st = state || (this.saving ? 'saving' : this.dirty ? 'dirty' : 'saved');
    const where = this.entry?.cloud || /iCloud/.test(App.storageLabel || '') ? 'iCloud' : 'your computer';
    const word = st === 'saving' ? 'Saving…' : st === 'error' ? 'Not saved' : st === 'dirty' ? (this.autosave ? 'Edited' : `Not saved · ${MOD}S to save`) : 'Saved';
    const lost = !!this.entry?.linkLost && !this.entry?.template;
    const two = !!this.entry?.link && !lost && !this.entry?.template;
    const word2 = st === 'saved' && lost ? 'Saved in Oholio Slides · folder copy not found' : st === 'saved' && two ? 'Saved in 2 places' : word;
    b.innerHTML = `${icon(st === 'saved' ? 'cloudOk' : st === 'error' ? 'warn' : 'cloudUp', 13)}<span>${this.entry?.template ? 'Template · ' : ''}${word2} · ${n} slide${n === 1 ? '' : 's'}</span>`;
    b.title = st === 'saved' ? (two ? `Saved in ${this.entry.linkLabel} and in Oholio Slides (${where})` : `Saved to ${where}`) : st === 'error' ? 'Couldn’t save. Click to try again.' : this.autosave ? 'Saving automatically' : 'Click to save';
    b.dataset.state = st;
    b.classList.toggle('unsaved', (st === 'dirty' && !this.autosave) || (st === 'saved' && lost));
    if (st === 'saved' && lost) b.title = `The copy that was in ${this.entry.linkLabel} isn’t there anymore. Double-click it wherever it is now to connect it again, or use ☰ › Save to a different folder…`;
  },
  async save(manual) {
    if (!this.doc || !this.entry || !Native) return;
    if (this.saving) { this.savePending = true; return; }
    this.saving = true; this.savePending = false;
    this.updateSaveState();
    try {
      const json = JSON.stringify(this.doc);
      const media = Media.unsent(this.doc);
      const r = await Native.lib({ op: 'save', id: this.entry.id, json, media, name: $('#docName').value.trim() || 'Untitled presentation', prevName: this.entry.name });
      media.forEach((m) => Media.sent.add(m.id));
      this.entry = { ...this.entry, ...r };
      // renamed in Finder meanwhile: the window takes the new name
      if (r.name && $('#docName') && document.activeElement !== $('#docName') && $('#docName').value.trim() !== r.name) $('#docName').value = r.name;
      if (r.notice) toast(r.notice, r.linkLost ? 'error' : 'ok', 7000);
      if (!r.link) { delete this.entry.link; delete this.entry.linkLabel; delete this.entry.linkFolder; }
      if (!r.linkLost) delete this.entry.linkLost;
      // the copy in their own folder couldn't be written (a drive unplugged, say): say so once
      if (r.linkError && this._linkWarned !== this.entry.id) { this._linkWarned = this.entry.id; toast(r.linkError, 'error', 8000); }
      if (!r.linkError && this._linkWarned === this.entry.id) this._linkWarned = null;
      if (this.hist.stack[this.hist.i] === json) this.dirty = false;
      this.saving = false;
      this.updateSaveState();
      if (manual) toast('Saved.', 'ok', 1600);
    } catch (err) {
      this.saving = false;
      this.updateSaveState('error');
      toast('Couldn’t save: ' + (err.message || err), 'error', 6000);
    }
    if (this.autosave && (this.savePending || this.dirty)) this.scheduleSave();
  },
  async rename(name) {
    name = String(name || '').trim() || 'Untitled presentation';
    $('#docName').value = name;
    if (!this.entry) return;
    try { this.entry = { ...this.entry, ...(await Native.lib({ op: 'rename', id: this.entry.id, name })) }; } catch (_) { /* saved with the next change */ }
    this.sendIdle();
  },
  toggleNotes() {
    const p = $('#notesPanel');
    p.hidden = !p.hidden;
    store.set('notesOpen', !p.hidden);
    if (!p.hidden) setTimeout(() => $('#notesInput').focus(), 30);
    if (this.fit) requestAnimationFrame(() => this.zoomFit());
  },

  /* ---------- slides ---------- */
  addSlide(layout = 'content', at = this.cur + 1) {
    this.endEdit();
    // new slides keep the background of the slide they follow, with text colors that suit it
    const prev = this.slide();
    const t = prev ? themeForBg(prev.bg) : themeById(startTheme());
    const s = newSlide(this.doc, layout, t);
    if (prev) s.bg = deepClone(prev.bg);
    this.doc.slides.splice(at, 0, s);
    this.cur = at; this.sel = [];
    this.commit();
    this.renderSlideList(); this.renderStage(); Panel.render();
    requestAnimationFrame(() => this.remeasureAll());
  },
  duplicateSlide(i = this.cur) {
    const s = deepClone(this.doc.slides[i]);
    s.id = uid('s');
    const map = {};
    for (const e of s.els) { const n = uid('e'); map[e.id] = n; e.id = n; }
    s.anims = (s.anims || []).map((a) => ({ ...a, id: uid('a'), el: map[a.el] })).filter((a) => a.el);
    this.doc.slides.splice(i + 1, 0, s);
    this.cur = i + 1; this.sel = [];
    this.commit(); this.renderSlideList(); this.renderStage(); Panel.render();
  },
  deleteSlide(i = this.cur) {
    if (this.doc.slides.length <= 1) { toast('A presentation needs at least one slide.', 'info'); return; }
    this.endEdit();
    this.doc.slides.splice(i, 1);
    this.cur = clamp(this.cur >= i ? this.cur - 1 : this.cur, 0, this.doc.slides.length - 1);
    if (i === 0) this.cur = 0;
    this.sel = [];
    this.commit(); this.renderSlideList(); this.renderStage(); Panel.render();
  },
  toggleHidden(i = this.cur) {
    const s = this.doc.slides[i];
    s.hidden = !s.hidden;
    this.commit(); this.renderThumb(i);
    toast(s.hidden ? 'This slide is skipped in the show.' : 'This slide shows in the show again.', 'info', 2200);
  },
  moveSlide(from, to) {
    if (from === to) return;
    const [s] = this.doc.slides.splice(from, 1);
    this.doc.slides.splice(to, 0, s);
    this.cur = to;
    this.commit(); this.renderSlideList(); this.renderStage();
  },
  bindSlideList() {
    const list = $('#slideList');
    let dragFrom = -1;
    list.addEventListener('click', (ev) => { const it = ev.target.closest('.slide-item'); if (it) this.goSlide(+it.dataset.i); });
    list.addEventListener('contextmenu', (ev) => {
      const it = ev.target.closest('.slide-item');
      if (!it) return;
      ev.preventDefault();
      const i = +it.dataset.i;
      this.goSlide(i);
      const s = this.doc.slides[i];
      openMenu(null, [
        { label: 'New slide after this', icon: 'plus', onClick: () => this.addSlide('content', i + 1) },
        { label: 'Duplicate slide', icon: 'duplicate', onClick: () => this.duplicateSlide(i) },
        { label: s.hidden ? 'Show in the show' : 'Hide in the show', icon: s.hidden ? 'eye' : 'eyeOff', onClick: () => this.toggleHidden(i) },
        { label: 'Present from here', icon: 'play', onClick: () => Player.start(i) },
        '-',
        { label: 'Move up', icon: 'up', disabled: i === 0, onClick: () => this.moveSlide(i, i - 1) },
        { label: 'Move down', icon: 'down', disabled: i === this.doc.slides.length - 1, onClick: () => this.moveSlide(i, i + 1) },
        '-',
        { label: 'Delete slide', icon: 'trash', danger: true, onClick: () => this.deleteSlide(i) },
      ], { x: ev.clientX, y: ev.clientY });
    });
    list.addEventListener('dragstart', (ev) => {
      const it = ev.target.closest('.slide-item');
      if (!it) return;
      dragFrom = +it.dataset.i;
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/x-oholio-slide', String(dragFrom));
      it.classList.add('dragging');
    });
    list.addEventListener('dragend', () => { $$('.slide-item', list).forEach((n) => n.classList.remove('dragging', 'drop-before', 'drop-after')); dragFrom = -1; });
    list.addEventListener('dragover', (ev) => {
      if (dragFrom < 0) return;
      ev.preventDefault();
      const it = ev.target.closest('.slide-item');
      $$('.slide-item', list).forEach((n) => n.classList.remove('drop-before', 'drop-after'));
      if (!it) return;
      const r = it.getBoundingClientRect();
      it.classList.add(ev.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
    });
    list.addEventListener('drop', (ev) => {
      if (dragFrom < 0) return;
      ev.preventDefault();
      const it = ev.target.closest('.slide-item');
      if (!it) return;
      const r = it.getBoundingClientRect();
      let to = +it.dataset.i + (ev.clientY < r.top + r.height / 2 ? 0 : 1);
      if (to > dragFrom) to--;
      this.moveSlide(dragFrom, to);
    });
    list.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') { ev.preventDefault(); this.goSlide(this.cur + 1); }
      else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') { ev.preventDefault(); this.goSlide(this.cur - 1); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); this.deleteSlide(); }
      else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'd') { ev.preventDefault(); this.duplicateSlide(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); this.addSlide(); }
      ev.stopPropagation();
    });
  },
  slideSizeDialog() {
    const body = el('div', { class: 'size-dialog' });
    const grid = el('div', { class: 'size-grid' });
    let pick = SIZES.find((s) => s.w === this.doc.size.w && s.h === this.doc.size.h)?.id || 'custom';
    const wIn = el('input', { class: 'text-input', type: 'number', min: 200, max: 8000, value: this.doc.size.w });
    const hIn = el('input', { class: 'text-input', type: 'number', min: 200, max: 8000, value: this.doc.size.h });
    const draw = () => {
      grid.innerHTML = '';
      for (const s of SIZES) {
        const b = el('button', { class: 'size-opt' + (pick === s.id ? ' on' : '') }, el('b', {}, `${s.name} ${s.ratio}`), el('span', {}, `${s.w} × ${s.h}`));
        b.onclick = () => { pick = s.id; wIn.value = s.w; hIn.value = s.h; draw(); };
        grid.append(b);
      }
    };
    draw();
    const scaleIt = el('input', { type: 'checkbox', checked: true, id: 'scaleCk' });
    body.append(grid, el('div', { class: 'row' }, el('label', { class: 'mini-label' }, 'Width'), wIn, el('label', { class: 'mini-label' }, 'Height'), hIn),
      el('label', { class: 'check-row' }, scaleIt, el('span', {}, 'Scale everything to fit the new size')));
    openModal({
      title: 'Slide size', body, actions: [
        { label: 'Cancel' },
        { label: 'Change size', primary: true, onClick: () => this.resizeDeck(clamp(+wIn.value || 1920, 200, 8000), clamp(+hIn.value || 1080, 200, 8000), scaleIt.checked) },
      ],
    });
  },
  resizeDeck(w, h, scale) {
    const ow = this.doc.size.w, oh = this.doc.size.h;
    if (ow === w && oh === h) return;
    if (scale) {
      const s = Math.min(w / ow, h / oh), ox = (w - ow * s) / 2, oy = (h - oh * s) / 2;
      for (const sl of this.doc.slides) for (const e of sl.els) {
        if (e.type === 'line') { e.x1 = ox + e.x1 * s; e.x2 = ox + e.x2 * s; e.y1 = oy + e.y1 * s; e.y2 = oy + e.y2 * s; if (e.stroke) e.stroke.width *= s; continue; }
        e.x = Math.round(ox + e.x * s); e.y = Math.round(oy + e.y * s); e.w = Math.round(e.w * s); e.h = Math.round(e.h * s);
        if (e.style?.size) e.style.size = Math.round(e.style.size * s * 10) / 10;
        if (e.html) e.html = scaleInlineSizes(e.html, s);
      }
    }
    this.doc.size = { w, h };
    this.commit(); this.renderAll(); this.zoomFit();
  },

  /* ---------- element actions ---------- */
  addElement(e, { select = true, edit = false } = {}) {
    this.endEdit();
    this.slide().els.push(e);
    if (select) this.sel = [e.id];
    this.commit();
    this.renderStage();
    Panel.render();
    if (edit) requestAnimationFrame(() => this.startEdit(e.id, { selectAll: true }));
    return e;
  },
  deleteSel() {
    if (!this.sel.length) return;
    const s = this.slide();
    const del = new Set(this.selected().filter((e) => !e.locked).map((e) => e.id));
    if (!del.size) { toast('Unlock it first to delete it.', 'info'); return; }
    s.els = s.els.filter((e) => !del.has(e.id));
    s.anims = (s.anims || []).filter((a) => !del.has(a.el));
    this.sel = [];
    this.commit(); this.renderStage(); Panel.render();
  },
  copy() {
    const els = this.selected();
    if (!els.length) return;
    const s = this.slide();
    this.clipboard = { els: deepClone(els), anims: deepClone((s.anims || []).filter((a) => this.sel.includes(a.el))) };
    try { navigator.clipboard?.writeText(els.map((e) => htmlToText(e.html || '')).filter(Boolean).join('\n')).catch(() => {}); } catch (_) { /* no clipboard */ }
  },
  /* ⌘V: a picture on the clipboard (a screenshot, a picture copied from a website, a file copied in Finder)
     goes on the slide and into Uploads; otherwise things copied in Oholio Slides are pasted */
  async pasteAny() {
    let items = [];
    try { items = (await Native?.clipboardMedia?.()) || []; } catch (_) { items = []; }
    if (items.length) { Insert.files(items.map((m) => new File([m.data], m.name, { type: m.mime }))); return; }
    if (this.clipboard) this.paste();
  },
  paste(offset = 30) {
    if (!this.clipboard) return;
    const s = this.slide();
    const map = {};
    const els = deepClone(this.clipboard.els).map((e) => { const n = uid('e'); map[e.id] = n; e.id = n; moveEl(e, offset, offset); return e; });
    s.els.push(...els);
    s.anims = [...(s.anims || []), ...deepClone(this.clipboard.anims).map((a) => ({ ...a, id: uid('a'), el: map[a.el] })).filter((a) => a.el)];
    this.sel = els.map((e) => e.id);
    this.clipboard.els = deepClone(els); // the next paste steps again
    this.commit(); this.renderStage(); Panel.render();
  },
  duplicateSel() { const keep = this.clipboard; this.copy(); this.paste(30); this.clipboard = keep; },
  duplicateInPlace() {
    const s = this.slide();
    const copies = this.selected().map((e) => { const c = deepClone(e); c.id = uid('e'); return c; });
    // the originals stay where they were; the copies are what moves
    s.els.push(...copies);
    this.sel = copies.map((c) => c.id);
    this.renderStage();
  },
  arrange(how) {
    const s = this.slide();
    const ids = new Set(this.sel);
    const picked = s.els.filter((e) => ids.has(e.id)), rest = s.els.filter((e) => !ids.has(e.id));
    if (!picked.length) return;
    if (how === 'front') s.els = [...rest, ...picked];
    else if (how === 'back') s.els = [...picked, ...rest];
    else {
      const arr = [...s.els];
      const order = how === 'forward' ? [...arr.keys()].reverse() : [...arr.keys()];
      for (const i of order) {
        if (!ids.has(arr[i].id)) continue;
        const j = how === 'forward' ? i + 1 : i - 1;
        if (j < 0 || j >= arr.length || ids.has(arr[j].id)) continue;
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      s.els = arr;
    }
    this.commit(); this.renderStage(); Panel.render();
  },
  toggleLock() {
    const els = this.selected();
    const lock = !els.every((e) => e.locked);
    els.forEach((e) => { e.locked = lock; });
    this.commit(); this.renderOverlay(); Panel.render();
  },
  align(how, toSlide) {
    const els = this.selected().filter((e) => !e.locked);
    if (!els.length) return;
    const W = this.doc.size.w, H = this.doc.size.h;
    const ref = (els.length === 1 || toSlide) ? { x: 0, y: 0, w: W, h: H } : this.groupBox(els);
    if (how === 'distH' || how === 'distV') {
      if (els.length < 3) return;
      const k = how === 'distH' ? 'x' : 'y', d = how === 'distH' ? 'w' : 'h';
      const sorted = [...els].sort((a, b) => rotatedBounds(a)[k] - rotatedBounds(b)[k]);
      const bs = sorted.map(rotatedBounds);
      const total = bs.reduce((t, b) => t + b[d], 0);
      const span = bs[bs.length - 1][k] + bs[bs.length - 1][d] - bs[0][k];
      const gap = (span - total) / (sorted.length - 1);
      let pos = bs[0][k];
      sorted.forEach((e, i) => { const delta = pos - bs[i][k]; moveEl(e, k === 'x' ? delta : 0, k === 'y' ? delta : 0); pos += bs[i][d] + gap; });
    } else {
      for (const e of els) {
        const b = rotatedBounds(e);
        let dx = 0, dy = 0;
        if (how === 'left') dx = ref.x - b.x;
        if (how === 'centerH') dx = ref.x + ref.w / 2 - (b.x + b.w / 2);
        if (how === 'right') dx = ref.x + ref.w - (b.x + b.w);
        if (how === 'top') dy = ref.y - b.y;
        if (how === 'centerV') dy = ref.y + ref.h / 2 - (b.y + b.h / 2);
        if (how === 'bottom') dy = ref.y + ref.h - (b.y + b.h);
        moveEl(e, Math.round(dx), Math.round(dy));
      }
    }
    this.commit(); this.refresh(els.map((e) => e.id)); Panel.syncGeometry();
  },
  nudge(dx, dy) {
    const els = this.selected().filter((e) => !e.locked);
    if (!els.length) return;
    els.forEach((e) => moveEl(e, dx, dy));
    this.refresh(els.map((e) => e.id));
    this.commitSoon();
    Panel.syncGeometry();
  },

  /* ---------- keyboard ---------- */
  onKey(ev) {
    if (App.screen !== 'editor' || !this.doc) return false;
    const t = ev.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return false;
    const mod = ev.metaKey || ev.ctrlKey;
    const k = ev.key;
    if (this.cropId && (k === 'Enter' || k === 'Escape')) { ev.preventDefault(); this.endCrop(); return true; }
    if (k === 'Escape') { if (this.sel.length) { this.select([]); return true; } return false; }
    if ((k === 'Delete' || k === 'Backspace') && this.sel.length) { ev.preventDefault(); this.deleteSel(); return true; }
    if (k === 'Enter' && this.sel.length === 1) {
      const e = this.selected()[0];
      if (e.type === 'text' || e.type === 'shape') { ev.preventDefault(); this.startEdit(e.id, { selectAll: true }); return true; }
    }
    if (k.startsWith('Arrow')) {
      if (!this.sel.length) { if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown') this.goSlide(this.cur + 1); else this.goSlide(this.cur - 1); ev.preventDefault(); return true; }
      const step = ev.shiftKey ? 20 : 2;
      ev.preventDefault();
      this.nudge(k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0);
      return true;
    }
    if (k === 'PageDown') { this.goSlide(this.cur + 1); return true; }
    if (k === 'PageUp') { this.goSlide(this.cur - 1); return true; }
    if (mod) {
      const key = k.toLowerCase();
      if (key === 'z') { ev.preventDefault(); ev.shiftKey ? this.redo() : this.undo(); return true; }
      if (key === 'y') { ev.preventDefault(); this.redo(); return true; }
      if (key === 'c') { if (this.sel.length) { ev.preventDefault(); this.copy(); return true; } return false; }
      if (key === 'x') { if (this.sel.length) { ev.preventDefault(); this.copy(); this.deleteSel(); return true; } return false; }
      if (key === 'v') { ev.preventDefault(); this.pasteAny(); return true; }
      if (key === 'd') { ev.preventDefault(); if (this.sel.length) this.duplicateSel(); else this.duplicateSlide(); return true; }
      if (key === 'a') { ev.preventDefault(); this.select(this.slide().els.filter((x) => !x.locked).map((x) => x.id)); return true; }
      if (key === 's') { ev.preventDefault(); if (ev.shiftKey) this.saveAs(); else this.save(true); return true; }
      if (key === 'enter') { ev.preventDefault(); Player.start(ev.shiftKey ? 0 : this.cur); return true; }
      if (key === '=' || key === '+') { ev.preventDefault(); this.setZoom(this.zoom * 1.2); return true; }
      if (key === '-') { ev.preventDefault(); this.setZoom(this.zoom / 1.2); return true; }
      if (key === '0') { ev.preventDefault(); this.zoomFit(); return true; }
      if (key === ']') { ev.preventDefault(); this.arrange(ev.shiftKey ? 'front' : 'forward'); return true; }
      if (key === '[') { ev.preventDefault(); this.arrange(ev.shiftKey ? 'back' : 'backward'); return true; }
      if (key === 'l' && ev.shiftKey) { ev.preventDefault(); this.toggleLock(); return true; }
    }
    if (!mod && !ev.altKey && this.sel.length === 1 && k.length === 1 && /\S/.test(k)) {
      // typing on a selected text box starts editing it
      const e = this.selected()[0];
      if (e.type === 'text' || e.type === 'shape') { this.startEdit(e.id, { selectAll: true }); return false; }
    }
    if (!mod && (k === 't' || k === 'T') && !this.sel.length) { Insert.text(); ev.preventDefault(); return true; }
    return false;
  },
};
Editor.scheduleSave = debounce(() => Editor.save(), 1200);
Editor.commitSoon = debounce(() => Editor.commit(), 500);

/* ---------- geometry helpers ---------- */
function renderTransform(e) {
  const tf = [];
  if (e.rot) tf.push(`rotate(${e.rot}deg)`);
  if (e.flipH) tf.push('scaleX(-1)');
  if (e.flipV) tf.push('scaleY(-1)');
  return tf.join(' ');
}
function rotatedBounds(e) {
  const b = elBox(e);
  if (!e.rot || e.type === 'line') return b;
  const th = e.rot * DEG, c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
  const w = b.w * c + b.h * s, h = b.w * s + b.h * c;
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
}
const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
function snapBox(b, others, W, H, tol) {
  const xs = [{ p: 0 }, { p: W / 2 }, { p: W }], ys = [{ p: 0 }, { p: H / 2 }, { p: H }];
  for (const o of others) {
    const r = rotatedBounds(o);
    xs.push({ p: r.x, r }, { p: r.x + r.w / 2, r }, { p: r.x + r.w, r });
    ys.push({ p: r.y, r }, { p: r.y + r.h / 2, r }, { p: r.y + r.h, r });
  }
  const mine = { x: [b.x, b.x + b.w / 2, b.x + b.w], y: [b.y, b.y + b.h / 2, b.y + b.h] };
  let best = { dx: 0, dy: 0, bx: null, by: null };
  let bdx = tol + 1, bdy = tol + 1;
  for (const t of xs) for (const m of mine.x) { const d = t.p - m; if (Math.abs(d) < Math.abs(bdx) && Math.abs(d) <= tol) { bdx = d; best.bx = t; } }
  for (const t of ys) for (const m of mine.y) { const d = t.p - m; if (Math.abs(d) < Math.abs(bdy) && Math.abs(d) <= tol) { bdy = d; best.by = t; } }
  const lines = [];
  const dx = best.bx ? bdx : 0, dy = best.by ? bdy : 0;
  if (best.bx) { const r = best.bx.r; lines.push({ v: true, p: best.bx.p, a: Math.min(r ? r.y : 0, b.y + dy), b: Math.max(r ? r.y + r.h : H, b.y + dy + b.h) }); }
  if (best.by) { const r = best.by.r; lines.push({ v: false, p: best.by.p, a: Math.min(r ? r.x : 0, b.x + dx), b: Math.max(r ? r.x + r.w : W, b.x + dx + b.w) }); }
  return { dx, dy, lines };
}
function scaleElFrom(e, o, ax, ay, s) {
  if (e.type === 'line') {
    e.x1 = ax + (o.x1 - ax) * s; e.x2 = ax + (o.x2 - ax) * s; e.y1 = ay + (o.y1 - ay) * s; e.y2 = ay + (o.y2 - ay) * s;
    return;
  }
  e.x = Math.round(ax + (o.x - ax) * s); e.y = Math.round(ay + (o.y - ay) * s);
  e.w = Math.round(o.w * s); e.h = Math.round(o.h * s);
  if (o.style?.size) e.style.size = Math.max(4, Math.round(o.style.size * s * 10) / 10);
  if (o.html && e.type === 'text') e.html = scaleInlineSizes(o.html, s);
}

/* ---------- text html: kept tidy (paragraphs, simple inline styles) ---------- */
const INLINE_OK = new Set(['SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'BR', 'A', 'SUB', 'SUP']);
function cleanHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  // font tags from the editor become spans
  for (const f of $$('font', d)) {
    const s = document.createElement('span');
    if (f.color) s.style.color = f.color;
    if (f.face) s.style.fontFamily = f.face;
    s.setAttribute('style', (s.getAttribute('style') || '') + (f.getAttribute('style') || ''));
    while (f.firstChild) s.append(f.firstChild);
    f.replaceWith(s);
  }
  for (const n of $$('*', d)) {
    if (/^(SCRIPT|STYLE|IMG|IFRAME|OBJECT|VIDEO|AUDIO|META|LINK)$/.test(n.tagName)) { n.remove(); continue; }
    for (const a of [...n.attributes]) if (!['style', 'data-b', 'data-l', 'href'].includes(a.name)) n.removeAttribute(a.name);
    if (n.getAttribute('style') === '') n.removeAttribute('style');
  }
  // every top-level piece is a paragraph
  const out = document.createElement('div');
  let cur = null;
  const flush = () => { if (cur) { out.append(cur); cur = null; } };
  for (const n of [...d.childNodes]) {
    if (n.nodeType === 1 && (n.tagName === 'P' || n.tagName === 'DIV' || /^H[1-6]$/.test(n.tagName) || n.tagName === 'LI')) {
      flush();
      const p = document.createElement('p');
      for (const a of ['style', 'data-b', 'data-l']) if (n.getAttribute(a)) p.setAttribute(a, n.getAttribute(a));
      // nested blocks (a div inside a div) are flattened into their own paragraphs
      if ($$('p,div', n).length) {
        for (const c of [...n.childNodes]) {
          if (c.nodeType === 1 && (c.tagName === 'P' || c.tagName === 'DIV')) { if (p.childNodes.length) { out.append(p.cloneNode(true)); p.innerHTML = ''; } const q = p.cloneNode(false); while (c.firstChild) q.append(c.firstChild); out.append(q); }
          else p.append(c);
        }
        if (p.childNodes.length) out.append(p);
      } else { while (n.firstChild) p.append(n.firstChild); out.append(p); }
    } else if (n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')) {
      flush();
      for (const li of $$('li', n)) { const p = document.createElement('p'); p.dataset.b = n.tagName === 'OL' ? 'number' : 'bullet'; while (li.firstChild) p.append(li.firstChild); out.append(p); }
    } else if (n.nodeType === 3 || (n.nodeType === 1 && INLINE_OK.has(n.tagName))) {
      if (n.nodeType === 1 && n.tagName === 'BR' && !cur) { out.append(document.createElement('p')); continue; }
      if (!cur) cur = document.createElement('p');
      cur.append(n);
    }
  }
  flush();
  for (const p of $$(':scope > p', out)) {
    if (!p.textContent && !p.querySelector('br')) p.innerHTML = '<br>';
    // a lone trailing <br> after text is the editor's placeholder
    const last = p.lastChild;
    if (last && last.nodeName === 'BR' && p.textContent && p.childNodes.length > 1) last.remove();
  }
  return out.innerHTML || '<p><br></p>';
}
function scaleInlineSizes(html, s) {
  if (!html || !/font-size/.test(html)) return html;
  return html.replace(/font-size:\s*([\d.]+)px/g, (m, v) => `font-size: ${Math.round(parseFloat(v) * s * 10) / 10}px`);
}
function stripInline(html, cssProp) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  for (const n of $$('[style]', d)) { n.style.removeProperty(cssProp); if (!n.getAttribute('style')) n.removeAttribute('style'); }
  if (cssProp === 'font-weight') for (const n of $$('b,strong', d)) { const sp = document.createElement('span'); while (n.firstChild) sp.append(n.firstChild); n.replaceWith(sp); }
  if (cssProp === 'font-style') for (const n of $$('i,em', d)) { const sp = document.createElement('span'); while (n.firstChild) sp.append(n.firstChild); n.replaceWith(sp); }
  if (cssProp === 'text-decoration') for (const n of $$('u,s,strike', d)) { const sp = document.createElement('span'); while (n.firstChild) sp.append(n.firstChild); n.replaceWith(sp); }
  // unwrap spans with nothing left on them
  for (const n of $$('span:not([style])', d)) { while (n.firstChild) n.before(n.firstChild); n.remove(); }
  return d.innerHTML;
}

/* ---------- styling the selected words while editing ---------- */
const TextTools = {
  host() { const id = Editor.editingId || null; const n = id && Editor.node(id); return n?.querySelector('.tx-in') || (Editor.editCell && Editor.node(Editor.editCell.id)?.querySelector(`td[data-r="${Editor.editCell.r}"][data-c="${Editor.editCell.c}"] .td-in`)) || null; },
  hasRange() {
    const h = this.host(); const s = getSelection();
    return !!(h && s && s.rangeCount && !s.isCollapsed && h.contains(s.getRangeAt(0).commonAncestorContainer));
  },
  /* set one CSS property on the selected words (works across paragraphs) */
  apply(cssProp, value) {
    const h = this.host();
    if (!h || !this.hasRange()) return false;
    h.focus({ preventScroll: true });
    const MARK = '__ohmark__';
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('fontName', false, MARK);
    const marked = $$('*', h).filter((n) => (n.style && n.style.fontFamily && n.style.fontFamily.includes(MARK)) || (n.tagName === 'FONT' && (n.getAttribute('face') || '').includes(MARK)));
    for (let n of marked) {
      if (n.tagName === 'FONT') { const s = document.createElement('span'); while (n.firstChild) s.append(n.firstChild); n.replaceWith(s); n = s; }
      n.style.fontFamily = '';
      for (const c of $$('[style]', n)) c.style.removeProperty(cssProp);
      if (value != null && value !== '') n.style.setProperty(cssProp, value);
      if (!n.getAttribute('style')) n.removeAttribute('style');
    }
    return true;
  },
  command(cmd, val) {
    const h = this.host();
    if (!h) return false;
    h.focus({ preventScroll: true });
    document.execCommand('styleWithCSS', false, cmd === 'foreColor');
    document.execCommand(cmd, false, val);
    return true;
  },
  /* the paragraphs touched by the caret or selection */
  paras(h) {
    const s = getSelection();
    if (!s.rangeCount) return [];
    const r = s.getRangeAt(0);
    const ps = $$(':scope > p', h);
    return ps.filter((p) => r.intersectsNode(p));
  },
  indent(h, dir) {
    const ps = this.paras(h);
    for (const p of ps) {
      const l = clamp((+p.dataset.l || 0) + dir, 0, 4);
      if (l) p.dataset.l = l; else delete p.dataset.l;
      if (dir > 0 && !p.dataset.b) p.dataset.b = 'bullet';
    }
  },
  setList(h, kind) {
    const ps = this.paras(h).length ? this.paras(h) : $$(':scope > p', h);
    const all = ps.every((p) => p.dataset.b === kind);
    for (const p of ps) { if (all) { delete p.dataset.b; delete p.dataset.l; } else p.dataset.b = kind; }
  },
};
