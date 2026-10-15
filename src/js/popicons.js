// Pop-out icons: every [data-pop] icon has a real extruded 3D twin rendered on a transparent
// overlay canvas above the page. On hover the twin leaps out of the page toward the viewer,
// tilts toward the cursor and spins with mouse velocity. On leave it settles back into the DOM.
import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const ACCENT = new THREE.Color('#4f9cf9');
const BASE = 'https://cdn.jsdelivr.net/npm/@phosphor-icons/core@2.1.1/assets/fill/';
const ICONS = {
  github: 'github-logo-fill',
  mail: 'envelope-simple-fill',
  discord: 'discord-logo-fill',
  telegram: 'telegram-logo-fill',
  seal: 'seal-check-fill',
  rss: 'rss-simple-fill',
  code: 'code-fill',
};
const FOV = 30;
const TAU = Math.PI * 2;
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));

export class PopIcons {
  constructor(canvas, app) {
    this.app = app;
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.dpr);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 20000);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    pmrem.dispose();

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-1, 1.4, 1.2);
    this.scene.add(key);
    this.ptrLight = new THREE.PointLight(0xcfe2ff, 3, 0, 0);
    this.scene.add(this.ptrLight);

    const chrome = new THREE.MeshPhysicalMaterial({
      color: 0xf4f5f7, metalness: 1, roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.04,
      iridescence: 0.55, iridescenceIOR: 1.7, iridescenceThicknessRange: [260, 720], envMapIntensity: 1.7,
    });
    const anodized = new THREE.MeshPhysicalMaterial({
      color: ACCENT, metalness: 1, roughness: 0.26, clearcoat: 0.7, clearcoatRoughness: 0.1, envMapIntensity: 1.5,
    });
    const blueFace = new THREE.MeshPhysicalMaterial({
      color: ACCENT, metalness: 0.55, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03,
      iridescence: 0.4, iridescenceIOR: 1.5, envMapIntensity: 1.6,
    });
    this.mats = [chrome, anodized];
    this.sealMats = [blueFace, chrome];

    this.geos = {};
    this.items = [];
    this.live = new Set();
    this.dirty = false;
    this.last = { x: 0, y: 0 };
    this.pv = { x: 0, y: 0 };
    this.clock = new THREE.Clock();
    this.time = 0;
    this.resize();
  }

  async load(onProgress = () => {}) {
    const keys = Object.keys(ICONS);
    let n = 0;
    await Promise.all(keys.map(async (k) => {
      try {
        const txt = await fetch(BASE + ICONS[k] + '.svg').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); });
        const data = new SVGLoader().parse(txt.replace(/currentColor/g, '#000'));
        const shapes = [];
        data.paths.forEach(p => shapes.push(...SVGLoader.createShapes(p)));
        let g = new THREE.ExtrudeGeometry(shapes, {
          depth: 34, bevelEnabled: true, bevelThickness: 10, bevelSize: 5.5, bevelSegments: 7, curveSegments: 22,
        });
        g.rotateX(Math.PI); // SVG y-down to y-up without mirroring
        g.center();
        g.computeBoundingBox();
        const sz = g.boundingBox.getSize(new THREE.Vector3());
        const m = Math.max(sz.x, sz.y);
        g.scale(1 / m, 1 / m, 1 / m);
        g.deleteAttribute('uv');
        g = toCreasedNormals(g, 0.55);
        this.geos[k] = g;
      } catch (e) {
        console.warn('[pop] icon failed', k, e);
      }
      onProgress(++n / keys.length);
    }));
  }

  attach(root = document) {
    root.querySelectorAll('.pop[data-pop]').forEach((el) => {
      const key = el.dataset.pop;
      const host = el.closest('[data-pop-host]') || el;
      const item = {
        el, host, key, mesh: null, shadow: null,
        pop: 0, spin: 0, ax: 0, ay: 0, avx: 0, avy: 0, rx: 0, ry: 0, kick: 0,
        size: 24, mult: 2, active: false, tl: null, dir: 1, touchTimer: 0,
      };
      this.items.push(item);
      host.addEventListener('pointerenter', (e) => this.enter(item, e));
      host.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'touch') { clearTimeout(item.touchTimer); item.touchTimer = setTimeout(() => this.leave(item), 900); }
        else this.leave(item);
      });
      host.addEventListener('pointerdown', () => this.kick(item));
    });
  }

  ensureMesh(item) {
    if (item.mesh || !this.geos[item.key]) return !!item.mesh;
    item.mesh = new THREE.Mesh(this.geos[item.key], item.key === 'seal' ? this.sealMats : this.mats);
    item.mesh.visible = false;
    this.scene.add(item.mesh);
    item.shadow = document.createElement('div');
    item.shadow.className = 'pop-shadow';
    item.glow = document.createElement('div');
    item.glow.className = 'pop-glow';
    document.body.append(item.shadow, item.glow);
    return true;
  }

  enter(item) {
    if (!this.ensureMesh(item)) return;
    const g = window.gsap;
    clearTimeout(item.touchTimer);
    if (!item.active) {
      const r = item.el.getBoundingClientRect();
      if (!item.pop) item.size = Math.max(r.width, r.height) || 24;
      const want = Math.min(Math.max(item.size * 3.6, 84), 210);
      item.mult = Math.max(0.6, want / 1.45 / item.size - 1);
    }
    item.active = true;
    item.dir *= -1;
    this.live.add(item);
    item.mesh.visible = true;
    item.tl?.kill();
    item.tl = g.timeline()
      .to(item, { pop: 1, duration: 1.0, ease: 'elastic.out(1, 0.5)' }, 0)
      .to(item, { spin: item.spin + TAU * item.dir, duration: 1.15, ease: 'expo.out' }, 0);
    g.to(item.el, { opacity: 0, scale: 0.35, duration: 0.18, ease: 'power2.out', overwrite: true });
    this.app.sound?.pop();
    this.app.cursor?.setPop(true);
  }

  leave(item) {
    if (!item.active) return;
    const g = window.gsap;
    item.active = false;
    item.tl?.kill();
    item.avx = item.avy = 0;
    const settle = (v) => Math.round(v / TAU) * TAU;
    item.tl = g.timeline({ onComplete: () => { if (!item.active) { item.mesh.visible = false; this.live.delete(item); this.dirty = true; item.shadow.style.opacity = 0; item.glow.style.opacity = 0; } } })
      .to(item, { pop: 0, duration: 0.55, ease: 'power3.inOut' }, 0)
      .to(item, { spin: settle(item.spin), ax: settle(item.ax), ay: settle(item.ay), duration: 0.55, ease: 'power3.inOut' }, 0);
    g.to(item.el, { opacity: 1, scale: 1, duration: 0.4, ease: 'back.out(2.2)', delay: 0.4, overwrite: true });
    this.app.cursor?.setPop(false);
  }

  kick(item) {
    if (!item.mesh) return;
    item.avy += 26 * (Math.random() < 0.5 ? -1 : 1);
    item.avx += (Math.random() - 0.5) * 10;
    window.gsap.fromTo(item, { kick: 1 }, { kick: 0, duration: 0.7, ease: 'power2.out' });
  }

  // Intro: icons jump out one after another in a wave
  wave(selector, gap = 0.14) {
    const list = this.items.filter(i => i.el.closest(selector));
    list.forEach((it, i) => {
      setTimeout(() => this.enter(it), i * gap * 1000);
      setTimeout(() => this.leave(it), i * gap * 1000 + 850);
    });
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.w = w; this.h = h;
    this.D = (h / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.aspect = w / h;
    this.camera.position.set(0, 0, this.D);
    this.camera.near = this.D * 0.05;
    this.camera.far = this.D * 3;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.dirty = true;
  }

  update() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const ptr = this.app.pointer;

    // pointer velocity in px/s, smoothed
    const vx = (ptr.x - this.last.x) / Math.max(dt, 1e-3), vy = (ptr.y - this.last.y) / Math.max(dt, 1e-3);
    this.last.x = ptr.x; this.last.y = ptr.y;
    this.pv.x = damp(this.pv.x, vx, 18, dt);
    this.pv.y = damp(this.pv.y, vy, 18, dt);

    if (!this.live.size) {
      if (this.dirty) { this.renderer.clear(); this.dirty = false; }
      return;
    }

    this.ptrLight.position.set(ptr.x - this.w / 2, this.h / 2 - ptr.y, this.D * 0.35);
    this.scene.environmentRotation.set((ptr.y / this.h - 0.5) * 0.8, (ptr.x / this.w - 0.5) * 2.2 + this.time * 0.2, 0);

    for (const it of this.live) {
      const r = it.el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const s = it.size;
      const dx = THREE.MathUtils.clamp((ptr.x - cx) / (s * 3), -1, 1);
      const dy = THREE.MathUtils.clamp((ptr.y - cy) / (s * 3), -1, 1);

      // tilt toward the cursor
      it.ry = damp(it.ry, it.active ? dx * 1.05 : 0, 9, dt);
      it.rx = damp(it.rx, it.active ? dy * 0.9 : 0, 9, dt);
      // mouse velocity spins it
      if (it.active) {
        it.avy += this.pv.x * 0.045 * dt;
        it.avx += this.pv.y * 0.03 * dt;
      }
      it.avy *= Math.exp(-2.6 * dt);
      it.avx *= Math.exp(-3.2 * dt);
      it.ay += it.avy * dt;
      it.ax += it.avx * dt;

      const p = it.pop;
      const bob = Math.sin(this.time * 3 + s) * s * 0.07 * p;
      const follow = it.active ? 0.55 : 0;
      const m = it.mesh;
      const z = p * this.D * 0.31;
      const k = (this.D - z) / this.D; // keep it pinned over the DOM slot despite perspective
      m.position.set(
        (cx - this.w / 2 + dx * s * follow * p) * k,
        (this.h / 2 - cy - dy * s * follow * p + bob) * k,
        z,
      );
      m.rotation.set(it.rx + it.ax, it.ry + it.ay + it.spin, -dx * 0.22 * p, 'YXZ');
      const sc = s * 0.92 * (1 + p * it.mult) * (1 + it.kick * 0.22);
      m.scale.set(sc, sc, sc * (1 + it.kick * 0.5));

      // contact shadow + accent glow on the page under the icon
      const shW = s * (1 + p * it.mult * 1.2);
      it.shadow.style.transform = `translate(${cx}px, ${cy + s * 0.9 * p}px) translate(-50%, -50%) scale(${shW / 10}, ${(shW / 10) * 0.4})`;
      it.shadow.style.opacity = Math.min(0.85, p * 0.9).toFixed(3);
      const glW = s * (2 + p * it.mult * 2.2);
      it.glow.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%) scale(${glW / 10})`;
      it.glow.style.opacity = Math.min(1, p).toFixed(3);
    }
    this.renderer.render(this.scene, this.camera);
    this.dirty = true;
  }
}
