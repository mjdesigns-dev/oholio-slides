/* Oholio Slides — animations for things on a slide, and transitions between slides */
'use strict';

const EASE = { smooth: 'cubic-bezier(.22,.8,.24,1)', inOut: 'cubic-bezier(.65,0,.35,1)', back: 'cubic-bezier(.34,1.56,.64,1)', in: 'cubic-bezier(.55,0,1,.45)', linear: 'linear' };
const DIRS = [{ id: 'left', name: 'From left' }, { id: 'right', name: 'From right' }, { id: 'top', name: 'From top' }, { id: 'bottom', name: 'From bottom' }];

/* Each effect gives keyframes for the element's animation layer. d = direction, c = context (box, slide size) */
const EFFECTS = {
  in: {
    appear: { name: 'Appear', dur: 1, kf: () => [{ opacity: 0 }, { opacity: 1 }], ease: 'steps(1, start)' },
    fade: { name: 'Fade', kf: () => [{ opacity: 0 }, { opacity: 1 }] },
    rise: { name: 'Rise', kf: (d, c) => [{ opacity: 0, transform: `translateY(${c.u * 6}px)` }, { opacity: 1, transform: 'none' }] },
    slide: { name: 'Slide', dirs: true, kf: (d, c) => [{ opacity: 0, transform: shift(d, c.u * 8) }, { opacity: 1, transform: 'none' }] },
    fly: { name: 'Fly in', dirs: true, kf: (d, c) => [{ transform: offSlide(d, c) }, { transform: 'none' }], ease: EASE.smooth },
    zoom: { name: 'Zoom', kf: () => [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }] },
    pop: { name: 'Pop', kf: () => [{ opacity: 0, transform: 'scale(.2)', offset: 0 }, { opacity: 1, transform: 'scale(1.08)', offset: 0.7 }, { opacity: 1, transform: 'none', offset: 1 }], ease: EASE.smooth },
    wipe: { name: 'Wipe', dirs: true, kf: (d) => [{ clipPath: wipeFrom(d) }, { clipPath: 'inset(0 0 0 0)' }], ease: EASE.inOut },
    blur: { name: 'Blur', kf: () => [{ opacity: 0, filter: 'blur(24px)' }, { opacity: 1, filter: 'blur(0)' }] },
    drop: { name: 'Drop', kf: (d, c) => [{ opacity: 0, transform: `translateY(${-c.u * 30}px)`, offset: 0 }, { opacity: 1, transform: `translateY(${c.u * 2}px)`, offset: 0.65 }, { transform: `translateY(${-c.u * 1}px)`, offset: 0.82 }, { opacity: 1, transform: 'none', offset: 1 }], ease: 'ease-out' },
    spin: { name: 'Spin', kf: () => [{ opacity: 0, transform: 'rotate(-200deg) scale(.3)' }, { opacity: 1, transform: 'none' }] },
    stomp: { name: 'Stomp', kf: () => [{ opacity: 0, transform: 'scale(2.2)', offset: 0 }, { opacity: 1, transform: 'scale(.94)', offset: 0.6 }, { transform: 'none', offset: 1 }], ease: 'ease-out' },
    typewriter: { name: 'Typewriter', textOnly: true, special: 'type' },
  },
  emph: {
    pulse: { name: 'Pulse', kf: () => [{ transform: 'none' }, { transform: 'scale(1.08)' }, { transform: 'none' }], ease: EASE.inOut },
    grow: { name: 'Grow', kf: () => [{ transform: 'none' }, { transform: 'scale(1.25)', offset: 0.4 }, { transform: 'scale(1.25)', offset: 0.6 }, { transform: 'none' }], ease: EASE.inOut },
    shake: { name: 'Shake', kf: (d, c) => { const a = c.u * 1.2; return [0, -a, a, -a, a, -a / 2, a / 2, 0].map((x) => ({ transform: `translateX(${x}px)` })); }, ease: 'linear' },
    wiggle: { name: 'Wiggle', kf: () => [0, -6, 6, -5, 5, -2, 0].map((r) => ({ transform: `rotate(${r}deg)` })), ease: 'linear' },
    bounce: { name: 'Bounce', kf: (d, c) => [{ transform: 'none' }, { transform: `translateY(${-c.u * 4}px)`, offset: 0.3 }, { transform: 'none', offset: 0.55 }, { transform: `translateY(${-c.u * 1.6}px)`, offset: 0.75 }, { transform: 'none' }], ease: 'ease-out' },
    spin: { name: 'Spin', kf: () => [{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], ease: EASE.inOut },
    flash: { name: 'Flash', kf: () => [{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], ease: 'linear' },
    glow: { name: 'Glow', kf: () => [{ filter: 'drop-shadow(0 0 0 rgba(192,132,252,0))' }, { filter: 'drop-shadow(0 0 28px rgba(192,132,252,.95))' }, { filter: 'drop-shadow(0 0 0 rgba(192,132,252,0))' }], ease: EASE.inOut },
  },
  out: {
    disappear: { name: 'Disappear', dur: 1, kf: () => [{ opacity: 1 }, { opacity: 0 }], ease: 'steps(1, end)' },
    fade: { name: 'Fade', kf: () => [{ opacity: 1 }, { opacity: 0 }] },
    sink: { name: 'Sink', kf: (d, c) => [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${c.u * 6}px)` }] },
    slide: { name: 'Slide', dirs: true, kf: (d, c) => [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: shift(opp(d), c.u * 8) }] },
    fly: { name: 'Fly out', dirs: true, kf: (d, c) => [{ transform: 'none' }, { transform: offSlide(opp(d), c) }], ease: EASE.in },
    zoom: { name: 'Zoom', kf: () => [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.4)' }] },
    wipe: { name: 'Wipe', dirs: true, kf: (d) => [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: wipeFrom(opp(d)) }], ease: EASE.inOut },
    blur: { name: 'Blur', kf: () => [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(24px)' }] },
    spin: { name: 'Spin', kf: () => [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'rotate(200deg) scale(.3)' }] },
  },
};
const KIND_NAMES = { in: 'Entrance', emph: 'Emphasis', out: 'Exit' };
const START_NAMES = { enter: 'When the slide appears', click: 'On click', with: 'With previous', after: 'After previous' };
/* the order animations really play in: ones that start when the slide appears (with the With/After ones
   chained to them) come first, before anything that waits for a click */
function animSequence(slide) {
  const segs = [];
  let seg = null;
  for (const a of slide.anims || []) {
    if (!seg || a.start === 'click' || a.start === 'enter') { seg = { lead: a.start, items: [] }; segs.push(seg); }
    seg.items.push(a);
  }
  const first = segs.filter((sg, i) => sg.lead === 'enter' || (i === 0 && sg.lead !== 'click'));
  return [...first, ...segs.filter((sg) => !first.includes(sg))].flatMap((sg) => sg.items);
}
function opp(d) { return { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[d] || 'right'; }
function shift(d, n) { return d === 'right' ? `translateX(${n}px)` : d === 'top' ? `translateY(${-n}px)` : d === 'bottom' ? `translateY(${n}px)` : `translateX(${-n}px)`; }
function offSlide(d, c) {
  const b = c.box, W = c.W, H = c.H;
  if (d === 'right') return `translateX(${W - b.x + 40}px)`;
  if (d === 'top') return `translateY(${-(b.y + b.h + 40)}px)`;
  if (d === 'bottom') return `translateY(${H - b.y + 40}px)`;
  return `translateX(${-(b.x + b.w + 40)}px)`;
}
function wipeFrom(d) { return d === 'right' ? 'inset(0 0 0 100%)' : d === 'top' ? 'inset(0 0 100% 0)' : d === 'bottom' ? 'inset(100% 0 0 0)' : 'inset(0 100% 0 0)'; }
function effectDef(a) { return EFFECTS[a.kind]?.[a.effect] || null; }
function animLabel(a) { const d = effectDef(a); return d ? d.name : a.effect; }

/* play one animation on a drawn element; returns { done, finish } */
function playEffect(node, a, ctx) {
  const layer = node.querySelector(':scope > .el-a') || node;
  const def = effectDef(a);
  if (!def) return { done: Promise.resolve(), finish() {} };
  const dur = Math.max(1, def.dur ?? a.dur ?? 600);
  if (a.kind === 'in') layer.style.visibility = 'visible';
  if (def.special === 'type') return typewriter(node, layer, dur);
  const c = { box: ctx.box, W: ctx.W, H: ctx.H, u: ctx.u ?? Math.max(6, Math.min(ctx.W, ctx.H) / 100) };
  const anim = layer.animate(def.kf(a.dir || 'left', c), { duration: dur, easing: def.ease || EASE.smooth, fill: 'both' });
  const done = anim.finished.catch(() => null).then(() => {
    if (a.kind === 'out') layer.style.visibility = 'hidden';
    try { anim.cancel(); } catch (_) { /* finished */ }
  });
  return { done, finish() { try { anim.finish(); } catch (_) { /* gone */ } } };
}
function typewriter(node, layer, dur) {
  const host = node.querySelector('.tx-in');
  if (!host) return { done: Promise.resolve(), finish() {} };
  const original = host.innerHTML;
  const spans = [];
  const walk = (n) => {
    for (const ch of [...n.childNodes]) {
      if (ch.nodeType === 3) {
        const frag = document.createDocumentFragment();
        for (const c of ch.textContent) { const s = document.createElement('span'); s.textContent = c; s.style.opacity = '0'; spans.push(s); frag.append(s); }
        ch.replaceWith(frag);
      } else if (ch.nodeType === 1) walk(ch);
    }
  };
  walk(host);
  let stopped = false, resolve;
  const done = new Promise((r) => { resolve = r; });
  const per = Math.max(12, Math.min(90, (dur * 1.6) / Math.max(1, spans.length)));
  let i = 0;
  const tick = () => {
    if (stopped) return;
    if (i >= spans.length) { host.innerHTML = original; resolve(); return; }
    spans[i++].style.opacity = '1';
    setTimeout(tick, per);
  };
  tick();
  return { done, finish() { stopped = true; host.innerHTML = original; resolve(); } };
}

/* ---------- build steps: which animations play on each click ----------
   Groups: the first one is "auto" when the slide's first animation isn't On click (it plays when the slide
   appears). Inside a group, With previous starts with the one before, After previous starts when it ends. */
function buildSteps(slide) {
  const groups = [];
  let g = null;
  for (const a of animSequence(slide)) {
    if (!slide.els.some((e) => e.id === a.el && !e.hidden)) continue;
    const def = effectDef(a);
    if (!def) continue;
    if (!g || a.start === 'click') { g = { auto: !groups.length && a.start !== 'click', items: [], end: 0, _ps: 0, _pe: 0 }; groups.push(g); }
    const dur = def.dur ?? a.dur ?? 600;
    let st = 0;
    if (!g.items.length || a.start === 'enter') st = 0;
    else if (a.start === 'with') st = g._ps;
    else if (a.start === 'after') st = g._pe;
    st += a.delay || 0;
    g.items.push({ a, at: st, dur });
    g._ps = st; g._pe = Math.max(g._pe, st + dur);
    g.end = Math.max(g.end, st + dur);
  }
  return groups;
}
/* whether each element shows after k groups have played */
function visibilityAfter(slide, groups, k) {
  const vis = {};
  for (const e of slide.els) vis[e.id] = true;
  // elements whose first animation is an entrance start hidden
  const first = {};
  for (const gr of groups) for (const it of gr.items) if (!(it.a.el in first)) first[it.a.el] = it.a.kind;
  for (const [id, kind] of Object.entries(first)) if (kind === 'in') vis[id] = false;
  for (let i = 0; i < Math.min(k, groups.length); i++) for (const it of groups[i].items) { if (it.a.kind === 'in') vis[it.a.el] = true; if (it.a.kind === 'out') vis[it.a.el] = false; }
  return vis;
}
function applyVisibility(slideNode, vis) {
  for (const n of $$('.slide-els > .el', slideNode)) {
    const layer = n.querySelector(':scope > .el-a');
    if (layer) layer.style.visibility = vis[n.dataset.id] === false ? 'hidden' : 'visible';
  }
}
/* play one group; returns { done, finish } */
function playGroup(slideNode, slide, doc, group) {
  const timers = [], running = [];
  let resolve, finished = false;
  const done = new Promise((r) => { resolve = r; });
  const W = doc.size.w, H = doc.size.h;
  let left = group.items.length;
  if (!left) resolve();
  for (const it of group.items) {
    const node = slideNode.querySelector(`.slide-els > .el[data-id="${CSS.escape(it.a.el)}"]`);
    const e = slide.els.find((x) => x.id === it.a.el);
    const start = () => {
      if (finished) return;
      if (!node || !e) { if (--left === 0) resolve(); return; }
      const r = playEffect(node, it.a, { box: elBox(e), W, H });
      running.push(r);
      r.done.then(() => { if (--left === 0) resolve(); });
    };
    if (it.at > 0) timers.push(setTimeout(start, it.at)); else start();
  }
  return {
    done,
    finish() {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      running.forEach((r) => r.finish());
      resolve();
    },
  };
}

/* ---------- slide transitions ---------- */
const TRANSITIONS = [
  { id: 'none', name: 'None' }, { id: 'fade', name: 'Fade' }, { id: 'dissolve', name: 'Fade through black' }, { id: 'push', name: 'Push', dirs: true },
  { id: 'wipe', name: 'Wipe', dirs: true }, { id: 'cover', name: 'Cover', dirs: true }, { id: 'uncover', name: 'Uncover', dirs: true },
  { id: 'zoom', name: 'Zoom' }, { id: 'flip', name: 'Flip' }, { id: 'blur', name: 'Blur' },
];
/* oldN and newN are stacked full-size layers; newN is on top */
function runTransition(oldN, newN, t, reverse = false) {
  const type = t?.type || 'none';
  const dur = Math.max(60, t?.dur || 600);
  let d = t?.dir || 'left';
  if (reverse) d = opp(d);
  const tr = (dir, pct) => (dir === 'left' ? `translateX(${pct}%)` : dir === 'right' ? `translateX(${-pct}%)` : dir === 'top' ? `translateY(${pct}%)` : `translateY(${-pct}%)`);
  const anims = [];
  const opt = { duration: dur, easing: EASE.inOut, fill: 'both' };
  if (!oldN || type === 'none') return { done: Promise.resolve(), finish() {} };
  switch (type) {
    case 'fade': anims.push(newN.animate([{ opacity: 0 }, { opacity: 1 }], opt)); break;
    case 'dissolve':
      anims.push(oldN.animate([{ opacity: 1 }, { opacity: 0 }, { opacity: 0 }], opt));
      anims.push(newN.animate([{ opacity: 0 }, { opacity: 0 }, { opacity: 1 }], opt)); break;
    case 'push':
      anims.push(oldN.animate([{ transform: 'none' }, { transform: tr(d, -100) }], opt));
      anims.push(newN.animate([{ transform: tr(d, 100) }, { transform: 'none' }], opt)); break;
    case 'wipe': anims.push(newN.animate([{ clipPath: wipeFrom(opp(d)).replace(/100%/, '100%') }, { clipPath: 'inset(0 0 0 0)' }], opt)); break;
    case 'cover': anims.push(newN.animate([{ transform: tr(d, 100) }, { transform: 'none' }], opt)); break;
    case 'uncover':
      newN.style.zIndex = '0'; oldN.style.zIndex = '1';
      anims.push(oldN.animate([{ transform: 'none' }, { transform: tr(d, -100) }], opt)); break;
    case 'zoom':
      anims.push(newN.animate([{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'none' }], opt));
      anims.push(oldN.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.08)' }], opt)); break;
    case 'flip':
      anims.push(oldN.animate([{ transform: 'perspective(2400px) rotateY(0)', opacity: 1 }, { transform: 'perspective(2400px) rotateY(-90deg)', opacity: 1, offset: 0.5 }, { transform: 'perspective(2400px) rotateY(-90deg)', opacity: 0 }], opt));
      anims.push(newN.animate([{ transform: 'perspective(2400px) rotateY(90deg)', opacity: 0 }, { transform: 'perspective(2400px) rotateY(90deg)', opacity: 1, offset: 0.5 }, { transform: 'perspective(2400px) rotateY(0)', opacity: 1 }], opt)); break;
    case 'blur':
      anims.push(newN.animate([{ opacity: 0, filter: 'blur(30px)' }, { opacity: 1, filter: 'blur(0)' }], opt));
      anims.push(oldN.animate([{ filter: 'blur(0)' }, { filter: 'blur(30px)' }], opt)); break;
    default: break;
  }
  const done = Promise.all(anims.map((a) => a.finished.catch(() => null)));
  return { done, finish() { anims.forEach((a) => { try { a.finish(); } catch (_) { /* gone */ } }); } };
}
