// Piers A to D: floating walks, fingers, piles, gangways, gates, pedestals and
// the covered service trench. Every position comes from layout.piers and
// layout.berths; this file only decides how a dock is put together.
//
// Reading order: Parts (a small geometry builder), textures, materials, then one
// function per thing you could point at on a real pier, then create().
//
// Local terms: "rim" is the pale edge beam round a float, "root" is where a
// finger meets the walk, "tip" is its far end, "well" is the hole a pile
// passes through. Floats are built in water-line space (y = 0 is the water).

import * as THREE from '../../vendor/three.bundle.min.js';
import { DOCK } from '../model/reference.js';
import { COLOR, rng } from './materials.js';

const DECK = DOCK.deckAboveWater;
const TOP = DECK + 0.05; // edge beams stand a finger's width proud of the boards
const KEEL = 0.68; // underside of the deck frame; the floats show below it
const HALF = DOCK.mainWalk / 2;
const RIM = 0.34;
const TRENCH = { x0: 1.5, x1: 2.9, mid: 2.2, floor: 1.0 }; // offset from the pier centre line
const PILE = { r: 0.62, top: 9, bottom: -15 };
const GANG = { len: 81, bays: 16, half: 3, lift: 0.5 }; // lift: deck of the gangway above the float at its roller
const RING_GAP = 200; // ft between life rings along a pier
const FIRE_GAP = 75; // ft between fire points, as the layout check proposes. The concept has them at the gates only.
const STAFF = 34;
const FLAG = { w: 12, h: 9 };
const WIND = new THREE.Vector2(0.74, -0.67).normalize(); // sea breeze, so flags show their face to the default view

const TONE = {
  rim: '#d3cdbf', rimFlex: '#c3cbcd', rubber: '#23282a', bumper: '#2b3032', bumperTip: '#e4e1d8', tub: '#2a3032', under: '#1d2224',
  plate: '#a3abad', trench: '#14191b', alu: '#c2c9cb', gateSteel: '#22343b', navy: '#12323d', buff: '#f3e6c0', red: '#c9301f', ring: '#f0592a',
  body: '#e3e0d6', cap: '#2a373d', panel: '#182226', socketPower: '#f0b72a', socketWater: '#3d9fc0', screen: '#8fe3dc',
};
const TIMBERS = ['#a8794c', '#b58858', '#9a6c42', '#ae7f50', '#a37248'];
const SERVICE = [['power', '#f5c02c'], ['water', '#8fdbe8'], ['data', '#ff4fa0']];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };

/** World height of the float deck right now. */
export const deckHeight = (ctx) => ctx.waterY() + DECK;

// ── Geometry builder ───────────────────────────────────────────────
// Collects faces from many small parts into one geometry. Surface finish is
// stored per vertex (aSurf: roughness, metalness, lamp, screen), so steel,
// timber, rubber and lamp glass can share a single draw call.

class Parts {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.surf = []; this.uvs = []; this.idx = []; this.groups = [];
    this.m = new THREE.Matrix4(); this.v = new THREE.Vector3();
    this.paint('#ffffff');
  }

  /** Finish for everything drawn next. lamp glows at night, screen always. */
  paint(color, rough = 0.8, metal = 0, lamp = 0, screen = 0) {
    this.c = new THREE.Color(color); this.s = [rough, metal, lamp, screen].map((v) => Math.round(clamp01(v) * 255));
    return this;
  }

  /** Same finish, slightly lighter or darker: stops repeated parts looking stamped. */
  shade(k) { this.c.multiplyScalar(k); return this; }

  /** Move the pen: what follows is drawn around (x, y, z), turned ry about the vertical. */
  at(x = 0, y = 0, z = 0, ry = 0) { this.m.makeRotationY(ry).setPosition(x, y, z); return this; }

  vert(x, y, z, nx, ny, nz, u = 0, w = 0) {
    this.v.set(x, y, z).applyMatrix4(this.m); this.pos.push(this.v.x, this.v.y, this.v.z);
    this.v.set(nx, ny, nz).transformDirection(this.m); this.nor.push(this.v.x, this.v.y, this.v.z);
    this.col.push(this.c.r, this.c.g, this.c.b); this.surf.push(...this.s); this.uvs.push(u, w);
    return this.pos.length / 3 - 1;
  }

  /** Flat convex face. `out` is roughly the way it should look; the order of points does not matter. */
  face(pts, out, uv) {
    let nx = 0, ny = 0, nz = 0; // Newell's method: stable even when two points coincide
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    const L = Math.hypot(nx, ny, nz); if (L < 1e-7) return this;
    const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0 ? -1 : 1;
    nx *= flip / L; ny *= flip / L; nz *= flip / L;
    const i0 = pts.map((p) => this.vert(p[0], p[1], p[2], nx, ny, nz, ...(uv ? uv(p) : [])))[0];
    for (let i = 1; i < pts.length - 1; i++) flip > 0 ? this.idx.push(i0, i0 + i, i0 + i + 1) : this.idx.push(i0, i0 + i + 1, i0 + i);
    return this;
  }

  /** Box from corner to corner. skip: letters of hidden faces, from x X y Y z Z. */
  box(x0, y0, z0, x1, y1, z1, skip = 'y') {
    const f = {
      x: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]], X: [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]],
      y: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]], Y: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]],
      z: [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1]], Z: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
    };
    for (const k in f) if (!skip.includes(k)) this.face(f[k].slice(0, 4), f[k][4]);
    return this;
  }

  /** Box with its four top edges chamfered: the shape of most cast and pressed parts. */
  slab(x0, y0, z0, x1, y1, z1, c = 0.05) {
    const a = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], b = [[x0 + c, z0 + c], [x1 - c, z0 + c], [x1 - c, z1 - c], [x0 + c, z1 - c]];
    const out = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, o = out[i];
      this.face([[a[i][0], y0, a[i][1]], [a[j][0], y0, a[j][1]], [a[j][0], y1 - c, a[j][1]], [a[i][0], y1 - c, a[i][1]]], o);
      this.face([[a[i][0], y1 - c, a[i][1]], [a[j][0], y1 - c, a[j][1]], [b[j][0], y1, b[j][1]], [b[i][0], y1, b[i][1]]], [o[0], 1, o[2]]);
    }
    return this.face(b.map((p) => [p[0], y1, p[1]]), [0, 1, 0]);
  }

  /** Straight square member between two points, w wide and h deep. */
  bar(p, q, w, h = w, caps = true) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], L = Math.hypot(...d) || 1;
    const f = d.map((v) => v / L);
    let s = Math.abs(f[1]) > 0.98 ? [1, 0, 0] : [f[2], 0, -f[0]]; const sl = Math.hypot(...s); s = s.map((v) => v / sl);
    const u = [f[1] * s[2] - f[2] * s[1], f[2] * s[0] - f[0] * s[2], f[0] * s[1] - f[1] * s[0]];
    const c = (o, a, b) => [o[0] + (s[0] * a * w + u[0] * b * h) / 2, o[1] + (s[1] * a * w + u[1] * b * h) / 2, o[2] + (s[2] * a * w + u[2] * b * h) / 2];
    const k = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = [k[i], k[(i + 1) % 4]], m = [a[0] + b[0], a[1] + b[1]];
      this.face([c(p, ...a), c(p, ...b), c(q, ...b), c(q, ...a)], [s[0] * m[0] + u[0] * m[1], s[1] * m[0] + u[1] * m[1], s[2] * m[0] + u[2] * m[1]]);
    }
    if (caps) { this.face(k.map((a) => c(p, ...a)), f.map((v) => -v)); this.face(k.map((a) => c(q, ...a)), f); }
    return this;
  }

  /** Turned shape about the vertical. rings: [radius, y, paint?], smooth round, crisp along. */
  lathe(rings, seg = 12, ox = 0, oz = 0) {
    for (let i = 0; i < rings.length - 1; i++) {
      const [r0, y0] = rings[i], [r1, y1, p] = rings[i + 1];
      if (p) this.paint(...p);
      const nr = y1 - y0, ny = r0 - r1, L = Math.hypot(nr, ny) || 1, base = this.pos.length / 3;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        this.vert(ox + c * r0, y0, oz + s * r0, (c * nr) / L, ny / L, (s * nr) / L); this.vert(ox + c * r1, y1, oz + s * r1, (c * nr) / L, ny / L, (s * nr) / L);
      }
      for (let k = 0; k < seg; k++) {
        const a = base + k * 2;
        if (r1 > 1e-4) this.idx.push(a, a + 1, a + 3); if (r0 > 1e-4) this.idx.push(a, a + 3, a + 2);
      }
    }
    return this;
  }

  /** Round bar between two points. */
  tube(p, q, r, seg = 6) {
    const f = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
    const s = new THREE.Vector3(Math.abs(f.y) > 0.9 ? 1 : 0, Math.abs(f.y) > 0.9 ? 0 : 1, 0).cross(f).normalize(), u = f.clone().cross(s), base = this.pos.length / 3;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), n = [s.x * c + u.x * d, s.y * c + u.y * d, s.z * c + u.z * d];
      for (const o of [p, q]) this.vert(o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r, ...n);
    }
    for (let k = 0; k < seg; k++) { const a = base + k * 2; this.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    return this;
  }

  /** Ring standing in the plane x = 0 (a life ring on a board that faces along x). */
  torus(y, z, x, R, r, seg, tubeSeg, colors) {
    for (let i = 0; i < seg; i++) {
      this.paint(...colors[Math.floor((i / seg) * 8) % 2]);
      const base = this.pos.length / 3;
      for (let e = 0; e < 2; e++) for (let k = 0; k <= tubeSeg; k++) {
        const a = ((i + e) / seg) * Math.PI * 2, b = (k / tubeSeg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        this.vert(x + r * sb, y + sa * (R + r * cb), z + ca * (R + r * cb), sb, sa * cb, ca * cb);
      }
      const n = tubeSeg + 1;
      for (let k = 0; k < tubeSeg; k++) this.idx.push(base + k, base + k + 1, base + n + k + 1, base + k, base + n + k + 1, base + n + k);
    }
    return this;
  }

  /**
   * Edge beam along a plan outline [[x, z], …]: outer face, chamfer, top, inner lip,
   * mitred at every corner. side: +1 when the inside is to the right of travel
   * seen from above with z down the page. Returns the inner line so decking can meet it exactly.
   */
  rim(pts, { closed = false, side = 1, w = RIM, top = TOP, bottom = KEEL, c = 0.07 } = {}) {
    const n = pts.length, segs = closed ? n : n - 1;
    const nrm = Array.from({ length: segs }, (_, i) => { const a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(-(b[1] - a[1]) / L) * side, ((b[0] - a[0]) / L) * side]; });
    const inset = (d) => pts.map((p, i) => {
      const a = nrm[closed ? (i + n - 1) % n : i - 1], b = nrm[i];
      if (!a || !b) { // open end: cut square to the walk, not to the beam
        const q = a || b, e = Math.abs(q[1]) > 0.5 ? [0, Math.sign(q[1])] : [Math.sign(q[0]), 0], k = d / (q[0] * e[0] + q[1] * e[1]);
        return [p[0] + e[0] * k, p[1] + e[1] * k];
      }
      const k = d / (1 + a[0] * b[0] + a[1] * b[1]);
      return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
    });
    const m = inset(c), q = inset(w);
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n, o = [-nrm[i][0], 0, -nrm[i][1]], P = (l, k, y) => [l[k][0], y, l[k][1]];
      this.face([P(pts, i, bottom), P(pts, j, bottom), P(pts, j, top - c), P(pts, i, top - c)], o);
      this.face([P(pts, i, top - c), P(pts, j, top - c), P(m, j, top), P(m, i, top)], [o[0], 1, o[2]]);
      this.face([P(m, i, top), P(m, j, top), P(q, j, top), P(q, i, top)], [0, 1, 0]);
      this.face([P(q, i, top), P(q, j, top), P(q, j, top - 0.09), P(q, i, top - 0.09)], [-o[0], 0, -o[2]]);
    }
    return q;
  }

  /** Start a new material group (only the flex finger needs this). */
  group() { this.groups.push(this.idx.length); return this; }

  geometry({ uv = false, surf = true } = {}) {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (surf) g.setAttribute('aSurf', new THREE.BufferAttribute(new Uint8Array(this.surf), 4, true));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    this.groups.forEach((s, i) => g.addGroup(s, (this.groups[i + 1] ?? this.idx.length) - s, i));
    return g;
  }
}

// ── Textures ───────────────────────────────────────────────────────

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };

