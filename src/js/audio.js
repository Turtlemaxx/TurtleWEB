// Sound design, all procedural (WebAudio) except the original blop.wav click.
// Drone bed reacts to scroll speed, the glass shell plays a pentatonic scale when touched.
export class Sound {
  constructor() {
    this.on = false;
    this.ctx = null;
    this.listeners = new Set();
    this.last = { note: 0, tick: 0, pop: 0 };
    this.blop = new Audio('blop.wav');
    this.blop.preload = 'auto';
    this.blopOk = true;
    this.blop.addEventListener('error', () => { this.blopOk = false; });
  }

  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(3.2, 2.4);
    this.verbIn = ctx.createGain();
    this.verbIn.gain.value = 0.55;
    this.verbIn.connect(this.verb).connect(this.master);
    this.dry = ctx.createGain();
    this.dry.connect(this.master);

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    this.drone();
    return true;
  }

  impulse(sec, decay) {
    const r = this.ctx.sampleRate, len = Math.floor(r * sec);
    const b = this.ctx.createBuffer(2, len, r);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  drone() {
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0.038;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 360;
    lp.Q.value = 3.2;
    [55, 55.31, 82.4, 110.15, 164.8].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i < 2 ? 'sawtooth' : 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = i < 2 ? 0.5 : 0.28;
      o.connect(g).connect(lp);
      o.start();
    });
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.06;
    const lg = ctx.createGain();
    lg.gain.value = 150;
    lfo.connect(lg).connect(lp.frequency);
    lfo.start();
    lp.connect(out);
    out.connect(this.dry);
    out.connect(this.verbIn);
    this.droneFilter = lp;
  }

  // Sound is on by default. Browsers only allow audio after a user gesture, so until the
  // first click / tap / key press the engine stays armed and starts on that gesture.
  setEnabled(on) {
    this.on = on;
    if (!this.ctx) {
      if (on) {
        if (navigator.userActivation?.hasBeenActive) this.start();
        else this.armUnlock();
      }
    } else this.applyGain();
    this.listeners.forEach(fn => fn(on));
  }
  start() {
    if (!this.ctx && !this.init()) return;
    this.applyGain();
  }
  applyGain() {
    if (this.on) this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(this.on ? 0.9 : 0, t, 0.3);
  }
  armUnlock() {
    if (this.armed) return;
    this.armed = true;
    const events = ['pointerdown', 'keydown', 'touchend'];
    const go = () => {
      events.forEach(e => window.removeEventListener(e, go, true));
      if (this.on) this.start();
    };
    events.forEach(e => window.addEventListener(e, go, true));
  }
  toggle() { this.setEnabled(!this.on); }
  onChange(fn) { this.listeners.add(fn); }

  setVelocity(v) {
    if (!this.on || !this.ctx) return;
    this.droneFilter.frequency.setTargetAtTime(360 + Math.min(Math.abs(v) * 30, 1800), this.ctx.currentTime, 0.2);
  }

  osc(type, f0, f1, dur, vol, dest = this.dry, attack = 0.004) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise(dur, vol, type, f0, f1, q = 1.2, dest = this.dry) {
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  gate(key, ms) {
    const now = performance.now();
    if (now - this.last[key] < ms) return false;
    this.last[key] = now;
    return true;
  }

  tick(vol = 1) {
    if (!this.on || !this.ctx || !this.gate('tick', 28)) return;
    this.osc('sine', 2600 + Math.random() * 900, 2200, 0.05, 0.028 * vol);
  }

  click() {
    if (!this.on) return;
    if (this.blopOk) {
      const a = this.blop.cloneNode();
      a.volume = 0.85;
      a.play().catch(() => this.synthBlop());
    } else this.synthBlop();
  }
  synthBlop() {
    if (!this.ctx) return;
    this.osc('sine', 900, 240, 0.12, 0.22);
    this.osc('triangle', 1800, 600, 0.05, 0.05);
  }

  pop() {
    if (!this.on || !this.ctx || !this.gate('pop', 70)) return;
    this.noise(0.28, 0.07, 'bandpass', 350, 3800, 1.4, this.verbIn);
    this.osc('sine', 520, 1240, 0.14, 0.06);
    this.osc('sine', 1560, 2480, 0.09, 0.02);
  }

  // glass ping, inharmonic partials like a struck glass plate
  note(semi, low) {
    if (!this.on || !this.ctx || !this.gate('note', 42)) return;
    const f = 523.25 * Math.pow(2, semi / 12) * (low ? 0.5 : 1);
    [[1, 0.05], [2.76, 0.018], [5.4, 0.009], [8.93, 0.004]].forEach(([m, v]) => {
      this.osc('sine', f * m, f * m * 0.998, 1.8 / Math.sqrt(m), v, this.verbIn, 0.002);
      this.osc('sine', f * m, f * m, 0.4 / Math.sqrt(m), v * 0.6, this.dry, 0.002);
    });
  }

  shatter() {
    if (!this.on || !this.ctx) return;
    this.noise(0.6, 0.12, 'highpass', 1800, 6000, 0.7, this.verbIn);
    this.osc('sine', 120, 42, 0.5, 0.18);
    [0, 4, 7, 12, 16].forEach((s, i) => setTimeout(() => { this.last.note = 0; this.note(s + 12, false); }, i * 55));
  }

  whoosh() {
    if (!this.on || !this.ctx) return;
    this.noise(0.9, 0.05, 'bandpass', 180, 2400, 0.9, this.verbIn);
  }
}
