/* Oholio Slides — the dashboard: welcome, new presentation sizes, your presentations, and settings */
'use strict';

const Home = {
  view: 'dashboard', decks: [], query: '', sort: store.get('sort', 'recent'), layout: store.get('layout', 'grid'), name: '', loaded: false,
  async load() {
    if (!Native) { this.decks = []; this.loaded = true; return; }
    try {
      const r = await Native.lib({ op: 'list' });
      this.decks = r.decks || [];
      App.storageLabel = r.label || '';
    } catch (err) { toast('Couldn’t read your presentations: ' + (err.message || err), 'error', 6000); }
    if (!this.name) { try { this.name = store.get('userName', '') || (await Native.userName()) || ''; } catch (_) { this.name = ''; } }
    this.loaded = true;
  },
  async refresh() { await this.load(); this.render(); },
  go(view) { this.view = view; this.render(); $('#homeMain')?.scrollTo(0, 0); },
  render() {
    const root = $('#home');
    root.innerHTML = '';
    const rail = el('nav', { class: 'home-rail', 'aria-label': 'Menu' },
      el('button', { class: 'rail-logo', title: 'Oholio Slides', onclick: () => this.go('dashboard'), html: logoImg('rail-logo-img') }),
      this.railBtn('plus', 'New presentation', () => App.newDeck(), false, '', 'rail-new'),
      this.railBtn('grid', 'Dashboard', () => this.go('dashboard'), this.view === 'dashboard'),
      this.railBtn('deck', 'Presentations', () => this.go('presentations'), this.view === 'presentations'),
      this.railBtn('phone', 'Phone remote', () => Remote.dialog()),
      el('div', { class: 'flex1' }),
      this.railBtn(Theme.resolved() === 'dark' ? 'sun' : 'moon', 'Light and dark', () => { Theme.toggle(); this.render(); }),
      this.railBtn('settings', 'Settings', () => this.go('settings'), this.view === 'settings', Updates.found ? 'dot' : ''));
    const main = el('main', { class: 'home-main', id: 'homeMain' });
    if (this.view === 'settings') this.settings(main);
    else if (this.view === 'presentations') this.list(main);
    else this.dashboard(main);
    root.append(el('div', { class: 'home-shell' }, rail, main));
  },
  railBtn(ic, title, fn, on = false, badge = '', cls = '') {
    const b = el('button', { class: 'rail-btn' + (on ? ' on' : '') + (cls ? ' ' + cls : ''), title, 'aria-label': title, html: icon(ic, ic === 'plus' ? 22 : 19, ic === 'plus' ? 2.2 : undefined) });
    if (badge) b.append(el('span', { class: 'rail-badge' }));
    b.onclick = fn;
    return b;
  },
  searchBox() {
    const inp = el('input', { id: 'homeSearch', class: 'home-search', placeholder: 'Search presentations', value: this.query, spellcheck: 'false' });
    inp.addEventListener('input', () => {
      this.query = inp.value;
      if (this.view === 'dashboard' && this.query) { this.view = 'presentations'; this.render(); const n = $('#homeSearch'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); return; }
      this.drawCards();
    });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') { inp.value = ''; this.query = ''; this.drawCards(); } });
    return el('label', { class: 'home-search-wrap' }, el('span', { html: icon('search', 17) }), inp);
  },
  dashboard(main) {
    const hello = this.name ? `Welcome, ${this.name}` : 'Welcome';
    main.append(el('div', { class: 'home-hero' },
      el('div', {}, el('h1', { class: 'hero-title' }, hello), el('p', { class: 'hero-sub' }, 'What are we presenting today?')),
      this.searchBox()));
    const chips = el('div', { class: 'size-row' });
    for (const s of SIZES) chips.append(this.sizeChip(s.name, `${s.w} × ${s.h}`, s.w, s.h, () => App.newDeck({ w: s.w, h: s.h })));
    chips.append(this.sizeChip('Custom size', 'Any size', 1, 1, () => App.customSize(), 'custom'));
    chips.append(this.sizeChip('Open PowerPoint', '.pptx', 1, 1, () => App.openFile(), 'ppt'));
    main.append(chips);
    const recent = this.sorted().slice(0, 8);
    main.append(el('div', { class: 'home-row-head' },
      el('h2', { class: 'home-h2' }, 'Your presentations. ', el('span', { class: 'soft' }, 'Pick up where you left off.')),
      this.decks.length > 8 ? el('button', { class: 'btn btn-ghost', onclick: () => this.go('presentations') }, 'See all ' + this.decks.length, el('span', { html: icon('chevRight', 15) })) : null));
    const grid = el('div', { class: 'deck-grid', id: 'deckGrid' });
    main.append(grid);
    if (!this.decks.length) {
      grid.classList.add('is-empty');
      grid.append(el('div', { class: 'home-empty' },
        el('div', { class: 'empty-art', html: logoImg('empty-logo') }),
        el('b', {}, 'Your presentations will show up here'),
        el('span', {}, 'Start one with a size above, or open a PowerPoint file to bring it in.'),
        el('div', { class: 'row' }, el('button', { class: 'btn btn-primary', onclick: () => App.newDeck() }, icon('plus', 16), 'New presentation'), el('button', { class: 'btn', onclick: () => App.openFile() }, icon('ppt', 16), 'Open PowerPoint'))));
    } else for (const d of recent) grid.append(this.card(d));
  },
  sizeChip(name, sub, w, h, fn, ic) {
    const r = w / h;
    const bw = r >= 1 ? 64 : Math.round(64 * r * 1.15), bh = r >= 1 ? Math.round(64 / r) : 74;
    const frame = el('span', { class: 'chip-frame', style: { width: (ic ? 56 : bw) + 'px', height: (ic ? 56 : bh) + 'px' } }, el('span', { html: icon(ic || 'slides', 20) }));
    return el('button', { class: 'size-chip', onclick: fn }, el('span', { class: 'chip-box' }, frame), el('b', {}, name), el('small', {}, sub));
  },
  sorted() {
    const q = this.query.trim().toLowerCase();
    let list = this.decks.filter((d) => !q || d.name.toLowerCase().includes(q));
    if (this.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (this.sort === 'created') list.sort((a, b) => (b.created || 0) - (a.created || 0));
    else list.sort((a, b) => Math.max(b.updated || 0, b.opened || 0) - Math.max(a.updated || 0, a.opened || 0));
    return list;
  },
  list(main) {
    main.append(el('div', { class: 'home-hero compact' }, el('div', {}, el('h1', { class: 'page-title' }, 'Presentations'), el('p', { class: 'hero-sub sm' }, `${this.decks.length} presentation${this.decks.length === 1 ? '' : 's'} · kept in ${App.storageLabel || 'your folder'}`)), this.searchBox()));
    const bar = el('div', { class: 'list-bar' },
      el('button', { class: 'btn btn-primary', onclick: () => App.newDeck() }, icon('plus', 16), 'New presentation'),
      el('button', { class: 'btn', onclick: () => App.openFile() }, icon('fileOpen', 16), 'Open…'),
      el('div', { class: 'flex1' }),
      Panel.select([{ id: 'recent', name: 'Most recent' }, { id: 'name', name: 'Name' }, { id: 'created', name: 'Date created' }], () => this.sort, (v) => { this.sort = v; store.set('sort', v); this.drawCards(); }),
      Panel.seg([{ id: 'grid', icon: 'grid', title: 'Cards' }, { id: 'list', icon: 'list', title: 'List' }], () => this.layout, (v) => { this.layout = v; store.set('layout', v); this.drawCards(); }),
      el('button', { class: 'icon-btn', title: 'Show the folder', onclick: () => Native?.lib({ op: 'reveal' }) }, el('span', { html: icon('folder', 18) })));
    main.append(bar, el('div', { id: 'deckGrid', class: 'deck-grid' }));
    this.drawCards();
  },
  drawCards() {
    const grid = $('#deckGrid');
    if (!grid) return;
    grid.innerHTML = '';
    const list = this.view === 'dashboard' ? this.sorted().slice(0, 8) : this.sorted();
    grid.className = 'deck-grid' + (this.view === 'presentations' && this.layout === 'list' ? ' as-list' : '');
    if (!list.length) { grid.append(el('div', { class: 'home-empty slim' }, this.query ? `Nothing matches “${this.query}”.` : 'No presentations yet.')); return; }
    for (const d of list) grid.append(this.view === 'presentations' && this.layout === 'list' ? this.row(d) : this.card(d));
  },
  thumb(d) {
    const ratio = (d.w || 16) / (d.h || 9);
    const pic = d.thumbUrl ? el('img', { src: d.thumbUrl, alt: '', draggable: 'false', loading: 'lazy' }) : el('div', { class: 'thumb-ph', html: logoImg('thumb-ph-logo') });
    const frame = el('div', { class: 'deck-pic', style: { aspectRatio: String(ratio) } }, pic);
    if (ratio < 1) frame.classList.add('tall');
    return frame;
  },
  card(d) {
    const more = el('button', { class: 'icon-btn card-more', title: 'More', html: icon('more', 18) });
    more.onclick = (e) => { e.stopPropagation(); this.menu(d, more); };
    const meta = `Edited ${timeAgo(d.updated || d.created)} · ${d.count || 0} slide${d.count === 1 ? '' : 's'}`;
    const c = el('div', { class: 'deck-card' + (d.missing ? ' missing' : ''), tabindex: '0', 'data-id': d.id },
      el('div', { class: 'deck-thumb' }, this.thumb(d), d.cloud ? el('span', { class: 'cloud-badge', title: 'In iCloud. Downloads when you open it.', html: icon('cloud', 14) }) : null),
      el('div', { class: 'deck-info' }, el('div', { class: 'deck-text' }, el('b', { title: d.name }, d.name), el('small', {}, d.missing ? 'File not found' : meta)), more));
    c.onclick = () => App.openDeck(d);
    c.onkeydown = (e) => { if (e.key === 'Enter') App.openDeck(d); };
    c.oncontextmenu = (e) => { e.preventDefault(); this.menu(d, null, e); };
    return c;
  },
  row(d) {
    const more = el('button', { class: 'icon-btn', title: 'More', html: icon('more', 18) });
    more.onclick = (e) => { e.stopPropagation(); this.menu(d, more); };
    const r = el('div', { class: 'deck-row', tabindex: '0' },
      el('div', { class: 'row-thumb' }, this.thumb(d)),
      el('b', { class: 'row-name' }, d.name),
      el('span', { class: 'row-meta' }, `${d.count || 0} slides`),
      el('span', { class: 'row-meta' }, timeAgo(d.updated || d.created)),
      more);
    r.onclick = () => App.openDeck(d);
    r.oncontextmenu = (e) => { e.preventDefault(); this.menu(d, null, e); };
    return r;
  },
  menu(d, anchor, ev) {
    openMenu(anchor, [
      { label: 'Open', icon: 'pencil', onClick: () => App.openDeck(d) },
      { label: 'Present', icon: 'play', onClick: async () => { if (await App.openDeck(d)) Player.start(0); } },
      { label: 'Rename', icon: 'type', onClick: async () => { const n = await promptBox('Rename presentation', 'Name', d.name, 'Rename'); if (n) { await Native.lib({ op: 'rename', id: d.id, name: n }); this.refresh(); } } },
      { label: 'Duplicate', icon: 'duplicate', onClick: () => App.duplicateDeck(d) },
      { label: 'Export…', icon: 'share', onClick: async () => { if (await App.openDeck(d)) Exporter.dialog(); } },
      { label: 'Show in folder', icon: 'folder', onClick: () => Native.lib({ op: 'reveal', id: d.id }) },
      '-',
      d.missing ? { label: 'Remove from list', icon: 'close', onClick: async () => { await Native.lib({ op: 'forget', id: d.id }); this.refresh(); } } : null,
      { label: 'Delete', icon: 'trash', danger: true, onClick: async () => { if (await confirmBox('Delete presentation?', `“${d.name}” goes to the Trash. You can put it back from there.`, 'Delete', true)) { await Native.lib({ op: 'delete', id: d.id }); this.refresh(); } } },
    ], ev ? { x: ev.clientX, y: ev.clientY } : { placement: 'below-end' });
  },
  setThumb(id, url) {
    const d = this.decks.find((x) => x.id === id);
    if (d) d.thumbUrl = url;
    const img = $(`#deckGrid [data-id="${CSS.escape(id)}"] .deck-pic img`);
    if (img) img.src = url; else if (App.screen === 'home') this.drawCards();
  },

  /* ---------- settings ---------- */
  async settings(main) {
    main.append(el('div', { class: 'home-hero compact' }, el('div', {}, el('h1', { class: 'page-title' }, 'Settings'), el('p', { class: 'hero-sub sm' }, 'Oholio Slides by MJ Designs'))));
    const wrap = el('div', { class: 'settings' });
    main.append(wrap);
    const card = (title, ic, ...kids) => el('section', { class: 'set-card' }, el('h3', {}, el('span', { html: icon(ic, 18) }), title), ...kids);
    const nameIn = el('input', { class: 'text-input', value: this.name, placeholder: 'Your first name', spellcheck: 'false' });
    nameIn.addEventListener('change', async () => { this.name = nameIn.value.trim(); store.set('userName', this.name); await Native?.setUserName(this.name); toast('Saved.', 'ok', 1400); });
    wrap.append(card('Appearance', 'sun',
      el('div', { class: 'set-row' }, el('div', {}, el('b', {}, 'Light and dark'), el('small', {}, 'Match system follows your computer’s setting.')),
        Panel.seg([{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'Match system' }], () => Theme.get(), (v) => { Theme.set(v); this.render(); })),
      el('div', { class: 'set-row' }, el('div', {}, el('b', {}, 'Your name'), el('small', {}, 'Shown in the welcome on the dashboard.')), nameIn)));
    // storage
    const store1 = el('div', { class: 'set-store' }, el('small', {}, 'Checking…'));
    wrap.append(card('Where presentations are kept', 'folder', store1));
    // presenting
    const pres = el('div', {}, el('small', {}, 'Checking screens…'));
    wrap.append(card('Presenting', 'monitor', pres));
    const rem = el('div', {});
    wrap.append(card('Phone remote', 'phone', rem));
    const upd = el('div', {});
    wrap.append(card('Updates', 'refresh', upd));
    wrap.append(card('Keyboard while presenting', 'info', el('div', { class: 'keys' },
      ...[['→  Space  Click', 'Next'], ['←  Backspace', 'Back'], ['B  /  W', 'Black or white screen'], ['Number then Enter', 'Go to that slide'], ['Esc', 'End the show']].map(([k, v]) => el('div', { class: 'key-row' }, el('kbd', {}, k), el('span', {}, v))))));
    if (!Native) return;
    // fill in the live parts
    const info = await Native.storage({ op: 'info', size: true }).catch(() => null);
    store1.innerHTML = '';
    if (info) {
      store1.append(el('div', { class: 'store-where' }, el('span', { class: 'store-ic', html: icon(info.inCloud ? 'cloud' : 'folder', 20) }), el('div', {}, el('b', {}, info.label), el('small', {}, `${info.count || 0} presentations · ${mb(info.bytes || 0)}`))),
        el('div', { class: 'row' },
          !info.inCloud && info.icloud ? el('button', { class: 'btn btn-primary btn-small', onclick: () => this.moveStore('icloud') }, icon('cloud', 15), 'Move to iCloud Drive') : null,
          info.inCloud ? el('button', { class: 'btn btn-small', onclick: () => this.moveStore('documents') }, icon('folder', 15), 'Move to Documents') : null,
          el('button', { class: 'btn btn-small', onclick: () => this.moveStore('choose') }, 'Choose a folder…'),
          el('button', { class: 'btn btn-small', onclick: () => Native.storage({ op: 'reveal' }) }, 'Show folder')),
        el('p', { class: 'help' }, info.inCloud ? 'Saved to iCloud Drive, so they’re backed up and on your other Macs. Turn on Optimize Mac Storage in System Settings › your name › iCloud › Drive to keep older ones only in iCloud.' : 'Each presentation is one .oslides file in this folder.'));
    }
    const ds = await Native.displays().catch(() => null);
    pres.innerHTML = '';
    if (ds) {
      const opts = [{ id: 'auto', name: ds.displays.length > 1 ? 'Automatic: the second screen' : 'Automatic' }, ...ds.displays.map((d) => ({ id: String(d.id), name: `${d.label} (${d.w}×${d.h})${d.primary ? ' · main' : ''}` }))];
      pres.append(
        el('div', { class: 'set-row' }, el('div', {}, el('b', {}, 'Show slides on'), el('small', {}, `${ds.displays.length} screen${ds.displays.length === 1 ? '' : 's'} connected.`)), Panel.select(opts, () => ds.want, (v) => Native.presentSettings({ display: v }))),
        el('div', { class: 'set-row' }, el('div', {}, el('b', {}, 'Presenter view'), el('small', {}, 'With a second screen, your notes, the next slide and a timer show on this screen.')),
          (() => { const t = el('input', { type: 'checkbox', class: 'switch', checked: ds.presenterView }); t.onchange = () => Native.presentSettings({ presenterView: t.checked }); return t; })()));
    }
    Remote.section(rem);
    Updates.section(upd);
  },
  async moveStore(to) {
    busy(true, to === 'icloud' ? 'Moving your presentations to iCloud Drive…' : 'Moving your presentations…');
    let r;
    try { r = await Native.storage({ op: 'move', to }); } catch (err) { r = { ok: false, error: err.message }; }
    busy(false);
    if (r.canceled) return;
    if (!r.ok) toast(r.error || 'They couldn’t be moved.', 'error', 7000);
    else toast(r.same ? 'They’re already there.' : `Moved. Your presentations are now in ${r.info?.label}.`, 'ok', 4000);
    await this.load();
    this.render();
  },
};
