/* Oholio Slides — presenting: the show, the presenter view, and the phone remote */
'use strict';

/* The show engine: which slide, which animation step, moving forward and back. Used by the full-screen
   window (and by the presenter view when rehearsing on one screen). */
class Show {
  constructor(doc, host, { onState, interactive = true, controls = false } = {}) {
    this.doc = doc; this.host = host; this.onState = onState;
    this.order = doc.slides.map((s, i) => i).filter((i) => !doc.slides[i].hidden);
    if (!this.order.length) this.order = [0];
    this.pos = 0; this.step = 0; this.groups = []; this.node = null; this.running = null; this.trans = null;
    this.black = null; this.ended = false; this.advanceTimer = 0; this.started = Date.now();
    this.stage = el('div', { class: 'show-stage' });
    this.host.append(this.stage);
    this.cover = el('div', { class: 'show-cover' });
    this.host.append(this.cover);
    this.endCard = el('div', { class: 'show-end', hidden: true }, el('span', {}, 'End of slide show. Click to exit.'));
    this.host.append(this.endCard);
    if (controls) this.addControls();
    this.fit();
    window.addEventListener('resize', () => this.fit());
    if (interactive) this.bind();
  }
  fit() {
    const W = this.doc.size.w, H = this.doc.size.h;
    const r = this.host.getBoundingClientRect();
    const s = Math.min(r.width / W, r.height / H) || 1;
    this.scale = s;
    Object.assign(this.stage.style, { width: W + 'px', height: H + 'px', transform: `translate(${(r.width - W * s) / 2}px, ${(r.height - H * s) / 2}px) scale(${s})` });
  }
  get slideIndex() { return this.order[this.pos]; }
  get slide() { return this.doc.slides[this.slideIndex]; }
  mount(pos, { step = 0, transition = false, reverse = false, final = false } = {}) {
    this.finishRunning();
    clearTimeout(this.advanceTimer);
    this.ended = false; this.endCard.hidden = true;
    const prevNode = this.node;
    this.pos = clamp(pos, 0, this.order.length - 1);
    const s = this.slide;
    this.groups = buildSteps(s);
    const node = renderSlide(s, this.doc, { present: true });
    node.classList.add('show-slide');
    this.stage.append(node);
    this.node = node;
    this.step = final ? this.groups.length : step;
    applyVisibility(node, visibilityAfter(s, this.groups, this.step));
    this.wireSlide(node, s);
    const done = () => {
      for (const n of [...this.stage.children]) if (n !== node) n.remove();
      this.playVideos(node, s);
      // animations that start by themselves
      if (!final && this.step === 0 && this.groups[0]?.auto) this.playStep();
      else this.armAdvance();
    };
    if (transition && prevNode && s.transition?.type && s.transition.type !== 'none') {
      this.trans = runTransition(prevNode, node, s.transition, reverse);
      this.trans.done.then(() => { this.trans = null; done(); });
    } else done();
    this.emit();
  }
  wireSlide(node, s) {
    for (const n of $$('.slide-els > .el', node)) {
      const e = s.els.find((x) => x.id === n.dataset.id);
      if (!e) continue;
      if (e.link) n.addEventListener('click', (ev) => { ev.stopPropagation(); this.follow(e.link); });
      if (e.type === 'video') n.addEventListener('click', (ev) => { ev.stopPropagation(); const v = n.querySelector('video'); if (v) { if (v.paused) v.play().catch(() => {}); else v.pause(); } });
    }
  }
  follow(link) {
    if (link.startsWith('slide:')) {
      const i = this.doc.slides.findIndex((s) => s.id === link.slice(6));
      const p = this.order.indexOf(i);
      if (p >= 0) this.mount(p, { transition: true });
    } else if (/^https?:/i.test(link)) Native?.openExternal(link);
  }
  playVideos(node, s) {
    for (const n of $$('.el-video', node)) {
      const e = s.els.find((x) => x.id === n.dataset.id);
      const v = n.querySelector('video');
      if (!v || !e) continue;
      v.muted = !!e.muted; v.loop = !!e.loop;
      v.currentTime = 0;
      if (e.autoplay !== false) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    }
  }
  armAdvance() {
    clearTimeout(this.advanceTimer);
    const s = this.slide;
    if (!s.advance || this.step < this.groups.length) return;
    this.advanceTimer = setTimeout(() => this.next(), s.advance * 1000);
  }
  finishRunning() {
    if (this.trans) { this.trans.finish(); this.trans = null; }
    if (this.running) { this.running.finish(); this.running = null; }
  }
  playStep() {
    const g = this.groups[this.step];
    if (!g) return;
    this.step++;
    const r = playGroup(this.node, this.slide, this.doc, g);
    this.running = r;
    r.done.then(() => {
      if (this.running === r) this.running = null;
      // groups that run after the previous one ends ("after previous" chains across clicks are kept in one group)
      if (this.groups[this.step]?.auto) this.playStep();
      else this.armAdvance();
    });
    this.emit();
  }
  next() {
    if (this.black) { this.setBlack(null); return; }
    if (this.ended) { this.end(); return; }
    if (this.trans) { this.trans.finish(); return; }
    if (this.running) { this.running.finish(); this.running = null; }
    if (this.step < this.groups.length) { this.playStep(); return; }
    if (this.pos < this.order.length - 1) this.mount(this.pos + 1, { transition: true });
    else if (this.doc.loop) this.mount(0, { transition: true });
    else { this.ended = true; this.endCard.hidden = false; clearTimeout(this.advanceTimer); this.emit(); }
  }
  prev() {
    if (this.black) { this.setBlack(null); return; }
    if (this.ended) { this.ended = false; this.endCard.hidden = true; this.emit(); return; }
    this.finishRunning();
    const minStep = this.groups[0]?.auto ? 1 : 0;
    if (this.step > minStep) {
      this.step--;
      applyVisibility(this.node, visibilityAfter(this.slide, this.groups, this.step));
      this.emit();
      return;
    }
    if (this.pos > 0) this.mount(this.pos - 1, { final: true });
  }
  goto(slideIndex) {
    const p = this.order.indexOf(slideIndex);
    if (p < 0) { const near = this.order.findIndex((i) => i >= slideIndex); this.mount(near < 0 ? this.order.length - 1 : near); return; }
    this.mount(p);
  }
  /* a small bar that appears when the mouse moves: back, next, black, white, end (and the window's own
     buttons on the Mac when the pointer reaches the top of the screen) */
  addControls() {
    const b = (ic, title, fn, cls = '') => { const x = el('button', { class: 'sc-btn ' + cls, title, html: icon(ic, 18, 2) }); x.addEventListener('click', (e) => { e.stopPropagation(); fn(); }); return x; };
    this.blackBtn = b('black', 'Black screen (B)', () => this.setBlack('#000000'));
    this.whiteBtn = b('square', 'White screen (W)', () => this.setBlack('#ffffff'));
    const bar = el('div', { class: 'show-controls' },
      b('chevLeft', 'Back (←)', () => this.prev()), b('chevRight', 'Next (→)', () => this.next()),
      el('span', { class: 'sc-sep' }), this.blackBtn, this.whiteBtn,
      el('span', { class: 'sc-count' }),
      el('span', { class: 'sc-sep' }), b('phone', 'Connect your phone', () => Remote.dialog({ autoStart: true })),
      el('span', { class: 'sc-sep' }), b('close', 'End the show (Esc)', () => this.end(), 'sc-end'));
    bar.addEventListener('click', (e) => e.stopPropagation());
    bar.addEventListener('contextmenu', (e) => e.stopPropagation());
    this.controls = bar;
    this.host.append(bar);
    let t = 0;
    const show = () => { bar.classList.add('on'); clearTimeout(t); t = setTimeout(() => { if (!bar.matches(':hover')) bar.classList.remove('on'); }, 2600); };
    document.addEventListener('mousemove', show);
    bar.addEventListener('mouseleave', show);
  }
  setBlack(color) {
    this.black = this.black === color ? null : color;
    this.cover.style.background = this.black || 'transparent';
    this.cover.classList.toggle('on', !!this.black);
    this.emit();
  }
  end() { this.onState?.({ ended: true }); }
  state() {
    const s = this.slide;
    return {
      slide: this.slideIndex, pos: this.pos, count: this.order.length, step: this.step, steps: this.groups.length,
      total: this.doc.slides.length, notes: s.notes || '', title: slideTitle(s), black: this.black, ended: this.ended,
      order: this.order, startedAt: this.started,
    };
  }
  emit() {
    if (this.controls) {
      this.blackBtn.classList.toggle('on', this.black === '#000000');
      this.whiteBtn.classList.toggle('on', this.black === '#ffffff');
      const c = this.controls.querySelector('.sc-count');
      if (c) c.textContent = `${this.pos + 1} / ${this.order.length}`;
    }
    this.onState?.(this.state());
  }
  command(cmd) {
    if (!cmd) return;
    if (cmd.a === 'next') this.next();
    else if (cmd.a === 'prev') this.prev();
    else if (cmd.a === 'goto') this.goto(+cmd.i || 0);
    else if (cmd.a === 'black') this.setBlack('#000000');
    else if (cmd.a === 'white') this.setBlack('#ffffff');
    else if (cmd.a === 'unblack') { this.black = null; this.cover.style.background = 'transparent'; this.cover.classList.remove('on'); this.emit(); }
    else if (cmd.a === 'first') this.mount(0);
    else if (cmd.a === 'last') this.mount(this.order.length - 1);
  }
  bind() {
    let typed = '';
    document.addEventListener('keydown', (e) => {
      if ($('#modalBack')) { if (e.key === 'Escape') closeModal(); return; } // the phone remote dialog is open over the show
      const k = e.key;
      if (/^\d$/.test(k)) { typed += k; return; }
      if (k === 'Enter' && typed) { this.goto(clamp(parseInt(typed, 10) - 1, 0, this.doc.slides.length - 1)); typed = ''; return; }
      typed = '';
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'].includes(k)) { e.preventDefault(); this.next(); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k)) { e.preventDefault(); this.prev(); }
      else if (k === 'b' || k === 'B' || k === '.') this.setBlack('#000000');
      else if (k === 'w' || k === 'W' || k === ',') this.setBlack('#ffffff');
      else if (k === 'Home') this.mount(0);
      else if (k === 'End') this.mount(this.order.length - 1);
      else if (k === 'Escape') this.end();
    });
    this.host.addEventListener('click', (e) => { if (e.button === 0) this.next(); });
    this.host.addEventListener('contextmenu', (e) => { e.preventDefault(); this.prev(); });
    let wheelT = 0;
    this.host.addEventListener('wheel', (e) => { if (Date.now() - wheelT < 450) return; wheelT = Date.now(); if (e.deltaY > 0) this.next(); else this.prev(); }, { passive: true });
    // the pointer hides when it's still
    let hideT = 0;
    document.addEventListener('mousemove', () => { document.body.classList.remove('no-cursor'); clearTimeout(hideT); hideT = setTimeout(() => document.body.classList.add('no-cursor'), 2200); });
  }
}

