// Main WebGL stage: grid hall, refractive glass turtle shell around a glowing code core,
// refracted wordmark, dust, curved project screens, and a post stack (bloom, CA, grain).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const ACCENT = new THREE.Color('#4f9cf9');
const CAM_Z = 11;
const FOV = 32;

/* ------------------------------------------------------------------------ */
/* Dome math: the carapace is a height field over an ellipse in (u, v).      */
/* ------------------------------------------------------------------------ */
const DOME = { A: 2.55, B: 3.1, H: 1.55 };
const domeR = (u, v) => Math.hypot(u / DOME.A, v / DOME.B);
const domeH = (u, v) => DOME.H * Math.cos(Math.min(domeR(u, v), 1.6) * Math.PI * 0.45);
function domeN(u, v, out) {
  const e = 1e-3;
  const hu = (domeH(u + e, v) - domeH(u - e, v)) / (2 * e);
  const hv = (domeH(u, v + e) - domeH(u, v - e)) / (2 * e);
  return out.set(-hu, 1, -hv).normalize();
}

function roundedShape(pts, cr) {
  const n = pts.length;
  const s = new THREE.Shape();
  for (let k = 0; k < n; k++) {
    const p = pts[k], prev = pts[(k - 1 + n) % n], next = pts[(k + 1) % n];
    const a = p.clone().lerp(prev, cr), b = p.clone().lerp(next, cr);
    if (k === 0) s.moveTo(a.x, a.y); else s.lineTo(a.x, a.y);
    s.quadraticCurveTo(p.x, p.y, b.x, b.y);
  }
  s.closePath();
  return s;
}

const EXT = { depth: 0.09, bevelEnabled: true, bevelThickness: 0.075, bevelSize: 0.06, bevelSegments: 4, curveSegments: 5 };
const TESS = new TessellateModifier(0.085, 7);

// Extrude a flat 2D plate, tessellate it, then wrap it onto the dome surface.
function buildPlate(shape, cu, cv, bump, radius) {
  let g = new THREE.ExtrudeGeometry(shape, EXT);
  g = TESS.modify(g);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const C = new THREE.Vector3(cu, domeH(cu, cv), cv);
  const N = domeN(cu, cv, new THREE.Vector3());
  const n = new THREE.Vector3();
  const top = EXT.depth + EXT.bevelThickness;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = cu + x, v = cv - y;
    domeN(u, v, n);
    const h = domeH(u, v);
    const up = Math.max(0, z / top);
    const fall = Math.max(0, 1 - (x * x + y * y) / (radius * radius));
    const zz = z + EXT.bevelThickness + up * bump * fall * fall;
    pos.setXYZ(i, u + n.x * zz - C.x, h + n.y * zz - C.y, v + n.z * zz - C.z);
  }
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { geometry: g, center: C, normal: N };
}

/* ------------------------------------------------------------------------ */
/* Canvas textures                                                           */
/* ------------------------------------------------------------------------ */
const TOK = ['local', 'function', 'end', 'return', 'loadstring', 'string.char', 'bit32.bxor', 'getfenv', 'select', 'unpack',
  'lIl1I', 'IlI1l', 'l1IlI', 'I1lIl', '0x3F', '0x7A', '0xB2', '\\108\\111', '\\97\\100', '(...)', '{}', '=', '..', '#', 'then', 'do', 'for', 'in', 'while', 'not'];
function codeLine(len) {
  let s = '';
  while (s.length < len) s += TOK[(Math.random() * TOK.length) | 0] + (Math.random() < 0.7 ? ' ' : '');
  return s.slice(0, len);
}

function makeCodeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 1024, 1024);
  x.font = '500 22px "Geist Mono", ui-monospace, monospace';
  x.textBaseline = 'top';
  for (let y = 6; y < 1024; y += 30) {
    let cx = 8;
    while (cx < 1024) {
      const len = 4 + ((Math.random() * 18) | 0);
      const s = codeLine(len);
      x.fillStyle = `rgba(255,255,255,${(0.25 + Math.random() * 0.75).toFixed(2)})`;
      x.fillText(s, cx, y);
      cx += x.measureText(s).width + 18;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function makeWordTexture(text) {
  const c = document.createElement('canvas');
  const x = c.getContext('2d');
  const fs = 440;
  x.font = `800 ${fs}px Unbounded, sans-serif`;
  const m = x.measureText(text);
  const w = Math.ceil(m.width + fs * 0.24);
  const h = Math.ceil(fs * 1.12);
  c.width = w; c.height = h;
  x.font = `800 ${fs}px Unbounded, sans-serif`;
  x.textBaseline = 'middle';
  x.textAlign = 'center';
  x.fillStyle = '#fff';
  x.fillText(text, w / 2, h / 2 + fs * 0.03);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return { texture: t, aspect: w / h };
}

function makePosterTexture(p, i) {
  const W = 1600, H = 1000;
  const M = 110; // safe margin: keeps type clear of the vignette and the screen curve
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.clearRect(0, 0, W, H);
  x.fillStyle = '#fff';
  x.textBaseline = 'top';
  x.font = '500 30px "Geist Mono", monospace';
  x.fillText(p.lang.toUpperCase(), M, 90);
  x.textAlign = 'right';
  x.fillText(`github.com/Turtlemaxx/${p.name}`, W - M, 90);
  x.textAlign = 'left';
  // tick ruler
  x.globalAlpha = 0.5;
  const span = W - 2 * M;
  for (let k = 0; k <= 64; k++) x.fillRect(M + (span / 64) * k, 146, 1, k % 8 === 0 ? 18 : 8);
  x.globalAlpha = 1;
  x.font = '400 28px "Geist Mono", monospace';
  x.fillText(p.date, M, 186);
  // index glyph, top right, clear of the title
  x.font = '200 300px Unbounded, sans-serif';
  x.globalAlpha = 0.12;
  x.textAlign = 'right';
  x.fillText(String(i + 1).padStart(2, '0'), W - M + 10, 150);
  x.globalAlpha = 1;
  x.textAlign = 'left';
  // title, fitted to the safe width
  let fs = 230;
  x.font = `800 ${fs}px Unbounded, sans-serif`;
  while (x.measureText(p.name).width > span && fs > 60) { fs -= 4; x.font = `800 ${fs}px Unbounded, sans-serif`; }
  x.textBaseline = 'alphabetic';
  x.fillText(p.name, M - fs * 0.04, H - 190);
  // description
  x.font = '400 32px "Geist Mono", monospace';
  x.globalAlpha = 0.78;
  x.textBaseline = 'top';
  let desc = p.desc;
  while (x.measureText(desc).width > span && desc.length > 10) desc = desc.slice(0, -2);
  x.fillText(desc === p.desc ? desc : desc.trimEnd() + '...', M, H - 158);
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

/* ------------------------------------------------------------------------ */
/* Shaders                                                                   */
/* ------------------------------------------------------------------------ */
const GRID_VS = /* glsl */`
varying vec2 vUv; varying vec3 vWorld;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const GRID_FS = /* glsl */`
uniform float uTime; uniform vec3 uAccent; uniform float uBright; uniform float uPulse;
varying vec2 vUv; varying vec3 vWorld;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float gridLine(vec2 uv, vec2 cells, float w){
  vec2 g = uv * cells;
  vec2 a = abs(fract(g - 0.5) - 0.5) / fwidth(g);
  return 1.0 - min(min(a.x, a.y) / w, 1.0);
}
void main(){
  vec2 uv = vUv;
  float minor = gridLine(uv, vec2(192.0, 60.0), 1.0);
  float major = gridLine(uv, vec2(48.0, 15.0), 1.3);
  vec2 cellId = floor(uv * vec2(48.0, 15.0));
  vec2 f = fract(uv * vec2(48.0, 15.0));
  float h = hash(cellId);
  float on = step(0.9, h) * (0.55 + 0.45 * sin(uTime * (0.4 + h * 1.6) + h * 40.0));
  float inset = step(0.07, f.x) * step(f.x, 0.93) * step(0.09, f.y) * step(f.y, 0.91);
  // plus markers at major crossings
  vec2 cg = abs(f - 0.0);
  vec3 col = vec3(0.0);
  col += vec3(0.55) * minor * 0.07;
  col += vec3(0.85) * major * 0.2;
  col += mix(vec3(0.75), uAccent * 1.4, step(0.975, h)) * on * inset * 0.09;
  float scan = exp(-pow((uv.y - fract(uTime * 0.035)) * 26.0, 2.0));
  col += vec3(0.65, 0.75, 1.0) * scan * (major * 0.9 + 0.04);
  float ring = exp(-pow((uv.y - 0.5) * 3.0, 2.0));
  col += uAccent * uPulse * ring * 0.15;
  float fade = smoothstep(0.0, 0.3, uv.y) * smoothstep(1.0, 0.7, uv.y);
  float d = length(vWorld - cameraPosition);
  col *= fade * smoothstep(42.0, 14.0, d) * uBright;
  gl_FragColor = vec4(col, 1.0);
}`;

const CORE_VS = /* glsl */`
uniform float uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  vUv = uv;
  vec3 p = position + normal * sin(position.y * 7.0 + uTime * 1.6) * 0.018;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const CORE_FS = /* glsl */`
uniform sampler2D uTex; uniform float uTime; uniform vec3 uAccent; uniform float uPower;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){
  vec2 uv1 = vUv * vec2(3.0, 2.0) + vec2(uTime * 0.008, uTime * 0.035);
  vec2 uv2 = vUv * vec2(5.0, 3.0) + vec2(-uTime * 0.015, uTime * 0.06);
  float g1 = texture2D(uTex, uv1).r;
  float g2 = texture2D(uTex, uv2).r;
  float fres = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2);
  float band = smoothstep(0.46, 0.5, abs(fract(vUv.y * 6.0 - uTime * 0.18) - 0.5));
  vec3 col = uAccent * 0.05;
  col += uAccent * g1 * 1.25;
  col += vec3(0.85, 0.92, 1.0) * g2 * 0.28;
  col += uAccent * band * 0.6;
  col += uAccent * fres * 1.1 + vec3(0.9, 0.95, 1.0) * pow(fres, 5.0) * 1.6;
  gl_FragColor = vec4(col * uPower, 1.0);
}`;

const WORD_VS = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const WORD_FS = /* glsl */`
uniform sampler2D uTex; uniform float uReveal; uniform float uFade; uniform float uTime; uniform float uGlitch; uniform vec2 uMouse;
varying vec2 vUv;
float hash(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  vec2 uv = vUv;
  float slice = floor(uv.y * 22.0);
  float gate = step(0.62, hash(slice * 3.1 + floor(uTime * 9.0)));
  uv.x += (hash(slice + floor(uTime * 14.0)) - 0.5) * uGlitch * gate * 0.07;
  vec2 d = uv - uMouse; d.x *= 4.0;
  float m = exp(-dot(d, d) * 16.0);
  uv -= (uv - uMouse) * m * 0.05;
  float n = hash(floor(uv.y * 48.0)) * 0.12;
  float rv = step(uv.x + n, uReveal * 1.25 - 0.06);
  float sp = 0.003 + uGlitch * 0.006;
  float a = texture2D(uTex, uv).a;
  float ar = texture2D(uTex, uv + vec2(sp, 0.0)).a;
  float ab = texture2D(uTex, uv - vec2(sp, 0.0)).a;
  vec3 col = vec3(ar, a, ab);
  float alpha = max(a, max(ar, ab)) * rv;
  if (alpha < 0.02) discard;
  // edge highlight on the reveal front
  float front = smoothstep(0.08, 0.0, abs(uv.x + n - (uReveal * 1.25 - 0.06)));
  col += vec3(0.4, 0.65, 1.0) * front * 2.0 * (1.0 - step(0.999, uReveal));
  gl_FragColor = vec4(col * uFade, alpha);
}`;

const DUST_VS = /* glsl */`
uniform float uTime; uniform vec3 uMouse; uniform float uPixel; uniform float uSize;
attribute float aSeed; varying float vA; varying float vSeed;
void main(){
  vec3 p = position;
  p.y = mod(position.y + uTime * 0.1 * (0.3 + aSeed) + 7.0, 14.0) - 7.0;
  p.x += sin(uTime * 0.25 + aSeed * 30.0) * 0.35;
  p.z += cos(uTime * 0.2 + aSeed * 17.0) * 0.25;
  vec3 dv = p - uMouse; float l = length(dv);
  p += normalize(dv + 1e-4) * smoothstep(2.4, 0.0, l) * 1.1;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * uPixel * (0.35 + aSeed) / -mv.z;
  vA = (0.35 + 0.65 * sin(uTime * (0.6 + aSeed * 2.0) + aSeed * 50.0) * 0.5 + 0.5) * smoothstep(-26.0, -6.0, mv.z) ;
  vSeed = aSeed;
  gl_Position = projectionMatrix * mv;
}`;
const DUST_FS = /* glsl */`
uniform vec3 uAccent; varying float vA; varying float vSeed;
void main(){
  vec2 c = gl_PointCoord - 0.5; float d = length(c);
  float a = smoothstep(0.5, 0.0, d); a *= a;
  vec3 col = mix(vec3(1.0), uAccent * 1.5, step(0.82, vSeed));
  gl_FragColor = vec4(col * a * vA * 0.9, 1.0);
}`;

const SCREEN_VS = /* glsl */`
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const SCREEN_FS = /* glsl */`
uniform sampler2D uTex; uniform float uTime; uniform float uHover; uniform float uVis; uniform float uSeed; uniform vec3 uAccent; uniform float uActive;
varying vec2 vUv; varying vec3 vN; varying vec3 vV;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*noise(p); p *= 2.03; a *= 0.5; } return s; }
void main(){
  vec2 uv = vUv;
  float t = uTime * 0.05 + uSeed * 7.0;
  vec2 q = vec2(fbm(uv * 3.0 + t), fbm(uv * 3.0 - t + 4.2));
  vec2 r = vec2(fbm(uv * 2.0 + q * 1.8 + uSeed), fbm(uv * 2.0 + q * 1.8 - uSeed + 1.7));
  float f = fbm(uv * 2.2 + r * 1.4);
  vec3 bg = mix(vec3(0.015), vec3(0.13, 0.135, 0.16), smoothstep(0.2, 0.9, f));
  bg += uAccent * pow(clamp(smoothstep(0.35, 1.0, f), 0.0, 1.0), 3.0) * 1.1;
  float iso = abs(fract(f * 10.0 - uTime * 0.08) - 0.5);
  bg += vec3(0.9) * smoothstep(0.04, 0.0, iso) * 0.07;
  float sp = 0.0025 + uHover * 0.01;
  float pr = texture2D(uTex, uv + vec2(sp, 0.0)).a;
  float pg = texture2D(uTex, uv).a;
  float pb = texture2D(uTex, uv - vec2(sp, 0.0)).a;
  vec3 col = bg * (1.0 - pg * 0.85) + vec3(pr, pg, pb) * 1.05;
  col *= 0.92 + 0.08 * sin(uv.y * 900.0);
  float fr = 1.0 - step(0.003, uv.x) * step(uv.x, 0.997) * step(0.005, uv.y) * step(uv.y, 0.995);
  col = mix(col, vec3(0.95), fr * 0.7);
  vec2 vg = uv * (1.0 - uv); col *= pow(clamp(vg.x * vg.y * 16.0, 0.0, 1.0), 0.12);
  float fres = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 3.0);
  col += vec3(0.6, 0.75, 1.0) * fres * 0.25;
  col *= mix(0.28, 1.0, uActive) * (1.0 + uHover * 0.2);
  col = max(col, vec3(0.0)) * uVis;
  gl_FragColor = vec4(col, 1.0);
}`;

const FX = {
  uniforms: {
    tDiffuse: { value: null }, uTime: { value: 0 }, uCA: { value: 0.08 }, uGrain: { value: 0.04 },
    uRes: { value: new THREE.Vector2(1, 1) }, uVignette: { value: 0.55 }, uFlash: { value: 0 },
  },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse; uniform float uTime; uniform float uCA; uniform float uGrain; uniform vec2 uRes; uniform float uVignette; uniform float uFlash;
varying vec2 vUv;
float rand(vec2 co){ return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 uv = vUv; vec2 c = uv - 0.5; float d = dot(c, c);
  vec2 off = c * d * uCA;
  vec3 col;
  col.r = texture2D(tDiffuse, uv + off).r;
  col.g = texture2D(tDiffuse, uv).g;
  col.b = texture2D(tDiffuse, uv - off).b;
  col *= 1.0 - uVignette * smoothstep(0.12, 0.62, d * 1.5);
  col += (rand(uv * uRes + fract(uTime * 7.3) * 91.0) - 0.5) * uGrain;
  col += uFlash * vec3(0.85, 0.92, 1.0);
  gl_FragColor = vec4(col, 1.0);
}`,
};