function asTexture(c, { color = true, repeat = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return t;
}

/** Normal map from a greyscale height drawing. Edges wrap, so it tiles. */
function normalMap(c, strength) {
  const w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data;
  const [out, g] = canvas(w, h), img = g.createImageData(w, h), at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength, L = Math.hypot(nx, ny, 1);
    img.data[i] = (nx / L) * 127 + 128; img.data[i + 1] = (ny / L) * 127 + 128; img.data[i + 2] = (1 / L) * 127 + 128; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return asTexture(out, { color: false });
}

/** Grooved hardwood boards, 16 to a repeat of 8 × 8 ft (6 in boards). Boards run along u. */
function plankTextures(size) {
  const [c, g] = canvas(size, size), [hc, hg] = canvas(size, size), r = rng(4711), n = 16, bh = size / n, u = size / 1024;
  const base = ['#c0a27c', '#b89871', '#c8ac88', '#b1916c', '#bfa583', '#c4a47a', '#ad9072', '#c9b08f'];
  hg.fillStyle = '#c8c8c8'; hg.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) {
    const y = i * bh;
    g.fillStyle = base[Math.floor(r() * base.length)]; g.fillRect(0, y, size, bh);
    for (let k = 0; k < 70; k++) { // grain
      g.fillStyle = r() < 0.6 ? `rgba(84,56,30,${0.03 + r() * 0.09})` : `rgba(255,240,214,${0.03 + r() * 0.08})`;
      const x = r() * size, w = (60 + r() * 420) * u, yy = y + r() * bh, hh = (0.8 + r() * 1.8) * u;
      g.fillRect(x, yy, w, hh); g.fillRect(x - size, yy, w, hh);
    }
    for (let k = 1; k < 6; k++) { // anti-slip grooves
      const yy = y + (k * bh) / 6;
      g.fillStyle = 'rgba(66,44,26,.24)'; g.fillRect(0, yy, size, 2.2 * u); hg.fillStyle = '#8c8c8c'; hg.fillRect(0, yy, size, 2.6 * u);
    }
    for (const x of [0.125, 0.375, 0.625, 0.875]) for (const v of [0.25, 0.75]) { // screws over the joists
      g.fillStyle = 'rgba(48,40,34,.6)'; g.beginPath(); g.arc(x * size, y + v * bh, 3 * u, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,250,240,.35)'; g.beginPath(); g.arc(x * size - 0.8 * u, y + v * bh - 0.8 * u, 1.3 * u, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(38,26,16,.86)'; g.fillRect(0, y, size, 4 * u); g.fillStyle = 'rgba(255,244,224,.22)'; g.fillRect(0, y + 4 * u, size, 1.6 * u);
    hg.fillStyle = '#202020'; hg.fillRect(0, y, size, 4 * u); hg.fillStyle = '#a8a8a8'; hg.fillRect(0, y + 4 * u, size, 2 * u); hg.fillRect(0, y - 2 * u, size, 2 * u);
  }
  return { map: asTexture(c, { aniso: 16 }), normal: normalMap(hc, 1.5 * u) };
}

/** Pressed metal trench cover: raised lozenge tread, one 4 ft section per repeat. */
function lidTextures(high) {
  const W = high ? 384 : 192, H = W * 2.5, [c, g] = canvas(W, H), [hc, hg] = canvas(W, H), s = W / 384, r = rng(97);
  g.fillStyle = '#c6cbcb'; g.fillRect(0, 0, W, H); hg.fillStyle = '#707070'; hg.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { const v = 150 + r() * 100; g.fillStyle = `rgba(${v},${v},${v},.08)`; g.fillRect(r() * W, r() * H, 2 + r() * 30 * s, 1 + r() * 5 * s); }
  const step = 48 * s;
  for (let j = 0; j * step < H; j++) for (let i = 0; i * step < W; i++) {
    const cx = (i + 0.5) * step, cy = (j + 0.5) * step, a = (i + j) % 2 ? 0.78 : -0.78;
    for (const [q, f] of [[hg, '#e8e8e8'], [g, 'rgba(255,255,255,.5)']]) { q.save(); q.translate(cx, cy); q.rotate(a); q.fillStyle = f; q.beginPath(); q.ellipse(0, 0, 17 * s, 4.6 * s, 0, 0, 7); q.fill(); q.restore(); }
    g.save(); g.translate(cx + 2 * s, cy + 3 * s); g.rotate(a); g.strokeStyle = 'rgba(50,60,62,.3)'; g.lineWidth = 2 * s; g.beginPath(); g.ellipse(0, 0, 17 * s, 4.6 * s, 0, 0.2, 2.8); g.stroke(); g.restore();
  }
  for (const [x, y, w, h] of [[0, 0, W, 7 * s], [W * 0.36, 34 * s, W * 0.28, 15 * s], [W * 0.36, H - 49 * s, W * 0.28, 15 * s]]) { g.fillStyle = 'rgba(22,28,30,.92)'; g.fillRect(x, y, w, h); hg.fillStyle = '#101010'; hg.fillRect(x, y, w, h); }
  for (const x of [22, 362]) for (const y of [30, H / s - 30]) { g.fillStyle = '#6d7678'; g.beginPath(); g.arc(x * s, y * s, 7 * s, 0, 7); g.fill(); }
  return { map: asTexture(c, { aniso: 16 }), normal: normalMap(hc, 1.7) };
}

// Stencil lettering drawn as strokes, so berth numbers look painted and never
// depend on a font having loaded. Each glyph lives in a 0.56 × 1 box.
const GLYPH = {
  A: (g) => { g.moveTo(0.06, 1); g.lineTo(0.28, 0.02); g.lineTo(0.5, 1); g.moveTo(0.1, 0.7); g.lineTo(0.46, 0.7); },
  B: (g) => { g.moveTo(0.085, 1); g.lineTo(0.085, 0); g.moveTo(0.1, 0.085); g.lineTo(0.27, 0.085); g.arc(0.27, 0.28, 0.195, -Math.PI / 2, Math.PI / 2); g.lineTo(0.1, 0.475); g.moveTo(0.1, 0.475); g.lineTo(0.26, 0.475); g.arc(0.26, 0.695, 0.22, -Math.PI / 2, Math.PI / 2); g.lineTo(0.1, 0.915); },
  C: (g) => { g.arc(0.28, 0.28, 0.195, -0.15, Math.PI, true); g.lineTo(0.085, 0.72); g.arc(0.28, 0.72, 0.195, Math.PI, 0.15, true); },
  D: (g) => { g.moveTo(0.085, 1); g.lineTo(0.085, 0); g.moveTo(0.1, 0.085); g.lineTo(0.255, 0.085); g.arc(0.255, 0.305, 0.22, -Math.PI / 2, 0); g.arc(0.255, 0.695, 0.22, 0, Math.PI / 2); g.lineTo(0.1, 0.915); },
  T: (g) => { g.moveTo(0, 0.085); g.lineTo(0.56, 0.085); g.moveTo(0.28, 0.08); g.lineTo(0.28, 1); },
  0: (g) => { g.arc(0.28, 0.28, 0.195, Math.PI, 0); g.arc(0.28, 0.72, 0.195, 0, Math.PI); g.closePath(); },
  1: (g) => { g.moveTo(0.1, 0.23); g.lineTo(0.34, 0.06); g.lineTo(0.34, 1); },
  2: (g) => { g.arc(0.28, 0.28, 0.195, Math.PI, 0.5); g.lineTo(0.1, 0.915); g.lineTo(0.5, 0.915); },
  3: (g) => { g.arc(0.27, 0.28, 0.195, Math.PI, Math.PI / 2); g.moveTo(0.27, 0.475); g.arc(0.27, 0.695, 0.22, -Math.PI / 2, Math.PI); },
  4: (g) => { g.moveTo(0.36, 0.03); g.lineTo(0.09, 0.7); g.lineTo(0.56, 0.7); g.moveTo(0.4, 0.42); g.lineTo(0.4, 1); },
  5: (g) => { g.moveTo(0.48, 0.085); g.lineTo(0.12, 0.085); g.lineTo(0.11, 0.45); g.lineTo(0.27, 0.45); g.arc(0.265, 0.683, 0.232, -Math.PI / 2, Math.PI * 0.95); },
  6: (g) => { g.arc(0.28, 0.28, 0.195, -0.1, Math.PI, true); g.lineTo(0.085, 0.7); g.moveTo(0.49, 0.7); g.arc(0.28, 0.7, 0.2, 0, Math.PI * 2); },
  7: (g) => { g.moveTo(0.02, 0.085); g.lineTo(0.46, 0.085); g.lineTo(0.18, 1); },
  8: (g) => { g.arc(0.28, 0.275, 0.187, 0, 7); g.moveTo(0.495, 0.7); g.arc(0.28, 0.7, 0.215, 0, 7); },
  9: (g) => { g.arc(0.28, 0.72, 0.195, Math.PI - 0.1, 0, true); g.lineTo(0.475, 0.3); g.moveTo(0.475, 0.3); g.arc(0.28, 0.3, 0.195, 0, 7); },
};
const BRIDGE = { A: [0.28], B: [0.2], D: [0.2], 0: [0.28], 4: [0.3], 6: [0.28], 8: [0.28], 9: [0.28] }; // where the stencil sheet holds its islands

/** Draw a word of stencil glyphs centred on (cx, cy), h pixels tall. */
function stencil(g, word, cx, cy, h, color, bridges = true) {
  const pitch = 0.7, wide = (word.length - 1) * pitch + 0.56, k = Math.ceil(h) + 4, [c, d] = canvas(Math.ceil(wide * h) + 8, k + 4);
  [...word].forEach((ch, i) => {
    d.save(); d.translate(4 + i * pitch * h, 4); d.scale(h, h); d.beginPath(); GLYPH[ch](d);
    d.lineWidth = 0.17; d.lineJoin = 'miter'; d.strokeStyle = color; d.stroke();
    if (bridges) { d.globalCompositeOperation = 'destination-out'; for (const x of BRIDGE[ch] || []) d.fillRect(x - 0.028, 0, 0.056, 1); }
    d.restore();
  });
  g.drawImage(c, cx - c.width / 2, cy - c.height / 2);
}

/** One atlas for every berth number, plus the small notices. Returns cell(name) → [u, v, du, dv]. */
function labelAtlas(berths, size) {
  const [c, g] = canvas(size, size), cols = 12, cw = size / cols, ch = cw / 2, cells = {}, s = cw / 170;
  const put = (name, x, y, w, h) => { cells[name] = [x / size, 1 - (y + h) / size, w / size, h / size]; };
  const plate = (x, y, w, h, fill, r = 12) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x + 2 * s, y + 2 * s, w - 4 * s, h - 4 * s, r * s); g.fill(); };
  berths.forEach((b, i) => {
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
    plate(x, y, cw, ch, b.guest ? '#1b4f8f' : TONE.navy);
    g.strokeStyle = 'rgba(243,230,192,.75)'; g.lineWidth = 2 * s; g.beginPath(); g.roundRect(x + 7 * s, y + 7 * s, cw - 14 * s, ch - 14 * s, 8 * s); g.stroke();
    stencil(g, b.id, x + cw / 2, y + ch / 2, ch * 0.62, '#fbf6e6');
    put(b.id, x, y, cw, ch);
  });
  const y = Math.ceil(berths.length / cols) * ch + 4 * s, H = size - y - 2 * s;
  const font = (w, px) => `${w} ${px * s}px Archivo, "Helvetica Neue", Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  { // Guest sign: blue band, buff field, a boat on two waves
    const w = H * 1.36, m = w / 2;
    plate(0, y, w, H, '#f7e3a0', 16); g.save(); g.beginPath(); g.roundRect(2 * s, y + 2 * s, w - 4 * s, H - 4 * s, 16 * s); g.clip(); g.fillStyle = '#1b4f8f'; g.fillRect(0, y, w, H * 0.42); g.restore();
    g.fillStyle = '#fdf1cb'; g.font = font(800, 92); g.fillText('GUEST', m, y + H * 0.23);
    g.fillStyle = '#1b4f8f'; g.beginPath(); g.moveTo(m - 58 * s, y + H * 0.7); g.lineTo(m + 62 * s, y + H * 0.7); g.lineTo(m + 40 * s, y + H * 0.8); g.lineTo(m - 40 * s, y + H * 0.8); g.fill();
    g.beginPath(); g.moveTo(m - 2 * s, y + H * 0.67); g.lineTo(m - 2 * s, y + H * 0.47); g.lineTo(m + 46 * s, y + H * 0.67); g.fill(); g.beginPath(); g.moveTo(m - 10 * s, y + H * 0.67); g.lineTo(m - 10 * s, y + H * 0.51); g.lineTo(m - 40 * s, y + H * 0.67); g.fill();
    g.strokeStyle = '#1b4f8f'; g.lineWidth = 7 * s; g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(m + (i - 20) * 7.4 * s, y + H * 0.89 + Math.sin(i * 0.63) * 6 * s); g.stroke();
    put('guest', 0, y, w, H);
    let x = w + 6 * s;
    for (const [name, fill, ink, text, n] of [['fire', '#c9301f', '#fff6e6', 'FIRE POINT', 330], ['ring', '#f4f0e4', '#c4431a', 'LIFE RING', 330]]) {
      plate(x, y, n * s, 74 * s, fill, 8); g.fillStyle = ink; g.font = font(800, 46); g.fillText(text, x + (n * s) / 2, y + 40 * s); put(name, x, y, n * s, 74 * s); x += (n + 6) * s;
    }
  }
  const t = asTexture(c, { repeat: false, aniso: 16 });
  return { texture: t, cell: (n) => cells[n] };
}

/** Pier name boards (top row) and code flags (bottom row) in one image. */
function signAtlas(piers, layout, high) {
  const k = high ? 1 : 0.5, W = 2048 * k, H = 1280 * k, [c, g] = canvas(W, H), font = (w, px) => `${w} ${px}px Archivo, "Helvetica Neue", Arial, sans-serif`;
  g.scale(k, k);
  const cells = {}, put = (n, x, y, w, h) => { cells[n] = [x / 2048, 1 - (y + h) / 1280, w / 2048, h / 1280]; };
  const flag = {
    A: [['#f7f5ee', 0, 0, 0.5, 1], ['#0d3f8f', 0.5, 0, 0.5, 1]],
    B: [['#cf1d28', 0, 0, 1, 1]],
    C: [['#0d3f8f', 0, 0, 1, 0.2], ['#f7f5ee', 0, 0.2, 1, 0.2], ['#cf1d28', 0, 0.4, 1, 0.2], ['#f7f5ee', 0, 0.6, 1, 0.2], ['#0d3f8f', 0, 0.8, 1, 0.2]],
    D: [['#f6c21c', 0, 0, 1, 0.25], ['#0d3f8f', 0, 0.25, 1, 0.5], ['#f6c21c', 0, 0.75, 1, 0.25]],
  };
  const drawFlag = (id, x, y, w, h) => { for (const [f, a, b, dw, dh] of flag[id] || flag.B) { g.fillStyle = f; g.fillRect(x + a * w, y + b * h, dw * w + 0.5, dh * h + 0.5); } };
  piers.forEach((p, i) => {
    const x = i * 512, m = x + 256, n = layout.berths.filter((b) => b.pier === p.id), guests = n.filter((b) => b.guest);
    // name board, 512 × 832
    g.fillStyle = TONE.navy; g.fillRect(x, 0, 512, 832);
    g.strokeStyle = 'rgba(243,230,192,.55)'; g.lineWidth = 4; g.strokeRect(x + 24, 24, 464, 784);
    g.fillStyle = TONE.buff; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font(700, 62);
    [...'PIER'].forEach((ch, j) => g.fillText(ch, m + (j - 1.5) * 74, 92));
    stencil(g, p.id, m, 372, 420, '#fffaf0', false);
    g.fillStyle = TONE.buff; g.fillRect(x + 64, 630, 384, 4);
    g.font = font(700, 50); g.fillText(`${n.length} berths`, m, 686);
    g.font = font(500, 40); g.fillText(guests.length ? `Guests ${guests[0].id} to ${guests.at(-1).id}` : `Boats to ${p.longest} ft`, m, 748);
    put(`sign${p.id}`, x + 1, 1, 510, 830);
    // flag, 512 × 384: colours, cloth weave, sewn seams, hoist band
    const y = 864, w = 512, h = 384;
    drawFlag(p.id, x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,.035)'; for (let q = 0; q < w; q += 3) g.fillRect(x + q, y, 1, h); for (let q = 0; q < h; q += 3) g.fillRect(x, y + q, w, 1);
    g.strokeStyle = 'rgba(20,20,30,.2)'; g.lineWidth = 2; for (const [, a, b, dw, dh] of flag[p.id] || []) g.strokeRect(x + a * w, y + b * h, dw * w, dh * h);
    g.fillStyle = '#efeadb'; g.fillRect(x, y, 12, h);
    put(`flag${p.id}`, x + 2, y + 2, 508, 380);
  });
  return { texture: asTexture(c, { repeat: false, aniso: 16 }), cell: (n) => cells[n] };
}

// ── Materials ──────────────────────────────────────────────────────

// A little large-scale mottling so long runs of deck and concrete do not look printed.
const NOISE = /* glsl */ `
float dkHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float dkNoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(dkHash(i),dkHash(i+vec2(1,0)),f.x),mix(dkHash(i+vec2(0,1)),dkHash(i+vec2(1,1)),f.x),f.y); }`;

/** Standard material with the dock extras. surf: read finish from aSurf. gone: dissolve by the per-instance aGone. */
function dockMaterial(uniforms, { surf = false, gone = false, ...o }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  m.defines = { ...(surf && { DK_SURF: '' }), ...(gone && { DK_GONE: '' }) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = uniforms.uNight;
    s.vertexShader = `varying vec3 vAt;