/* the full-screen window */
const Audience = {
  async boot() {
    document.body.classList.add('mode-present');
    const host = $('#showHost');
    host.hidden = false;
    const deckId = QS.get('deck');
    const start = +QS.get('start') || 0;
    const deck = await Native.deckGet(deckId);
    if (!deck) { host.textContent = 'This presentation isn’t open.'; return; }
    Media.load(deck.media, true);
    await Media.measureAll();
    const doc = normalizeDoc(JSON.parse(deck.json));
    await ensureDocFonts(doc);
    await document.fonts.ready;
    window.focus();
    const show = new Show(doc, host, { controls: true, onState: (st) => { if (st.ended && Object.keys(st).length === 1) { Native.presentEnd(); return; } Native.presentState(st); } });
    this.show = show;
    Native.onPresentCmd((cmd) => show.command(cmd));
    show.goto(start);
  },
};

/* starting a show from the editor, and the presenter view */
const Player = {
  presenting: false, state: null, rehearse: null,
  async start(i = 0, opts = {}) {
    if (!Editor.doc || !Editor.entry) return;
    Editor.endEdit(); Editor.endCrop();
    await Editor.sync();
    if (!Native) return toast('Presenting needs the desktop app.', 'error');
    try {
      const r = await Native.presentStart({ deckId: Editor.entry.id, start: i, presenter: opts.presenter ?? 'auto', rehearse: !!opts.rehearse });
      if (r?.presenterView) this.openPresenter(i, !!opts.rehearse);
    } catch (err) { toast('Couldn’t start the show: ' + (err.message || err), 'error', 6000); }
  },
  menu(anchor) {
    openMenu(anchor, [
      { label: 'Present from this slide', icon: 'play', key: MOD + '↵', onClick: () => this.start(Editor.cur) },
      { label: 'Present from the beginning', icon: 'playCircle', key: MOD + '⇧↵', onClick: () => this.start(0) },
      { label: 'Presenter view', icon: 'monitor', onClick: () => this.start(Editor.cur, { presenter: true, rehearse: true }) },
      '-',
      { label: 'Phone remote…', icon: 'phone', onClick: () => Remote.dialog() },
      { label: 'Screens and presenter view…', icon: 'settings', onClick: () => App.goHome('settings') },
    ], { placement: 'below-end' });
  },
  onEvent(ev) {
    if (ev.type === 'started') { this.presenting = true; if (ev.presenterView && !$('#presenter').classList.contains('open')) this.openPresenter(ev.start || 0, !!ev.rehearse); }
    if (ev.type === 'ended') { this.presenting = false; this.closePresenter(); }
  },
  /* ---------- presenter view ---------- */
  openPresenter(start, rehearse) {
    const p = $('#presenter');
    p.innerHTML = '';
    p.classList.add('open');
    p.hidden = false;
    App.presenterOpen = true;
    const doc = Editor.doc;
    this.timerStart = Date.now(); this.timerPaused = 0; this.pausedAt = 0;
    p.append(el('div', { class: 'pv' },
      el('header', { class: 'pv-top' },
        el('div', { class: 'pv-brand', html: logoImg('pv-logo') }, el('b', {}, $('#docName').value)),
        el('div', { class: 'pv-timer' }, el('span', { id: 'pvTime' }, '0:00'), el('button', { class: 'icon-btn', id: 'pvPause', title: 'Pause timer', html: icon('pause', 16) }), el('button', { class: 'icon-btn', id: 'pvReset', title: 'Reset timer', html: icon('refresh', 16) })),
        el('div', { class: 'pv-clock', id: 'pvClock' }),
        el('div', { class: 'pv-actions' },
          el('button', { class: 'btn btn-small', id: 'pvRemote' }, icon('phone', 15), 'Phone'),
          el('button', { class: 'btn btn-small', id: 'pvBlack' }, icon('black', 15), 'Black screen'),
          el('button', { class: 'btn btn-small btn-danger', id: 'pvEnd' }, icon('stop', 14), 'End show'))),
      el('div', { class: 'pv-body' },
        el('div', { class: 'pv-now' }, el('div', { class: 'pv-label' }, el('span', { id: 'pvCount' }, ''), el('span', { id: 'pvSteps', class: 'pv-steps' }, '')), el('div', { class: 'pv-frame', id: 'pvNow' })),
        el('div', { class: 'pv-side' },
          el('div', { class: 'pv-label' }, 'Next'), el('div', { class: 'pv-frame small', id: 'pvNext' }),
          el('div', { class: 'pv-label notes-head' }, 'Notes', el('span', { class: 'flex1' }), el('button', { class: 'icon-btn sm', id: 'pvSmaller', title: 'Smaller notes', html: icon('minus', 14) }), el('button', { class: 'icon-btn sm', id: 'pvBigger', title: 'Bigger notes', html: icon('plus', 14) })),
          el('div', { class: 'pv-notes', id: 'pvNotes' }))),
      el('footer', { class: 'pv-bottom' },
        el('button', { class: 'pv-nav', id: 'pvPrev', html: icon('chevLeft', 26, 2.2) }),
        el('div', { class: 'pv-strip', id: 'pvStrip' }),
        el('button', { class: 'pv-nav next', id: 'pvNext2', html: icon('chevRight', 26, 2.2) }))));
    const cmd = (c) => { if (this.rehearse) this.rehearse.command(c); else Native.presentCmd(c); };
    $('#pvPrev').onclick = () => cmd({ a: 'prev' });
    $('#pvNext2').onclick = () => cmd({ a: 'next' });
    $('#pvBlack').onclick = () => cmd({ a: 'black' });
    $('#pvEnd').onclick = () => this.end();
    $('#pvRemote').onclick = () => Remote.dialog({ autoStart: true });
    $('#pvPause').onclick = () => { if (this.pausedAt) { this.timerPaused += Date.now() - this.pausedAt; this.pausedAt = 0; $('#pvPause').innerHTML = icon('pause', 16); } else { this.pausedAt = Date.now(); $('#pvPause').innerHTML = icon('play', 14); } };
    $('#pvReset').onclick = () => { this.timerStart = Date.now(); this.timerPaused = 0; this.pausedAt = this.pausedAt ? Date.now() : 0; };
    let ns = store.get('notesSize', 22);
    const applyNs = () => { $('#pvNotes').style.fontSize = ns + 'px'; store.set('notesSize', ns); };
    $('#pvSmaller').onclick = () => { ns = Math.max(12, ns - 2); applyNs(); };
    $('#pvBigger').onclick = () => { ns = Math.min(60, ns + 2); applyNs(); };
    applyNs();
    // slide strip
    const strip = $('#pvStrip');
    doc.slides.forEach((s, i) => {
      if (s.hidden) return;
      const b = el('button', { class: 'pv-thumb', 'data-i': i }, slideThumb(s, doc, 120), el('span', {}, String(i + 1)));
      b.onclick = () => cmd({ a: 'goto', i });
      strip.append(b);
    });
    this.tick = setInterval(() => this.updateClock(), 500);
    this.updateClock();
    this.keyHandler = (e) => {
      if (!App.presenterOpen || $('#modalBack')) return;
      const k = e.key;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) { e.preventDefault(); cmd({ a: 'next' }); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { e.preventDefault(); cmd({ a: 'prev' }); }
      else if (k === 'b' || k === 'B') cmd({ a: 'black' });
      else if (k === 'w' || k === 'W') cmd({ a: 'white' });
      else if (k === 'Escape') this.end();
    };
    document.addEventListener('keydown', this.keyHandler, true);
    if (rehearse) {
      // one screen: the presenter view runs the show itself, shown large
      const host = el('div', { class: 'pv-rehearse' });
      $('#pvNow').append(host);
      this.rehearse = new Show(doc, host, { interactive: false, onState: (st) => { if (st.ended && Object.keys(st).length === 1) { this.end(); return; } this.onState(st, true); Native?.presentState(st); } });
      this.rehearse.goto(start);
      new ResizeObserver(() => this.rehearse?.fit()).observe(host);
    } else this.onState({ slide: start, step: 0, steps: 0, notes: doc.slides[start]?.notes || '' });
  },
  updateClock() {
    const now = Date.now();
    const ms = (this.pausedAt || now) - this.timerStart - this.timerPaused;
    const s = Math.max(0, Math.floor(ms / 1000));
    const t = $('#pvTime');
    if (t) t.textContent = `${Math.floor(s / 3600) ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor((s % 3600) / 60)).padStart(Math.floor(s / 3600) ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`;
    const c = $('#pvClock');
    if (c) c.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  },
  onState(st, local) {
    this.state = st;
    if (!App.presenterOpen || !Editor.doc) return;
    const doc = Editor.doc;
    const s = doc.slides[st.slide];
    if (!s) return;
    $('#pvCount').textContent = st.ended ? 'End of the show' : `Slide ${st.slide + 1} of ${doc.slides.length}`;
    $('#pvSteps').textContent = st.steps ? `${st.step} of ${st.steps} animation${st.steps === 1 ? '' : 's'}` : '';
    $('#pvNotes').textContent = s.notes || 'No notes for this slide.';
    $('#pvNotes').classList.toggle('empty', !s.notes);
    $('#pvBlack').classList.toggle('btn-primary', !!st.black);
    $('#pvBlack').lastChild.textContent = st.black ? 'Show slide' : 'Black screen';
    $('#pvNow').classList.toggle('is-black', !!st.black && !local);
    $('#pvNow').dataset.msg = `The screen is ${st.black === '#ffffff' ? 'white' : 'black'}. Click Show slide (or press B) to bring the slide back.`;
    const groups = buildSteps(s);
    if (!local) {
      const now = $('#pvNow');
      now.innerHTML = '';
      now.append(this.frame(s, doc, visibilityAfter(s, groups, st.step || 0), now));
    }
    const nx = $('#pvNext');
    nx.innerHTML = '';
    if ((st.step || 0) < groups.length) nx.append(this.frame(s, doc, visibilityAfter(s, groups, (st.step || 0) + 1), nx), el('span', { class: 'pv-tag' }, 'Next animation'));
    else {
      const order = doc.slides.map((x, i) => i).filter((i) => !doc.slides[i].hidden);
      const ni = order[order.indexOf(st.slide) + 1];
      if (ni != null) { const n2 = doc.slides[ni]; nx.append(this.frame(n2, doc, visibilityAfter(n2, buildSteps(n2), 0), nx)); }
      else nx.append(el('div', { class: 'pv-endnote' }, 'End of the show'));
    }
    $$('#pvStrip .pv-thumb').forEach((b) => { const on = +b.dataset.i === st.slide; b.classList.toggle('on', on); if (on) b.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  },
  frame(s, doc, vis, box) {
    const r = box.getBoundingClientRect();
    const w = Math.max(80, Math.min(r.width, (r.height || r.width * doc.size.h / doc.size.w) * doc.size.w / doc.size.h));
    const t = slideThumb(s, doc, w);
    applyVisibility(t, vis);
    return t;
  },
  end() {
    if (this.rehearse) { this.rehearse = null; Native?.presentEnd(); this.closePresenter(); return; }
    Native?.presentEnd();
  },
  closePresenter() {
    clearInterval(this.tick);
    if (this.keyHandler) document.removeEventListener('keydown', this.keyHandler, true);
    this.rehearse = null;
    const p = $('#presenter');
    p.classList.remove('open'); p.hidden = true; p.innerHTML = '';
    App.presenterOpen = false;
    if (this.state && Editor.doc && App.screen === 'editor') Editor.goSlide(this.state.slide);
  },
};

/* ---------- the phone remote (same idea as Oholio Present's) ---------- */
const Remote = {
  // during a show it turns itself on, so the code to scan shows right away
  async dialog({ autoStart = false } = {}) {
    const body = el('div', { class: 'remote-body' });
    openModal({ title: 'Phone remote', body, cls: 'modal-remote' });
    await this.fill(body, false, autoStart);
  },
  async section(host) { await this.fill(host, true); },
  async fill(host, inSettings, autoStart = false) {
    if (!Native) { host.append(el('p', { class: 'help' }, 'The phone remote needs the desktop app.')); return; }
    host.innerHTML = '';
    let info = await Native.remote({ op: 'info' }).catch(() => null);
    if (autoStart && info && !info.on) info = await Native.remote({ op: 'start' }).catch(() => info);
    const draw = () => {
      host.innerHTML = '';
      const on = !!info?.on;
      const tg = el('input', { type: 'checkbox', class: 'switch', checked: on });
      tg.onchange = async () => { info = await Native.remote({ op: tg.checked ? 'start' : 'stop' }); draw(); };
      host.append(el('div', { class: 'set-row' }, el('div', {}, el('b', {}, 'Control the show from your phone'), el('small', {}, 'Your phone and this computer need to be on the same Wi-Fi.')), tg));
      if (!on) { host.append(el('p', { class: 'help' }, 'Turn it on, then scan the code with your phone’s camera. Next, back, black screen, your notes and a timer all work from the phone.')); return; }
      if (info.error) host.append(el('p', { class: 'warn-box' }, info.error));
      host.append(el('div', { class: 'remote-pair' },
        info.qr ? el('img', { class: 'remote-qr', src: info.qr, alt: 'QR code for the phone remote' }) : el('div', { class: 'remote-qr empty' }, 'No network'),
        el('div', { class: 'remote-steps' },
          el('ol', {}, el('li', {}, 'Open your phone’s camera and point it at the code.'), el('li', {}, 'Tap the link that appears.'), el('li', {}, 'Tip: in Safari, tap Share › Add to Home Screen to keep it like an app.')),
          el('div', { class: 'remote-code' }, el('small', {}, 'Code'), el('b', {}, info.pin)),
          el('div', { class: 'remote-url' }, el('small', {}, 'Or type this into the phone’s browser'), el('code', {}, info.url || '—')),
          el('small', { class: 'remote-clients' }, info.clients ? `${info.clients} phone${info.clients === 1 ? '' : 's'} connected` : 'No phones connected yet'))));
      const row = el('div', { class: 'row' }, el('button', { class: 'btn btn-small', onclick: async () => { info = await Native.remote({ op: 'pin' }); draw(); } }, icon('refresh', 14), 'New code'));
      if (info.addrs?.length > 1) row.append(Panel.select(info.addrs.map((a) => ({ id: a.ip, name: `${a.name}: ${a.ip}` })), () => info.addrs[0].ip, async (v) => { info = await Native.remote({ op: 'info', pref: v }); draw(); }));
      if (info.fw?.os === 'win') row.append(el('button', { class: 'btn btn-small', onclick: async () => { const r = await Native.remote({ op: 'firewall' }); toast(r.ok ? 'Done. Phones can reach Oholio Slides now.' : r.cancelled ? 'Cancelled.' : r.error, r.ok ? 'ok' : 'error', 5000); } }, 'Let phones through the firewall'));
      host.append(row);
      if (info.fw?.os === 'mac' && info.fw.blockAll) host.append(el('p', { class: 'warn-box' }, 'Your Mac’s firewall blocks all incoming connections, so phones can’t connect. In System Settings › Network › Firewall › Options, turn off “Block all incoming connections”.'));
    };
    draw();
    Native.onRemoteClients?.((n) => { if (info) { info.clients = n; const c = $('.remote-clients', host); if (c) c.textContent = n ? `${n} phone${n === 1 ? '' : 's'} connected` : 'No phones connected yet'; } });
  },
};
