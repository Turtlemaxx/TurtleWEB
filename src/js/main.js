// Turtle: orchestrator. Loader, sound (on by default), smooth scroll, scroll-keyframed 3D states,
// pinned sections, drag-to-rotate shell, intro choreography.
import { Stage } from './scene.js';
import { PopIcons } from './popicons.js';
import { Sound } from './audio.js';
import { initHardened } from './hardened.js';
import { Cursor, Gizmo, magnetics, initActions, initSoundToggle, initMaterialPanel, scramble } from './ui.js';

const gsap = window.gsap;
const ScrollTrigger = window.ScrollTrigger;
gsap.registerPlugin(ScrollTrigger);
gsap.ticker.lagSmoothing(0);

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
window.scrollTo(0, 0);
document.documentElement.classList.add('js');

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = () => window.innerWidth < 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const $ = (id) => document.getElementById(id);

const PROJECTS = [
  { name: 'Turtlestrap', desc: 'Roblox Bootloader in Rust for Insane Performance', lang: 'Rust', date: '2026.03.28', url: 'https://github.com/Turtlemaxx/Turtlestrap' },
  { name: 'TurtleIDE', desc: 'Simple IDE made in Python.', lang: 'Python', date: '2025.06.01', url: 'https://github.com/Turtlemaxx/TurtleIDE' },
];

const app = {
  pointer: { x: window.innerWidth / 2, y: window.innerHeight / 2, active: false },
  velocity: 0,
  reduceMotion,
  sound: new Sound(),
  stage: null,
  pop: null,
  cursor: null,
  lenis: null,
  sec: 0,
};

/* ------------------------------------------------------------------------ */
/* Loader: blueprint linework that draws itself while assets build           */
/* ------------------------------------------------------------------------ */
class Loader {
  constructor() {
    this.el = $('loader');
    this.svg = $('bp');
    this.pctEl = $('loaderPct');
    this.msgEl = $('loaderMsg');
    this.shown = 0;
    this.build();
  }
  build() {
    const NS = 'http://www.w3.org/2000/svg';
    const add = (tag, attrs, cls) => {
      const n = document.createElementNS(NS, tag);
      for (const k in attrs) n.setAttribute(k, attrs[k]);
      if (cls) n.setAttribute('class', cls);
      this.svg.appendChild(n);
      return n;
    };
    const L = [];
    // two bundles of diagonal rails
    [0, 7, 14].forEach(o => L.push(add('line', { x1: 262 + o, y1: -20, x2: 592 + o, y2: 1020 })));
    [0, 7, 14].forEach(o => L.push(add('line', { x1: 312 + o, y1: -20, x2: 642 + o, y2: 1020 })));
    // horizontal construction lines
    [250, 392, 560, 606, 618, 630].forEach(y => L.push(add('line', { x1: 250, y1: y, x2: 760, y2: y })));
    // verticals
    [268, 532].forEach(x => L.push(add('line', { x1: x, y1: -20, x2: x, y2: 1020 })));
    // arcs
    L.push(add('path', { d: 'M 400 250 A 220 220 0 0 1 560 640' }, 'dim'));
    L.push(add('path', { d: 'M 300 650 A 180 180 0 0 1 420 380' }, 'dim'));
    L.push(add('circle', { cx: 532, cy: 606, r: 120 }, 'dim'));
    this.lines = L;
    L.forEach(l => {
      const len = l.getTotalLength ? l.getTotalLength() : 1200;
      l.style.strokeDasharray = l.classList.contains('dim') ? '2 4' : `${len} ${len}`;
      l.style.strokeDashoffset = len;
      l.dataset.len = len;
    });
  }
  drawIn() {
    gsap.to(this.lines, {
      strokeDashoffset: 0, duration: 1.6, ease: 'expo.inOut',
      stagger: { each: 0.05, from: 'random' },
    });
    gsap.fromTo('.loader-center', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 1, delay: 0.3, ease: 'expo.out' });
  }
  setProgress(p) {
    gsap.to(this, {
      shown: Math.round(clamp(p, 0, 1) * 100), duration: 0.6, ease: 'power2.out', overwrite: true,
      onUpdate: () => { this.pctEl.textContent = String(Math.round(this.shown)).padStart(3, '0'); },
    });
  }
  ready() {
    this.setProgress(1);
    this.msgEl.textContent = 'Shell ready';
  }
  exit() {
    return new Promise((resolve) => {
      gsap.timeline({ onComplete: () => { this.el.remove(); resolve(); } })
        .to('.loader-center', { opacity: 0, scale: 0.96, duration: 0.5 }, 0)
        .to(this.lines, { strokeDashoffset: (i, el) => -parseFloat(el.dataset.len), duration: 1.1, ease: 'expo.inOut', stagger: { each: 0.03, from: 'center' } }, 0)
        .to(this.el, { opacity: 0, duration: 0.9, ease: 'power2.inOut' }, 0.5);
    });
  }
}