#ifdef DK_SURF
attribute vec4 aSurf; varying vec4 vSurf;
#endif
#ifdef DK_GONE
attribute float aGone; varying float vGone;
#endif
` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vAt = position;
#ifdef DK_SURF
vSurf = aSurf;
#endif
#ifdef DK_GONE
vGone = aGone;
#endif`);
    s.fragmentShader = `varying vec3 vAt; uniform float uNight; ${NOISE}
#ifdef DK_SURF
varying vec4 vSurf;
#endif
#ifdef DK_GONE
varying float vGone;
#endif
` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
#ifdef DK_GONE
if (vGone > 0.001 && vGone > fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))) discard;
#endif
{ float n = dkNoise(vAt.xz*.21)*.6 + dkNoise(vAt.xz*1.3 + vAt.y*2.1)*.4; diffuseColor.rgb *= .9 + .2*n; }`)
      .replace('#include <roughnessmap_fragment>', `#ifdef DK_SURF
float roughnessFactor = clamp(vSurf.x + (dkNoise(vAt.xz*2.3 + vAt.y*3.7)-.5)*.12, .05, 1.);
#else
#include <roughnessmap_fragment>
#endif`)
      .replace('#include <metalnessmap_fragment>', `#ifdef DK_SURF
float metalnessFactor = vSurf.y;
#else
#include <metalnessmap_fragment>
#endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
#ifdef DK_SURF
totalEmissiveRadiance += vColor.rgb*(vSurf.z*uNight*3.2 + vSurf.w*(.35 + .9*uNight));
#endif`);
  };
  m.customProgramCacheKey = () => `dock-${surf}-${gone}`;
  return m;
}

/** Name boards and flags. Only vertices with aFlag.x > 0 move: amount grows from hoist to fly. */
function signMaterial(uniforms, map) {
  const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.75, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.1 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime: uniforms.uTime, uWind: { value: WIND } });
    s.vertexShader = `attribute vec3 aFlag; uniform float uTime; uniform vec2 uWind;
float dkA, dkP; vec2 dkAcross;
float dkWave(float a, float p){ return pow(a,.8)*(.85*sin(a*8.2-uTime*5.1+p) + .24*sin(a*14.7-uTime*8.3+p*1.7)); }
` + s.vertexShader
      .replace('#include <beginnormal_vertex>', `dkA = aFlag.x; dkP = aFlag.z + aFlag.y*1.1; dkAcross = vec2(-uWind.y, uWind.x);
vec3 objectNormal = normal;
if (dkA > 0.) { float e = .02; float g = (dkWave(dkA+e, dkP)-dkWave(dkA, dkP))/(e*${FLAG.w.toFixed(1)}); objectNormal = normalize(vec3(dkAcross.x - uWind.x*g, .08*sin(dkA*6.-uTime*3.), dkAcross.y - uWind.y*g)); }`)
      .replace('#include <begin_vertex>', `vec3 transformed = position;
if (dkA > 0.) { float w = dkWave(dkA, dkP); transformed.xz += dkAcross*w - uWind*dkA*dkA*.55; transformed.y -= pow(dkA,1.7)*(1.1 + .25*sin(uTime*1.3+dkP)); }`);
  };
  return m;
}

/** Flat plates from the label atlas, one instance each. */
function labelMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'attribute vec4 aCell;\n' + s.vertexShader.replace('#include <uv_vertex>', 'vMapUv = aCell.xy + uv*aCell.zw;');
  };
  return m;
}

