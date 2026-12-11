/* Oholio Slides — export (PowerPoint, PDF, PNG, JPG) and the hidden windows that draw slides into pictures */
'use strict';

const PX_IN = 1 / 144; // a 1920-pixel slide is 13.33 inches wide in PowerPoint, so 1 pt of text = 2 pixels

const Exporter = {
  last: store.get('exportLast', { fmt: 'pptx', which: 'all', scale: 1 }),
  dialog() {
    if (!Editor.doc) return;
    Editor.endEdit();
    const st = { ...this.last };
    const body = el('div', { class: 'export-body' });
    const fmts = [
      { id: 'pptx', name: 'PowerPoint', sub: '.pptx · edit in PowerPoint, Keynote or Google Slides', ic: 'ppt' },
      { id: 'pdf', name: 'PDF', sub: 'Best for printing and sharing', ic: 'pdf' },
      { id: 'png', name: 'PNG', sub: 'Pictures of your slides, sharpest', ic: 'image' },
      { id: 'jpg', name: 'JPG', sub: 'Pictures of your slides, smaller files', ic: 'image' },
    ];
    const draw = () => {
      body.innerHTML = '';
      const grid = el('div', { class: 'export-fmts' });
      for (const f of fmts) {
        const b = el('button', { class: 'export-fmt' + (st.fmt === f.id ? ' on' : '') }, el('span', { class: 'ef-ic', html: icon(f.ic, 22) }), el('span', {}, el('b', {}, f.name), el('small', {}, f.sub)));
        b.onclick = () => { st.fmt = f.id; draw(); };
        grid.append(b);
      }
      body.append(grid);
      const n = Editor.doc.slides.length;
      body.append(Panel.field('Slides', Panel.seg([{ id: 'all', label: `All ${n}` }, { id: 'current', label: `Just slide ${Editor.cur + 1}` }, { id: 'range', label: 'Choose…' }], () => st.which, (v) => { st.which = v; draw(); }, 'seg-fill')));
      if (st.which === 'range') {
        const inp = el('input', { class: 'text-input', value: st.range || `1-${n}`, placeholder: 'For example 1-3, 5, 8' });
        inp.oninput = () => { st.range = inp.value; };
        inp.addEventListener('keydown', (k) => k.stopPropagation());
        body.append(inp);
      }
      if (st.fmt === 'png' || st.fmt === 'jpg') body.append(Panel.field('Size', Panel.seg([{ id: 1, label: `${Editor.doc.size.w} × ${Editor.doc.size.h}` }, { id: 2, label: `${Editor.doc.size.w * 2} × ${Editor.doc.size.h * 2} (sharper)` }], () => st.scale, (v) => { st.scale = v; }, 'seg-fill')));
      if (st.fmt === 'pptx') body.append(el('p', { class: 'help' }, 'Text, shapes, pictures, tables, charts, speaker notes, transitions and entrance and exit animations carry over. Anything PowerPoint can’t draw the same way (gradients, special shapes, picture effects) comes across as a picture so it looks right.'));
      if (Editor.doc.slides.some((s) => s.hidden)) body.append(el('p', { class: 'help' }, 'Hidden slides are left out of PDFs and pictures.'));
    };
    draw();
    openModal({
      title: 'Export', body, cls: 'modal-export', actions: [
        { label: 'Cancel' },
        { label: 'Export', primary: true, onClick: () => { this.last = st; store.set('exportLast', st); setTimeout(() => this.run(st), 30); } },
      ],
    });
  },
  pick(st) {
    const n = Editor.doc.slides.length;
    let list = [...Array(n).keys()];
    if (st.which === 'current') list = [Editor.cur];
    else if (st.which === 'range') {
      const set = new Set();
      for (const part of String(st.range || '').split(/[,\s]+/)) {
        const m = part.match(/^(\d+)(?:-(\d+))?$/);
        if (!m) continue;
        const a = +m[1], b = +(m[2] || m[1]);
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= n) set.add(i - 1);
      }
      list = [...set].sort((a, b) => a - b);
    }
    if (st.fmt !== 'pptx' && st.which === 'all') list = list.filter((i) => !Editor.doc.slides[i].hidden);
    return list;
  },
  async run(st) {
    const list = this.pick(st);
    if (!list.length) return toast('No slides match that.', 'error');
    const name = safeName($('#docName').value);
    try {
      await Editor.sync();
      if (st.fmt === 'pptx') {
        busy(true, 'Making the PowerPoint file…');
        const bytes = await PptxExport.build(Editor.doc, list, Editor.entry.id);
        busy(false);
        const r = await Native.saveFile({ defaultName: name + '.pptx', filters: [{ name: 'PowerPoint', extensions: ['pptx'] }], data: bytes });
        if (r) this.done(r.path, 'PowerPoint file saved.');
      } else if (st.fmt === 'pdf') {
        busy(true, 'Making the PDF…');
        const bytes = await Native.renderPdf({ deckId: Editor.entry.id, slides: list });
        busy(false);
        const r = await Native.saveFile({ defaultName: name + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], data: bytes });
        if (r) this.done(r.path, 'PDF saved.');
      } else {
        const ext = st.fmt;
        const W = Editor.doc.size.w * (st.scale || 1);
        if (list.length === 1) {
          busy(true, 'Drawing the slide…');
          const bytes = await Native.renderImage({ deckId: Editor.entry.id, slide: list[0], width: W, format: ext === 'png' ? 'png' : 'jpeg', quality: 92 });
          busy(false);
          const r = await Native.saveFile({ defaultName: `${name} - Slide ${list[0] + 1}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }], data: bytes });
          if (r) this.done(r.path, 'Picture saved.');
        } else {
          const dir = await Native.chooseFolder({ title: 'Choose where to save the pictures', button: 'Save Here' });
          if (!dir) return;
          let last = '';
          for (let k = 0; k < list.length; k++) {
            busy(true, `Drawing slide ${k + 1} of ${list.length}…`);
            const bytes = await Native.renderImage({ deckId: Editor.entry.id, slide: list[k], width: W, format: ext === 'png' ? 'png' : 'jpeg', quality: 92 });
            const r = await Native.writeFile(dir, `${name} - Slide ${String(list[k] + 1).padStart(2, '0')}.${ext}`, bytes);
            last = r.path;
          }
          busy(false);
          this.done(last, `${list.length} pictures saved.`);
        }
      }
    } catch (err) {
      busy(false);
      console.error(err);
      toast('Export didn’t finish: ' + (err.message || err), 'error', 7000);
    }
  },
  done(p, msg) {
    const t = el('span', {}, msg + ' ', el('button', { class: 'btn-link', onclick: () => Native.revealPath(p) }, isMac ? 'Show in Finder' : 'Show in folder'));
    toast(t, 'ok', 6000);
  },
};

/* ---------- PowerPoint ---------- */
const PPT_SHAPES = { rect: 'rect', roundRect: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rightTriangle: 'rtTriangle', diamond: 'diamond', pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star5: 'star5', star8: 'star12', heart: 'heart', arrowRight: 'rightArrow', arrowLeft: 'leftArrow', arrowUp: 'upArrow', arrowDown: 'downArrow', chevron: 'chevron', parallelogram: 'parallelogram', trapezoid: 'trapezoid', plus: 'plus', cross: 'mathMultiply', speech: 'wedgeRoundRectCallout', cloud: 'cloud', pill: 'roundRect', donut: 'donut' };
const hx = (c) => (normHex(c) || '#000000').slice(1).toUpperCase();
const inch = (px) => Math.round(px * PX_IN * 10000) / 10000;
function blobToDataUrl(blob) { return new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); }); }
function bytesToB64(bytes, mime) { return blobToDataUrl(new Blob([bytes], { type: mime })).then((d) => d.replace(/^data:/, '')); }
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
function canvasData(c, type = 'image/png', q = 0.92) { return c.toDataURL(type, q).replace(/^data:/, ''); }

const PptxExport = {
  async build(doc, list, deckId) {
    const pptx = new PptxGenJS();
    pptx.author = 'Oholio Slides';
    pptx.company = 'MJ Designs';
    pptx.title = $('#docName')?.value || 'Presentation';
    pptx.defineLayout({ name: 'OHOLIO', width: inch(doc.size.w), height: inch(doc.size.h) });
    pptx.layout = 'OHOLIO';
    const anims = [];
    for (const i of list) {
      const s = doc.slides[i];
      const slide = pptx.addSlide();
      if (s.hidden) slide.hidden = true;
      await this.background(slide, s, doc);
      for (const e of s.els) {
        if (e.hidden) continue;
        try { await this.element(pptx, slide, e, doc, i, deckId, list); } catch (err) { console.warn('Export element', e.type, err); }
      }
      if (s.notes) slide.addNotes(s.notes);
      anims.push(s);
    }
    const ab = await pptx.write({ outputType: 'arraybuffer' });
    return this.addMotion(new Uint8Array(ab), anims);
  },
  async background(slide, s, doc) {
    const bg = s.bg || { type: 'color', color: '#ffffff' };
    if (bg.type === 'color' || (!bg.media && bg.type === 'image')) { slide.background = { color: hx(bg.color || '#ffffff') }; return; }
    // gradients and pictures with effects are drawn into one picture
    const W = doc.size.w, H = doc.size.h;
    let k = 1;
    let img = null;
    if (bg.type === 'image') { img = await loadImg(Media.url(bg.media)).catch(() => null); if (img) k = clamp(Math.max(img.naturalWidth / W, img.naturalHeight / H), 1, 2); }
    const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
    const g = c.getContext('2d'); g.scale(k, k);
    if (bg.type === 'linear' || bg.type === 'radial') {
      let grad;
      if (bg.type === 'radial') grad = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
      else { const a = ((bg.angle ?? 135) - 90) * DEG, len = Math.abs(W * Math.cos(a)) + Math.abs(H * Math.sin(a)); grad = g.createLinearGradient(W / 2 - Math.cos(a) * len / 2, H / 2 - Math.sin(a) * len / 2, W / 2 + Math.cos(a) * len / 2, H / 2 + Math.sin(a) * len / 2); }
      grad.addColorStop(0, bg.from || '#ffffff'); grad.addColorStop(1, bg.to || '#000000');
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
    } else {
      g.fillStyle = bg.color || '#000'; g.fillRect(0, 0, W, H);
      if (img) {
        const s1 = bg.fit === 'contain' ? Math.min(W / img.naturalWidth, H / img.naturalHeight) : Math.max(W / img.naturalWidth, H / img.naturalHeight);
        const dw = img.naturalWidth * s1, dh = img.naturalHeight * s1;
        if (bg.blur) g.filter = `blur(${bg.blur}px)`;
        g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        g.filter = 'none';
        if (bg.dim) { g.globalAlpha = bg.dim; g.fillStyle = bg.dimColor || '#000'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
      }
    }
    slide.background = { data: canvasData(c, 'image/jpeg', 0.9) };
  },
  common(e) {
    const b = elBox(e);
    const o = { x: inch(b.x), y: inch(b.y), w: inch(b.w), h: inch(b.h), objectName: 'oh-' + e.id };
    if (e.rot) o.rotate = ((e.rot % 360) + 360) % 360;
    if (e.flipH) o.flipH = true;
    if (e.flipV) o.flipV = true;
    if (e.link) o.hyperlink = this.link(e.link);
    return o;
  },
  link(l) {
    if (l.startsWith('slide:')) { const i = Editor.doc.slides.findIndex((s) => s.id === l.slice(6)); return i >= 0 ? { slide: i + 1 } : undefined; }
    return { url: l };
  },
  shadow(sh) {
    if (!sh?.on) return undefined;
    return { type: 'outer', color: hx(sh.color || '#000000'), blur: Math.round((sh.blur ?? 20) / 2), offset: Math.round(Math.hypot(sh.x ?? 6, sh.y ?? 10) / 2), angle: Math.round(Math.atan2(sh.y ?? 10, sh.x ?? 6) / DEG), opacity: sh.opacity ?? 0.35 };
  },
  async element(pptx, slide, e, doc, slideIndex, deckId, list) {
    const o = this.common(e);
    const transp = e.opacity != null && e.opacity < 1 ? Math.round((1 - e.opacity) * 100) : 0;
    switch (e.type) {
      case 'text': {
        const runs = htmlToRuns(e.html, e.style, transp);
        const opts = { ...o, ...this.textBox(e) };
        if (e.fill && e.fill.type === 'solid') opts.fill = { color: hx(e.fill.color), transparency: transp || undefined };
        if (e.fill && e.fill.type !== 'solid' && e.fill.type !== 'none') return this.raster(slide, e, o, deckId, slideIndex);
        if (e.fill && e.radius) { opts.shape = 'roundRect'; opts.rectRadius = inch(e.radius); }
        if (e.stroke?.width) opts.line = { color: hx(e.stroke.color), width: e.stroke.width / 2 };
        slide.addText(runs, opts);
        return;
      }
      case 'shape': {
        const kind = PPT_SHAPES[e.shape];
        const grad = e.fill && (e.fill.type === 'linear' || e.fill.type === 'radial');
        if (!kind || grad) {
          // drawn as a picture, with its words on top as real text
          await this.raster(slide, { ...e, html: '' }, o, deckId, slideIndex, true);
          if (e.html && htmlToText(e.html).trim()) slide.addText(htmlToRuns(e.html, e.style, transp), { ...o, objectName: 'oh-t-' + e.id, ...this.textBox(e) });
          return;
        }
        const opts = { ...o, shape: kind, fill: e.fill?.type === 'none' ? { type: 'none' } : { color: hx(e.fill?.color || '#8b5cf6'), transparency: transp || undefined } };
        if (e.stroke?.width) opts.line = { color: hx(e.stroke.color), width: e.stroke.width / 2, dashType: e.stroke.dash === 'dash' ? 'dash' : e.stroke.dash === 'dot' ? 'sysDot' : 'solid' };
        else opts.line = { type: 'none' };
        if (e.shape === 'roundRect') opts.rectRadius = inch(Math.min(e.radius || 0, Math.min(e.w, e.h) / 2));
        if (e.shape === 'pill') opts.rectRadius = inch(Math.min(e.w, e.h) / 2);
        if (e.shadow?.on) opts.shadow = this.shadow(e.shadow);
        if (e.html && htmlToText(e.html).trim()) slide.addText(htmlToRuns(e.html, e.style, transp), { ...opts, ...this.textBox(e) });
        else slide.addShape(kind, opts);
        return;
      }
      case 'line': {
        let { x1, y1, x2, y2 } = e;
        let start = e.start, end = e.end;
        if (x2 < x1 || (x2 === x1 && y2 < y1)) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; [start, end] = [end, start]; }
        const b = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(0.5, Math.abs(x2 - x1)), h: Math.max(0.5, Math.abs(y2 - y1)) };
        const at = (k) => (k === 'arrow' ? 'triangle' : k === 'dot' ? 'oval' : undefined);
        slide.addShape('line', {
          x: inch(b.x), y: inch(b.y), w: inch(b.w), h: inch(b.h), flipV: y2 < y1 || undefined, objectName: 'oh-' + e.id,
          line: { color: hx(e.stroke?.color), width: (e.stroke?.width || 4) / 2, dashType: e.stroke?.dash === 'dash' ? 'dash' : e.stroke?.dash === 'dot' ? 'sysDot' : 'solid', beginArrowType: at(start), endArrowType: at(end), transparency: transp || undefined },
        });
        return;
      }
      case 'image': {
        if (!e.media) return;
        const data = await bakeImage(e);
        const opts = { ...o, data };
        if (e.shadow?.on) opts.shadow = this.shadow(e.shadow);
        if (transp) opts.transparency = transp;
        slide.addImage(opts);
        return;
      }
      case 'video': {
        const m = Media.get(e.media);
        if (!m) return;
        const ext = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }[m.mime] || 'mp4';
        const cover = await videoPoster(m).catch(() => null);
        slide.addMedia({ ...o, type: 'video', data: await bytesToB64(m.bytes, m.mime), extn: ext, cover: cover || undefined });
        return;
      }
      case 'table': {
        const st = e.style;
        const rows = e.cells.map((row, r) => row.map((c) => {
          const head = st.header && r === 0;
          const fill = c.fill || (head ? st.headerFill : (st.band && r % 2 === 0 && r > 0 ? st.bandFill : st.fill));
          return { text: htmlToRuns(c.html, { ...defaultTextStyle(), font: st.font, size: st.size, color: c.color || (head ? st.headerColor : st.color), weight: head ? 700 : 400, align: c.align || st.align }, 0), options: { fill: fill ? { color: hx(fill) } : undefined, valign: 'middle' } };
        }));
        slide.addTable(rows, { x: o.x, y: o.y, w: o.w, colW: e.colW.map((f) => inch(f * e.w)), rowH: e.cells.map(() => inch(e.h / e.cells.length)), border: { type: (st.borderW ?? 2) ? 'solid' : 'none', pt: (st.borderW ?? 2) / 2, color: hx(st.border || '#dddddd') }, fontFace: st.font, fontSize: st.size, color: hx(st.color), margin: [(st.size || 18) * 0.45, (st.size || 18) * 0.45, (st.size || 18) * 0.3, (st.size || 18) * 0.3], objectName: 'oh-' + e.id });
        return;
      }
      case 'chart': {
        const pie = e.chart === 'pie' || e.chart === 'doughnut';
        const type = { column: 'bar', bar: 'bar', line: 'line', area: 'area', pie: 'pie', doughnut: 'doughnut' }[e.chart] || 'bar';
        const data = (pie ? e.series.slice(0, 1) : e.series).map((s) => ({ name: s.name, labels: e.cats, values: s.values.map((v) => +v || 0) }));
        const st = e.style || {};
        const colors = pie ? e.cats.map((_, i) => hx(e.series[0]?.colors?.[i] || CHART_COLORS[i % CHART_COLORS.length])) : e.series.map((s, i) => hx(s.color || CHART_COLORS[i % CHART_COLORS.length]));
        const fs = Math.max(6, Math.round(st.size || 14));
        slide.addChart(type, data, {
          ...o, barDir: e.chart === 'bar' ? 'bar' : 'col', barGrouping: 'clustered', chartColors: colors,
          showLegend: st.legend !== false, legendPos: 'b', legendFontSize: fs, legendFontFace: st.font, legendColor: hx(st.color),
          showValue: !!st.labels && !pie, showPercent: !!st.labels && pie, dataLabelColor: pie ? 'FFFFFF' : hx(st.color), dataLabelFontSize: fs,
          catAxisLabelColor: hx(st.color), valAxisLabelColor: hx(st.color), catAxisLabelFontSize: fs, valAxisLabelFontSize: fs, catAxisLabelFontFace: st.font, valAxisLabelFontFace: st.font,
          valGridLine: st.grid === false ? { style: 'none' } : { color: 'D9D9D9', size: 0.75 }, catGridLine: { style: 'none' },
          holeSize: 55, lineSize: 3, lineDataSymbolSize: 8,
        });
        return;
      }
      case 'icon': {
        const data = await bakeIcon(e);
        slide.addImage({ ...o, data, transparency: transp || undefined });
        return;
      }
      default: return;
    }
  },
  textBox(e) {
    const st = e.style || defaultTextStyle();
    const pad = typeof e.pad === 'number' ? e.pad / 2 : 0;
    const o = {
      fontFace: st.font, fontSize: st.size, color: hx(st.color), align: st.align === 'justify' ? 'justify' : st.align || 'left', valign: st.valign === 'middle' ? 'middle' : st.valign === 'bottom' ? 'bottom' : 'top',
      lineSpacingMultiple: Math.round((st.lh || 1.25) * 100) / 100, charSpacing: st.ls ? Math.round(st.ls * st.size * 10) / 10 : undefined,
      margin: [pad, pad, pad, pad], wrap: true, fit: e.autoH ? 'resize' : 'none', bold: st.weight >= 600, italic: !!st.italic,
    };
    const fx = st.fx || {};
    if (fx.shadow?.on) o.shadow = { type: 'outer', color: hx(fx.shadow.color || '#000000'), blur: Math.round((fx.shadow.blur ?? 12) / 2), offset: Math.round(Math.hypot(fx.shadow.x ?? 4, fx.shadow.y ?? 6) / 2), angle: Math.round(Math.atan2(fx.shadow.y ?? 6, fx.shadow.x ?? 4) / DEG), opacity: fx.shadow.opacity ?? 0.45 };
    if (fx.outline?.on) o.outline = { color: hx(fx.outline.color || '#000000'), size: (fx.outline.width ?? 3) / 2 };
    if (fx.glow?.on) o.glow = { size: Math.round((fx.glow.blur ?? 18) / 2), opacity: fx.glow.opacity ?? 0.6, color: hx(fx.glow.color || '#c084fc') };
    return o;
  },
  async raster(slide, e, o, deckId, slideIndex) {
    const bytes = await Native.renderImage({ deckId, slide: slideIndex, el: e.id, scale: 2, format: 'png', noText: !e.html });
    if (!bytes) return;
    slide.addImage({ ...o, data: await bytesToB64(bytes, 'image/png') });
  },
  /* transitions, auto-advance and entrance/exit animations, written into the slides' XML */
  async addMotion(bytes, slides) {
    const needs = slides.some((s) => (s.transition && s.transition.type !== 'none') || s.advance || (s.anims || []).length);
    if (!needs) return bytes;
    const zip = await JSZip.loadAsync(bytes);
    for (let k = 0; k < slides.length; k++) {
      const s = slides[k];
      const path = `ppt/slides/slide${k + 1}.xml`;
      const f = zip.file(path);
      if (!f) continue;
      let xml = await f.async('string');
      let extra = transitionXml(s);
      try { extra += timingXml(s, xml); } catch (err) { console.warn('Animations not exported for a slide', err); }
      if (extra) { xml = xml.replace('</p:sld>', extra + '</p:sld>'); zip.file(path, xml); }
    }
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  },
};
function transitionXml(s) {
  const t = s.transition || {};
  if ((!t.type || t.type === 'none') && !s.advance) return '';
  const dur = t.dur || 600;
  const spd = dur < 500 ? 'fast' : dur < 1000 ? 'med' : 'slow';
  const dir = { left: 'l', right: 'r', top: 'u', bottom: 'd' }[t.dir || 'left'] || 'l';
  const body = { fade: '<p:fade/>', dissolve: '<p:fade thruBlk="1"/>', push: `<p:push dir="${dir}"/>`, wipe: `<p:wipe dir="${dir}"/>`, cover: `<p:cover dir="${dir}"/>`, uncover: `<p:pull dir="${dir}"/>`, zoom: '<p:zoom/>', flip: '<p:fade/>', blur: '<p:fade/>' }[t.type] || '';
  return `<p:transition spd="${spd}"${s.advance ? ` advTm="${Math.round(s.advance * 1000)}"` : ''}>${body}</p:transition>`;
}
/* PowerPoint animation XML for entrance and exit effects (emphasis effects stay in Oholio Slides) */
function timingXml(s, slideXml) {
  const anims = animSequence(s).filter((a) => a.kind === 'in' || a.kind === 'out');
  if (!anims.length) return '';
  const spidOf = (elId) => { const m = new RegExp(`<p:cNvPr id="(\\d+)" name="oh-${elId.replace(/[^a-z0-9]/gi, '')}"`).exec(slideXml); return m ? m[1] : null; };
  let id = 3;
  const groups = [];
  for (const a of anims) {
    const spid = spidOf(a.el);
    if (!spid) continue;
    if (!groups.length || a.start === 'click') groups.push({ auto: !groups.length && a.start !== 'click', items: [] });
    groups[groups.length - 1].items.push({ a, spid });
  }
  if (!groups.length) return '';
  const dirSub = { left: 8, right: 2, top: 1, bottom: 4 };
  const effect = (a, spid) => {
    const dur = Math.max(1, a.dur || 600);
    const into = a.kind === 'in';
    const vis = (when, val) => `<p:set><p:cBhvr><p:cTn id="${id++}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${when}"/></p:stCondLst></p:cTn><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${val}"/></p:to></p:set>`;
    const filter = (f) => `<p:animEffect transition="${into ? 'in' : 'out'}" filter="${f}"><p:cBhvr><p:cTn id="${id++}" dur="${dur}"/><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl></p:cBhvr></p:animEffect>`;
    let preset = 10, sub = 0, inner;
    const d = a.dir || 'left';
    if (a.effect === 'appear' || a.effect === 'disappear') { preset = 1; inner = into ? vis(0, 'visible') : vis(0, 'hidden'); }
    else if (a.effect === 'wipe') { preset = 22; sub = dirSub[d] || 8; const wd = { left: 'right', right: 'left', top: 'down', bottom: 'up' }[d]; inner = (into ? vis(0, 'visible') : '') + filter(`wipe(${wd})`) + (into ? '' : vis(dur - 1, 'hidden')); }
    else if ((a.effect === 'fly' || a.effect === 'slide') && into) {
      preset = 2; sub = dirSub[d] || 8;
      const from = { left: ['0-#ppt_w/2', '#ppt_y'], right: ['1+#ppt_w/2', '#ppt_y'], top: ['#ppt_x', '0-#ppt_h/2'], bottom: ['#ppt_x', '1+#ppt_h/2'] }[d];
      const prop = (attr, f, t) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${id++}" dur="${dur}" fill="hold"/><p:tgtEl><p:spTgt spid="${spid}"/></p:tgtEl><p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="${f}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${t}"/></p:val></p:tav></p:tavLst></p:anim>`;
      inner = vis(0, 'visible') + prop('ppt_x', from[0], '#ppt_x') + prop('ppt_y', from[1], '#ppt_y');
    } else { preset = 10; inner = (into ? vis(0, 'visible') : '') + filter('fade') + (into ? '' : vis(dur - 1, 'hidden')); }
    return { preset, sub, inner, dur };
  };
  let outer = '';
  groups.forEach((g, gi) => {
    let t = 0, prevStart = 0, prevEnd = 0;
    const pars = [];
    g.items.forEach((it, i) => {
      const a = it.a;
      let st = 0;
      if (i > 0 && a.start !== 'enter') st = a.start === 'with' ? prevStart : prevEnd;
      st += a.delay || 0;
      const ef = effect(a, it.spid);
      const node = i === 0 ? (g.auto ? (a.start === 'after' ? 'afterEffect' : 'withEffect') : 'clickEffect') : (a.start === 'with' || a.start === 'enter') ? 'withEffect' : 'afterEffect';
      pars.push({ st, xml: `<p:par><p:cTn id="${id++}" presetID="${ef.preset}" presetClass="${a.kind === 'in' ? 'entr' : 'exit'}" presetSubtype="${ef.sub}" fill="hold" nodeType="${node}"><p:stCondLst><p:cond delay="${st}"/></p:stCondLst><p:childTnLst>${ef.inner}</p:childTnLst></p:cTn></p:par>` });
      prevStart = st; prevEnd = Math.max(prevEnd, st + ef.dur); t = Math.max(t, prevEnd);
    });
    const inner = `<p:par><p:cTn id="${id++}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${pars.map((p) => p.xml).join('')}</p:childTnLst></p:cTn></p:par>`;
    outer += `<p:par><p:cTn id="${id++}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>${g.auto && gi === 0 ? '<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>' : ''}</p:stCondLst><p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par>`;
  });
  // the ids must count up in document order, so number them afresh
  let n = 2;
  outer = outer.replace(/<p:cTn id="\d+"/g, () => `<p:cTn id="${++n}"`);
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${outer}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}

/* rich text → PowerPoint text runs */
function htmlToRuns(html, st, transp = 0) {
  st = st || defaultTextStyle();
  const d = document.createElement('div');
  d.innerHTML = html || '<p></p>';
  const paras = $$(':scope > p', d);
  if (!paras.length) paras.push(d);
  const runs = [];
  const caps = st.caps === 'upper' ? (t) => t.toUpperCase() : st.caps === 'lower' ? (t) => t.toLowerCase() : (t) => t;
  paras.forEach((p, pi) => {
    const pr = [];
    const walk = (n, inh) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { if (c.textContent) pr.push({ text: caps(c.textContent), options: { ...inh } }); continue; }
        if (c.nodeType !== 1) continue;
        if (c.tagName === 'BR') { pr.push({ text: '', options: { ...inh, softBreakBefore: true } }); continue; }
        const o = { ...inh };
        const cs = c.style || {};
        if (c.tagName === 'B' || c.tagName === 'STRONG') o.bold = true;
        if (c.tagName === 'I' || c.tagName === 'EM') o.italic = true;
        if (c.tagName === 'U') o.underline = { style: 'sng' };
        if (c.tagName === 'S' || c.tagName === 'STRIKE') o.strike = 'sngStrike';
        if (cs.fontWeight) o.bold = +cs.fontWeight >= 600 || cs.fontWeight === 'bold';
        if (cs.fontStyle) o.italic = cs.fontStyle === 'italic';
        if (cs.textDecoration || cs.textDecorationLine) { const td = cs.textDecoration || cs.textDecorationLine; if (/underline/.test(td)) o.underline = { style: 'sng' }; if (/line-through/.test(td)) o.strike = 'sngStrike'; }
        if (cs.color) { const h = normHex(cs.color); if (h) o.color = hx(h); }
        if (cs.fontFamily) o.fontFace = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
        if (cs.fontSize) { const px = parseFloat(cs.fontSize); if (px) o.fontSize = Math.round((px / PT) * 10) / 10; }
        if (c.tagName === 'A' && c.getAttribute('href')) o.hyperlink = { url: c.getAttribute('href') };
        walk(c, o);
      }
    };
    walk(p, { color: hx(st.color), fontFace: st.font, fontSize: st.size, bold: st.weight >= 600, italic: !!st.italic, underline: st.underline ? { style: 'sng' } : undefined, strike: st.strike ? 'sngStrike' : undefined, transparency: transp || undefined });
    if (!pr.length) pr.push({ text: '', options: { color: hx(st.color), fontSize: st.size, fontFace: st.font } });
    const b = p.dataset?.b, lvl = +(p.dataset?.l || 0);
    const first = pr[0].options;
    first.align = st.align === 'justify' ? 'justify' : st.align || 'left';
    if (b === 'bullet') first.bullet = { indent: Math.round(st.size * 1.1) };
    if (b === 'number') first.bullet = { type: 'number', indent: Math.round(st.size * 1.4) };
    if (lvl) first.indentLevel = lvl;
    if (!b) first.bullet = false;
    if (pi < paras.length - 1) pr[pr.length - 1].options.breakLine = true;
    runs.push(...pr);
  });
  return runs;
}
/* a picture as it looks in its frame: crop, shape, adjustments, border */
async function bakeImage(e) {
  const m = Media.get(e.media);
  const img = await loadImg(m.url);
  const L = imageLayout(e, { w: img.naturalWidth || m.w, h: img.naturalHeight || m.h });
  const k = clamp(1 / L.scale, 1, 3000 / Math.max(e.w, e.h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(e.w * k)); c.height = Math.max(1, Math.round(e.h * k));
  const g = c.getContext('2d');
  g.scale(k, k);
  const masked = (e.mask && e.mask !== 'none') || e.radius;
  let path = null;
  if (e.mask && e.mask !== 'none') path = new Path2D(shapePath(e.mask, e.w, e.h, { radius: e.radius || Math.min(e.w, e.h) * 0.12 }));
  else if (e.radius) path = new Path2D(roundRectPath(e.w, e.h, e.radius));
  if (path) { g.save(); g.clip(path); }
  const f = e.filter || {};
  const fc = imageFilterCss({ ...f, blur: f.blur ? f.blur : 0 });
  if (fc) g.filter = fc;
  g.drawImage(img, L.left, L.top, L.width, L.height);
  g.filter = 'none';
  if (f.tint) { g.globalAlpha = f.tintA ?? 0.35; g.fillStyle = f.tint; g.fillRect(0, 0, e.w, e.h); g.globalAlpha = 1; }
  if (e.stroke?.width) {
    g.lineWidth = e.stroke.width * 2; g.strokeStyle = e.stroke.color;
    g.stroke(path || new Path2D(`M0 0H${e.w}V${e.h}H0Z`));
  }
  if (path) g.restore();
  const png = masked || /png|gif|svg|webp/.test(m.mime);
  return canvasData(c, png ? 'image/png' : 'image/jpeg', 0.92);
}
async function bakeIcon(e) {
  const [vw, vh] = e.vb || [24, 24];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${Math.round(e.w * 2)}" height="${Math.round(e.h * 2)}" preserveAspectRatio="none" color="${esc(e.color || '#000')}" style="color:${esc(e.color || '#000')}">${e.body || ''}</svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = await loadImg(url);
    const c = document.createElement('canvas'); c.width = Math.round(e.w * 2); c.height = Math.round(e.h * 2);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return canvasData(c);
  } finally { URL.revokeObjectURL(url); }
}
async function videoPoster(m) {
  const v = document.createElement('video');
  v.muted = true; v.src = m.url; v.preload = 'auto';
  await new Promise((r, j) => { v.onloadeddata = r; v.onerror = j; setTimeout(r, 5000); });
  v.currentTime = Math.min(0.5, (v.duration || 1) / 4);
  await new Promise((r) => { v.onseeked = r; setTimeout(r, 3000); });
  const c = document.createElement('canvas'); c.width = v.videoWidth || 1280; c.height = v.videoHeight || 720;
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

/* ---------- the hidden drawing windows (thumbnails, phone remote, pictures, PDFs) ---------- */
const RenderHost = {
  deck: null, deckId: null, ver: -1,
  async ensure(deckId, ver) {
    if (this.deckId === deckId && this.ver === ver && this.deck) return this.deck;
    const d = await Native.deckGet(deckId);
    if (!d) throw new Error('Presentation not loaded');
    Media.clear();
    Media.load(d.media, true);
    await Media.measureAll();
    this.deck = normalizeDoc(JSON.parse(d.json));
    this.deckId = deckId; this.ver = d.ver;
    await ensureDocFonts(this.deck);
    return this.deck;
  },
  init() {
    document.body.classList.add('mode-render');
    const root = $('#renderRoot');
    root.hidden = false;
    window.renderJob = async (job) => {
      try {
        const doc = await this.ensure(job.deckId, job.ver);
        const s = doc.slides[clamp(job.slide | 0, 0, doc.slides.length - 1)];
        root.innerHTML = '';
        root.style.background = 'transparent';
        if (job.el) {
          const e = s.els.find((x) => x.id === job.el);
          if (!e) return { error: 'Element not found' };
          const c = deepClone(e);
          c.rot = 0; c.flipH = false; c.flipV = false; c.opacity = 1;
          if (job.noText) c.html = '';
          const b = elBox(c);
          moveEl(c, -b.x, -b.y);
          const sc = job.scale || 2;
          const wrap = el('div', { class: 'render-el' });
          Object.assign(wrap.style, { width: b.w + 'px', height: b.h + 'px', transform: `scale(${sc})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 });
          wrap.append(renderEl(c, doc, {}));
          root.append(wrap);
          await settleSlide(wrap);
          return { w: b.w * sc, h: b.h * sc };
        }
        const W = job.width || doc.size.w, sc = W / doc.size.w, H = Math.round(doc.size.h * sc);
        const node = renderSlide(s, doc, { render: true });
        node.style.transform = `scale(${sc})`;
        node.style.transformOrigin = '0 0';
        root.append(node);
        await settleSlide(node);
        return { w: W, h: H };
      } catch (err) { return { error: String(err.message || err) }; }
    };
    window.renderSettle = () => nextFrame().then(() => true);
    // the picture Finder shows for a presentation: its first slide, with the app's icon in the corner
    window.iconJob = async ({ src, badge, size = 512 }) => {
      const load = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('picture')); i.src = u; });
      const [img, b] = await Promise.all([load(src), load(badge)]);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const pad = size * 0.06, max = size - pad * 2, ratio = img.width / img.height;
      let w = max, h = max / ratio;
      if (h > max) { h = max; w = max * ratio; }
      const x = (size - w) / 2, y = Math.max(pad * 0.5, (size - h) / 2 - size * 0.02), rad = size * 0.022;
      g.save(); g.shadowColor = 'rgba(20, 10, 50, 0.3)'; g.shadowBlur = size * 0.035; g.shadowOffsetY = size * 0.012;
      g.beginPath(); g.roundRect(x, y, w, h, rad); g.fillStyle = '#ffffff'; g.fill(); g.restore();
      g.save(); g.beginPath(); g.roundRect(x, y, w, h, rad); g.clip(); g.drawImage(img, x, y, w, h); g.restore();
      g.beginPath(); g.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, rad); g.strokeStyle = 'rgba(0, 0, 0, 0.14)'; g.lineWidth = Math.max(1, size / 256); g.stroke();
      const bs = size * 0.2;
      g.drawImage(b, Math.min(size - bs, x + w - bs * 0.78), Math.min(size - bs, y + h - bs * 0.78), bs, bs);
      return c.toDataURL('image/png');
    };
  },
  initPdf() {
    document.body.classList.add('mode-render', 'mode-pdf');
    const root = $('#renderRoot');
    root.hidden = false;
    window.pdfJob = async (job) => {
      try {
        const d = await Native.deckGet(job.deckId);
        Media.load(d.media, true);
        await Media.measureAll();
        const doc = normalizeDoc(JSON.parse(d.json));
        await ensureDocFonts(doc);
        const W = doc.size.w, H = doc.size.h;
        document.head.append(el('style', {}, `@page { size: ${W}px ${H}px; margin: 0 } html, body { width: ${W}px; background: #fff; }`));
        root.innerHTML = '';
        for (const i of job.slides || []) {
          const s = doc.slides[i];
          if (!s) continue;
          const page = el('div', { class: 'pdf-page', style: { width: W + 'px', height: H + 'px' } }, renderSlide(s, doc, { render: true }));
          root.append(page);
        }
        await settleSlide(root, 15000);
        return { pages: root.children.length };
      } catch (err) { return { error: String(err.message || err) }; }
    };
  },
};
