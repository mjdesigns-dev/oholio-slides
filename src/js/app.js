/* Oholio Slides — starting up, moving between the dashboard and the editor, menus, updates */
'use strict';

const App = {
  screen: 'home', storageLabel: '', presenterOpen: false,
  show(name) {
    this.screen = name;
    $('#home').hidden = name !== 'home';
    $('#editor').hidden = name !== 'editor';
    document.body.dataset.screen = name;
  },
  /* leaving the open presentation: asks first when auto-save is off and there are changes */
  async leaveEditor() {
    if (this.screen !== 'editor') return true;
    if (!(await Editor.confirmLeave())) return false;
    await Editor.close();
    return true;
  },
  async goHome(view) {
    // leaving a template goes back to Templates
    if (!view && this.screen === 'editor' && Editor.entry?.template) view = 'templates';
    if (!(await this.leaveEditor())) return;
    this.show('home');
    if (view) Home.view = view;
    else if (Home.view === 'templates') Home.view = 'dashboard';
    await Home.refresh();
  },
  /* every new presentation is saved to a folder the person picks, and also kept in Oholio Slides */
  async chooseSave(name, title) {
    const r = await Native.chooseSavePath({ name, title }).catch((err) => { toast(err.message || String(err), 'error'); return null; });
    return r;
  },
  linkSaved(entry) {
    if (entry?.linkError) toast(entry.linkError, 'error', 7000);
    else if (entry?.linkLabel) toast(`Saved in ${entry.linkLabel}, and in Oholio Slides.`, 'ok', 3500);
  },
  async newDeck(size = {}) {
    if (!Native) return toast('Oholio Slides needs to run as the desktop app.', 'error');
    const doc = newDoc({ w: size.w || 1920, h: size.h || 1080 });
    try {
      if (!(await this.leaveEditor())) return;
      const where = await this.chooseSave('Untitled presentation');
      if (!where) return;
      Media.clear();
      const entry = await Native.lib({ op: 'create', name: where.name, link: where.path, json: JSON.stringify(doc), media: [] });
      await this.openDeck(entry, { fresh: true });
      this.linkSaved(entry);
    } catch (err) { toast('Couldn’t start a presentation: ' + (err.message || err), 'error', 6000); }
  },
  customSize() {
    const w = el('input', { class: 'text-input', type: 'number', value: 1920, min: 200, max: 8000 });
    const h = el('input', { class: 'text-input', type: 'number', value: 1080, min: 200, max: 8000 });
    openModal({
      title: 'Custom size', body: el('div', { class: 'row' }, el('label', { class: 'mini-label' }, 'Width'), w, el('label', { class: 'mini-label' }, 'Height'), h, el('span', { class: 'help' }, 'pixels')),
      actions: [{ label: 'Cancel' }, { label: 'Create', primary: true, onClick: () => this.newDeck({ w: clamp(+w.value || 1920, 200, 8000), h: clamp(+h.value || 1080, 200, 8000) }) }],
    });
  },
  async openDeck(entry, { fresh } = {}) {
    if (!entry) return false;
    Home.sel.clear(); $('#selBar')?.remove();
    if (entry.missing) { toast('That file can’t be found. It may have been moved or deleted.', 'error', 5000); return false; }
    if (this.screen === 'editor' && Editor.entry?.id === entry.id) return true;
    if (!(await this.leaveEditor())) return false;
    busy(true, entry.cloud ? 'Downloading from iCloud…' : 'Opening…');
    try {
      const r = await Native.lib({ op: 'open', id: entry.id });
      await Editor.open(r.entry, r.deck);
      busy(false);
      if (fresh) setTimeout(() => { const t = Editor.slide()?.els.find((e) => e.role === 'title'); if (t) { Editor.select([t.id]); } }, 100);
      return true;
    } catch (err) {
      busy(false);
      toast(err.message || String(err), 'error', 6000);
      if (this.screen !== 'home') this.goHome();
      return false;
    }
  },
  /* a template's Use button: a new presentation made from it (the template itself stays as it is) */
  async useTemplate(t) {
    if (!t || !Native) return;
    if (t.missing) { toast('That template’s file can’t be found. It may have been moved or deleted.', 'error', 5000); return; }
    try {
      if (Editor.entry?.id === t.id) await Editor.flush();
      if (!(await this.leaveEditor())) return;
      const where = await this.chooseSave(t.name, 'Save your new presentation');
      if (!where) return;
      let d = await Native.lib({ op: 'duplicate', id: t.id, template: false, name: where.name });
      d = await Native.lib({ op: 'setLink', id: d.id, link: where.path }).catch((err) => { toast(err.message || String(err), 'error', 7000); return d; });
      await this.openDeck(d);
      this.linkSaved(d);
    } catch (err) { toast('Couldn’t use that template: ' + (err.message || err), 'error', 6000); }
  },
  async duplicateDeck(entry) {
    if (!entry) return;
    if (Editor.entry?.id === entry.id) await Editor.flush();
    const d = await Native.lib({ op: 'duplicate', id: entry.id });
    toast(`Made “${d.name}”.`, 'ok');
    if (this.screen === 'home') Home.refresh(); else this.openDeck(d);
  },
  async openFile() {
    if (!Native) return;
    const f = await Native.openFile({ filters: [{ name: 'Presentations', extensions: ['os', 'oslides', 'pptx'] }, { name: 'PowerPoint', extensions: ['pptx'] }, { name: 'Oholio Slides', extensions: ['os', 'oslides'] }] });
    if (f) this.openPath(f);
  },
  async openPath(f) {
    if (/\.pptx$/i.test(f.name)) {
      if (!(await this.leaveEditor())) return;
      return PptxImport.importNew(f.data, f.name);
    }
    if (/\.(os|oslides)$/i.test(f.name)) {
      const entry = await Native.lib({ op: 'register', path: f.path });
      return this.openDeck(entry);
    }
    if (/\.ppt$/i.test(f.name)) return toast('Old .ppt files can’t be opened. Save it as .pptx in PowerPoint first.', 'error', 6000);
  },
  menu(cmd) {
    const ed = this.screen === 'editor' && Editor.doc;
    const run = {
      new: () => this.newDeck(), open: () => this.openFile(), home: () => this.goHome(), settings: () => this.goHome('settings'),
      checkUpdates: () => Updates.check(true), theme: () => Theme.toggle(), remote: () => Remote.dialog(),
      flushAndClose: async () => {
        if (ed && !Editor.autosave && Editor.dirty) {
          Native.closeHold();
          Editor.endEdit();
          if (await Editor.confirmLeave()) Native.closeOk(); else Native.closeCancel();
          return;
        }
        try { if (ed) { Editor.endEdit(); await Editor.flush(); } } finally { Native.closeOk(); }
      },
    }[cmd];
    if (run) return run();
    if (!ed) return;
    const edCmds = {
      save: () => Editor.save(true), saveAs: () => Editor.saveAs(), duplicateDeck: () => this.duplicateDeck(Editor.entry), export: () => Exporter.dialog(),
      exportPptx: () => { Exporter.last.fmt = 'pptx'; Exporter.dialog(); }, exportPdf: () => { Exporter.last.fmt = 'pdf'; Exporter.dialog(); },
      slideSize: () => Editor.slideSizeDialog(), reveal: () => Native.lib({ op: 'reveal', id: Editor.entry.id }),
      undo: () => Editor.undo(), redo: () => Editor.redo(), selectAll: () => Editor.select(Editor.slide().els.filter((x) => !x.locked).map((x) => x.id)),
      duplicate: () => (Editor.sel.length ? Editor.duplicateSel() : Editor.duplicateSlide()), delete: () => Editor.deleteSel(),
      newSlide: () => Editor.addSlide(), duplicateSlide: () => Editor.duplicateSlide(), deleteSlide: () => Editor.deleteSlide(), hideSlide: () => Editor.toggleHidden(),
      presentStart: () => Player.start(0), presentHere: () => Player.start(Editor.cur),
      front: () => Editor.arrange('front'), forward: () => Editor.arrange('forward'), backward: () => Editor.arrange('backward'), back: () => Editor.arrange('back'),
      zoomIn: () => Editor.setZoom(Editor.zoom * 1.2), zoomOut: () => Editor.setZoom(Editor.zoom / 1.2), fit: () => Editor.zoomFit(),
    };
    // undo while typing in a text box belongs to the text box
    if ((cmd === 'undo' || cmd === 'redo' || cmd === 'selectAll') && (document.activeElement?.isContentEditable || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName))) {
      document.execCommand(cmd === 'selectAll' ? 'selectAll' : cmd);
      return;
    }
    edCmds[cmd]?.();
  },
  async boot() {
    Theme.apply();
    if (MODE === 'render') { RenderHost.init(); window.__renderReady = document.fonts.ready.then(() => true); return; }
    if (MODE === 'pdf') { RenderHost.initPdf(); window.__renderReady = document.fonts.ready.then(() => true); return; }
    if (MODE === 'present') { initBrandFont(); return Audience.boot(); }
    document.body.classList.add('mode-app');
    if (Native) document.documentElement.classList.add(Native.platform === 'darwin' ? 'mac-native' : 'win-native');
    initBrandFont();
    loadLocalFonts();   // the desktop app may read installed fonts without asking
    this.show('home');
    await Home.load();
    Home.render();
    if (Native) {
      Native.onMenu((cmd) => this.menu(cmd));
      Native.onOpenPath((f) => this.openPath(f));
      Native.onThumb(({ id, url }) => Home.setThumb(id, url));
      // a presentation's file was renamed or moved in Finder
      Native.onLibChanged((e) => { Editor.renamedOutside(e); if (this.screen === 'home') Home.refresh(); else { const d = Home.decks.find((x) => x.id === e.id); if (d) Object.assign(d, e); } });
      Native.onPresentEvent((ev) => Player.onEvent(ev));
      Native.onPresentState((st) => Player.onState(st));
      Native.onPresentCmd((cmd) => Player.rehearse?.command(cmd));
      Native.onRemoteGoto((i) => { if (this.screen === 'editor') Editor.goSlide(+i || 0); });
      Native.onFullscreen((on) => document.documentElement.classList.toggle('is-fullscreen', !!on));
      Updates.init();
      Native.ready();
    }
    document.addEventListener('keydown', (e) => {
      if (this.presenterOpen) { if ($('#modalBack') && e.key === 'Escape') closeModal(); return; }
      // presenting without the presenter view: if the keyboard ends up here, the keys still run the show
      if (Player.presenting && !$('#modalBack')) {
        const k = e.key;
        const cmd = ['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(k) ? { a: 'next' } : ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k) ? { a: 'prev' }
          : (k === 'b' || k === 'B' || k === '.') ? { a: 'black' } : (k === 'w' || k === 'W' || k === ',') ? { a: 'white' } : k === 'Escape' ? { a: 'end' } : null;
        if (cmd) { e.preventDefault(); e.stopPropagation(); Native.presentCmd(cmd); return; }
      }
      if ($('#modalBack')) { if (e.key === 'Escape') closeModal(); return; }
      if (e.key === 'Escape' && closePopover()) return;
      if (this.screen === 'editor' && Editor.onKey(e)) e.stopPropagation();
      else if (this.screen === 'home' && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#homeSearch')?.focus(); }
      else if (this.screen === 'home' && e.key === 'Escape' && Home.sel.size) Home.clearSel();
      else if (this.screen === 'home' && Home.sel.size && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); for (const id of Home.visibleIds()) Home.sel.add(id); Home.syncSel(); }
    });
    // dropping files on the dashboard opens or adds them
    document.addEventListener('dragover', (e) => { if (this.screen === 'home' && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    document.addEventListener('drop', async (e) => {
      if (this.screen !== 'home') return;
      const f = [...(e.dataTransfer.files || [])][0];
      if (!f) return;
      e.preventDefault();
      if (/\.pptx$/i.test(f.name)) PptxImport.importNew(await fileToBytes(f), f.name);
      else toast('Drop a PowerPoint (.pptx) file here to open it.', 'info');
    });
    document.addEventListener('themechange', () => { if (this.screen === 'home') Home.render(); });
  },
};

/* ---------- updates: the notice at the bottom right (same as Oholio Design's) ---------- */
const Updates = {
  info: null, found: null, checking: false, hidden: null, installing: false,
  native: () => !!Native?.update,
  async init() {
    if (!this.native()) return;
    try { this.info = await Native.update({ op: 'info' }); } catch (_) { this.info = null; }
    Native.onUpdateProgress((m) => this.progress(m));
    setTimeout(() => this.check(false), 3500);
    setInterval(() => this.check(false), 6 * 3600e3);
  },
  version() { return this.info?.version || ''; },
  async check(manual) {
    if (!this.native()) return null;
    if (this.checking) return null;
    this.checking = true;
    if (manual) toast('Checking for updates…', 'info', 2000);
    let r;
    try { r = await Native.update({ op: 'check' }); } catch (err) { r = { state: 'error', error: String(err.message || err) }; }
    this.checking = false;
    if (r.state === 'available') {
      this.found = r;
      if (App.screen === 'home') Home.render();
      if (manual || this.hidden !== r.version) this.showCard();
    } else if (manual) {
      if (r.state === 'error') toast(r.error, 'error', 6000);
      else if (r.dev) toast(`This copy runs from the code (version ${r.version}), so it doesn’t update itself. The installed app does.`, 'info', 5600);
      else toast(`You’re up to date. Oholio Slides ${r.version} is the newest version.`, 'ok', 4200);
    }
    return r;
  },
  why(r) {
    return {
      'not-installed': 'Oholio Slides is running from the disk image or Downloads. Drag it into your Applications folder, open it from there, and updates install in one click.',
      permission: 'macOS won’t let Oholio Slides replace itself in this folder, so download the new version and drag it into Applications.',
      dev: 'This copy runs from the code, so it doesn’t replace itself. Download the new version instead.',
      'no-zip': 'This release doesn’t have a one-click update file, so download it instead.',
    }[r?.why] || '';
  },
  notesList(text, max = 4) {
    return String(text || '').split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+\.)\s+/, '').replace(/\*\*|__|`/g, '').trim()).filter((l) => l && !/^#+\s/.test(l) && !/^download/i.test(l)).slice(0, max);
  },
  showCard() {
    const r = this.found;
    if (!r) return;
    $('#updateCard')?.remove();
    const notes = this.notesList(r.notes);
    const card = el('div', { class: 'update-card', id: 'updateCard', role: 'dialog', 'aria-label': 'Update available' });
    const close = el('button', { class: 'icon-btn update-x', title: 'Later', 'aria-label': 'Close', html: icon('close', 16), onclick: () => this.later() });
    card.append(el('div', { class: 'update-head' }, el('span', { class: 'update-mark', html: logoImg('update-logo') }),
      el('div', { class: 'update-titles' }, el('b', {}, 'Update available'), el('span', {}, `Oholio Slides ${r.version} · you have ${r.current || this.version()}`)), close));
    if (notes.length) card.append(el('ul', { class: 'update-notes' }, ...notes.map((n) => el('li', {}, n))));
    const why = r.canInstall ? '' : this.why(r);
    if (why) card.append(el('p', { class: 'update-why' }, why));
    card.append(el('div', { class: 'update-foot' },
      el('button', { class: 'btn btn-small', onclick: () => this.later() }, 'Later'),
      r.canInstall ? el('button', { class: 'btn btn-small btn-primary', onclick: () => this.install() }, 'Update now')
        : el('button', { class: 'btn btn-small btn-primary', onclick: () => { Native.update({ op: 'page' }); this.later(); } }, 'Download')));
    document.body.append(card);
    requestAnimationFrame(() => card.classList.add('in'));
  },
  later() {
    this.hidden = this.found?.version || null;
    const c = $('#updateCard');
    if (c) { c.classList.remove('in'); setTimeout(() => c.remove(), 250); }
  },
  async install() {
    if (this.installing) return;
    if (Editor.doc) { Editor.endEdit(); if (!(await Editor.confirmLeave())) return; await Editor.flush(); }
    this.installing = true;
    const card = $('#updateCard') || (this.showCard(), $('#updateCard'));
    card.querySelector('.update-foot')?.remove();
    card.querySelector('.update-x')?.remove();
    card.querySelector('.update-notes')?.remove();
    const bar = el('div', { class: 'update-bar' }, el('i'));
    const label = el('p', { class: 'update-status' }, 'Starting the download…');
    card.append(bar, label);
    this.ui = { bar, label };
    const r = await Native.update({ op: 'install' });
    if (!r.ok) {
      this.installing = false; this.ui = null; card.remove();
      if (r.why) { this.found.canInstall = false; this.found.why = r.why; this.showCard(); return; }
      toast(r.error || 'The update didn’t install.', 'error', 7000);
      this.showCard();
    }
  },
  progress(m) {
    const u = this.ui; if (!u) return;
    if (m.phase === 'download') {
      const pct = m.total ? Math.min(100, Math.round((m.got / m.total) * 100)) : 0;
      u.bar.firstChild.style.width = pct + '%';
      u.label.textContent = m.total ? `Downloading… ${pct}% (${mb(m.got)} of ${mb(m.total)})` : `Downloading… ${mb(m.got)}`;
    } else if (m.phase === 'install') { u.bar.firstChild.style.width = '100%'; u.bar.classList.add('busy'); u.label.textContent = 'Checking and installing…'; }
    else if (m.phase === 'restart') u.label.textContent = 'Done. Oholio Slides is reopening on the new version…';
  },
  section(host) {
    host.innerHTML = '';
    const v = this.version();
    host.append(el('div', { class: 'set-row' }, el('div', {}, el('b', {}, `Oholio Slides ${v || ''}`), el('small', {}, this.found ? `Version ${this.found.version} is ready to install.` : 'Checks for a new version every time it opens.')),
      el('div', { class: 'row' },
        this.found ? el('button', { class: 'btn btn-small btn-primary', onclick: () => this.showCard() }, 'Update to ' + this.found.version) : el('button', { class: 'btn btn-small', onclick: () => this.check(true) }, 'Check for updates'),
        el('button', { class: 'btn btn-small btn-ghost', onclick: () => Native?.update({ op: 'page' }) }, 'Download page'))));
  },
};

window.addEventListener('DOMContentLoaded', () => App.boot().catch((err) => { console.error(err); toast('Something went wrong starting up: ' + (err.message || err), 'error', 8000); }));