// The services lens. Lines are flat ribbons that keep a minimum width on screen,
// so three separate colours still read from 800 ft up. Stand over them and they
// lie in the open trench at true size; move away and they lift just clear of the
// deck, so boats and piles still hide them but the boards never do.
function serviceMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
    vertexShader: /* glsl */ `
attribute vec2 aAlong; attribute vec4 aRib; attribute vec4 aPath; attribute vec3 color; // aRib: lane offset x and z, then position across the ribbon (or dot). aPath: distance run, share of quay height, is a dot, lies in the trench
uniform float uPx, uQuay; varying vec3 vC; varying vec2 vQ; varying float vS; varying float vNode;
void main(){
  vec3 p = position; p.y += aPath.y*uQuay;
  vec4 mv = viewMatrix*modelMatrix*vec4(p,1.);
  float away = max(0., -mv.z), px = uPx*away; // px: feet per screen pixel here
  float gap = clamp((aPath.w > .5 ? 5.2 : 3.)*px, .46, 4.2), far = smoothstep(12.,38.,away); // branches stay finer than the main run
  vC = color; vS = aPath.x; vNode = aPath.z; vQ = aRib.zw;
  if (aPath.z > .5) { mv = viewMatrix*modelMatrix*vec4(p.x, p.y+min(px*.9,1.5), p.z, 1.); mv.xy += aRib.zw*clamp(2.9*px, .42, 2.6); }
  else {
    // Lanes lie flat in the trench up close. Further off they turn to face the
    // eye, so three colours stay apart even from a low angle.
    vec3 dir = vec3(aAlong.x, 0., aAlong.y), flatSide = vec3(-aAlong.y, 0., aAlong.x);
    vec3 look = normalize((modelMatrix*vec4(p,1.)).xyz - cameraPosition), facing = cross(look, dir); facing *= sign(dot(facing, flatSide)+1e-5)/max(length(facing), 1e-4);
    vec3 side = normalize(mix(flatSide, facing, far));
    p += side*(dot(aRib.xy, flatSide.xz) + aRib.z*.5)*gap + dir*dot(aRib.xy, dir.xz)*min(gap, 1.2);
    p.y += aPath.w*.44*far + min(px*.9, 1.) + abs(side.y)*gap*1.5; // and lift clear of the boards
    mv = viewMatrix*modelMatrix*vec4(p,1.);
  }
  gl_Position = projectionMatrix*mv;
}`,
    fragmentShader: /* glsl */ `
uniform float uFade, uTime, uNight; varying vec3 vC; varying vec2 vQ; varying float vS; varying float vNode;
void main(){
  float d = vNode > .5 ? length(vQ) : abs(vQ.x);
  float core = 1.-smoothstep(.56,.72,d), halo = 1.-smoothstep(.72,1.,d);
  float f = fract((vS - uTime*70.)/150.), pulse = smoothstep(.62,1.,f)*(1.-smoothstep(.985,1.,f));
  vec3 hue = max(vec3(0.), mix(vec3(dot(vC, vec3(.3,.6,.1))), vC, 1.35)); // the film curve pales bright colours, so start richer
  vec3 c = hue*(vNode > .5 ? 1.1 : 1.+pulse*.9) + (vNode > .5 ? 0. : pulse*.12);
  gl_FragColor = vec4(mix(vC*.02, c, core), max(core, halo*.55)*uFade);
  if (gl_FragColor.a < .01) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

// ── Parts of a pier ────────────────────────────────────────────────

/** Where the walk can be cut into ~40 ft modules without a joint landing on a finger root or a pedestal. */
function moduleJoints(pier, berths, roots) {
  const n = Math.max(1, Math.round((pier.z1 - pier.z0) / 40)), out = [pier.z0];
  const clear = (z) => Math.min(...roots.map((r) => Math.max(r.a - z, z - r.b)), ...berths.map((b) => Math.abs(b.z - z) - 0.7));
  for (let i = 1; i < n; i++) {
    const want = lerp(pier.z0, pier.z1, i / n); let best = want, score = -1e9;
    for (let d = -9; d <= 9; d += 0.25) { const s = Math.min(clear(want + d), 0.8) * 20 - Math.abs(d); if (s > score) { score = s; best = want + d; } }
    out.push(best);
  }
  return [...out, pier.z1];
}

/** Sealed floats under a frame, cut into n lengths along x or z with gaps you can see between. */
function tubs(p, x0, x1, z0, z1, n, alongX) {
  p.paint(TONE.tub, 0.72);
  for (let i = 0; i < n; i++) {
    const g = 0.45, [a, b] = alongX ? [lerp(x0, x1, i / n) + g, lerp(x0, x1, (i + 1) / n) - g] : [lerp(z0, z1, i / n) + g, lerp(z0, z1, (i + 1) / n) - g];
    alongX ? p.box(a, -1.4, z0, b, KEEL, z1, 'yY') : p.box(x0, -1.4, a, x1, KEEL, b, 'yY');
  }
}

/** Horn cleat, a foot long, lying along z. */
function cleat(p, x, z, high, y = TOP, alongX = false) {
  const m = p.m.clone();
  p.m.multiply(new THREE.Matrix4().makeRotationY(alongX ? Math.PI / 2 : 0).setPosition(x, y, z));
  p.paint('#aab2b4', 0.46, 0.5);
  if (!high) { p.box(-0.08, 0, -0.2, 0.08, 0.2, 0.2, 'yY').box(-0.075, 0.2, -0.52, 0.075, 0.32, 0.52); p.m.copy(m); return; }
  p.box(-0.15, 0, -0.32, 0.15, 0.06, 0.32);
  for (const s of [-1, 1]) p.box(-0.06, 0.05, s * 0.17 - 0.06, 0.06, 0.24, s * 0.17 + 0.06, 'yY');
  const ring = [[-0.56, 0.02, 0.33], [-0.2, 0.085, 0.29], [0.2, 0.085, 0.29], [0.56, 0.02, 0.33]]; // z, half thickness, height: horns lift at the ends
  for (let i = 0; i < 3; i++) {
    const [z0, r0, y0] = ring[i], [z1, r1, y1] = ring[i + 1];
    for (const [a, b] of [[-1, 0], [0, 1], [1, 0], [0, -1]].map((k, j, all) => [k, all[(j + 1) % 4]])) p.face([[a[0] * r0, y0 + a[1] * r0, z0], [b[0] * r0, y0 + b[1] * r0, z0], [b[0] * r1, y1 + b[1] * r1, z1], [a[0] * r1, y1 + a[1] * r1, z1]], [a[0] + b[0], a[1] + b[1], 0]);
  }
  p.m.copy(m);
}

/** Steel guide frame round a pile, with four rollers bearing on it. Centre at (x, z). */
function guide(p, x, z, y0, y1, high, half = 1.12) {
  const q = 0.86;
  p.paint('#7f898c', 0.45, 0.6);
  p.box(x - half, y0, z - half, x + half, y1, z - q).box(x - half, y0, z + q, x + half, y1, z + half).box(x - half, y0, z - q, x - q, y1, z + q, 'yzZ').box(x + q, y0, z - q, x + half, y1, z + q, 'yzZ');
  if (!high) return;
  p.paint(TONE.rubber, 0.6);
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cx = x + a * 0.76, cz = z + b * 0.76, s = 0.13; p.box(cx - (a ? s : 0.3), y1 - 0.12, cz - (b ? s : 0.3), cx + (a ? s : 0.3), y1 + 0.13, cz + (b ? s : 0.3)); }
}

/**
 * A fixed finger, drawn with x running out from the walk and z across it.
 * north / south say whether a berth lies on that side, so knee brackets and
 * fenders are only fitted where there is water.
 */
function finger(p, deck, f, o, high, tone) {
  const L = f.length, h = f.width / 2, knee = o.knee, gN = o.north ? knee : 0, gS = o.south ? knee : 0, kl = knee * 2.1, c = 0.7;
  p.paint(TONE.rim, 0.82).shade(tone);
  const q = p.rim([[0.14, -h - gN], [kl, -h], [L - c, -h], [L, c - h], [L, h - c], [L - c, h], [kl, h], [0.14, h + gS]]);
  const flat = (y) => (v) => [v[0], y, v[1]], uv = (v) => [v[2] / 8 + o.u, v[0] / 8 + o.v], up = [0, 1, 0];
  const w0 = L - 3.2, w1 = L - 0.95, px = L - 2.07, zi = h - RIM; // pile well
  deck.paint('#ffffff').shade(tone * lerp(0.95, 1.04, o.u));
  deck.face([q[0], q[1], q[6], q[7]].map(flat(DECK)), up, uv);
  deck.face([[q[1][0], DECK, -zi], [w0, DECK, -zi], [w0, DECK, zi], [q[1][0], DECK, zi]], up, uv);
  // Tread plate at the tip, with a square hole for the pile to pass through
  p.paint(TONE.plate, 0.5, 0.45);
  const e = 0.9, y = DECK + 0.02, P = (a, b) => [a, y, b];
  p.face([P(w0, -zi), P(px - e, -zi), P(px - e, zi), P(w0, zi)], up).face([P(px - e, -zi), P(px + e, -zi), P(px + e, -e), P(px - e, -e)], up).face([P(px - e, e), P(px + e, e), P(px + e, zi), P(px - e, zi)], up).face([P(px + e, -zi), P(w1 + 0.08, -zi), P(w1 + 0.08, zi), P(px + e, zi)], up);
  p.face([P(w1 + 0.08, -zi), ...[q[2], q[3], q[4], q[5]].map((v) => P(...v)), P(w1 + 0.08, zi)], up);
  guide(p, px, 0, y - 0.25, y + 0.17, high);
  p.paint(TONE.under, 0.9); // dark sides of the well
  for (const [a, b, n] of [[[px - e, -e], [px - e, e], [1, 0, 0]], [[px + e, -e], [px + e, e], [-1, 0, 0]], [[px - e, -e], [px + e, -e], [0, 0, 1]], [[px - e, e], [px + e, e], [0, 0, -1]]]) p.face([[a[0], -0.6, a[1]], [b[0], -0.6, b[1]], [b[0], y, b[1]], [a[0], y, a[1]]], n);
  p.face([[0.14, KEEL, -h], [w0, KEEL, -h], [w0, KEEL, h], [0.14, KEEL, h]], [0, -1, 0]);
  tubs(p, 0.6, w0, -h + 0.28, h - 0.28, Math.round(L / (high ? 11 : 18)), true);
  // Fenders and cleats
  for (const [s, on] of [[-1, o.north], [1, o.south]]) {
    if (!on) continue;
    const z = s * h, n = high ? 3 : 2;
    p.paint(TONE.bumper, 0.7);
    for (let i = 0; i < n; i++) { const a = lerp(kl + 0.8, L - 1, (i + 0.14) / n), b = lerp(kl + 0.8, L - 1, (i + 0.86) / n); p.box(a, 1.08, Math.min(z, z + s * 0.17), b, 1.5, Math.max(z, z + s * 0.17), s > 0 ? 'z' : 'Z'); }
    for (const k of L > 45 ? [0.2, 0.52, 0.84] : [0.24, 0.8]) cleat(p, L * k, s * (h - RIM / 2), high, TOP, true);
    // white corner fender at the tip, where a turning boat touches first
    p.paint(TONE.bumperTip, 0.55);
    const d = 0.13, A = [L - c - 0.35, s * h], B = [L - c, s * h], C = [L, s * (h - c)], D = [L, s * (h - c - 0.35)];
    const O = [[A[0], A[1] + s * d], [B[0] + 0.05, B[1] + s * d], [C[0] + d, C[1] + s * 0.05], [D[0] + d, D[1]]], I = [A, B, C, D];
    for (let i = 0; i < 3; i++) { const n = [O[i + 1][1] - O[i][1], O[i][0] - O[i + 1][0]].map((v) => v * (s > 0 ? -1 : 1)); p.face([[O[i][0], 0.95, O[i][1]], [O[i + 1][0], 0.95, O[i + 1][1]], [O[i + 1][0], 1.7, O[i + 1][1]], [O[i][0], 1.7, O[i][1]]], [n[0], 0, n[1]]); p.face([[O[i][0], 1.7, O[i][1]], [O[i + 1][0], 1.7, O[i + 1][1]], [I[i + 1][0], 1.7, I[i + 1][1]], [I[i][0], 1.7, I[i][1]]], up); }
  }
}

/** Removable flex finger: light bolted aluminium frame, open tubular braces, yellow edge line, no pile. */
function flexFinger(f, high) {
  const p = new Parts(), L = f.length, h = f.width / 2, c = 0.5, w = 0.3;
  p.group().paint('#ffffff');
  p.face([[0.5, DECK, -h + w], [L - w, DECK, -h + w], [L - w, DECK, h - w], [0.5, DECK, h - w]], [0, 1, 0], (v) => [v[2] / 8, v[0] / 8]);
  p.group().paint(TONE.rimFlex, 0.36, 0.55);
  const path = [[0.3, -h], [L - c, -h], [L, c - h], [L, h - c], [L - c, h], [0.3, h]];
  p.rim(path, { w: 0.14, bottom: 1.08, c: 0.03 });
  p.paint(COLOR.yellow, 0.5); // safety line, just inside the frame
  const a = path.map(([x, z]) => [Math.min(x, L - 0.14 + (x === L ? 0 : -0.06)), Math.abs(z) === h ? Math.sign(z) * (h - 0.14) : z * 0.94]);
  p.rim(a, { w: 0.2, bottom: TOP - 0.08, top: TOP - 0.01, c: 0.02 });
  p.paint(TONE.rimFlex, 0.4, 0.55).box(0.3, 1.0, -h, 0.5, TOP, h).box(0.16, 1.02, -h - 0.5, 0.32, 1.72, h + 0.5); // end plate that bolts to the walk
  for (let x = 5; x < L - 2; x += 5) p.box(x - 0.1, 1.1, -h + 0.1, x + 0.1, 1.55, h - 0.1, 'yYzZ'); // joists, seen from the water
  p.face([[0.3, 1.1, -h], [L, 1.1, -h], [L, 1.1, h], [0.3, 1.1, h]], [0, -1, 0]);
  for (const s of [-1, 1]) {
    p.paint(TONE.rimFlex, 0.4, 0.55).tube([0.35, 1.42, s * (h + 1.45)], [3.6, 1.42, s * (h + 0.05)], 0.085, high ? 8 : 5).box(0.14, 1.2, s * (h + 1.45) - 0.22, 0.36, 1.66, s * (h + 1.45) + 0.22);
    if (high) p.paint('#59666a', 0.4, 0.6); for (let x = 1.4; high && x < L - 1; x += 2.4) p.box(x - 0.06, 1.36, s > 0 ? h : -h - 0.05, x + 0.06, 1.48, s > 0 ? h + 0.05 : -h, 'yz'.replace('z', s > 0 ? 'z' : 'Z')); // bolt heads
    p.paint(TONE.bumper, 0.7); for (const x of [0.32, 0.72]) p.box(L * x - 2, 1.12, s > 0 ? h + 0.05 : -h - 0.2, L * x + 2, 1.34, s > 0 ? h + 0.2 : -h - 0.05);
    for (const k of [0.24, 0.8]) cleat(p, L * k, s * (h - 0.3), high, TOP, true);
  }
  p.paint('#5b686c', 0.7); for (const x of [0.18, 0.5, 0.82]) p.box(L * x - 2.9, -0.8, -h + 0.35, L * x + 2.9, 1.1, h - 0.35, 'yY');
  return p.geometry({ uv: true });
}

/** Post, about 3.5 ft: body, light band under the cap, screen, two outlets, water tap. Faces +x. */
function pedestal(high) {
  const p = new Parts(), a = 0.27, b = 0.35, c = 0.09;
  const ring = (k) => [[a * k, -b * k + c], [a * k, b * k - c], [a * k - c, b * k], [-a * k + c, b * k], [-a * k, b * k - c], [-a * k, -b * k + c], [-a * k + c, -b * k], [a * k - c, -b * k]];
  const tier = (y0, k0, y1, k1, cap) => { const r0 = ring(k0), r1 = ring(k1); for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; p.face([[r0[i][0], y0, r0[i][1]], [r0[j][0], y0, r0[j][1]], [r1[j][0], y1, r1[j][1]], [r1[i][0], y1, r1[i][1]]], [r0[i][0] + r0[j][0], 0, r0[i][1] + r0[j][1]]); } if (cap) p.face(r1.map((v) => [v[0], y1, v[1]]), [0, 1, 0]); };
  p.paint('#7f898c', 0.45, 0.6).box(-0.36, 0, -0.44, 0.36, 0.07, 0.44);
  p.paint(TONE.body, 0.5); tier(0.05, 1, 3.02, 0.94);
  p.paint(COLOR.lampWarm, 0.4, 0, 1); tier(3.02, 0.84, 3.2, 0.84); // light band
  p.paint(TONE.cap, 0.42, 0.3); if (high) { tier(3.2, 1.06, 3.36, 1.06); tier(3.36, 1.06, 3.46, 0.84, true); } else tier(3.2, 1.08, 3.44, 0.94, true);
  const X = a * 0.955; // front face
  p.paint(TONE.panel, 0.3, 0.1).box(X - 0.02, 1.02, -0.25, X + 0.035, 2.96, 0.25, 'xy');
  p.paint(TONE.screen, 0.2, 0, 0, 1).face([[X + 0.042, 2.62, -0.17], [X + 0.042, 2.62, 0.17], [X + 0.042, 2.86, 0.17], [X + 0.042, 2.86, -0.17]], [1, 0, 0]);
  for (const [y, col] of [[1.76, TONE.socketPower], [1.32, TONE.socketWater]]) { // weatherproof outlets, colour-coded like the services lens
    const n = high ? 8 : 6, r = 0.145;
    const disc = (x, q) => Array.from({ length: n }, (_, i) => [x, y + Math.sin((i / n) * 6.2832) * q, Math.cos((i / n) * 6.2832) * q]);
    const o = disc(X + 0.03, r), t = disc(X + 0.12, r * 0.9);
    p.paint(col, 0.45); if (high) for (let i = 0; i < n; i++) p.face([o[i], o[(i + 1) % n], t[(i + 1) % n], t[i]], [0, o[i][1] + o[(i + 1) % n][1] - 2 * y, o[i][2] + o[(i + 1) % n][2]]);
    p.face(t, [1, 0, 0]);
    if (high) p.paint(TONE.panel, 0.5).face(disc(X + 0.125, r * 0.5), [1, 0, 0]);
  }
  if (high) p.paint('#b9c0c2', 0.3, 0.8).tube([0, 0.75, 0.33], [0, 0.75, 0.52], 0.045, 6).tube([0, 0.77, 0.49], [0, 0.6, 0.49], 0.04, 6).box(-0.09, 0.8, 0.42, 0.09, 0.84, 0.46);
  return p.geometry();
}

function pileGeometry(high) {
  const p = new Parts(), r = PILE.r, n = high ? 16 : 8, steel = ['#5a6365', 0.6, 0.12];
  // Weed and wet staining below high water, bare painted steel above, white cap so it shows at night
  const white = [COLOR.pileCap, 0.5];
  p.lathe([[r, PILE.bottom], [r, -1.4, ['#262b21', 0.95]], [r, 0.25, ['#3a3f33', 0.8]], [r, PILE.top - 1.25, steel], [r, PILE.top - 0.75, white], [r, PILE.top - 0.12, steel], [r + 0.1, PILE.top - 0.12, white], [r + 0.1, PILE.top + 0.12, white], [0, PILE.top + 0.75, white]], n);
  return p.geometry();
}

/** Knee-high edge light: slim post, glowing band, wide cap. */
function bollard(p, x, z, high) {
  p.at(x, TOP, z).paint('#4a575c', 0.45, 0.4).lathe([[0.12, 0], [0.1, 0.78], [0.1, 0.98, [COLOR.lampWarm, 0.4, 0, 1]], [0.2, 0.98, ['#39454a', 0.45, 0.4]], [0.185, 1.07, ['#39454a', 0.45, 0.4]], [0, 1.13, ['#39454a', 0.45, 0.4]]], high ? 9 : 5);
}

/**
 * Slatted screen facing ±z: steel frame with separate timber boards, so light comes through.
 * lit: how much the gate lamps warm the boards at night. There are no real lights there to do it.
 */
function screen(p, x0, x1, y0, y1, z, { depth = 0.16, pitch = 0.36, board = 0.25, frame = 0.2, seed = 1, lit = 0.035 } = {}) {
  const r = rng(seed * 7919 + 13), d = depth / 2 + 0.05;
  p.paint(TONE.gateSteel, 0.45, 0.4).box(x0, y0, z - d, x0 + frame, y1, z + d).box(x1 - frame, y0, z - d, x1, y1, z + d).box(x0 + frame, y1 - frame, z - d, x1 - frame, y1, z + d, 'xX').box(x0 + frame, y0, z - d, x1 - frame, y0 + frame, z + d, 'xX');
  const a = x0 + frame, w = x1 - x0 - 2 * frame, n = Math.max(1, Math.round(w / pitch));
  for (let i = 0; i < n; i++) { const c = a + ((i + 0.5) * w) / n; p.paint(TIMBERS[Math.floor(r() * 5)], 0.78, 0, lit).shade(0.92 + r() * 0.16).box(c - board / 2, y0 + frame, z - depth / 2, c + board / 2, y1 - frame, z + depth / 2, 'yY'); }
}

/** Life ring on a white board, or red fire cabinet. Both face +x around the pen position. */
const lifeRing = (p, high) => {
  p.paint('#f4f1e8', 0.5).slab(-0.06, 1.75, -1.5, 0.06, 4.95, 1.5, 0.04);
  p.torus(3.15, 0, 0.17, 0.96, 0.21, high ? 24 : 16, high ? 8 : 5, [[TONE.ring, 0.55, 0, 0.05], ['#fbf8f0', 0.55, 0, 0.03]]);
};
const fireCabinet = (p) => {
  p.paint(TONE.red, 0.38, 0, 0.07).slab(-0.38, 1.3, -0.62, 0.38, 4.1, 0.62, 0.06);
  p.paint('#f7efe2', 0.5).face([[0.385, 1.62, -0.44], [0.385, 1.62, 0.44], [0.385, 2.85, 0.44], [0.385, 2.85, -0.44]], [1, 0, 0]); // window
  p.paint('#8f1f16', 0.4).box(0.38, 1.7, -0.36, 0.392, 2.77, 0.36, 'x').paint('#e9e4d5', 0.4, 0.3).box(0.38, 1.95, 0.48, 0.47, 2.35, 0.54, 'x');
};

/** Aluminium truss gangway, hinged at the origin and running along +z. y = 0 is its walking surface. */
function gangwayGeometry(high) {
  const p = new Parts(), n = GANG.bays, L = GANG.len, z = (i) => 0.75 + ((L - 1.25) * i) / n, top = (i) => 3.45 + 1.15 * Math.sin((Math.PI * i) / n), X = GANG.half - 0.14;
  const alu = [TONE.alu, 0.36, 0.5];
  for (const s of [-1, 1]) {
    const x = s * X;
    p.paint(...alu);
    p.bar([x, -0.12, 0.55], [x, -0.12, L - 0.2], 0.28, 0.4);
    for (let i = 0; i < n; i++) {
      p.bar([x, top(i), z(i)], [x, top(i + 1), z(i + 1)], 0.28, 0.24, false);
      const down = i < n / 2; // diagonals lean to midspan, as in a real Pratt truss
      p.bar([x, down ? top(i) - 0.1 : 0.06, z(i)], [x, down ? 0.06 : top(i + 1) - 0.1, z(i + 1)], 0.15, 0.15, false);
    }
    for (let i = 0; i <= n; i++) p.bar([x, 0, z(i)], [x, top(i), z(i)], i % n ? 0.18 : 0.28, 0.2, i % n === 0);
    const rx = s * (X - 0.24);
    p.paint('#8f9a9d', 0.3, 0.7).tube([rx, 3.0, 0.6], [rx, 3.0, L - 0.4], 0.075, high ? 8 : 5);
    for (const y of [0.75, 1.5, 2.25]) p.bar([rx + s * 0.05, y, 0.75], [rx + s * 0.05, y, L - 0.5], 0.05, 0.05, false);
    if (high) for (let i = 0; i <= n; i += 2) p.bar([rx, 2.98, z(i)], [x, 2.98, z(i)], 0.06, 0.06, false);
    p.paint(TONE.rubber, 0.6).tube([s * 2.35, -0.28, L - 0.55], [s * 2.72, -0.28, L - 0.55], 0.22, 10);
  }
  const W = X - 0.14;
  p.paint('#9aa3a5', 0.62, 0.35).box(-W, -0.1, 0.5, W, 0, L - 0.15);
  p.paint('#b4bcbd', 0.6, 0.35); const step = high ? 1 : 2; // raised treads
  for (let q = 1.4; q < L - 0.7; q += step) p.box(-W + 0.12, 0, q - 0.05, W - 0.12, 0.045, q + 0.05, 'yxX');
  p.paint(COLOR.yellow, 0.55).box(-W + 0.05, 0, 0.85, W - 0.05, 0.03, 1.13, 'y').box(-W + 0.05, 0, L - 0.6, W - 0.05, 0.03, L - 0.32, 'y'); // edges marked top and bottom
  p.paint(...alu); for (let i = 0; i <= n; i++) p.box(-X, -0.36, z(i) - 0.1, X, -0.1, z(i) + 0.1, 'Y');
  return p.geometry();
}

/** The pier gate, drawn around the centre of the gangway at the quay edge. Land is −z. */
function gate(p, signs, atlas, pier, high) {
  const Z = -4.2, steel = [TONE.gateSteel, 0.45, 0.4], r = rng(pier.id.charCodeAt(0) * 31);
  // Name blade: a tall slatted fin carrying the letter both ways, and the staff
  const bx0 = 3.62, bx1 = 7.6, bt = 12.6;
  screen(p, bx0, bx1, 0.25, bt, Z - 0.42, { seed: 3, frame: 0.26 }); screen(p, bx0, bx1, 0.25, bt, Z + 0.42, { seed: 5, frame: 0.26 });
  p.paint(...steel).box(bx0, 0.25, Z - 0.3, bx0 + 0.1, bt, Z + 0.3).box(bx1 - 0.1, 0.25, Z - 0.3, bx1, bt, Z + 0.3).slab(bx0 - 0.06, bt - 0.02, Z - 0.62, bx1 + 0.06, bt + 0.2, Z + 0.62, 0.05);
  p.paint(COLOR.concrete, 0.85).slab(bx0 - 0.25, 0, Z - 0.8, bx1 + 0.25, 0.3, Z + 0.8, 0.06);
  const mx = (bx0 + bx1) / 2, sw = 2.95, sh = 4.8, sy = 5.6;
  for (const s of [-1, 1]) {
    const z = Z + s * 0.56;
    p.paint(TONE.navy, 0.5, 0.2).box(mx - sw / 2 - 0.1, sy - 0.1, Math.min(z, z + s * 0.12), mx + sw / 2 + 0.1, sy + sh + 0.1, Math.max(z, z + s * 0.12));
    signQuad(signs, atlas.cell(`sign${pier.id}`), [mx - (s * sw) / 2, sy, z + s * 0.14], [mx + (s * sw) / 2, sy + sh, z + s * 0.14], [0, 0, s], pier.x);
    p.paint(COLOR.lampWhite, 0.4, 0, 1).box(mx - 1.2, sy + sh + 0.3, Math.min(z, z + s * 0.3), mx + 1.2, sy + sh + 0.36, Math.max(z, z + s * 0.3)).paint(...steel).box(mx - 1.25, sy + sh + 0.36, Math.min(z, z + s * 0.34), mx + 1.25, sy + sh + 0.46, Math.max(z, z + s * 0.34)); // picture light
  }
  // Portal and pergola
  const px = 3.44, hy = 9.1;
  p.paint(...steel).box(-px - 0.36, 0, Z - 0.3, -px, hy, Z + 0.3).box(px - 0.02, 0, Z - 0.3, px + 0.2, hy, Z + 0.3).box(-px, 7.75, Z - 0.2, px, 8.05, Z + 0.2);
  const cz0 = Z - 2.3, cz1 = Z + 3.6, cx0 = -4.9, cx1 = bx0 - 0.02;
  p.box(cx0, hy, cz0, cx0 + 0.24, hy + 0.55, cz1, '').box(cx1 - 0.24, hy, cz0, cx1, hy + 0.55, cz1, '').box(cx0 + 0.24, hy, cz0, cx1 - 0.24, hy + 0.55, cz0 + 0.2, 'xX').box(cx0 + 0.24, hy, cz1 - 0.2, cx1 - 0.24, hy + 0.55, cz1, 'xX');
  for (let z = cz0 + 0.55, i = 0; z < cz1 - 0.3; z += 0.5, i++) p.paint(TIMBERS[Math.floor(r() * 5)], 0.78, 0, 0.09).box(cx0 + 0.24, hy + 0.06, z - 0.09, cx1 - 0.24, hy + 0.5, z + 0.09, 'xX');
  p.paint(COLOR.lampWhite, 0.4, 0, 1).box(-2.6, 7.66, Z - 0.08, 2.6, 7.75, Z + 0.08, ''); // light under the header
  // Fob reader on the post, at hand height
  p.paint(TONE.panel, 0.35).slab(-px - 0.34, 3.35, Z - 0.42, -px - 0.02, 4.55, Z - 0.3, 0.02).paint(TONE.screen, 0.2, 0, 0, 1).face([[-px - 0.28, 4.05, Z - 0.425], [-px - 0.08, 4.05, Z - 0.425], [-px - 0.08, 4.42, Z - 0.425], [-px - 0.28, 4.42, Z - 0.425]], [0, 0, -1]);
  p.paint(COLOR.yellow, 0.4, 0, 0, 0.5).box(-px - 0.25, 3.6, Z - 0.44, -px - 0.11, 3.74, Z - 0.42);
  // Wings either side, and rails out to the quay edge
  screen(p, -9.7, -px - 0.36, 0.3, 6.7, Z, { seed: 9 }); screen(p, bx1 + 0.05, 10.6, 0.3, 6.7, Z, { seed: 11 });
  p.paint(...steel); for (const x of [-9.7, -6.7, 10.4]) p.box(x, 0, Z - 0.13, x + 0.2, 0.32, Z + 0.13);
  for (const s of [-1, 1]) for (const y of [1.2, 2.3, 3.4]) p.bar([s * 3.5, y, Z + 0.3], [s * 3.5, y, -0.25], y > 3 ? 0.16 : 0.08);
  for (const s of [-1, 1]) p.bar([s * 3.5, 0, -0.3], [s * 3.5, 3.45, -0.3], 0.16);
  // Short returns from the wings to the promenade rail, which stops 13 ft either side
  for (const [x, s] of [[-9.6, -1], [10.5, 1]]) {
    const run = [[x, Z + 0.15], [x, -1.15], [s * 12.6, -1.15]];
    for (let i = 0; i < 2; i++) {
      const [a, b] = [run[i], run[i + 1]];
      p.paint(...steel); for (const y of [0.6, 1.2, 1.8, 2.4, 2.95]) p.bar([a[0], y, a[1]], [b[0], y, b[1]], 0.05, 0.05, false);
      p.box(b[0] - 0.06, 0, b[1] - 0.14, b[0] + 0.06, 3.35, b[1] + 0.14);
      p.paint('#a9783f', 0.75).box(Math.min(a[0], b[0]) - 0.26, 3.35, Math.min(a[1], b[1]) - (i ? 0.26 : 0), Math.max(a[0], b[0]) + 0.26, 3.49, Math.max(a[1], b[1]) + (i ? 0.26 : -0.26), '');
    }
  }
  // Hinge plate from the quay onto the gangway
  p.paint(TONE.plate, 0.5, 0.45).slab(-2.55, 0, -1.6, 2.55, 0.13, 0.72, 0.05);
  // Life ring and fire point on the landward face of the long wing
  const m = p.m.clone(), turn = (x, off) => p.m.copy(m).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, 0.4, Z - off));
  turn(-5.75, 0.24); lifeRing(p, high); turn(-8.35, 0.56); fireCabinet(p); p.m.copy(m);
  // Staff
  p.paint('#f4f1e8', 0.35, 0.1).lathe([[0.24, bt], [0.2, STAFF * 0.6], [0.12, STAFF]], high ? 12 : 7, mx, Z);
  p.paint('#d8a93a', 0.25, 0.7).lathe([[0.02, STAFF], [0.2, STAFF + 0.1], [0.27, STAFF + 0.28], [0.2, STAFF + 0.46], [0, STAFF + 0.55]], high ? 10 : 6, mx, Z);
  p.paint('#d8d4c8', 0.7).bar([mx + 0.3, bt + 0.2, Z], [mx + 0.17, STAFF - 0.3, Z], 0.035, 0.035, false);
  return { x: mx, z: Z };
}

/** One half of the gate, hinged at the origin and reaching along +x. */
function leafGeometry() {
  const p = new Parts();
  screen(p, 0.04, 3.4, 0.2, 7.55, 0, { depth: 0.12, pitch: 0.33, board: 0.22, frame: 0.18, seed: 21 });
  p.paint(TONE.alu, 0.3, 0.7); for (const s of [-1, 1]) p.bar([3.12, 2.9, s * 0.2], [3.12, 4.1, s * 0.2], 0.07).bar([3.12, 3, 0], [3.12, 3, s * 0.2], 0.06).bar([3.12, 4, 0], [3.12, 4, s * 0.2], 0.06);
  return p.geometry();
}

// Sign and flag quads share one mesh: a = corner, b = opposite corner.
function signQuad(o, cell, a, b, n, x) {
  const [u, v, du, dv] = cell, i = o.pos.length / 3;
  // Seen from outside, the image runs left to right: corner a is its lower left
  for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { o.pos.push(x + lerp(a[0], b[0], s), o.y + lerp(a[1], b[1], t), a[2]); o.nor.push(...n); o.uv.push(u + s * du, v + t * dv); o.flag.push(0, 0, 0); }
  o.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
function flagMesh(o, cell, pier, x, y, z, high) {
  const [u, v, du, dv] = cell, nx = high ? 28 : 14, ny = high ? 8 : 4, base = o.pos.length / 3, tail = pier.id === 'A' || pier.id === 'B' ? 0.27 : 0;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const t = j / ny, reach = 1 - tail * (1 - Math.abs(2 * t - 1)), a = (i / nx) * reach; // swallowtail: the fly edge is cut to a V
    o.pos.push(x + WIND.x * a * FLAG.w, y - FLAG.h * (1 - t), z + WIND.y * a * FLAG.w); o.nor.push(-WIND.y, 0, WIND.x); o.uv.push(u + a * du, v + t * dv); o.flag.push(Math.max(a, 1e-4), t, pier.id.charCodeAt(0) * 1.9);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = base + j * (nx + 1) + i; o.idx.push(q, q + 1, q + nx + 2, q, q + nx + 2, q + nx + 1); }
}

/** Glowing service runs for one pier: quay, gangway, trench, then a branch to every pedestal. */
function services(o, pier, berths) {
  const quad = (a, b, off0, off1, col, s0, s1, trench) => {
    const d = [b[0] - a[0], b[2] - a[2]], L = Math.hypot(...d), i = o.pos.length / 3;
    for (const [pt, off, s] of [[a, off0, s0], [b, off1, s1]]) for (const side of [-1, 1]) { o.pos.push(pt[0], pt[1], pt[2]); o.along.push(d[0] / L, d[1] / L); o.rib.push(off[0], off[1], side, 0); o.path.push(s, pt[3] || 0, 0, trench); o.col.push(col.r, col.g, col.b); }
    o.idx.push(i, i + 1, i + 3, i, i + 3, i + 2);
  };
  const x = pier.x + TRENCH.mid, end = pier.head.z + pier.head.width / 2 - 1.2;
  // y is measured from the water line; the 4th number says how much of the quay height to add
  const main = [[x, 0.3, -9, 1], [x, 0.3, -0.5, 1], [x, DECK - 0.35, 81, 0], [x, DECK - 0.35, end, 0]];
  const lanes = SERVICE.map(([, hex], i) => [i - 1, new THREE.Color(hex)]);
  for (const [k, col] of lanes) for (const b of berths) { // branches first, so the main run is painted over them
    const px = b.tie ? pier.x + 7 : pier.x + b.dir * 3.42, pz = b.tie ? end : b.z;
    quad([x, DECK + 0.07, pz], [px, DECK + 0.07, pz], [k, k], [0, k], col, pz + 9, pz + 9 + Math.abs(px - x), 0);
  }
  for (const [k, col] of lanes) {
    let s = 0;
    for (let i = 0; i < main.length - 1; i++) { // short pieces: width on screen is worked out at each end
      const n = Math.ceil((main[i + 1][2] - main[i][2]) / 16), at = (t) => main[i].map((v, j) => lerp(v, main[i + 1][j], t));
      for (let q = 0; q < n; q++) { const a = at(q / n), b = at((q + 1) / n), L = b[2] - a[2]; quad(a, b, [k, 0], [k, 0], col, s, s + L, 1); s += L; }
    }
  }
  const c = new THREE.Color('#fff0c4');
  for (const b of berths) { // a bright dot on every pedestal
    const px = b.tie ? pier.x + 7 : pier.x + b.dir * 3.42, pz = b.tie ? end : b.z, i = o.pos.length / 3;
    for (const [q, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { o.pos.push(px, DECK + 3.1, pz); o.along.push(1, 0); o.rib.push(0, 0, q, w); o.path.push(pz + 12, 0, 1, 0); o.col.push(c.r, c.g, c.b); }
    o.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
}

// ── The module ─────────────────────────────────────────────────────

export async function create(ctx) {
  const { layout, high, float, land } = ctx;
  try { await document.fonts?.load('700 40px Archivo'); } catch { /* falls back to the next font */ }

  const uniforms = { uTime: { value: 0 }, uNight: { value: 0 }, uFade: { value: 0 }, uPx: { value: 0.002 }, uQuay: { value: ctx.quayY } };
  const planks = plankTextures(high ? 1024 : 512), lidTex = lidTextures(high);
  const labels = labelAtlas(layout.berths, high ? 2048 : 1024), signs = signAtlas(layout.piers, layout, high);
  const deckLook = { map: planks.map, normalMap: planks.normal, roughness: 0.78 };
  const M = {
    parts: dockMaterial(uniforms, { surf: true }),
    deck: dockMaterial(uniforms, deckLook),
    flex: [dockMaterial(uniforms, { ...deckLook, gone: true }), dockMaterial(uniforms, { surf: true, gone: true })],
    // Always in the transparent pass: switching passes mid-fade would recompile it
    lid: new THREE.MeshStandardMaterial({ map: lidTex.map, normalMap: lidTex.normal, color: '#b4bcbd', roughness: 0.5, metalness: 0.45, transparent: true }),
    label: labelMaterial(labels.texture),
    sign: signMaterial(uniforms, signs.texture),
    lines: serviceMaterial(uniforms),
  };
  const shared = { pedestal: pedestal(high), pile: pileGeometry(high), gangway: gangwayGeometry(high), leaf: leafGeometry(), plate: new THREE.PlaneGeometry(1, 1) };

  const add = (parent, geo, mat, { cast = true, receive = true, name } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; m.name = name; parent.add(m); return m; };
  const instanced = (parent, geo, mat, matrices, { cast = true, name } = {}) => {
    const m = new THREE.InstancedMesh(geo, mat, matrices.length); matrices.forEach((q, i) => m.setMatrixAt(i, q));
    m.castShadow = cast; m.receiveShadow = true; m.name = name; m.computeBoundingSphere(); parent.add(m); return m;
  };
  const place = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));

  const gangways = [], leaves = [], lids = [], lines = [], spots = [];
  let flex = null;

  for (const phase of [...new Set(layout.piers.map((p) => p.phase))]) {
    const piers = layout.piers.filter((p) => p.phase === phase), rand = rng(phase * 101 + 7);
    const deck = new Parts(), body = new Parts(), lid = new Parts(), shore = new Parts();
    const signGeo = { pos: [], nor: [], uv: [], flag: [], idx: [], y: ctx.quayY }, wire = { pos: [], along: [], rib: [], path: [], col: [], idx: [] };
    const piles = [], posts = [], plates = [], cells = [], flexFingers = [];
    // Plates from the label atlas: flat on the deck, or standing upright facing ry
    const plate = (name, m) => { plates.push(m); cells.push(...labels.cell(name)); };
    const flatPlate = (name, x, y, z, ry, w, h) => plate(name, place(x, y, z, ry).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)).scale(new THREE.Vector3(w, h, 1)));
    const wallPlate = (name, x, y, z, ry, w, h) => plate(name, place(x, y, z, ry, w, h, 1));

    for (const pier of piers) {
      const X = pier.x, berths = layout.berths.filter((b) => b.pier === pier.id), slips = berths.filter((b) => !b.tie);
      const knee = pier.longest > 45 ? 1.9 : 1.45;
      const roots = pier.fingers.map((f) => {
        const near = (s) => slips.some((b) => b.side === f.side && Math.abs(b.z - (f.z + s * (f.width + b.width) * 0.5)) < 0.6);
        const north = near(-1), south = near(1), k = f.flex ? 0 : knee;
        return { f, north, south, dir: f.side === 'W' ? -1 : 1, a: f.z - f.width / 2 - (north ? k : 0), b: f.z + f.width / 2 + (south ? k : 0) };
      });

      // Main walk, module by module
      const cuts = moduleJoints(pier, slips, roots);
      for (let i = 0; i < cuts.length - 1; i++) {
        const z0 = cuts[i] + (i ? 0.09 : 0), z1 = cuts[i + 1] - 0.09, tone = 0.96 + rand() * 0.08, u = rand(), v = Math.floor(rand() * 16) / 16;
        body.at(X); deck.at(X);
        for (const s of [-1, 1]) {
          // Beam runs full height between fingers and drops under the hinge plate at each root
          const marks = roots.filter((r) => r.dir === s && !r.f.flex && r.b > z0 && r.a < z1).sort((a, b) => a.a - b.a);
          let z = z0; const run = (a, b, top) => b - a > 0.02 && body.paint(TONE.rim, 0.82).shade(tone).rim([[s * HALF, a], [s * HALF, b]], { side: s, top });
          for (const r of marks) {
            run(z, r.a, TOP); run(Math.max(r.a, z0), Math.min(r.b, z1), DECK - 0.08);
            body.paint(TONE.plate, 0.5, 0.45); const [a, b] = s > 0 ? [HALF - RIM, HALF + 0.42] : [-HALF - 0.42, -HALF + RIM]; body.slab(a, DECK - 0.04, Math.max(r.a + 0.02, z0), b, TOP + 0.03, Math.min(r.b - 0.02, z1), 0.03);
            z = r.b;
          }
          run(z, z1, TOP);
          // Rub strip between the fingers
          body.paint(TONE.bumper, 0.7); z = z0 + 0.3;
          for (const r of [...roots.filter((q) => q.dir === s && q.b > z0 && q.a < z1).sort((a, b) => a.a - b.a), { a: z1 - 0.3, b: z1 }]) { if (r.a - z > 0.6) body.box(s > 0 ? HALF : -HALF - 0.12, 1.08, z, s > 0 ? HALF + 0.12 : -HALF, 1.42, r.a, s > 0 ? 'x' : 'X'); z = Math.max(z, r.b); }
        }
        // Boards either side of the trench, closed by a pale cross beam at each joint
        const uv = (q) => [q[0] / 8 + u, q[2] / 8 + v], e = 0.32;
        deck.paint('#ffffff').shade(tone);
        for (const [a, b] of [[-HALF + RIM, TRENCH.x0], [TRENCH.x1, HALF - RIM]]) {
          deck.face([[a, DECK, z0 + e], [b, DECK, z0 + e], [b, DECK, z1 - e], [a, DECK, z1 - e]], [0, 1, 0], uv);
          body.paint(TONE.rim, 0.82).shade(tone * 0.96).box(a, KEEL, z0, b, TOP, z0 + e, 'yxX').box(a, KEEL, z1 - e, b, TOP, z1, 'yxX');
        }
        body.paint(TONE.rubber, 0.8).box(-HALF + 0.2, 1.0, z1 - 0.02, HALF - 0.2, DECK - 0.22, z1 + 0.2, 'yzZxX');
        body.paint(TONE.under, 0.9).face([[-HALF, KEEL, z0], [HALF, KEEL, z0], [HALF, KEEL, z1], [-HALF, KEEL, z1]], [0, -1, 0]);
        tubs(body, -HALF + 0.35, HALF - 0.35, z0, z1, 3, false);
      }
      const { z0, z1 } = pier, { x0, x1, floor } = TRENCH;
      body.at(X).paint(TONE.trench, 0.9).face([[x0, floor, z0], [x1, floor, z0], [x1, floor, z1], [x0, floor, z1]], [0, 1, 0]);
      for (const [x, n] of [[x0, 1], [x1, -1]]) body.face([[x, floor, z0], [x, floor, z1], [x, DECK, z1], [x, DECK, z0]], [n, 0, 0]);
      body.paint(TONE.rim, 0.82).box(x0, KEEL, z0, x1, TOP - 0.06, z0 + 0.1, 'y');
      // Trench cover: one continuous strip, panel joints are in its texture
      lid.at(X); const lw = [x0 - 0.05, x1 + 0.05], ly = TOP - 0.005, lb = 0.05;
      lid.paint('#ffffff').face([[lw[0] + lb, ly, z0 + 0.1], [lw[1] - lb, ly, z0 + 0.1], [lw[1] - lb, ly, z1], [lw[0] + lb, ly, z1]], [0, 1, 0], (q) => [(q[0] - lw[0]) / (lw[1] - lw[0]), q[2] / 4]);
      for (const s of [0, 1]) lid.face([[lw[s] + (s ? -lb : lb), ly, z0], [lw[s] + (s ? -lb : lb), ly, z1], [lw[s], DECK - 0.01, z1], [lw[s], DECK - 0.01, z0]], [s ? 1 : -1, 1, 0], () => [0.5, 0.5]);

      // Fingers
      for (const r of roots) {
        const f = r.f, x = X + r.dir * HALF, ry = r.dir > 0 ? 0 : Math.PI;
        if (f.flex) {
          flexFingers.push({ x, z: f.z, ry, dir: r.dir, f });
          body.at(x, 0, f.z, ry).paint('#7f898c', 0.45, 0.6); for (const s of [-1, 1]) body.box(0, 1.0, s * 2.1 - 0.35, 0.14, 1.74, s * 2.1 + 0.35, 'x'); // sockets stay on the walk
          continue;
        }
        const turned = r.dir < 0; // turning a finger to the west side swaps its north and south
        body.at(x, 0, f.z, ry); deck.at(x, 0, f.z, ry);
        finger(body, deck, f, { north: turned ? r.south : r.north, south: turned ? r.north : r.south, knee, u: rand(), v: Math.floor(rand() * 16) / 16 }, high, 0.95 + rand() * 0.09);
        piles.push(place(x + r.dir * (f.length - 2.07), 0, f.z));
        // Edge light at the seaward corner of the root, or the shoreward one if that is all there is
        const bz = r.south ? r.b + 0.5 : r.a - 0.5, bx = X + r.dir * (HALF - 0.18);
        if (bz < pier.z1 - 0.6) { bollard(body, bx, bz, high); ctx.lamp({ x: bx, y: TOP + 0.88, z: bz, color: COLOR.lampWarm, size: 2.6, float: true, phase, pool: 6.5, poolY: DECK, power: 0.9 }); }
      }

      // Pedestals, berth numbers and guest signs, one set per boat space
      const H = pier.head, endZ = H.z + H.width / 2;
      for (const b of berths) {
        const x = b.tie ? X + 7 : X + b.dir * 3.42, z = b.tie ? endZ - 1.2 : b.z, ry = b.tie ? Math.PI / 2 : b.dir > 0 ? Math.PI : 0, y = b.tie ? DECK : TOP - 0.03;
        posts.push(place(x, y, z, ry));
        ctx.lamp({ x, y: y + 3.11, z, color: COLOR.lampWarm, size: 3, float: true, phase, pool: 5, poolY: DECK, power: 0.8 });
        const out = [Math.cos(ry), -Math.sin(ry)], read = ry + Math.PI / 2;
        wallPlate(b.id, x + out[0] * 0.31, y + 2.38, z + out[1] * 0.31, read, 0.44, 0.22);
        if (b.tie) flatPlate(b.id, X - 1, DECK + 0.02, endZ - 1.1, Math.PI, 2.2, 1.1); else flatPlate(b.id, X + b.dir * (b.dir > 0 ? TRENCH.mid : 2.35), (b.dir > 0 ? TOP : DECK) + 0.02, b.z + 1.35, b.dir > 0 ? -Math.PI / 2 : Math.PI / 2, 1.75, 0.875);
        if (b.guest) {
          const gx = X + b.dir * 3.7, gz = b.z - 1.5;
          body.at(gx, TOP, gz).paint('#dfe3e2', 0.35, 0.5).lathe([[0.07, 0], [0.07, 4.25]], 7).paint('#1b4f8f', 0.5).box(-0.045, 4.2, -0.96, 0.045, 5.6, 0.96, '');
          for (const s of [-1, 1]) wallPlate('guest', gx + s * 0.055, TOP + 4.9, gz, (s * Math.PI) / 2, 1.8, 1.32);
        }
        spots.push({ kind: 'pedestal', id: b.id, pier: pier.id, x, y: y + 2, z, float: true });
        if (!b.tie && high) for (const s of [-1, 1]) { body.at(X, 0, 0); cleat(body, b.dir * (HALF - RIM / 2), b.z + s * (b.width / 2 - 2.6), high); }
      }

      // T-head: its own float, boards running out to sea, with an end tie on the far side
      {
        const hw = H.length / 2, a = H.z - H.width / 2 + 0.09, b = endZ, c = 1, tone = 1;
        body.at(X); deck.at(X);
        const q = body.paint(TONE.rim, 0.82).rim([[-hw + c * 0.4, a], [hw - c * 0.4, a], [hw, a + c * 0.4], [hw, b - c], [hw - c, b], [-hw + c, b], [-hw, b - c], [-hw, a + c * 0.4]], { closed: true });
        deck.paint('#ffffff').shade(tone).face(q.map((v) => [v[0], DECK, v[1]]), [0, 1, 0], (v) => [v[2] / 8, v[0] / 8]);
        body.paint(TONE.plate, 0.5, 0.45).slab(-HALF + 0.1, DECK - 0.03, a - 0.45, HALF - 0.1, TOP + 0.03, a + 0.5, 0.03);
        body.paint(TONE.under, 0.9).face([[-hw, KEEL, a], [hw, KEEL, a], [hw, KEEL, b], [-hw, KEEL, b]], [0, -1, 0]);
        tubs(body, -hw + 0.4, hw - 0.4, a + 0.35, b - 0.35, 5, true);
        for (let i = 0; i < 9; i++) { const x = lerp(-hw + 4, hw - 4, i / 8); body.paint(TONE.bumper, 0.7).slab(x - 0.32, 0.35, b, x + 0.32, TOP - 0.05, b + 0.42, 0.08); if (i < 8) cleat(body, x + (hw - 4) / 8, b - RIM / 2, high, TOP, true); }
        for (const s of [-1, 1]) {
          body.at(X); guide(body, s * (hw + 0.95), H.z, 1.2, 1.62, high); piles.push(place(X + s * (hw + 0.95), 0, H.z));
          bollard(body, X + s * (hw - 0.8), b - 1.6, high); ctx.lamp({ x: X + s * (hw - 0.8), y: TOP + 0.88, z: b - 1.6, color: COLOR.lampWarm, size: 2.6, float: true, phase, pool: 6.5, poolY: DECK, power: 0.9 });
        }
        for (const s of [-1, 1]) { // boarding ladder at each end, for anyone in the water
          const lx = s * (hw + 0.16), lz = a + 2.0;
          body.at(X).paint(COLOR.yellow, 0.5, 0.1);
          for (const e of [-0.65, 0.65]) body.bar([lx, -2.6, lz + e], [lx, TOP + 2.4, lz + e], 0.11).bar([lx, TOP + 2.4, lz + e], [lx - s * 1.5, TOP + 2.4, lz + e], 0.11).bar([lx - s * 1.5, TOP + 2.45, lz + e], [lx - s * 1.5, TOP - 0.02, lz + e], 0.11);
          for (let y = -2.2; y < TOP; y += 0.95) body.bar([lx, y, lz - 0.65], [lx, y, lz + 0.65], 0.13, 0.08, false);
        }
        // Mast light: tapered column with a flat head reaching back over the deck
        const mx = -hw * 0.46, mz = a + 0.9, my = 14.5;
        body.at(X + mx, DECK, mz).paint('#7f898c', 0.45, 0.6).slab(-0.5, 0, -0.5, 0.5, 0.1, 0.5, 0.04).paint('#4a575c', 0.42, 0.45).lathe([[0.2, 0.1], [0.17, 1.2], [0.1, my]], high ? 10 : 6).bar([0, my - 0.12, -0.12], [0, my + 0.06, 3], 0.13, 0.12).slab(-0.42, my + 0.02, 1.7, 0.42, my + 0.2, 3.6, 0.06).paint(COLOR.lampWhite, 0.4, 0, 1).face([[-0.34, my + 0.01, 1.8], [0.34, my + 0.01, 1.8], [0.34, my + 0.01, 3.5], [-0.34, my + 0.01, 3.5]], [0, -1, 0]);
        ctx.lamp({ x: X + mx, y: DECK + my, z: mz + 2.6, color: COLOR.lampWhite, size: 9, float: true, phase, pool: 17, poolY: DECK, power: 0.6 });
        // A bench for whoever walks this far, facing the sunset
        const bench = hw * 0.62; body.at(X + bench, DECK, a + 3.2, -Math.PI / 2);
        body.paint('#39454a', 0.45, 0.4); for (const s of [-2.3, 2.3]) body.box(-0.7, 0, s - 0.1, 0.6, 1.28, s + 0.1).bar([-0.62, 1.2, s], [-1.02, 2.75, s], 0.16, 0.12);
        for (let i = 0; i < 5; i++) body.paint(TIMBERS[i], 0.75).box(-0.62 + i * 0.26, 1.3, -3, -0.4 + i * 0.26, 1.42, 3, '');
        for (let i = 0; i < 3; i++) body.paint(TIMBERS[i + 1], 0.75).bar([-0.72 - i * 0.12, 1.72 + i * 0.44, -3], [-0.72 - i * 0.12, 1.72 + i * 0.44, 3], 0.09, 0.32);
      }

      // Life rings on the west side of the walk, fire cabinets on the east
      const every = (gap, from) => { const out = []; for (let z = z0 + from; z < z1 - 60; z += gap) out.push(z); out.push(z1 - 24); return out; };
      for (const z of every(RING_GAP, 110)) {
        const r = roots.filter((q) => q.dir < 0 && q.north && !q.f.flex).sort((p, q) => Math.abs(p.f.z - z) - Math.abs(q.f.z - z))[0]; if (!r) continue;
        const sx = X - HALF + 0.42, sz = r.a - 1.75;
        body.at(sx, DECK, sz); body.paint('#dfe3e2', 0.35, 0.5); for (const s of [-1.2, 1.2]) body.box(-0.16, 0, s - 0.07, -0.04, 5.1, s + 0.07); lifeRing(body, high);
        wallPlate('ring', sx + 0.075, DECK + 4.68, sz, Math.PI / 2, 1.5, 0.336);
        spots.push({ kind: 'safety', pier: pier.id, x: sx, y: DECK + 3, z: sz, float: true });
      }
      const used = new Set();
      for (const z of every(FIRE_GAP, 36)) {
        const e = roots.filter((q) => q.dir > 0 && q.north && !q.f.flex).sort((p, q) => Math.abs(p.f.z - z) - Math.abs(q.f.z - z))[0]; if (!e || used.has(e)) continue;
        used.add(e);
        const ex = X + HALF - 0.4, ez = e.a - 0.9;
        body.at(ex, DECK - 0.9, ez, Math.PI).paint('#7f898c', 0.45, 0.6).box(-0.2, 0.9, -0.4, 0.2, 1.35, 0.4); fireCabinet(body);
        wallPlate('fire', ex - 0.39, DECK + 2.62, ez, -Math.PI / 2, 1.0, 0.224);
      }

      // Shoreward end: guide piles, and the ramp the gangway rolls down onto
      for (const s of [-1, 1]) { body.at(X); guide(body, s * 5.6, z0 - 1.0, 1.2, 1.62, high); piles.push(place(X + s * 5.6, 0, z0 - 1.0)); }
      body.at(X).paint(TONE.plate, 0.5, 0.45);
      const rw = 2.28, ry0 = DECK + 0.4;
      body.face([[-rw, ry0, 80.5], [rw, ry0, 80.5], [rw, ry0, 81.3], [-rw, ry0, 81.3]], [0, 1, 0]).face([[-rw, ry0, 81.3], [rw, ry0, 81.3], [rw, TOP + 0.02, 84.2], [-rw, TOP + 0.02, 84.2]], [0, 1, 0]);
      for (const s of [-1, 1]) body.face([[s * rw, TOP - 0.05, 80.5], [s * rw, ry0, 80.5], [s * rw, ry0, 81.3], [s * rw, TOP + 0.02, 84.2]], [s, 0, 0]).box(s > 0 ? 2.33 : -2.75, DECK, 80.12, s > 0 ? 2.75 : -2.33, TOP + 0.01, 82.4);
      body.face([[-rw, DECK, 80.5], [rw, DECK, 80.5], [rw, ry0, 80.5], [-rw, ry0, 80.5]], [0, 0, -1]);

      // Gate, flag, gangway lamps
      shore.at(X, ctx.quayY, 0);
      const mast = gate(shore, signGeo, signs, pier, high);
      flagMesh(signGeo, signs.cell(`flag${pier.id}`), pier, X + mast.x + 0.16, ctx.quayY + STAFF - 0.5, mast.z, high);
      // Glows sit a little proud of the boards, or the flat sprites cut into them
      for (const s of [-1, 1]) {
        ctx.lamp({ x: X, y: ctx.quayY + 7.7, z: mast.z + s * 1.3, color: COLOR.lampWarm, size: 5, phase, pool: s < 0 ? 12 : 5, poolY: ctx.quayY, power: 0.7 });
        ctx.lamp({ x: X + mast.x, y: ctx.quayY + 10.75, z: mast.z + s * 1.7, color: COLOR.lampWarm, size: 2.6, phase, power: 0.8 });
      }
      spots.push({ kind: 'gate', pier: pier.id, x: X, y: ctx.quayY + 5, z: mast.z, float: false }, { kind: 'flag', pier: pier.id, x: X + mast.x + 4, y: ctx.quayY + STAFF - 5, z: mast.z - 4, float: false });
      services(wire, pier, berths);
    }

    // One mesh per finish per phase
    const F = float[phase], G = land[phase];
    add(F, deck.geometry({ uv: true, surf: false }), M.deck, { name: 'dock-deck' });
    add(F, body.geometry(), M.parts, { name: 'dock-body' });
    lids.push(add(F, lid.geometry({ uv: true, surf: false }), M.lid, { name: 'dock-trench-lid', cast: false }));
    instanced(F, shared.pedestal, M.parts, posts, { name: 'dock-pedestals' });
    const lab = instanced(F, shared.plate.clone(), M.label, plates, { name: 'dock-labels', cast: false });
    lab.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(cells), 4)); lab.renderOrder = 2;
    instanced(G, shared.pile, M.parts, piles, { name: 'dock-piles' });
    add(G, shore.geometry(), M.parts, { name: 'dock-gates' });

    const sg = new THREE.BufferGeometry();
    for (const [k, n, a] of [['position', 3, signGeo.pos], ['normal', 3, signGeo.nor], ['uv', 2, signGeo.uv], ['aFlag', 3, signGeo.flag]]) sg.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    sg.setIndex(signGeo.idx); add(G, sg, M.sign, { name: 'dock-signs-flags' });

    const wg = new THREE.BufferGeometry();
    for (const [k, n, a] of [['position', 3, wire.pos], ['aAlong', 2, wire.along], ['aRib', 4, wire.rib], ['aPath', 4, wire.path], ['color', 3, wire.col]]) wg.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    wg.setIndex(wire.idx); const w = add(F, wg, M.lines, { name: 'dock-services', cast: false, receive: false });
    w.frustumCulled = false; w.visible = false; w.renderOrder = 24; w.userData.noReflect = true; lines.push(w);

    const g = instanced(G, shared.gangway, M.parts, piers.map((p) => place(p.x, ctx.quayY, 0)), { name: 'dock-gangways' }); g.frustumCulled = false; gangways.push({ mesh: g, piers, phase, last: null });
    const l = instanced(G, shared.leaf, M.parts, piers.flatMap((p) => [place(p.x - 3.44, ctx.quayY, -4.2), place(p.x + 3.42, ctx.quayY, -4.2, Math.PI)]), { name: 'dock-gate-leaves' }); l.frustumCulled = false; leaves.push({ mesh: l, piers, open: piers.map(() => 0) });

    if (flexFingers.length) {
      flexFingers.sort((a, b) => a.z - b.z || a.dir - b.dir);
      const geo = flexFinger(flexFingers[0].f, high), gone = new THREE.InstancedBufferAttribute(new Float32Array(flexFingers.length), 1); gone.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aGone', gone);
      flex = { list: flexFingers, gone, mesh: instanced(F, geo, M.flex, flexFingers.map((q) => place(q.x, 0, q.z, q.ry)), { name: 'dock-flex-fingers' }), last: 0 };
      flex.mesh.frustumCulled = false;
    }
  }

  // ── Movement ──────────────────────────────────────────────────────

  const mat4 = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), eul = new THREE.Euler(), size = new THREE.Vector2();

  /** Slope of a gangway right now, from the quay edge down to its roller on the float. */
  const slope = (phase) => {
    const drop = land[phase].position.y + ctx.quayY + 0.07 - (float[phase].position.y + DECK + GANG.lift);
    return Math.max(-0.22, Math.min(0.22, Math.asin(Math.max(-1, Math.min(1, drop / (GANG.len - 0.5))))));
  };
  function tiltGangways() {
    for (const g of gangways) {
      const a = slope(g.phase); if (g.last !== null && Math.abs(a - g.last) < 1e-5) continue;
      g.last = a; quat.setFromEuler(eul.set(a, 0, 0));
      g.piers.forEach((p, i) => g.mesh.setMatrixAt(i, mat4.compose(pos.set(p.x, ctx.quayY + 0.07, 0), quat, one)));
      g.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Flex fingers leave one after another: unbolt, slide clear into the fairway, sink away. */
  function moveFlex(t) {
    const k = ctx.live.fingersOut; if (!flex || (k === flex.last && (k === 0 || k === 1))) return;
    const n = flex.list.length;
    flex.list.forEach((q, i) => {
      const own = clamp01((k - (i / (n - 1)) * 0.55) / 0.43), free = smooth(own / 0.16), slide = smooth((own - 0.1) / 0.62), sink = smooth((own - 0.62) / 0.38);
      const drift = slide * Math.sin(i * 2.4) * 0.05, bob = free * (1 - sink) * Math.sin(t * 1.6 + i) * 0.05;
      quat.setFromEuler(eul.set(free * (1 - slide) * 0.012, q.ry + drift, q.dir * slide * (1 - sink) * 0.012));
      pos.set(q.x + q.dir * (free * 0.5 + slide * 33), bob - free * 0.08 - sink * 4.5, q.z);
      flex.mesh.setMatrixAt(i, mat4.compose(pos, quat, own >= 1 ? pos.clone().set(0, 0, 0) : one)); flex.gone.array[i] = smooth((own - 0.7) / 0.3);
    });
    flex.mesh.instanceMatrix.needsUpdate = flex.gone.needsUpdate = true; flex.mesh.visible = k < 1; flex.last = k;
  }

  /** Gates stand shut until someone walks up with a fob, then swing out of the way. */
  function swingGates(dt) {
    const c = ctx.camera.position;
    for (const l of leaves) {
      let moved = false;
      l.piers.forEach((p, i) => {
        const near = Math.abs(c.x - p.x) < 22 && c.z > -26 && c.z < 40 && c.y < ctx.quayY + 14 ? 1 : 0, was = l.open[i];
        l.open[i] = ctx.state.motion ? was + (near - was) * (1 - Math.exp(-dt * 2.6)) : near; if (Math.abs(near - l.open[i]) < 1e-3) l.open[i] = near;
        if (l.open[i] === was && l.ready) return;
        const a = -smooth(l.open[i]) * 1.5; moved = true;
        for (const s of [0, 1]) l.mesh.setMatrixAt(i * 2 + s, mat4.compose(pos.set(p.x + (s ? 3.42 : -3.44), ctx.quayY, -4.2), quat.setFromEuler(eul.set(0, s ? Math.PI - a : a, 0)), one));
      });
      l.ready = true; if (moved) l.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  let lens = 0;
  return {
    spots,
    deckHeight: () => deckHeight(ctx),
    /** Height underfoot at (x, z) on a pier or gangway, or null when there is nothing to stand on. */
    surfaceY(x, z) {
      for (const p of layout.piers) {
        if (!land[p.phase].visible) continue;
        const dx = x - p.x, d = float[p.phase].position.y + DECK;
        if (Math.abs(dx) <= 2.5 && z >= 0 && z < 81) return ctx.quayY + 0.07 - Math.tan(slope(p.phase)) * z;
        if (Math.abs(dx) <= HALF && z >= p.z0 && z <= p.z1) return d;
        if (Math.abs(dx) <= p.head.length / 2 && z >= p.z1 && z <= p.z1 + p.head.width) return d;
        for (const f of p.fingers) if (Math.sign(dx) === (f.side === 'W' ? -1 : 1) && Math.abs(z - f.z) <= f.width / 2 && Math.abs(dx) <= HALF + f.length && !(f.flex && ctx.live.fingersOut > 0.02)) return d;
      }
      return null;
    },
    update(dt, t) {
      uniforms.uTime.value = t; uniforms.uNight.value = ctx.live.night;
      M.sign.emissiveIntensity = lerp(0.2, 0.3, ctx.live.night);
      tiltGangways(); moveFlex(t); swingGates(dt);
      const to = ctx.state.lens === 'services' ? 1 : 0;
      lens = ctx.state.motion ? lens + (to - lens) * (1 - Math.exp(-dt * 5)) : to; if (Math.abs(to - lens) < 0.004) lens = to;
      uniforms.uFade.value = lens; M.lid.opacity = 1 - 0.93 * lens; M.lid.depthWrite = lens < 0.05; M.label.opacity = 1 - 0.75 * lens;
      for (const l of lines) l.visible = lens > 0;
      if (lens) { ctx.renderer.getDrawingBufferSize(size); uniforms.uPx.value = (2 * Math.tan((ctx.camera.fov * Math.PI) / 360)) / size.y; uniforms.uQuay.value = ctx.quayY - float[1].position.y; }
    },
  };
}
