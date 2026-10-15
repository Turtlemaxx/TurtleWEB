// DOM-side interaction: cursor, magnetics, scramble text, copy + toast, link sounds,
// quaternion gizmo, live material panel, word reveal, directional row fills.
const SCRAMBLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&/<>=+*';

export function scramble(el, text, dur = 0.55) {
  if (!el) return;
  const g = window.gsap;
  const final = text ?? el.dataset.text ?? el.textContent;
  el.dataset.text = final;
  const o = { p: 0 };
  g.killTweensOf(el._scr || {});
  el._scr = o;
  g.to(o, {
    p: 1, duration: dur, ease: 'power2.out',
    onUpdate: () => {
      const n = Math.floor(o.p * final.length);
      let s = final.slice(0, n);
      for (let i = n; i < final.length; i++) s += final[i] === ' ' ? ' ' : SCRAMBLE[(Math.random() * SCRAMBLE.length) | 0];
      el.textContent = s;
    },
    onComplete: () => { el.textContent = final; },
  });
}

/* ------------------------------------------------------------------------ */
export class Cursor {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('cursor');
    this.label = document.getElementById('cursorLabel');
    this.xy = document.getElementById('cursorXY');
    this.enabled = matchMedia('(hover: hover) and (pointer: fine)').matches;
    this.state = '';
    this.text = '';
    this.pop = false;
    this.ctx = '';
    if (!this.enabled) return;
    document.documentElement.classList.add('has-cursor');
    const g = window.gsap;
    g.set(this.el, { x: -100, y: -100 });
    this.qx = g.quickTo(this.el, 'x', { duration: 0.32, ease: 'power3.out' });
    this.qy = g.quickTo(this.el, 'y', { duration: 0.32, ease: 'power3.out' });
    this.dot = this.el.querySelector('.cursor-dot');

    document.addEventListener('pointerover', (e) => {
      const t = e.target.closest('a, button, [data-cursor], input, textarea, label');
      this.hoverEl = t;
    });
    document.addEventListener('pointerdown', () => this.el.classList.add('is-down'));
    document.addEventListener('pointerup', () => this.el.classList.remove('is-down'));
    document.addEventListener('pointerleave', () => g.to(this.el, { opacity: 0, duration: 0.3 }));
    document.addEventListener('pointerenter', () => g.to(this.el, { opacity: 1, duration: 0.3 }));
  }

  move(x, y) {
    if (!this.enabled) return;
    this.qx(x); this.qy(y);
    this.xy.textContent = `x ${String(Math.round(x)).padStart(4, '0')}  y ${String(Math.round(y)).padStart(4, '0')}`;
  }

  setPop(on) { this.pop = on; }
  setContext(c) { this.ctx = c; }

  update() {
    if (!this.enabled) return;
    let state = '', text = '';
    const h = this.hoverEl;
    if (this.pop) state = 'is-pop';
    else if (h && h.dataset.cursor) { state = 'is-label'; text = h.dataset.cursor; }
    else if (h && h.matches('a, button')) state = 'is-hover';
    else if (this.ctx === 'view') { state = 'is-label'; text = 'View'; }
    else if (this.ctx === 'drag') { state = 'is-drag'; }
    if (state !== this.state) {
      this.el.classList.remove('is-pop', 'is-label', 'is-hover', 'is-drag');
      if (state) this.el.classList.add(state);
      this.state = state;
    }
    if (text !== this.text) { this.label.textContent = text; this.text = text; }
  }
}

/* ------------------------------------------------------------------------ */
export function magnetics(selector, strength = 0.32) {
  if (!matchMedia('(hover: hover)').matches) return;
  const g = window.gsap;
  document.querySelectorAll(selector).forEach((el) => {
    const qx = g.quickTo(el, 'x', { duration: 0.6, ease: 'power3.out' });
    const qy = g.quickTo(el, 'y', { duration: 0.6, ease: 'power3.out' });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      qx((e.clientX - (r.left + r.width / 2)) * strength);
      qy((e.clientY - (r.top + r.height / 2)) * strength);
    });
    el.addEventListener('pointerleave', () => {
      g.to(el, { x: 0, y: 0, duration: 0.9, ease: 'elastic.out(1, 0.4)' });
    });
  });
}