/* ------------------------------------------------------------------------ */
/* Stage                                                                     */
/* ------------------------------------------------------------------------ */
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));

export class Stage {
  constructor(canvas, app) {
    this.app = app;
    this.canvas = canvas;
    this.reduce = app.reduceMotion;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setClearColor(0x050506, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 900 ? 1.5 : 1.75);
    this.renderer.setPixelRatio(this.dpr);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
    this.camera.position.set(0, 0, CAM_Z);

    this.clock = new THREE.Clock();
    this.time = 0;
    this.introT = 0;
    this.scrollY = 0;
    this.velocity = 0;

    this.state = { sx: 0, sy: -0.1, sz: 0, ss: 1, ex: 0, wm: 1, core: 1, scr: 0, idx: 0, grid: 1, scatter: 0 };
    this.target = { ...this.state };

    this.qBase = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(68), 0, 0));
    this.qUser = new THREE.Quaternion();
    this.angVel = new THREE.Vector3();
    this.dragging = false;
    this.resetting = false;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2(0, 0);
    this.hoverScreen = -1;
    this.flash = 0;
    this.perf = { acc: 0, n: 0, level: 0 };
  }

  async build(projects, onProgress = () => {}) {
    this.buildEnvironment(); onProgress(0.15);
    this.buildHall(); onProgress(0.25);
    await this.buildShell(onProgress); onProgress(0.75);
    this.buildWordmark();
    this.buildDust();
    this.buildScreens(projects); onProgress(0.9);
    this.buildLights();
    this.buildPost();
    this.resize();
    // compile everything up front to avoid a hitch on first reveal
    this.screens.forEach(s => { s.mesh.visible = true; });
    this.renderer.compile(this.scene, this.camera);
    this.screens.forEach(s => { s.mesh.visible = false; });
    onProgress(1);
  }

  buildEnvironment() {
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.BoxGeometry(40, 24, 40), new THREE.MeshBasicMaterial({ color: 0x020203, side: THREE.BackSide }));
    env.add(room);
    const strip = (w, h, pos, color, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      env.add(m);
      return m;
    };
    strip(1.6, 16, [-10, 1, 5], '#ffffff', 3.2);
    strip(0.7, 16, [10, 0, -1], '#ffffff', 2.4);
    strip(12, 2.2, [0, 10, 1], '#ffffff', 1.4);
    strip(16, 0.6, [0, -2, -13], '#4f9cf9', 4);
    strip(9, 0.4, [0, -8, 8], '#ffe6c8', 0.9);
    strip(0.25, 6, [5, 3, 11], '#ffffff', 4);
    strip(0.25, 6, [-6, -2, 12], '#bcd6ff', 3);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromScene(env, 0.035).texture;
    pmrem.dispose();
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 1;
  }

  buildHall() {
    this.gridMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAccent: { value: ACCENT }, uBright: { value: 1 }, uPulse: { value: 0 } },
      vertexShader: GRID_VS, fragmentShader: GRID_FS, side: THREE.BackSide,
    });
    const hall = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 34, 200, 1, true), this.gridMat);
    hall.position.set(0, 0, -4);
    this.hall = hall;
    this.scene.add(hall);
  }

  async buildShell(onProgress) {
    this.shellRoot = new THREE.Group();
    this.shellSpin = new THREE.Group();
    this.shellRoot.add(this.shellSpin);
    this.scene.add(this.shellRoot);

    const glassProps = {
      color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.9, ior: 1.5, dispersion: 4,
      iridescence: 0.35, iridescenceIOR: 1.3, iridescenceThicknessRange: [120, 620],
      clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 0.85, envMapIntensity: 1.0,
      attenuationColor: new THREE.Color('#d6e7ff'), attenuationDistance: 3.2,
    };
    this.glass = new THREE.MeshPhysicalMaterial(glassProps);
    this.glassRim = new THREE.MeshPhysicalMaterial({ ...glassProps, roughness: 0.16, attenuationColor: new THREE.Color('#8fb8ff'), attenuationDistance: 1.4, iridescence: 0.6 });

    this.scutes = [];
    const s = 0.56;
    const hexR = s * 0.9;
    const centers = [];
    for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) {
      const u = s * Math.sqrt(3) * (q + r / 2), v = s * 1.5 * r;
      if (domeR(u, v) < 0.76) centers.push([u, v]);
    }
    const hexPts = [];
    for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; hexPts.push(new THREE.Vector2(Math.cos(a) * hexR, Math.sin(a) * hexR)); }
    const hexShape = roundedShape(hexPts, 0.22);

    const total = centers.length + 26;
    let done = 0;
    const tick = async () => { done++; if (done % 6 === 0) { onProgress(0.25 + 0.5 * done / total); await new Promise(r => setTimeout(r, 0)); } };

    for (const [u, v] of centers) {
      const p = buildPlate(hexShape, u, v, 0.11, hexR);
      this.addScute(p, this.glass, false);
      await tick();
    }

    // marginal rim plates
    const M = 26, r0 = 0.965, r1 = 1.19, g = 0.018;
    const P = (r, th) => new THREE.Vector2(DOME.A * r * Math.cos(th), DOME.B * r * Math.sin(th));
    for (let k = 0; k < M; k++) {
      const t0 = (k / M) * Math.PI * 2 + g, t1 = ((k + 1) / M) * Math.PI * 2 - g, tm = (t0 + t1) / 2;
      const rOut = r1 + 0.05 * Math.max(0, -Math.sin(tm)) * (k % 2 ? 1 : 0.4);
      const c = P((r0 + rOut) / 2, tm);
      const raw = [P(r0, t0), P(r0, tm), P(r0, t1), P(rOut, t1), P(rOut, tm), P(rOut, t0)];
      const pts = raw.map(pt => new THREE.Vector2(pt.x - c.x, -(pt.y - c.y)));
      const p = buildPlate(roundedShape(pts, 0.2), c.x, c.y, 0.04, 0.5);
      this.addScute(p, this.glassRim, true);
      await tick();
    }

    // glowing code core inside the carapace
    this.coreMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: makeCodeTexture() }, uTime: { value: 0 }, uAccent: { value: ACCENT }, uPower: { value: 1 } },
      vertexShader: CORE_VS, fragmentShader: CORE_FS,
    });
    this.core = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), this.coreMat);
    this.core.scale.set(1.5, 0.82, 1.82);
    this.core.position.y = 0.42;
    this.shellSpin.add(this.core);

    // pentatonic note per scute for the touch-to-play shell
    const notes = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    this.scutes.forEach((sc, i) => { sc.note = notes[i % notes.length]; });
  }

  addScute(p, mat, rim) {
    const mesh = new THREE.Mesh(p.geometry, mat);
    mesh.position.copy(p.center);
    this.shellSpin.add(mesh);
    const rnd = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const qRand = new THREE.Quaternion().setFromAxisAngle(rnd, (Math.random() * 0.9 + 0.3) * Math.PI);
    const dir = p.normal.clone().multiplyScalar(1.4).add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)).normalize();
    this.scutes.push({
      mesh, rim, C: p.center.clone(), N: p.normal.clone(), qRand, dir,
      k: 0.75 + Math.random() * 0.6,
      seed: Math.random() * 100,
      delay: Math.random() * 0.55 + (rim ? 0.25 : 0),
      lift: 0, liftV: 0, hot: false, arrived: false,
      wpos: new THREE.Vector3(),
    });
  }

  buildWordmark() {
    const { texture, aspect } = makeWordTexture('TURTLE');
    this.wordMat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: texture }, uReveal: { value: 0 }, uFade: { value: 1 }, uTime: { value: 0 }, uGlitch: { value: 0 }, uMouse: { value: new THREE.Vector2(-9, -9) } },
      vertexShader: WORD_VS, fragmentShader: WORD_FS,
    });
    this.wordMat.alphaToCoverage = true;
    this.wordAspect = aspect;
    this.word = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.wordMat);
    this.word.position.set(0, 0.15, -2.4);
    this.scene.add(this.word);
  }

  buildDust() {
    const N = window.innerWidth < 900 ? 700 : 1500;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 11;
      pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = (Math.random() - 0.5) * 14; pos[i * 3 + 2] = Math.sin(a) * r - 3;
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.dustMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMouse: { value: new THREE.Vector3(0, 0, 50) }, uPixel: { value: this.dpr }, uSize: { value: 70 }, uAccent: { value: ACCENT } },
      vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.dust = new THREE.Points(g, this.dustMat);
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
  }

  buildScreens(projects) {
    this.projects = projects;
    this.screenRoot = new THREE.Group();
    this.screenRoot.position.set(0, 0.72, -7);
    this.scene.add(this.screenRoot);
    this.screens = [];
    this.spacing = 0.8;
    const R = 7.6;
    projects.forEach((p, i) => {
      const geo = new THREE.PlaneGeometry(4.9, 3.0625, 64, 1);
      const pa = geo.attributes.position;
      for (let k = 0; k < pa.count; k++) { const x = pa.getX(k); pa.setZ(k, (x * x) / (2 * 9)); }
      geo.computeVertexNormals();
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTex: { value: makePosterTexture(p, i) }, uTime: { value: 0 }, uHover: { value: 0 }, uVis: { value: 0 }, uSeed: { value: i * 1.37 + 0.2 }, uAccent: { value: ACCENT }, uActive: { value: 0 } },
        vertexShader: SCREEN_VS, fragmentShader: SCREEN_FS, side: THREE.DoubleSide,
      });
      const m = new THREE.Mesh(geo, mat);
      const a = i * this.spacing;
      m.position.set(Math.sin(a) * R, 0, Math.cos(a) * R);
      m.rotation.y = a;
      m.userData.index = i;
      m.visible = false;
      this.screenRoot.add(m);
      this.screens.push({ mesh: m, mat, hover: 0 });
    });
  }

  buildLights() {
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(-5, 7, 8);
    this.scene.add(key);
    this.rim = new THREE.PointLight(ACCENT, 60, 16, 2);
    this.rim.position.set(1.5, 2.5, -3.5);
    this.scene.add(this.rim);
    this.cursorLight = new THREE.PointLight(0xdbe8ff, 22, 10, 2);
    this.cursorLight.position.set(0, 0, 4);
    this.scene.add(this.cursorLight);
  }

  buildPost() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.45, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.fx = new ShaderPass(FX);
    this.composer.addPass(this.fx);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.w = w; this.h = h;
    this.camera.aspect = w / h;
    // keep the shell framed on portrait screens
    this.camera.fov = w / h < 0.8 ? FOV * 1.45 : w / h < 1.2 ? FOV * 1.15 : FOV;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.dpr);
      this.composer.setSize(w, h);
      this.fx.uniforms.uRes.value.set(w * this.dpr, h * this.dpr);
    }
    if (this.dustMat) this.dustMat.uniforms.uPixel.value = this.dpr * (h / 900);
    if (this.word) {
      const z = this.word.position.z;
      const visH = 2 * (CAM_Z - z) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const visW = visH * this.camera.aspect;
      const width = Math.min(visW * 0.9, visH * 2.15);
      this.word.scale.set(width, width / this.wordAspect, 1);
      this.wordBaseY = 0.15;
      this.worldPerPx = visH / h;
    }
  }

  // Screen-space anchor for the verified badge: just past the final letter, upper third.
  badgeAnchor() {
    if (!this.word) return null;
    const p = new THREE.Vector3(this.word.scale.x * 0.5 + 0.06, this.wordBaseY + this.word.scale.y * 0.23, this.word.position.z);
    const cam = this.camera.clone();
    cam.position.set(0, 0, CAM_Z);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    p.project(cam);
    return { x: (p.x * 0.5 + 0.5) * this.w, y: (-p.y * 0.5 + 0.5) * this.h };
  }

  setTarget(t) { Object.assign(this.target, t); }

  /* --- interaction ------------------------------------------------------ */
  dragStart() { this.dragging = true; this.resetting = false; }
  dragMove(dx, dy) {
    const k = 0.0065;
    const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx * k);
    const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy * k);
    this.qUser.premultiply(qy).premultiply(qx).normalize();
    this.angVel.set(dy * k * 60, dx * k * 60, 0);
  }
  dragEnd() { this.dragging = false; }
  resetRotation() { this.resetting = true; this.angVel.set(0, 0, 0); }

  pointerOverShell() {
    let best = 0;
    for (const sc of this.scutes) best = Math.max(best, sc.infl || 0);
    return best > 0.45;
  }

  shatter() {
    for (const sc of this.scutes) sc.liftV += 9 + Math.random() * 9;
    this.angVel.y += (Math.random() - 0.5) * 6;
    this.angVel.x += (Math.random() - 0.5) * 3;
    this.flash = 0.22;
    this.corePulse = 1.6;
  }

  setMaterial(key, value) {
    for (const m of [this.glass, this.glassRim]) {
      if (key === 'roughness' && m === this.glassRim) m.roughness = Math.min(1, value + 0.12);
      else m[key] = value;
    }
  }

  intro() {
    return new Promise((resolve) => {
      const g = window.gsap;
      const o = { t: 0, r: 0, cz: 19 };
      if (this.reduce) { this.introT = 1; this.wordMat.uniforms.uReveal.value = 1; resolve(); return; }
      g.timeline({ onComplete: resolve })
        .to(o, { t: 1, duration: 2.6, ease: 'none', onUpdate: () => { this.introT = o.t; } }, 0)
        .fromTo(o, { cz: 19 }, { cz: CAM_Z, duration: 3.2, ease: 'expo.out', onUpdate: () => { this.camZ = o.cz; } }, 0)
        .to(o, { r: 1, duration: 1.6, ease: 'power2.inOut', onUpdate: () => { this.wordMat.uniforms.uReveal.value = o.r; } }, 0.9)
        .add(() => { this.flash = 0.18; this.gridMat.uniforms.uPulse.value = 1; }, 1.9);
    });
  }

  /* --- frame ------------------------------------------------------------ */
  update() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;
    const t = this.time;
    const st = this.state, tg = this.target;
    const ptr = this.app.pointer;

    for (const k in st) st[k] = damp(st[k], tg[k], k === 'idx' ? 5 : 3.2, dt);
    this.velocity = damp(this.velocity, this.app.velocity || 0, 6, dt);
    const vel = Math.min(Math.abs(this.velocity), 80);

    this.ndc.set((ptr.x / this.w) * 2 - 1, -(ptr.y / this.h) * 2 + 1);
    const nx = ptr.active ? this.ndc.x : 0, ny = ptr.active ? this.ndc.y : 0;

    // camera: intro dolly + subtle parallax
    const cz = this.camZ ?? CAM_Z;
    this.camera.position.x = damp(this.camera.position.x, nx * 0.35, 2.5, dt);
    this.camera.position.y = damp(this.camera.position.y, ny * 0.22, 2.5, dt);
    this.camera.position.z = cz;
    this.camera.lookAt(0, 0, 0);

    // environment reflections slide with the mouse
    this.scene.environmentRotation.set(ny * 0.35, nx * 0.9 + t * 0.04, 0);

    // shell rotation: base tilt, idle drift, mouse tilt, user drag with inertia
    if (!this.dragging) {
      if (this.resetting) {
        this.qUser.slerp(new THREE.Quaternion(), 1 - Math.exp(-5 * dt));
        if (this.qUser.angleTo(new THREE.Quaternion()) < 0.002) { this.qUser.identity(); this.resetting = false; }
      } else if (this.angVel.lengthSq() > 1e-6) {
        const ang = this.angVel.length() * dt;
        const q = new THREE.Quaternion().setFromAxisAngle(this.angVel.clone().normalize(), ang);
        this.qUser.premultiply(q).normalize();
        this.angVel.multiplyScalar(Math.exp(-2.2 * dt));
      }
    }
    // scroll gives the shell a little spin
    if (!this.reduce) this.angVel.y += this.velocity * 0.0009 * dt * 60 * 0.05;
    const idle = this.reduce ? 0 : 1;
    const qTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      -ny * 0.22 + Math.sin(t * 0.4) * 0.05 * idle,
      nx * 0.38 + Math.sin(t * 0.27) * 0.16 * idle,
      Math.sin(t * 0.33) * 0.03 * idle));
    this.shellSpin.quaternion.copy(qTilt).multiply(this.qUser).multiply(this.qBase);

    this.shellRoot.position.set(st.sx, st.sy + Math.sin(t * 0.8) * 0.06 * idle, st.sz);
    this.shellRoot.scale.setScalar(st.ss);
    this.shellRoot.updateMatrixWorld(true);

    // scutes: intro assembly, explode, scatter, touch springs
    const pAspect = this.w / this.h;
    const v3 = this._v3 || (this._v3 = new THREE.Vector3());
    const qI = this._qI || (this._qI = new THREE.Quaternion());
    let anyHot = 0;
    for (let i = 0; i < this.scutes.length; i++) {
      const sc = this.scutes[i];
      // project to screen for proximity
      sc.mesh.getWorldPosition(sc.wpos);
      v3.copy(sc.wpos).project(this.camera);
      const dx = (v3.x - this.ndc.x) * pAspect, dy = v3.y - this.ndc.y;
      const d = Math.hypot(dx, dy);
      const infl = ptr.active && st.scr < 0.5 ? THREE.MathUtils.smoothstep(0.3 * st.ss, 0.0, d) : 0;
      sc.infl = infl;
      anyHot = Math.max(anyHot, infl);
      const targetLift = infl * 0.42;
      sc.liftV += ((targetLift - sc.lift) * 140 - sc.liftV * 11) * dt;
      sc.lift += sc.liftV * dt;
      if (infl > 0.62 && !sc.hot) { sc.hot = true; this.app.sound?.note(sc.note, sc.rim); }
      else if (infl < 0.25) sc.hot = false;

      // intro: fly in from scattered
      const local = THREE.MathUtils.clamp((this.introT * 1.7 - sc.delay) / 0.95, 0, 1);
      const inE = 1 - Math.pow(1 - local, 3);
      const scat = 1 - inE;
      if (local >= 1 && !sc.arrived) { sc.arrived = true; if (i % 3 === 0) this.app.sound?.tick(0.25); }

      const e = st.ex * sc.k;
      const s2 = st.scatter;
      const bob = Math.sin(t * 1.3 + sc.seed) * 0.06 * Math.min(1, e + s2);
      sc.mesh.position.copy(sc.C)
        .addScaledVector(sc.N, e * 1.5 + sc.lift + bob)
        .addScaledVector(sc.dir, s2 * 4.5 * sc.k + scat * 9);
      const rot = Math.min(1, e * 0.45 + s2 * 0.9 + scat);
      qI.identity().slerp(sc.qRand, rot);
      if (s2 > 0.01) {
        const spin = new THREE.Quaternion().setFromAxisAngle(sc.N, t * 0.3 * s2 * (sc.k - 0.5));
        qI.multiply(spin);
      }
      sc.mesh.quaternion.copy(qI);
    }

    // core
    this.corePulse = damp(this.corePulse || 1, 1, 2.5, dt);
    this.coreMat.uniforms.uTime.value = t;
    this.coreMat.uniforms.uPower.value = st.core * (0.85 + anyHot * 0.5) * this.corePulse * Math.min(1, this.introT * 1.5);
    this.core.visible = st.core > 0.01;

    // wordmark: follows page scroll like DOM, fades by section
    const wu = this.wordMat.uniforms;
    wu.uTime.value = t;
    wu.uFade.value = st.wm;
    wu.uGlitch.value = damp(wu.uGlitch.value, Math.min(1, vel * 0.03), 8, dt);
    this.word.visible = st.wm > 0.01;
    this.word.position.y = this.wordBaseY + Math.min(this.scrollY, this.h * 1.5) * this.worldPerPx;
    // mouse in wordmark uv space
    const wp = this._wp || (this._wp = new THREE.Vector3());
    wp.set(this.ndc.x, this.ndc.y, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
    const tz = (this.word.position.z - this.camera.position.z) / wp.z;
    const hx = this.camera.position.x + wp.x * tz, hy = this.camera.position.y + wp.y * tz;
    wu.uMouse.value.set((hx - this.word.position.x) / this.word.scale.x + 0.5, (hy - this.word.position.y) / this.word.scale.y + 0.5);

    // cursor light + dust repulsion at depth ~2
    const lz = (2.5 - this.camera.position.z) / wp.z;
    this.cursorLight.position.set(this.camera.position.x + wp.x * lz, this.camera.position.y + wp.y * lz, 2.5);
    this.dustMat.uniforms.uMouse.value.copy(this.cursorLight.position);
    this.dustMat.uniforms.uTime.value = t;
    this.rim.position.x = 1.5 + Math.sin(t * 0.5) * 2.5;

    // hall
    this.gridMat.uniforms.uTime.value = t;
    this.gridMat.uniforms.uBright.value = st.grid * Math.min(1, 0.2 + this.introT);
    this.gridMat.uniforms.uPulse.value = damp(this.gridMat.uniforms.uPulse.value, 0, 1.5, dt);
    this.hall.rotation.y = damp(this.hall.rotation.y, -st.idx * 0.12 + nx * 0.03, 3, dt);

    // screens carousel
    this.screenRoot.rotation.y = -st.idx * this.spacing;
    this.screenRoot.position.y = 0.72 + (1 - st.scr) * -1.5;
    this.screenRoot.position.z = -7 - (1 - st.scr) * 3;
    let hit = -1;
    if (st.scr > 0.5 && ptr.active) {
      this.raycaster.setFromCamera(this.ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.screens.map(s => s.mesh), false);
      if (hits.length) hit = hits[0].object.userData.index;
    }
    this.hoverScreen = hit;
    this.screens.forEach((s, i) => {
      s.hover = damp(s.hover, hit === i ? 1 : 0, 6, dt);
      const active = 1 - Math.min(1, Math.abs(st.idx - i));
      s.mat.uniforms.uTime.value = t;
      s.mat.uniforms.uHover.value = s.hover;
      s.mat.uniforms.uActive.value = active;
      s.mat.uniforms.uVis.value = st.scr;
      s.mesh.visible = st.scr > 0.02;
      const sc = 1 + s.hover * 0.04;
      s.mesh.scale.set(sc, sc, 1);
    });

    // post
    this.flash = damp(this.flash, 0, 4, dt);
    this.fx.uniforms.uTime.value = t;
    this.fx.uniforms.uFlash.value = this.flash;
    this.fx.uniforms.uCA.value = 0.09 + Math.min(vel * 0.006, 0.28);
    this.bloom.strength = 0.28 + anyHot * 0.18 + this.flash * 1.6;

    this.composer.render(dt);
    this.adapt(dt);
  }

  // drop resolution, then bloom, if the GPU can't keep up
  adapt(dt) {
    const p = this.perf;
    p.acc += dt; p.n++;
    if (p.n < 90) return;
    const avg = p.acc / p.n;
    p.acc = 0; p.n = 0;
    if (avg > 0.026 && p.level < 3) {
      p.level++;
      if (p.level <= 2) { this.dpr = Math.max(1, this.dpr - 0.35); this.resize(); }
      else this.bloom.enabled = false;
    }
  }

  quaternion() { return this.qUser; }
}