/* ------------------------------------------------------------------------ */
/* Scroll-keyframed scene states                                             */
/* ------------------------------------------------------------------------ */
const ST = {
  hero: { sx: 0, sy: 0.3, sz: 0, ss: 0.56, ex: 0, wm: 1, core: 1, scr: 0, idx: 0, grid: 1, scatter: 0 },
  hard0: { sx: 0, sy: 0.05, sz: -2.4, ss: 0.82, ex: 1.15, wm: 0, core: 0.75, scr: 0, idx: 0, grid: 0.65, scatter: 0 },
  hard1: { sx: 0, sy: 0.05, sz: -2.4, ss: 0.82, ex: 0, wm: 0, core: 0.55, scr: 0, idx: 0, grid: 0.65, scatter: 0 },
  work0: { sx: 0, sy: 0.5, sz: -3.4, ss: 1.05, ex: 0.4, wm: 0, core: 0, scr: 1, idx: 0, grid: 1, scatter: 1 },
  work1: { sx: 0, sy: 0.5, sz: -3.4, ss: 1.05, ex: 0.4, wm: 0, core: 0, scr: 1, idx: PROJECTS.length - 1, grid: 1, scatter: 1 },
  contact: { sx: 3.55, sy: -0.15, sz: -0.8, ss: 0.78, ex: 0, wm: 0, core: 1.15, scr: 0, idx: PROJECTS.length - 1, grid: 0.9, scatter: 0 },
};
let anchors = null;
let secStarts = [0, 1, 2, 3];
let hardST = null, workST = null, hardened = null;

function mobileAdjust(s, key) {
  if (!isMobile()) return s;
  const o = { ...s, sx: s.sx * 0.15 };
  if (key === 'work' || key === 'contact') { o.sy = s.sy + 1.3; o.ss = s.ss * 0.75; }
  if (key === 'hard') o.ss = s.ss * 0.8;
  if (key === 'hero') o.ss = 0.55;
  return o;
}

function buildAnchors() {
  if (!hardST || !workST) return;
  const vh = window.innerHeight;
  const max = ScrollTrigger.maxScroll(window);
  const contact = $('contact').offsetTop;
  anchors = [
    [0, mobileAdjust(ST.hero, 'hero'), 'ease'],
    [Math.max(1, hardST.start - window.innerHeight * 0.15), mobileAdjust(ST.hard0, 'hard'), 'lin'],
    [hardST.start, mobileAdjust(ST.hard0, 'hard'), 'step'],
    [hardST.end, mobileAdjust(ST.hard1, 'hard'), 'ease'],
    [workST.start, mobileAdjust(ST.work0, 'work'), 'lin'],
    [workST.end, mobileAdjust(ST.work1, 'work'), 'ease'],
    [Math.min(contact, max - 1), mobileAdjust(ST.contact, 'contact'), 'ease'],
    [Math.max(max, contact), mobileAdjust(ST.contact, 'contact'), 'ease'],
  ];
  for (let i = 1; i < anchors.length; i++) if (anchors[i][0] <= anchors[i - 1][0]) anchors[i][0] = anchors[i - 1][0] + 1;
  secStarts = [0, hardST.start - vh * 0.5, workST.start - vh * 0.5, contact - vh * 0.5];
}