/* ------------------------------------------------------------------------ */
export function initActions(app) {
  const toast = document.getElementById('toast');
  const toastV = document.getElementById('toastV');
  let tt = 0;
  const showToast = (v) => {
    toastV.textContent = v;
    toast.classList.add('show');
    clearTimeout(tt);
    tt = setTimeout(() => toast.classList.remove('show'), 1500);
  };
  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { /* nothing else to try */ }
      ta.remove();
    }
    showToast(text);
  };

  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-copy]');
    if (c) { app.sound?.click(); copy(c.dataset.copy); return; }

    const go = e.target.closest('a[data-go]');
    if (go) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      app.sound?.click();
      setTimeout(() => { window.location.href = go.href; }, 260);
      return;
    }
    const snd = e.target.closest('a[data-sound]');
    if (snd) { app.sound?.click(); return; }

    const sc = e.target.closest('a[data-scroll]');
    if (sc) {
      const id = sc.getAttribute('href');
      const target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      app.sound?.whoosh();
      app.scrollTo(target);
    }
  });

  // hover ticks on everything interactive
  document.querySelectorAll('a, button').forEach((el) => {
    el.addEventListener('pointerenter', () => app.sound?.tick(0.6));
  });

  // nav label scramble
  document.querySelectorAll('.nav-links a').forEach((a) => {
    const s = a.querySelector('.scr');
    a.addEventListener('pointerenter', () => scramble(s, s.dataset.text || s.textContent, 0.45));
  });
  document.querySelectorAll('.hud-index a').forEach((a) => {
    const s = a.querySelector('.lbl');
    a.addEventListener('pointerenter', () => scramble(s, s.dataset.text || s.textContent, 0.4));
  });

  // contact rows: fill enters and exits from the side the pointer crossed
  const g = window.gsap;
  document.querySelectorAll('.row').forEach((row) => {
    const fill = row.querySelector('.row-fill');
    g.set(fill, { y: 0, yPercent: 101 });
    const fromTop = (e) => {
      const r = row.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    };
    row.addEventListener('pointerenter', (e) => {
      g.fromTo(fill, { y: 0, yPercent: fromTop(e) ? -101 : 101 }, { y: 0, yPercent: 0, duration: 0.55, ease: 'expo.out', overwrite: true });
    });
    row.addEventListener('pointerleave', (e) => {
      g.to(fill, { yPercent: fromTop(e) ? -101 : 101, duration: 0.5, ease: 'expo.out', overwrite: true });
    });
  });

  return { showToast };
}

/* ------------------------------------------------------------------------ */
export function initSoundToggle(app) {
  const btn = document.getElementById('soundToggle');
  btn.addEventListener('click', () => { app.sound.toggle(); if (app.sound.on) app.sound.click(); });
  app.sound.onChange((on) => btn.setAttribute('aria-pressed', String(on)));
}

/* ------------------------------------------------------------------------ */
export function initMaterialPanel(app) {
  const toggle = document.getElementById('matToggle');
  const body = document.getElementById('matBody');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') === 'true';
    toggle.setAttribute('aria-expanded', String(!open));
    body.hidden = open;
  });
  body.querySelectorAll('input[data-mat]').forEach((inp) => {
    const out = inp.nextElementSibling;
    const dec = inp.step.includes('.') ? inp.step.split('.')[1].length : 0;
    const set = () => {
      const v = parseFloat(inp.value);
      out.textContent = v.toFixed(Math.min(2, Math.max(dec, 1)));
      app.stage?.setMaterial(inp.dataset.mat, v);
    };
    inp.addEventListener('input', () => { set(); app.sound?.tick(0.4); });
    set();
  });
}

/* ------------------------------------------------------------------------ */
export class Gizmo {
  constructor(app) {
    this.app = app;
    this.cv = document.getElementById('gizmo');
    this.ctx = this.cv.getContext('2d');
    this.quat = [...document.querySelectorAll('#quat span')];
    this.frame = 0;
    document.getElementById('resetQuat').addEventListener('click', () => { app.stage?.resetRotation(); app.sound?.whoosh(); });
  }
  fmt(n) {
    const s = Math.abs(n).toFixed(2).replace(/^0/, '');
    return (n < -0.004 ? '-' : '') + s;
  }
  update() {
    if (!this.app.stage || (this.frame++ & 1)) return;
    const q = this.app.stage.quaternion();
    [q.x, q.y, q.z, q.w].forEach((v, i) => { this.quat[i].textContent = this.fmt(v); });
    const c = this.ctx, W = this.cv.width, R = W * 0.36, cx = W / 2, cy = W / 2;
    c.clearRect(0, 0, W, W);
    c.lineWidth = 1.5;
    c.strokeStyle = 'rgba(237,237,238,0.35)';
    c.beginPath(); c.arc(cx, cy, R * 1.22, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(237,237,238,0.12)';
    c.beginPath(); c.arc(cx, cy, R * 1.08, 0, Math.PI * 2); c.stroke();
    // rotate basis vectors by q
    const rot = (x, y, z) => {
      const ix = q.w * x + q.y * z - q.z * y, iy = q.w * y + q.z * x - q.x * z, iz = q.w * z + q.x * y - q.y * x, iw = -q.x * x - q.y * y - q.z * z;
      return [ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x];
    };
    const axes = [
      { v: rot(1, 0, 0), col: '#ededee', l: 'x' },
      { v: rot(0, 1, 0), col: '#4f9cf9', l: 'y' },
      { v: rot(0, 0, 1), col: '#8a8a92', l: 'z' },
    ].sort((a, b) => a.v[2] - b.v[2]);
    c.font = '600 18px "Geist Mono", monospace';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const a of axes) {
      const x = cx + a.v[0] * R, y = cy - a.v[1] * R;
      const back = a.v[2] < 0;
      c.globalAlpha = back ? 0.35 : 1;
      c.strokeStyle = a.col; c.lineWidth = 3;
      c.setLineDash(back ? [4, 5] : []);
      c.beginPath(); c.moveTo(cx, cy); c.lineTo(x, y); c.stroke();
      c.setLineDash([]);
      c.fillStyle = a.col;
      c.beginPath(); c.arc(x, y, 13, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#050506';
      c.fillText(a.l, x, y + 1);
    }
    c.globalAlpha = 1;
    c.fillStyle = '#ededee';
    c.beginPath(); c.arc(cx, cy, 4, 0, Math.PI * 2); c.fill();
  }
}