const _out = {};
function stateAt(y) {
  if (!anchors) return ST.hero;
  let i = 0;
  while (i < anchors.length - 2 && y > anchors[i + 1][0]) i++;
  const [a0, s0, mode] = anchors[i];
  const [a1, s1] = anchors[i + 1];
  let t = clamp((y - a0) / (a1 - a0), 0, 1);
  if (mode === 'ease') t = t * t * (3 - 2 * t);
  for (const k in s0) {
    let tk = t;
    // hardened: the shell snaps tighter one layer at a time
    if (mode === 'step' && k === 'ex') tk = Math.min(1, Math.floor(t * 8) / 7);
    _out[k] = s0[k] + (s1[k] - s0[k]) * tk;
  }
  return _out;
}

/* ------------------------------------------------------------------------ */
/* Scroll setup                                                              */
/* ------------------------------------------------------------------------ */
function setupScroll() {
  if (!reduceMotion && window.Lenis) {
    app.lenis = new window.Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.95 });
    app.lenis.on('scroll', ScrollTrigger.update);
    app.lenis.stop();
  }
  app.scrollTo = (target) => {
    const id = target.id;
    const y = id === 'hardened' && hardST ? hardST.start + 2
      : id === 'work' && workST ? workST.start + 2
      : id === 'top' ? 0
      : target.offsetTop;
    if (app.lenis) app.lenis.scrollTo(y, { duration: 1.9, easing: (t) => 1 - Math.pow(1 - t, 4) });
    else window.scrollTo({ top: y, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  // hardened: pinned, the shell hardens one layer per step
  hardened = initHardened(app);
  hardST = ScrollTrigger.create({
    trigger: '#hardened', start: 'top top', end: '+=280%', pin: true, anticipatePin: 1,
    onUpdate: (s) => hardened.setStage(Math.min(7, Math.floor(s.progress * 8))),
  });

  // work: pinned 3D carousel
  let active = -1;
  const meta = { date: $('workDate'), title: $('workTitle'), desc: $('workDesc'), tags: $('workTags'), link: $('workLink'), idx: $('workIdx') };
  const renderMeta = (i, animate) => {
    const p = PROJECTS[i];
    meta.idx.textContent = String(i + 1);
    meta.link.href = p.url;
    meta.date.textContent = `Updated ${p.date}`;
    meta.desc.textContent = p.desc;
    meta.tags.innerHTML = '';
    [p.lang, 'Open source'].forEach(t => { const s = document.createElement('span'); s.textContent = t; meta.tags.appendChild(s); });
    if (animate) {
      scramble(meta.title, p.name, 0.6);
      gsap.fromTo([meta.date, meta.desc, meta.tags, meta.link], { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.7, stagger: 0.05, ease: 'expo.out', overwrite: true });
      app.sound?.whoosh();
    } else meta.title.textContent = p.name;
  };
  renderMeta(0, false);
  workST = ScrollTrigger.create({
    trigger: '#work', start: 'top top', end: `+=${(PROJECTS.length - 1) * 110}%`, pin: true, anticipatePin: 1,
    onUpdate: (s) => {
      const i = Math.round(s.progress * (PROJECTS.length - 1));
      if (i !== active) { const first = active === -1; active = i; renderMeta(i, !first); }
    },
  });

  // section reveals
  gsap.from('.hl-title, .hl-desc, .hl-layers, .hl-cta', {
    opacity: 0, y: 40, duration: 1.1, stagger: 0.08, ease: 'expo.out',
    scrollTrigger: { trigger: '#hardened', start: 'top 70%' },
  });
  gsap.from('.work-heading, .work-meta, .work-count, .work-more', {
    opacity: 0, y: 30, duration: 1, stagger: 0.08, ease: 'expo.out',
    scrollTrigger: { trigger: '#work', start: 'top 70%' },
  });
  const title = $('contact').querySelector('.contact-title');
  title.innerHTML = [...title.textContent].map(ch => `<span class="ch" style="display:inline-block">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
  gsap.from(title.querySelectorAll('.ch'), {
    yPercent: 110, rotateX: -80, opacity: 0, transformOrigin: '50% 100%', duration: 1.2, stagger: 0.05, ease: 'expo.out',
    scrollTrigger: { trigger: '#contact', start: 'top 65%' },
  });
  gsap.from('.rows li', {
    opacity: 0, y: 40, duration: 1, stagger: 0.08, ease: 'expo.out',
    scrollTrigger: { trigger: '.rows', start: 'top 85%' },
  });

  ScrollTrigger.addEventListener('refresh', buildAnchors);
  ScrollTrigger.refresh();
  buildAnchors();
}

/* ------------------------------------------------------------------------ */
/* Pointer + drag                                                            */
/* ------------------------------------------------------------------------ */
function setupPointer() {
  const ptr = app.pointer;
  let drag = null;
  window.addEventListener('pointermove', (e) => {
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.active = true;
    app.cursor?.move(e.clientX, e.clientY);
    if (drag && drag.type === 'mouse') {
      const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
      drag.lx = e.clientX; drag.ly = e.clientY;
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true;
      app.stage?.dragMove(dx, dy);
    }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { ptr.active = false; });

  window.addEventListener('pointerdown', (e) => {
    if (!app.stage || e.button !== 0) return;
    if (e.target.closest('a, button, input, textarea, label, .hud, .nav, .hl-panel, #loader')) return;
    if (app.sec !== 0 && app.sec !== 3) return;
    drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, over: app.stage.pointerOverShell(), type: e.pointerType };
    if (e.pointerType === 'mouse') { e.preventDefault(); app.stage.dragStart(); }
  });
  window.addEventListener('pointerup', () => {
    if (!drag) return;
    app.stage.dragEnd();
    if (!drag.moved && drag.over) { app.stage.shatter(); app.sound.shatter(); }
    drag = null;
  });
  window.addEventListener('pointercancel', () => { if (drag) { app.stage?.dragEnd(); drag = null; } });

  // project screens are clickable in 3D
  window.addEventListener('click', (e) => {
    if (!app.stage || app.sec !== 2 || app.stage.hoverScreen < 0) return;
    if (e.target.closest('a, button')) return;
    app.sound.click();
    window.open(PROJECTS[app.stage.hoverScreen].url, '_blank', 'noopener');
  });

  $('verified').addEventListener('click', () => {
    app.sound.click();
    app.sound.shatter();
    app.stage?.shatter();
  });
}

/* ------------------------------------------------------------------------ */
/* Frame loop                                                                */
/* ------------------------------------------------------------------------ */
function setSection(i) {
  if (i === app.sec) return;
  app.sec = i;
  document.body.dataset.sec = String(i);
  document.querySelectorAll('#hudIndex a').forEach((a, k) => a.classList.toggle('is-active', k === i));
}

function loop() {
  const y = app.lenis ? app.lenis.scroll : window.scrollY;
  app.velocity = app.lenis ? app.lenis.velocity : 0;
  let s = 0;
  for (let i = 0; i < secStarts.length; i++) if (y >= secStarts[i]) s = i;
  setSection(s);

  if (app.stage) {
    app.stage.scrollY = y;
    app.stage.setTarget(stateAt(y));
    app.stage.update();
    let ctx = '';
    if (app.sec === 2 && app.stage.hoverScreen >= 0) ctx = 'view';
    else if ((app.sec === 0 || app.sec === 3) && app.stage.pointerOverShell()) ctx = 'drag';
    app.cursor?.setContext(ctx);
  }
  app.pop?.update();
  app.cursor?.update();
  app.gizmo?.update();
  app.sound.setVelocity(app.velocity);
}

function placeBadge() {
  const a = app.stage?.badgeAnchor();
  if (!a) return;
  const hero = $('top');
  hero.style.setProperty('--vx', `${a.x}px`);
  hero.style.setProperty('--vy', `${a.y}px`);
}

/* ------------------------------------------------------------------------ */
/* Boot                                                                      */
/* ------------------------------------------------------------------------ */
async function boot() {
  const loader = new Loader();
  loader.drawIn();
  const t0 = performance.now();
  let pf = 0, pi = 0, ps = 0;
  const upd = () => loader.setProgress(pf * 0.15 + pi * 0.2 + ps * 0.65);

  await Promise.race([
    Promise.all([
      document.fonts.load('800 100px Unbounded'),
      document.fonts.load('300 100px Unbounded'),
      document.fonts.load('500 22px "Geist Mono"'),
      document.fonts.load('400 16px Geist'),
    ]).catch(() => {}),
    sleep(4000),
  ]);
  pf = 1; upd();

  let webgl = false;
  try { webgl = !!document.createElement('canvas').getContext('webgl2'); } catch (e) { webgl = false; }
  if (webgl) {
    try {
      app.stage = new Stage($('stage'), app);
      app.pop = new PopIcons($('pop'), app);
      await Promise.all([
        app.pop.load((p) => { pi = p; upd(); }),
        app.stage.build(PROJECTS, (p) => { ps = p; upd(); }),
      ]);
      app.pop.attach();
    } catch (e) {
      console.error('[stage] WebGL setup failed, falling back to DOM only', e);
      app.stage = null;
      app.pop = null;
      document.documentElement.classList.add('no-webgl');
    }
  } else {
    document.documentElement.classList.add('no-webgl');
  }
  pi = 1; ps = 1; upd();

  // interaction layer
  app.cursor = new Cursor(app);
  app.gizmo = new Gizmo(app);
  initActions(app);
  initSoundToggle(app);
  initMaterialPanel(app);
  setupPointer();
  setupScroll();
  gsap.set('.verified', { x: 0, y: 0, xPercent: -50, yPercent: -50 });
  magnetics('.btn, .socials a, .socials button, .verified, .sound-toggle, .work-more', 0.3);
  placeBadge();
  document.body.dataset.sec = '0';
  document.querySelector('#hudIndex a')?.classList.add('is-active');

  gsap.ticker.add((time) => { if (app.lenis) app.lenis.raf(time * 1000); loop(); });

  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      app.stage?.resize();
      app.pop?.resize();
      placeBadge();
      ScrollTrigger.refresh();
    }, 150);
  });

  await sleep(Math.max(0, 1900 - (performance.now() - t0)));
  loader.ready();
  app.sound.setEnabled(true);
  await sleep(500);

  // enter
  const exit = loader.exit();
  document.body.classList.remove('is-loading');
  document.documentElement.classList.add('ready');
  app.stage?.intro();
  const tl = gsap.timeline({ delay: 0.3 });
  tl.fromTo('.nav', { opacity: 0, y: -18 }, { opacity: 1, y: 0, duration: 1.2, ease: 'expo.out' }, 0.6)
    .fromTo('.hero-line', { opacity: 1, scaleX: 0 }, { scaleX: 1, duration: 1.3, ease: 'expo.inOut' }, 1.7)
    .fromTo('.socials', { opacity: 1 }, { opacity: 1, duration: 0.01 }, 1.9)
    .fromTo('.socials li', { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: 0.08, ease: 'expo.out' }, 1.9)
    .fromTo('.hero-sub', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 1, ease: 'expo.out' }, 2.2)
    .fromTo('.verified', { opacity: 0, scale: 0.2, rotate: -90 }, { opacity: 1, scale: 1, rotate: 0, duration: 1.1, ease: 'back.out(2.4)' }, 2.3)
    .add(() => scramble(document.querySelector('.hero-sub')), 2.2)
    .add(() => app.lenis?.start(), 1.2)
    .add(() => app.pop?.wave('.socials', 0.16), 2.9)
    .add(() => document.documentElement.classList.add('settled'), 3.6);
  await exit;
}

boot();
