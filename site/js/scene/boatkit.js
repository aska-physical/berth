// Boat shapes, one merged geometry per boat, built from hull lines rather than
// boxes: a sheer curve, a keel curve and sections between them, then decks,
// houses and gear set out from that hull. Everything else in the marina that
// needs a boat (berths, dry stack, forklift, service yard) gets it from here.

import * as THREE from '../../vendor/three.bundle.min.js';
import { COLOR } from './materials.js';

/**
 * What each triangle is made of. Stored in uv.x, so the geometry keeps the
 * plain position / normal / uv / color layout and still merges with anything.
 * mats.gloss ignores it; boats.js reads it to recolour hulls, light windows,
 * lay teak planks and keep rigging from flickering at a distance.
 * uv.y holds the tube radius in feet for `metal` and `wire`, otherwise 0.
 */
export const PART = { gel: 0, hull: 1, accent: 2, glass: 3, metal: 4, teak: 5, fabric: 6, accentFabric: 7, matte: 8, wire: 9, net: 10, screen: 11 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const seq = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i));

// ---------------------------------------------------------------- geometry

/** Collects triangles. Surfaces are smooth inside one call and creased between calls. */
class Builder {
  constructor(detail) {
    this.hi = detail === 'high';
    this.lite = detail === 'lite'; // phones: leave out what is only seen up close
    this.p = []; this.n = []; this.u = []; this.c = []; this.i = [];
    this.m = null; // current local transform
  }

  /** Run fn with everything it adds moved and turned by the given placement. */
  at({ x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 }, fn) {
    const was = this.m;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));
    this.m = was ? was.clone().multiply(m) : m;
    fn();
    this.m = was;
  }

  vert(p, n, paint) {
    let [x, y, z] = p, [a, b, c] = n;
    if (this.m) {
      const e = this.m.elements;
      [x, y, z] = [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
      [a, b, c] = [e[0] * a + e[4] * b + e[8] * c, e[1] * a + e[5] * b + e[9] * c, e[2] * a + e[6] * b + e[10] * c];
    }
    const L = Math.hypot(a, b, c) || 1;
    this.p.push(x, y, z); this.n.push(a / L, b / L, c / L);
    this.u.push(paint.part, paint.r || 0); this.c.push(paint.c.r, paint.c.g, paint.c.b);
    return this.p.length / 3 - 1;
  }

  /**
   * A smooth surface through rows of points. The side it shows is the one
   * facing `face` (a direction), or outward from its own middle when closed.
   * mirror: also build the other side of the boat. both: show both faces.
   * bands: [{ to: y, paint }] cuts clean paint lines at fixed heights.
   * paintAt(i, j): paint per cell.
   */
  patch(rows, paint, { face, closed = false, mirror = false, both = false, bands, paintAt } = {}) {
    const R = rows.length, C = rows[0].length, cols = closed ? C : C - 1;
    const N = rows.map((r) => r.map(() => [0, 0, 0]));
    let mid = [0, 0, 0];
    if (!face) { for (const r of rows) for (const q of r) { mid[0] += q[0]; mid[1] += q[1]; mid[2] += q[2]; } mid = mid.map((v) => v / (R * C)); }
    let score = 0;
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < cols; j++) {
      const k = (j + 1) % C, a = rows[i][j], b = rows[i][k], c = rows[i + 1][k], d = rows[i + 1][j];
      const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const dir = face || [(a[0] + c[0]) / 2 - mid[0], (a[1] + c[1]) / 2 - mid[1], (a[2] + c[2]) / 2 - mid[2]];
      score += n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
      for (const q of [N[i][j], N[i][k], N[i + 1][k], N[i + 1][j]]) { q[0] += n[0]; q[1] += n[1]; q[2] += n[2]; }
    }
    const turn = score < 0;
    const emit = (sx, back) => {
      const flip = (turn !== (sx < 0)) !== back;
      const sg = (turn ? -1 : 1) * (back ? -1 : 1);
      const seen = new Map();
      const get = (i, j, pt) => {
        const key = `${i},${j},${pt.id}`;
        if (!seen.has(key)) {
          const q = rows[i][j], n = N[i][j], k = back ? 0.1 / (Math.hypot(...n) || 1) : 0; // the inside face sits a little in, so a sheet does not shade itself
          seen.set(key, this.vert([(q[0] + n[0] * sg * k) * sx, q[1] + n[1] * sg * k, q[2] + n[2] * sg * k], [n[0] * sg * sx, n[1] * sg, n[2] * sg], pt));
        }
        return seen.get(key);
      };
      const tri = (a, b, c, pt) => {
        if (bands) { this.banded([a, b, c].map(([i, j]) => { const q = rows[i][j], n = N[i][j]; return [q[0] * sx, q[1], q[2], n[0] * sg * sx, n[1] * sg, n[2] * sg]; }), bands, flip); return; }
        const [u, v, w] = [get(...a, pt), get(...b, pt), get(...c, pt)];
        if (flip) this.i.push(u, w, v); else this.i.push(u, v, w);
      };
      for (let i = 0; i < R - 1; i++) for (let j = 0; j < cols; j++) {
        const k = (j + 1) % C, pt = paintAt ? paintAt(i, j) : paint;
        const same = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-5;
        const [a, b, c, d] = [rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]];
        if (!same(a, b) && !same(b, c)) tri([i, j], [i, k], [i + 1, k], pt);
        if (!same(c, d) && !same(d, a)) tri([i, j], [i + 1, k], [i + 1, j], pt);
      }
    };
    emit(1, false);
    if (both) emit(1, true);
    if (mirror) { emit(-1, false); if (both) emit(-1, true); }
  }

  /** One triangle cut into horizontal colour bands. */
  banded(t, bands, flip) {
    let lo = -1e9;
    for (const { to, paint } of bands) {
      let poly = t;
      for (const [y, keep] of [[lo, 1], [to, -1]]) {
        const out = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i], b = poly[(i + 1) % poly.length];
          const da = (a[1] - y) * keep, db = (b[1] - y) * keep;
          if (da >= 0) out.push(a);
          if (da * db < 0) { const k = da / (da - db); out.push(a.map((v, q) => v + (b[q] - v) * k)); }
        }
        poly = out;
        if (poly.length < 3) break;
      }
      lo = to;
      if (poly.length < 3) continue;
      const v = poly.map((q) => this.vert(q.slice(0, 3), q.slice(3), paint));
      for (let i = 1; i < v.length - 1; i++) if (flip) this.i.push(v[0], v[i + 1], v[i]); else this.i.push(v[0], v[i], v[i + 1]);
    }
  }

  /** Flat convex polygon. */
  poly(pts, paint, face, bands) {
    const [a, b, c] = [pts[0], pts[Math.floor(pts.length / 3)], pts[Math.floor((2 * pts.length) / 3)]].map((q) => new THREE.Vector3(...q));
    const n = b.sub(a).cross(c.sub(a)).normalize();
    const flip = n.dot(new THREE.Vector3(...face)) < 0;
    if (flip) n.negate();
    const N = n.toArray();
    if (bands) { for (let i = 1; i < pts.length - 1; i++) this.banded([pts[0], pts[i], pts[i + 1]].map((q) => [...q, ...N]), bands, flip); return; }
    const v = pts.map((q) => this.vert(q, N, paint));
    for (let i = 1; i < v.length - 1; i++) if (flip) this.i.push(v[0], v[i + 1], v[i]); else this.i.push(v[0], v[i], v[i + 1]);
  }

  /** Box standing on y0. On near boats the edges are eased so they catch light. */
  box(x, y0, z, w, h, d, paint, { bevel = 0.07, rx = 0, ry = 0, rz = 0, top = 1 } = {}) {
    this.at({ x, y: y0, z, rx, ry, rz }, () => {
      const e = this.hi ? Math.min(bevel, w * 0.32, h * 0.45, d * 0.32) : 0;
      const X = w / 2, Z = d / 2;
      const V = {};
      for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) {
        const k = sy ? top : 1, px = sx * X * k, pz = sz * Z * k, py = sy * h, iy = sy ? h - e : e;
        const s = `${sx}${sy}${sz}`;
        V[`x${s}`] = e || !sy ? [px, iy, pz - sz * e] : [px, py, pz];
        V[`y${s}`] = [px - sx * e, py, pz - sz * e];
        V[`z${s}`] = [px - sx * e, iy, pz];
      }
      const id = {};
      const g = (k) => (id[k] ??= this.vert(V[k], k[0] === 'x' ? [k[1] === '-' ? -1 : 1, 0, 0] : k[0] === 'z' ? [0, 0, k.endsWith('-1') ? -1 : 1] : [0, /^y-?11|^y-?11-/.test(k) ? 1 : -1, 0], paint));
      const quad = (a, b, c, d2, out) => {
        const [A, B, C2] = [V[a], V[b], V[c]].map((q) => new THREE.Vector3(...q));
        const f = B.sub(A).cross(C2.sub(A)).dot(out) < 0;
        const [p, q, r, s] = [g(a), g(b), g(c), g(d2)];
        if (f) this.i.push(p, r, q, p, s, r); else this.i.push(p, q, r, p, r, s);
      };
      const O = (a, b, c) => new THREE.Vector3(a, b, c);
      for (const s of [-1, 1]) {
        quad(`x${s}0-1`, `x${s}01`, `x${s}11`, `x${s}1-1`, O(s, 0, 0));
        quad(`z-10${s}`, `z10${s}`, `z11${s}`, `z-11${s}`, O(0, 0, s));
      }
      quad('y-11-1', 'y11-1', 'y111', 'y-111', O(0, 1, 0));
      if (!this.hi) return;
      quad('y-10-1', 'y10-1', 'y101', 'y-101', O(0, -1, 0));
      if (e <= 0) return;
      for (const s of [-1, 1]) for (const q of [-1, 1]) {
        const v = q > 0 ? 1 : 0;
        quad(`x${s}${v}-1`, `x${s}${v}1`, `y${s}${v}1`, `y${s}${v}-1`, O(s, q, 0));
        quad(`z-1${v}${s}`, `z1${v}${s}`, `y1${v}${s}`, `y-1${v}${s}`, O(0, q, s));
        quad(`x${s}0${q}`, `x${s}1${q}`, `z${s}1${q}`, `z${s}0${q}`, O(s, 0, q));
        for (const r of [-1, 1]) {
          const k = `${s}${v}${r}`, [A, B, C2] = [V[`x${k}`], V[`y${k}`], V[`z${k}`]].map((a) => new THREE.Vector3(...a));
          const f = B.sub(A).cross(C2.sub(A)).dot(O(s, q, r)) < 0;
          const t = [g(`x${k}`), g(`y${k}`), g(`z${k}`)];
          this.i.push(t[0], ...(f ? [t[2], t[1]] : [t[1], t[2]]));
        }
      }
    });
  }

  /** A side profile [[z, y], …] given thickness between x0 and x1. */
  prism(profile, x0, x1, paint) {
    const v2 = profile.map(([z, y]) => new THREE.Vector2(z, y));
    const ccw = !THREE.ShapeUtils.isClockWise(v2);
    const tris = THREE.ShapeUtils.triangulateShape(v2, []);
    const [a, b] = x0 < x1 ? [x0, x1] : [x1, x0];
    for (const [x, s] of [[a, -1], [b, 1]]) {
      const v = profile.map(([z, y]) => this.vert([x, y, z], [s, 0, 0], paint));
      // Seen from +x with y up, z runs to the left, so winding turns over.
      for (const [i, j, k] of tris) if ((s > 0) === ccw) this.i.push(v[i], v[k], v[j]); else this.i.push(v[i], v[j], v[k]);
    }
    for (let i = 0; i < profile.length; i++) {
      const [z0, y0] = profile[i], [z1, y1] = profile[(i + 1) % profile.length];
      const n = ccw ? [0, -(z1 - z0), y1 - y0] : [0, z1 - z0, -(y1 - y0)];
      const v = [[a, y0, z0], [b, y0, z0], [b, y1, z1], [a, y1, z1]].map((q) => this.vert(q, n, paint));
      if (ccw) this.i.push(v[0], v[2], v[1], v[0], v[3], v[2]); else this.i.push(v[0], v[1], v[2], v[0], v[2], v[3]);
    }
  }

  /** Round bar along a line of points. r is a radius or a list of radii. */
  tube(pts, r, paint, { sides = this.hi ? 5 : 3, closed = false, mirror = false, cap = false } = {}) {
    if (mirror) this.tube(pts.map(([x, y, z]) => [-x, y, z]), r, paint, { sides, closed, cap });
    const P = pts.map((q) => new THREE.Vector3(...q)), n = P.length;
    const rad = (i) => (Array.isArray(r) ? r[i] : r);
    let up = null;
    const loops = P.map((q, i) => {
      const a = closed ? P[(i + n - 1) % n] : P[Math.max(0, i - 1)], b = closed ? P[(i + 1) % n] : P[Math.min(n - 1, i + 1)];
      const t = b.clone().sub(a).normalize();
      if (!up) up = Math.abs(t.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      const e1 = up.clone().addScaledVector(t, -up.dot(t)).normalize();
      up = e1;
      const e2 = t.clone().cross(e1);
      return seq(sides - 1, (_, k) => { const g = (k / sides) * 2 * Math.PI; return e1.clone().multiplyScalar(Math.cos(g)).addScaledVector(e2, Math.sin(g)); });
    });
    const id = loops.map((L, i) => { const pt = { ...paint, r: rad(i) }; return L.map((d) => this.vert(P[i].clone().addScaledVector(d, rad(i)).toArray(), d.toArray(), pt)); });
    for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < sides; k++) {
      const a = id[i], b = id[(i + 1) % n], q = (k + 1) % sides;
      this.i.push(a[k], a[q], b[q], a[k], b[q], b[k]);
    }
    if (cap) for (const [L, s] of [[id[0], 1], [id[n - 1], -1]]) for (let k = 1; k < sides - 1; k++) if (s > 0) this.i.push(L[0], L[k + 1], L[k]); else this.i.push(L[0], L[k], L[k + 1]);
  }
  /** Straight thin line: rigging, whip aerials, lifelines. */
  wire(a, b, r, paint, o = {}) { if (!this.lite || paint.part !== PART.wire || !paint.thin) this.tube([a, b], r, paint, { sides: 3, ...o }); }

  /** Turned shape about a vertical axis: [[radius, y], …] from bottom to top. */
  lathe(profile, x, y, z, paint, seg = this.hi ? 12 : 6) {
    this.patch(profile.map(([r, h]) => seq(seg - 1, (_, k) => { const a = (k / seg) * 2 * Math.PI; return [x + r * Math.cos(a), y + h, z + r * Math.sin(a)]; })), paint, { closed: true });
  }

  /** Soft shape along z from oval sections [{ z, y, w, h, k }]; k squares the oval. */
  pod(list, paint, { x = 0, seg = this.hi ? 12 : 6, paintAt } = {}) {
    this.patch(list.map(({ z, y, w, h, k = 1 }) => seq(seg - 1, (_, i) => {
      const a = ((i + 0.5) / seg) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      return [x + (Math.sign(c) * Math.abs(c) ** k * w) / 2, y + (Math.sign(s) * Math.abs(s) ** k * h) / 2, z];
    })), paint, { closed: true, paintAt });
  }

  /** Walls between matching outlines, each step creased. Outlines come from ring(). */
  loft(rings, paint, { pillar, open = false, both = false, smooth: soft = false } = {}) {
    const go = (rows) => this.patch(rows, paint, {
      closed: !open, both, face: open ? [0, 0, 1] : undefined,
      paintAt: pillar ? (_, j) => (rows[0].seg[j] === 'p' ? pillar : paint) : undefined,
    });
    if (soft) go(rings); else for (let i = 0; i < rings.length - 1; i++) go([rings[i], rings[i + 1]]);
  }

  /** Close an outline with a gently crowned lid. */
  lid(rg, paint, crown = 0, down = false) {
    const c = rg.reduce((s, q) => [s[0] + q[0] / rg.length, s[1] + q[1] / rg.length, s[2] + q[2] / rg.length], [0, 0, 0]);
    const steps = this.hi && crown ? [1, 0.62, 0] : [1, 0];
    this.patch(steps.map((k) => rg.map(([x, y, z]) => [x * k, lerp(c[1], y, k) + crown * (1 - k * k), lerp(c[2], z, k)])), paint, { closed: true, face: [0, down ? -1 : 1, 0] });
  }

  /** Flat-ish panel with thickness: hardtops, fly decks, lids. */
  slab(make, y, t, paint, { crown = 0, under = paint } = {}) {
    const a = make(y, 0.12), b = make(y + t * 0.35, 0), c = make(y + t * 0.75, 0), d = make(y + t, 0.16);
    if (this.hi) this.loft([a, b, c, d], paint, { smooth: true }); else this.loft([a, d], paint);
    this.lid(this.hi ? d : d, paint, crown);
    this.lid(a, under, 0, true);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}

/**
 * Closed plan outline at one height, starting at the front and running down
 * the +x side. f and k are the front and back z, wf and wk the half-widths.
 * bow: how far the front edge bulges. st / fr: where window pillars fall along
 * the side and the front, as [start, end, start, end, …] fractions.
 * open: leave out the back edge (a windscreen).
 */
function ring(b, y, f, k, wf, wk = wf, { r = 0.6, rk = r, bow = 0, open = false, st, fr, corner = 'g' } = {}) {
  const nc = b.hi ? 4 : r > 1.3 ? 2 : 1, P = [], K = [];
  if (b.lite) fr = undefined;
  r = Math.min(r, wf * 0.8); rk = Math.min(rk, wk * 0.8);
  const zf = (x) => f + bow * (1 - (x / wf) ** 2);
  const add = (x, z, kind) => { P.push([x, typeof y === 'function' ? y(z) : y, z]); if (P.length > 1) K.push(kind); };
  const cuts = (list, n, plain) => (list ? list.map((t, i) => [t, i % 2 ? 'p' : 'g']) : seq(n - 1, (_, i) => [(i + 1) / n, plain]));
  add(0, zf(0));
  for (const [t, kind] of cuts(fr, b.hi ? 5 : bow > 0.4 ? 2 : 1, 'g')) if (t < 1) add((wf - r) * t, zf((wf - r) * t), kind);
  if (P[P.length - 1][0] < wf - r - 1e-6) add(wf - r, zf(wf - r), 'g');
  for (let i = 1; i <= nc; i++) { const a = ((i / nc) * Math.PI) / 2, x = wf - r + r * Math.sin(a); add(x, zf(x) - r * (1 - Math.cos(a)), corner); }
  const z0 = f - r, z1 = open ? k : k + rk;
  for (const [t, kind] of cuts(st, 1, 'g')) if (t < 1) add(lerp(wf, wk, t), lerp(z0, z1, t), kind);
  add(wk, z1, 'g');
  if (!open) { for (let i = 1; i <= nc; i++) { const a = ((i / nc) * Math.PI) / 2; add(wk - rk + rk * Math.cos(a), k + rk - rk * Math.sin(a), corner); } add(0, k, 'g'); }
  const m = P.length - 1, flip = ([x, h, z]) => [-x, h, z];
  const out = open ? [...P.slice(1).reverse().map(flip), ...P] : [...P, ...P.slice(1, m).reverse().map(flip)];
  out.seg = open ? [...K.slice().reverse(), ...K] : [...K, ...K.slice().reverse()];
  return out;
}

// ---------------------------------------------------------------- hull lines

/**
 * A hull as functions of u (0 transom … 1 stem). Two families: 'chine' for
 * power boats (V bottom, knuckle, flared topsides) and 'round' for sail.
 */
class Hull {
  constructor(o) {
    Object.assign(this, { kind: 'chine', cx: 0, transom: 0.92, um: 0.42, full: 2.6, tip: 1, rake: 3, aftRake: 0.4, draft: 1.6, flare: 0.5, chineBow: 0.42, chineIn: 0.88, sheerPow: 1.7, dip: 0, m: 2.7, skin: 0.2 }, o);
    this.half = this.beam / 2;
  }
  /** Height of the deck edge. scoop: { u, y } cuts the stern down to the water for steps. */
  ys(u) {
    const y = this.fbS + (this.fbB - this.fbS) * u ** this.sheerPow - this.dip * Math.sin(Math.PI * u), c = this.scoop;
    return c && u < c.u ? lerp(c.y, y, (u / c.u) ** 1.5) : y;
  }
  bd(u) {
    const { um, half, transom, full, tip } = this;
    if (u <= um) return half * lerp(transom, 1, 1 - (1 - u / um) ** 2);
    const s = (u - um) / (1 - um);
    return half * Math.max(0, 1 - s ** full) ** tip;
  }
  yk(u) {
    if (this.kind === 'round') return u < 0.46 ? lerp(-this.draft, 0.12, ((0.46 - u) / 0.46) ** 2) : lerp(-this.draft, -0.1, ((u - 0.46) / 0.54) ** 2.4);
    return u < 0.55 ? -this.draft : lerp(-this.draft, -0.12 * this.draft, ((u - 0.55) / 0.45) ** 2);
  }
  /** Fore-and-aft position of a point at height y: the stem and transom lean. */
  z(u, y) {
    const k = clamp((this.fbB - y) / this.fbB, 0, 1.6);
    const stem = this.bow - this.rake * (0.35 * k + 0.65 * k * k), tran = this.aft + this.aftRake * clamp(1 - y / this.fbS, -0.2, 1.3);
    return lerp(tran, stem, u);
  }
  /** Section at u from keel to sheer. nb points under the chine, nt above it. */
  section(u, nb, nt) {
    const b = this.bd(u), yk = this.yk(u), ys = this.ys(u);
    if (this.kind === 'round') {
      const m = lerp(this.m, 1.55, smooth(0.45, 1, u)), H = ys - yk;
      return seq(nb + nt, (t) => { const a = (t * Math.PI) / 2, y = ys - H * Math.cos(a) ** (2 / m); return [this.cx + b * Math.sin(a) ** (2 / m), y, this.z(u, y)]; });
    }
    const s = smooth(0.35, 1, u), yc = lerp(-0.12, this.chineBow * this.fbB, s ** 1.5), bc = b * lerp(this.chineIn, 0.5, s);
    const f = lerp(-0.28, this.flare, smooth(0.25, 0.9, u));
    const out = seq(nb, (t) => { const y = lerp(yk, yc, t); return [this.cx + bc * t, y, this.z(u, y)]; });
    for (let i = 1; i <= nt; i++) { const v = i / nt, y = lerp(yc, ys, v), w = (1 - f) * v + f * v ** 2.3; out.push([this.cx + lerp(bc, b, w), y, this.z(u, y)]); }
    out.knuckle = nb;
    return out;
  }
  /** Point on the topsides, v = 0 at the chine and 1 at the sheer, pushed out by d. */
  side(u, v, d = 0) {
    const at = (a, c) => { const n = 24, s = this.section(a, 1, n), q = clamp(c, 0, 1) * n + (this.kind === 'round' ? 1 : 1), i = Math.min(n, q | 0), f = q - i; return s[i].map((x, k) => lerp(x, s[i + 1]?.[k] ?? x, f)); };
    const p = at(u, v);
    if (!d) return p;
    const a = new THREE.Vector3(...at(Math.min(1, u + 0.01), v)).sub(new THREE.Vector3(...at(Math.max(0, u - 0.01), v)));
    const c = new THREE.Vector3(...at(u, Math.min(1, v + 0.05))).sub(new THREE.Vector3(...at(u, Math.max(0, v - 0.05))));
    const n = c.cross(a).normalize();
    if (n.x < 0) n.negate();
    return [p[0] + n.x * d, p[1] + n.y * d, p[2] + n.z * d];
  }
  /** Point on the deck edge moved in by w (square to the edge) and up by dy. */
  deck(u, w = 0, dy = 0) {
    const e = 0.004, a = Math.max(0, u - e), c = Math.min(1, u + e);
    const dz = this.z(c, this.ys(c)) - this.z(a, this.ys(a)), dx = this.bd(c) - this.bd(a), L = Math.hypot(dx, dz);
    const y = typeof dy === 'object' ? dy.y : this.ys(u) + dy, z = this.z(u, this.ys(u)) + (dx / L) * w;
    let x = this.bd(u) - (dz / L) * w;
    // Below the deck edge a flared hull is narrower: linings stay inside the skin, trim lies on it.
    if (w < 0 && y < this.ys(u)) x = this.breadth(z, y) - w;
    else if (y < this.ys(u) - 0.3) x = Math.min(x, this.breadth(z, y) - this.skin);
    return [this.cx + x, y, z];
  }
  /** Half-breadth of the hull at a fore-and-aft position and height. */
  breadth(z, y) {
    const t0 = this.z(0, y), u = clamp((z - t0) / (this.z(1, y) - t0), 0, 1), s = this.section(u, 1, this.kind === 'round' ? 16 : 7);
    if (z > this.z(1, y)) return 0;
    for (let i = 1; i < s.length; i++) if (s[i][1] >= y) { const a = s[i - 1], b = s[i], k = (y - a[1]) / (b[1] - a[1] || 1); return lerp(a[0], b[0], clamp(k, 0, 1)) - this.cx; }
    return this.bd(u);
  }
  /** Where a line moved in by w meets the centreline forward. */
  end(w, dy = 0) {
    if (w <= 0) return 1;
    let lo = 0.5, hi = 1;
    for (let i = 0; i < 13; i++) { const m = (lo + hi) / 2; if (this.deck(m, w, dy)[0] - this.cx > 0) lo = m; else hi = m; }
    return lo;
  }
  /** u of the deck edge at a given z. */
  uAt(z) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (this.z(m, this.ys(m)) < z) lo = m; else hi = m; }
    return lo;
  }
}

const bowDense = (t) => 1 - (1 - t) ** 1.4; // stations close up towards the stem

/** Hull skin with paint lines, transom and rubbing strake. */
function shell(b, h, P, { boot = 0.34, strake = P.metal, pin = true } = {}) {
  if (!b.hi) h.skin = 0.42; // fewer stations, so linings keep further in from the skin
  const U = seq(b.hi ? 26 : b.lite ? 7 : 8, bowDense), nb = b.hi ? 3 : 1, nt = b.hi ? 7 : h.cx ? 1 : 2;
  const S = U.map((u) => h.section(u, h.kind === 'round' ? (b.hi ? 5 : 1) : nb, h.kind === 'round' ? (b.hi ? 7 : b.lite ? 2 : 3) : nt));
  const bands = b.hi ? [{ to: 0, paint: P.antifoul }, { to: boot, paint: P.boot }, ...(pin ? [{ to: boot + 0.12, paint: P.hull }, { to: boot + 0.24, paint: P.accent }] : []), { to: 99, paint: P.hull }] : [{ to: boot, paint: P.boot }, { to: 99, paint: P.hull }];
  const twin = h.cx !== 0;
  const both = (from, to, face) => {
    const rows = S.map((s) => s.slice(from, to));
    b.patch(rows, P.hull, { face, bands, mirror: !twin });
    if (twin) b.patch(rows.map((r) => r.map(([x, y, z]) => [2 * h.cx - x, y, z])), P.hull, { face: [-face[0], face[1], face[2]], bands });
  };
  const k = S[0].knuckle;
  if (k) { both(0, k + 1, [0.2, -1, 0]); both(k, undefined, [1, 0, 0]); } else both(0, undefined, [1, -0.4, 0]);
  const t = S[0];
  b.poly([...t.map(([x, y, z]) => [x, y, z]), ...t.slice(1).reverse().map(([x, y, z]) => [2 * h.cx - x, y, z])], P.hull, [0, 0, -1], bands);
  // The plain hull is all flat facets, so its strake stands off further.
  if (strake) band(b, h, 0, 1, b.hi ? [[0, -0.34], [-0.09, -0.3], [-0.09, -0.12], [0, -0.07]] : [[-0.17, -0.34], [-0.07, -0.08]], strake, { face: [1, 0, 0] });
}

/** Strips running along the deck edge, set out as [inset, rise] steps. Creased at each step. */
function band(b, h, u0, u1, profile, paint, { n, face = [0, 1, 0], soft = false } = {}) {
  n = n || Math.max(2, Math.round((b.hi ? 24 : 8) * (u1 - u0)));
  const line = ([w, dy]) => { const e = Math.min(u1, h.end(w, dy)); return seq(n, (t) => h.deck(lerp(u0, e, bowDense(t)), w, dy)); };
  const L = profile.map(line);
  const go = (rows) => {
    const cols = rows[0].map((_, j) => rows.map((r) => r[j]));
    b.patch(cols, paint, { face, mirror: h.cx === 0 });
    if (h.cx !== 0) b.patch(cols.map((r) => r.map(([x, y, z]) => [2 * h.cx - x, y, z])), paint, { face: [-face[0], face[1], face[2]] });
  };
  if (soft) go(L); else for (let i = 0; i < L.length - 1; i++) go([L[i], L[i + 1]]);
}

/** Deck from side to side at a rise (or fixed { y }) with a little crown. */
function deck(b, h, u0, u1, w, dy, paint, { crown = 0, n, cols } = {}) {
  n = n || Math.max(2, Math.round((b.hi ? 20 : 8) * (u1 - u0)));
  cols = cols || (crown && b.hi ? 6 : 1);
  const e = Math.min(u1, h.end(w, dy));
  b.patch(seq(n, (t) => {
    const [x, y, z] = h.deck(lerp(u0, e, bowDense(t)), w, dy), k = x - h.cx;
    return seq(cols, (s) => [h.cx + lerp(-k, k, s), y + crown * (1 - (2 * s - 1) ** 2) * Math.min(1, k / (h.half * 0.6)), z]);
  }), paint, { face: [0, 1, 0] });
}

/** Upright wall across the boat at station u, from y0 up to the deck edge. */
function bulkhead(b, h, u, w, y0, dy, paint, face, crown = 0) {
  const [x, y1, z] = h.deck(u, w, dy), k = x - h.cx, n = crown ? (b.hi ? 6 : 2) : 1;
  const j = Math.min(k, h.breadth(z, y0) - h.skin);
  const top = seq(n, (s) => [h.cx + lerp(k, -k, s), y1 + crown * (1 - (2 * s - 1) ** 2), z]);
  b.poly([[h.cx - j, y0, z], [h.cx + j, y0, z], ...top], paint, face);
}

/** Dark hull window: a slim blade let into the topsides. */
function hullWindow(b, h, P, u0, u1, v0, v1, { lean = 0.35, n = b.hi ? 14 : b.lite ? 2 : 3 } = {}) {
  const rows = seq(n, (q) => {
    const t = b.hi ? 0.5 - 0.5 * Math.cos(Math.PI * q) : q; // stations close up at the rounded ends
    const u = lerp(u0, u1, t), tip = Math.sqrt(Math.max(0.0, 1 - Math.abs(2 * t - 1) ** (t > 0.5 ? 2.6 : 7)));
    const vm = lerp(v0, v1, lerp(0.5, 0.62, t)), hv = ((v1 - v0) / 2) * (b.hi ? tip : 0.9);
    return [h.side(u + lean * 0.02, vm - hv, b.hi ? 0.035 : 0.09), h.side(u, vm + hv, b.hi ? 0.035 : 0.09)];
  });
  b.patch(rows, P.glass, { face: [1, 0, 0], mirror: h.cx === 0 });
}

// ---------------------------------------------------------------- shared gear

/** Stainless rail that follows the deck edge round the bow. */
function bowRail(b, h, P, u0, w, high, { posts = 6, mid = true, base = 0, lean = 0.12 } = {}) {
  const e = h.end(w) - 0.004, n = b.hi ? 12 : b.lite ? 3 : 5;
  const top = (k, rise) => seq(n, (t) => { const u = lerp(u0, e, bowDense(t)); const p = h.deck(u, w - lean * k, 0); return [p[0], p[1] + base + rise * Math.min(1, t * 6 + (b.hi ? 0.02 : 0.5)), p[2]]; });
  const run = (k, rise) => { const half = top(k, rise); return [...half, ...half.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])]; };
  b.tube(run(1, high), 0.05, P.metal, { sides: b.hi ? 5 : 3 });
  if (b.lite) return;
  if (!b.hi) { for (const t of [0.35, 0.8]) { const u = lerp(u0, e, t), a = h.deck(u, w), c = h.deck(u, w - lean); b.wire([a[0], a[1] + base, a[2]], [c[0], c[1] + base + high, c[2]], 0.045, P.metal, { mirror: true }); } return; }
  if (mid) b.tube(run(0.5, high * 0.52), 0.028, P.metal, { sides: 4 });
  for (let i = 1; i <= posts; i++) {
    const u = lerp(u0, e, bowDense(i / (posts + 0.35))), a = h.deck(u, w), c = h.deck(u, w - lean);
    b.wire([a[0], a[1] + base - 0.05, a[2]], [c[0], c[1] + base + high, c[2]], 0.04, P.metal, { sides: 4, mirror: true });
  }
}

/** Rail on legs through given deck points. */
function rail(b, P, pts, high, { mid = 1, r = 0.045, mirror = false, closed = false, every = 0 } = {}) {
  const up = (h) => pts.map(([x, y, z]) => [x, y + h, z]);
  b.tube(up(high), r, P.metal, { mirror, closed, sides: b.hi ? 5 : 3 });
  if (b.hi) for (let i = 1; i <= mid; i++) b.tube(up((high * i) / (mid + 1)), r * 0.6, P.metal, { mirror, closed, sides: 3 });
  let last = null;
  const far = (p) => !last || Math.hypot(p[0] - last[0], p[2] - last[2]) >= every;
  if (!b.lite) pts.forEach((p, i) => { if ((b.hi || i % 2 === 0) && (far(p) || i === pts.length - 1) && (last = p)) b.wire(p, [p[0], p[1] + high, p[2]], r * 0.9, P.metal, { mirror, sides: b.hi ? 4 : 3 }); });
}

function fenders(b, h, P, list) {
  if (!b.hi || b.underWay) return;
  for (const u of list) for (const s of [1, -1]) {
    const [x, y, z] = h.deck(u, -0.42), lo = Math.max(0.25, y - 3.1);
    b.lathe([[0.02, -0.12], [0.24, 0], [0.36, 0.22], [0.38, 0.5], [0.38, 1.35], [0.34, 1.6], [0.16, 1.78], [0.06, 1.95]], s * x, lo, z, P.fender, 9);
    b.wire([s * x, lo + 1.9, z], [s * (x - 0.42), y + 0.05, z], 0.03, P.wire);
  }
}

function cleat(b, P, x, y, z) {
  if (!b.hi) return;
  b.box(x, y, z, 0.12, 0.14, 0.3, P.metal, { bevel: 0.03 });
  b.box(x, y + 0.13, z, 0.1, 0.09, 0.8, P.metal, { bevel: 0.04 });
}

function wheelAt(b, P, x, y, z, r, tilt = -0.4, paint = P.dark) {
  if (!b.hi) return;
  b.at({ x, y, z, rx: tilt }, () => {
    b.tube(seq(15, (t) => [r * Math.cos(t * 2 * Math.PI * (15 / 16)), r * Math.sin(t * 2 * Math.PI * (15 / 16)), 0]), 0.05, paint, { closed: true, sides: 5 });
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5; b.wire([0, 0, 0], [r * Math.cos(a), r * Math.sin(a), 0], 0.035, P.metal); }
  });
}

/** Helm chair, facing the bow. */
function chair(b, P, x, y, z, w = 1.8, { h = 1.7 } = {}) {
  if (b.lite) return undefined;
  if (!b.hi) return b.box(x, y, z - 0.2, w, h + 1, 1.3, P.cushion, { top: 0.85 });
  b.lathe([[0.42, 0], [0.4, 0.1], [0.14, 0.2], [0.14, h - 0.3]], x, y, z, P.metal, 8);
  b.box(x, y + h - 0.35, z, w, 0.45, 1.6, P.cushion, { bevel: 0.14 });
  b.box(x, y + h, z - 0.72, w, 1.5, 0.32, P.cushion, { bevel: 0.13, rx: -0.14 });
  b.box(x, y + h + 0.95, z - 0.92, w * 0.96, 0.42, 0.24, P.trim, { bevel: 0.1, rx: -0.14 });
}

/** Bench with a seat pad and a back pad. dir: which way the back stands. */
function bench(b, P, x, y, z, w, d, back = 0, { h = 1.35, bh = 1.1 } = {}) {
  if (!b.hi) return b.box(x, y, z, w, h + 0.36, d, P.cushion);
  b.box(x, y, z, w, h, d, P.white, { bevel: 0.08 });
  b.box(x, y + h, z, w - 0.08, 0.36, d - 0.06, P.cushion, { bevel: 0.13 });
  if (back === 'aft') b.box(x, y + h + 0.3, z - d / 2 + 0.2, w - 0.08, bh, 0.36, P.cushion, { bevel: 0.13 });
  if (back === 'fwd') b.box(x, y + h + 0.3, z + d / 2 - 0.2, w - 0.08, bh, 0.36, P.cushion, { bevel: 0.13 });
  if (back === 'left' || back === 'right') { const s = back === 'left' ? 1 : -1; b.box(x + s * (w / 2 - 0.2), y + h + 0.3, z, 0.36, bh, d - 0.08, P.cushion, { bevel: 0.13 }); }
}

function radome(b, P, x, y, z, r = 0.85) {
  if (b.lite) return;
  b.lathe(b.hi ? [[r * 0.4, -0.3], [r * 0.42, 0], [r * 0.96, 0.04], [r, 0.18], [r, 0.42], [r * 0.9, 0.62], [r * 0.5, 0.74], [0, 0.78]] : [[r, 0], [r, 0.45], [0, 0.75]], x, y, z, P.white, b.hi ? 16 : 6);
}

function outboard(b, P, x, z, y, s = 1, cowl = P.dark) {
  b.at({ x, y, z, s }, () => {
    const c = (h, f, k, w, r) => ring(b, h, f, k, w, w * 0.86, { r: Math.min(r, w * 0.8), rk: Math.min(r, w * 0.7) });
    if (b.hi) {
      b.loft([c(-0.15, 0.5, -0.62, 0.42, 0.3), c(0.25, 0.72, -0.95, 0.62, 0.4), c(1.0, 0.78, -1.12, 0.7, 0.45), c(1.75, 0.66, -1.08, 0.64, 0.45), c(2.15, 0.42, -0.86, 0.46, 0.4)], cowl, { smooth: true });
      b.lid(c(2.15, 0.42, -0.86, 0.46, 0.4), cowl, 0.1);
      b.box(0, 0.62, -0.1, 1.44, 0.12, 1.5, P.accent, { bevel: 0.03 });
      b.pod([{ z: 0.62, y: -2.95, w: 0.02, h: 0.02 }, { z: 0.3, y: -2.95, w: 0.34, h: 0.36 }, { z: -0.5, y: -2.95, w: 0.4, h: 0.42 }, { z: -0.95, y: -2.95, w: 0.16, h: 0.16 }], cowl, { seg: 8 });
      b.box(0, -1.85, -0.35, 0.9, 0.08, 1.5, cowl, { bevel: 0.03 });
      b.box(0, -0.9, 0.85, 0.7, 1.5, 0.45, P.dark, { bevel: 0.08 }); // clamp bracket
    } else {
      b.loft([c(-0.1, 0.65, -0.95, 0.6, 0.25), c(2.05, 0.5, -0.95, 0.52, 0.25)], cowl);
      b.lid(c(2.05, 0.5, -0.95, 0.52, 0.25), cowl);
    }
    b.box(0, -2.9, -0.05, 0.36, 2.8, 0.95, cowl, { bevel: 0.1 });
  });
}

/** Little inflatable, bow to +z, for davits and boat decks. */
function dinghy(b, P, x, y, z, L = 9.5, { motor = true, ...o } = {}) {
  if (b.lite) return b.box(x, y, z, o.ry ? L * 0.8 : 4.6, 1.5, o.ry ? 4.6 : L * 0.85, P.dinghy, { top: 0.8 });
  b.at({ x, y, z, ...o }, () => {
    const w = 2.1, r = 0.66, n = b.hi ? 9 : 2;
    const side = [[w, 0.75, -L / 2], [w, 0.75, L * 0.12], ...seq(n, (t) => { const a = (t * Math.PI) / 2; return [w * Math.cos(a), 0.75 + 0.35 * Math.sin(a) ** 2, L * 0.14 + (L * 0.36 - r) * Math.sin(a)]; }).slice(1)];
    b.tube([...side, ...side.slice(0, -1).reverse().map(([a, c, d]) => [-a, c, d])], r, P.dinghy, { sides: b.hi ? 9 : 4, cap: b.hi });
    b.poly([[-w, 0.6, -L / 2 + 0.3], [w, 0.6, -L / 2 + 0.3], [w, 0.6, L * 0.14], [0.9, 0.7, L * 0.4], [-0.9, 0.7, L * 0.4], [-w, 0.6, L * 0.14]], P.pale, [0, 1, 0]);
    b.poly([[-w, 0.35, -L / 2 + 0.3], [w, 0.35, -L / 2 + 0.3], [w, 0.35, L * 0.14], [0, 0.5, L * 0.42], [-w, 0.35, L * 0.14]], P.pale, [0, -1, 0]);
    b.box(0, 0.6, -L / 2 + 0.35, 3.0, 0.95, 0.2, P.pale);
    b.box(0, 0.7, -L * 0.1, 3.0, 0.75, 0.9, P.cushion, { bevel: 0.1 });
    if (b.hi && motor) outboard(b, P, 0, -L / 2 - 0.35, 1.7, 0.55);
  });
}

/** Someone aboard, for boats under way. y is the deck, or the seat when sitting. */
function crew(b, P, x, y, z, shirt, { sit = false, yaw = 0, reach = false, hat = null } = {}) {
  if (b.lite) return;
  const hip = sit ? 0.3 : 2.75, n = b.hi ? 8 : 5, leg = b.hi ? 6 : 3;
  b.at({ x, y, z, ry: yaw }, () => {
    const oval = (h, w, d, k = 0) => seq(n - 1, (_, i) => { const a = ((i + 0.5) / n) * 2 * Math.PI; return [(Math.cos(a) * w) / 2, hip + h, (Math.sin(a) * d) / 2 + k]; });
    b.patch([oval(-0.05, 0.86, 0.62), oval(0.55, 0.82, 0.52), oval(1.35, 1.08, 0.62), oval(1.8, 1.24, 0.5), oval(2.08, 0.72, 0.42, -0.02), oval(2.22, 0.3, 0.3)], shirt, { closed: true });
    b.lathe([[0.13, 2.12], [0.14, 2.35], [0.25, 2.42], [0.31, 2.66], [0.3, 2.86], [0.2, 3.04], [0, 3.1]].map(([r, h]) => [r, hip + h]), 0, 0, 0.03, P.skin, n);
    b.lathe([[0.3, 2.74], [0.34, 2.8], [0.33, 2.95], [0.2, 3.12], [0, 3.17]].map(([r, h]) => [r, hip + h]), 0, 0, hat ? 0.02 : -0.04, hat || P.hair, n);
    if (hat) b.box(0, hip + 2.8, 0.42, 0.5, 0.05, 0.36, hat, { bevel: 0.02 });
    for (const s of [1, -1]) {
      const path = sit ? [[s * 0.24, 0.24, 0], [s * 0.3, 0.3, 1.45], [s * 0.3, -1.2, 1.5]] : [[s * 0.23, 2.8, 0], [s * 0.27, 1.5, 0.08], [s * 0.3, 0.12, -0.02]];
      b.tube(path, [0.29, 0.21, 0.14], P.trousers, { sides: leg });
      const f = path[2];
      b.box(f[0], f[1] - 0.12, f[2] + 0.16, 0.3, 0.2, 0.78, P.dark, { bevel: 0.06 });
      const sh = [s * 0.56, hip + 1.82, 0], el = reach ? [s * 0.72, hip + 1.1, 0.42] : [s * 0.74, hip + 0.95, 0.06], ha = reach ? [s * 0.42, hip + 1.15, 1.25] : [s * 0.5, hip + 0.42, sit ? 0.8 : 0.4];
      b.tube([sh, el], [0.2, 0.15], shirt, { sides: leg });
      b.tube([el, ha], [0.13, 0.09], P.skin, { sides: leg, cap: true });
    }
  });
}

// ---------------------------------------------------------------- the boats

/** Open sport-fishing boat: console amidships under a T-top, outboards aft. */
function centre(b, P, L, o = {}) {
  const hi = b.hi, B = clamp(L * 0.325, 7.6, 9.7), sole = 0.85;
  const h = new Hull({ aft: -L / 2 + 2.35, bow: L / 2, beam: B, transom: 0.93, um: 0.4, full: 2.7, fbS: 2.35 + (L - 22) * 0.06, fbB: 3.55 + (L - 22) * 0.12, draft: 1.5, flare: 0.62, rake: L * 0.16, aftRake: 0.5, sheerPow: 1.5 });
  shell(b, h, P, { boot: 0.3, strake: P.dark });
  const uT = 0.075, uD = 0.69;
  // Gunwale, coaming bolster, liner and sole
  band(b, h, 0, 1, hi ? [[0, -0.07], [0.06, 0.03], [0.6, 0.06], [0.66, -0.02]] : [[0, -0.02], [0.66, 0.05]], P.white, { soft: true });
  band(b, h, uT, uD, hi ? [[0.66, -0.02], [0.66, -0.16], [0.82, -0.24], [0.82, -0.62], [0.68, -0.7]] : [[0.66, -0.02], [0.72, -0.7]], P.cushion, { face: [-1, 0, 0], soft: true });
  band(b, h, uT, uD, [[0.68, -0.68], [0.8, { y: sole }]], P.white, { face: [-1, 0, 0] });
  deck(b, h, uT, uD, 0.8, { y: sole }, P.pale);
  deck(b, h, 0, uT, 0.6, 0.05, P.white);
  bulkhead(b, h, uT, 0.62, sole, 0.04, P.white, [0, 0, 1]);
  // Raised casting deck forward with cushions round it
  const yF = sole + 0.95;
  bulkhead(b, h, uD, 0.75, sole, { y: yF }, P.white, [0, 0, -1]);
  band(b, h, uD, 1, [[hi ? 0.66 : 0.45, -0.02], [0.75, { y: yF }]], P.white, { face: [-1, 0, 0], n: hi ? undefined : 4 });
  deck(b, h, uD, 1, 0.74, { y: yF }, P.pale);
  band(b, h, uD + 0.012, 0.95, hi ? [[0.86, { y: yF }], [0.86, { y: yF + 0.3 }], [1.0, { y: yF + 0.42 }], [2.1, { y: yF + 0.42 }], [2.26, { y: yF + 0.3 }], [2.26, { y: yF }]] : [[0.8, { y: yF + 0.4 }], [2.1, { y: yF + 0.4 }], [2.16, { y: yF }]], P.cushion, { face: [-0.2, 1, 0], soft: hi });

  // Console: body, dash, wraparound screen
  const zc = 0.02 * L;
  const c = (y, f, k, w, r = 0.4) => ring(b, y, zc + f, zc + k, w, w, { r, bow: 0.25 });
  b.loft([c(sole, 2.1, -1.35, 1.45), c(sole + 2.0, 1.9, -1.35, 1.5), c(sole + 3.25, 1.05, -1.05, 1.32)], P.white);
  b.lid(c(sole + 3.25, 1.05, -1.05, 1.32), P.dark, 0.05);
  const s = (y, f, k, w) => ring(b, y, zc + f, zc + k, w, w, { r: 0.45, bow: 0.3, open: true });
  b.loft([s(sole + 3.05, 1.2, -0.75, 1.36), s(sole + 5.0, 0.35, -0.75, 1.24)], P.screen, { open: true, both: true });
  b.box(0, sole + 0.6, zc + 2.45, 2.5, 0.95, 1.1, P.white, { bevel: 0.12 });
  b.box(0, sole + 1.55, zc + 2.45, 2.4, 0.34, 1.15, P.cushion, { bevel: 0.13 });
  if (hi) b.box(0, sole + 1.8, zc + 2.02, 2.3, 1.1, 0.3, P.cushion, { bevel: 0.12, rx: -0.3 });
  wheelAt(b, P, -0.45, sole + 2.95, zc - 1.42, 0.62, -0.5);
  if (hi) b.box(0.55, sole + 2.6, zc - 1.42, 1.2, 0.7, 0.1, P.screen, { rx: -0.3, bevel: 0.03 });

  // Leaning post
  const zp = zc - 3.15;
  b.box(0, sole, zp - 0.1, 2.9, 1.9, 1.2, P.white, { bevel: 0.1, top: 0.94 });
  b.box(0, sole + 1.95, zp, 3.2, 0.45, 1.5, P.cushion, { bevel: 0.16 });
  b.box(0, sole + 2.7, zp - 0.78, 3.2, 1.05, 0.3, P.cushion, { bevel: 0.13, rx: -0.12 });
  if (hi) for (const x of [-1.35, 1.35]) b.wire([x, sole + 1.9, zp - 0.6], [x, sole + 2.9, zp - 0.95], 0.06, P.metal, { sides: 5 });

  if (o.crew) crew(b, P, -0.45, sole, zc - 2.4, P.shirtB, { reach: true, hat: P.trim });

  // T-top on raked pipework
  const yT = sole + 6.65, zT = zc - 1.35, wT = B * 0.33, lT = L * 0.13;
  b.slab((y, d) => ring(b, y, zT + lT - d, zT - lT * 1.1 + d, wT - d, wT - d, { r: 0.7, bow: 0.55 }), yT, 0.36, P.top, { crown: 0.14, under: P.white });
  const pipe = (pts) => b.tube(pts, 0.085, P.pipe, { mirror: true, sides: hi ? 6 : 3 });
  pipe([[1.5, sole, zc + 1.9], [1.62, sole + 3.1, zc + 1.45], [wT - 0.55, yT + 0.02, zT + lT * 0.55]]);
  pipe([[1.55, sole, zc - 1.55], [1.65, sole + 3.1, zc - 1.75], [wT - 0.5, yT + 0.02, zT - lT * 0.75]]);
  if (hi) {
    pipe([[1.62, sole + 3.1, zc + 1.45], [1.65, sole + 3.1, zc - 1.75]]);
    b.box(0, yT - 0.62, zT + lT * 0.1, 2.6, 0.62, 1.7, P.white, { bevel: 0.12 }); // electronics box
    for (const x of [-1.9, -0.95, 0, 0.95, 1.9]) b.wire([x * (wT / 3), yT + 0.1, zT - lT * 1.08], [x * (wT / 3), yT + 1.15, zT - lT * 1.08 - 0.5], 0.09, P.metal, { sides: 6 });
    radome(b, P, 0, yT + 0.5, zT + 0.2, 0.75);
  } else if (L > 25) radome(b, P, 0, yT + 0.45, zT + 0.2, 0.75);
  b.wire([wT - 0.7, yT + 0.3, zT - lT * 0.8], [wT - 0.4, yT + 8.6, zT - lT * 0.8 - 2.2], 0.035, P.whip);
  if (L > 25) for (const x of [1, -1]) b.tube([[x * (wT - 0.25), yT + 0.35, zT + 0.4], [x * (wT + 1.1), yT + 6.2, zT - L * 0.2], [x * (wT + 1.9), yT + 10.4, zT - L * 0.36]], [0.07, 0.05, 0.025], P.pipe, { sides: 3 }); // outriggers

  // Outboards
  const two = L > 24.5;
  for (const x of two ? [1.15, -1.15] : [0]) outboard(b, P, x, h.aft - 0.92, 1.95, two ? 0.94 : 1, P.cowl);
  if (hi) {
    bowRail(b, h, P, 0.72, 0.34, 0.5, { posts: 3, mid: false, base: 0.02, lean: 0 });
    bench(b, P, 0, sole, h.aft + 0.075 * L + 0.75, B * 0.52, 1.15, 'aft', { h: 1.0, bh: 0.7 });
    for (const u of [0.1, 0.52, 0.86]) for (const x of [1, -1]) { const q = h.deck(u, 0.3, 0.04); cleat(b, P, x * q[0], q[1], q[2]); }
    fenders(b, h, P, [0.2, 0.55]);
    b.box(0, h.ys(0.97) + 0.02, h.z(0.955, h.ys(0.955)), 0.3, 0.14, 1.2, P.metal, { bevel: 0.03 });
  }
  return finish(h, B, { height: yT + 0.6, cabin: [0, sole + 3, zc], uBow: 0.86, uStern: 0.1, inset: 0.3 });
}

/** Sport cruiser: raked screen, hardtop swept into the cockpit sides. */
function express(b, P, L, o = {}) {
  const hi = b.hi, B = clamp(L * 0.315, 9.4, 12.6), plat = 2.5, sole = 1.45, k = L / 34;
  const h = new Hull({ aft: -L / 2 + plat, bow: L / 2 - 0.2, beam: B, transom: 0.94, um: 0.42, full: 2.9, fbS: 3.35 * k ** 0.6, fbB: 5.2 * k ** 0.7, draft: 1.9, flare: 0.5, rake: L * 0.17, aftRake: 0.7, sheerPow: 1.35 });
  shell(b, h, P, { boot: 0.36 });
  const ys = (u) => h.ys(u), zW = 0.12 * L, uW = h.uAt(0.02 * L), uA = 0.045;
  hullWindow(b, h, P, 0.44, 0.74, 0.52, 0.8);
  if (hi) hullWindow(b, h, P, 0.27, 0.36, 0.58, 0.78);
  // Cockpit
  band(b, h, 0, uW, hi ? [[0, -0.07], [0.1, 0.08], [1.0, 0.12], [1.1, 0.02]] : [[0, -0.02], [1.1, 0.1]], P.white, { soft: true });
  band(b, h, uA, uW, [[1.1, 0.02], [1.16, { y: sole }]], P.white, { face: [-1, 0, 0] });
  deck(b, h, uA, uW, 1.16, { y: sole }, P.teak);
  deck(b, h, 0, uA, 1.0, 0.1, P.white);
  bulkhead(b, h, uA, 1.05, sole, 0.1, P.white, [0, 0, 1]);
  bulkhead(b, h, uW, 0.7, sole, 0.1, P.white, [0, 0, -1], 0.4);
  // Foredeck with toe rail, crowned
  band(b, h, uW, 1, hi ? [[0, -0.07], [0.08, 0.16], [0.24, 0.16], [0.3, -0.02]] : [[0, -0.02], [0.3, 0.1]], P.white);
  deck(b, h, uW, 1, 0.28, -0.02, P.pale, { crown: 0.5 });
  // Coachroof running into the screen
  const yd = (z) => h.ys(clamp(h.uAt(z), 0, 1)) + 0.2;
  const zF = 0.33 * L, wT = B * 0.33;
  const cr = (dy, f, w, r) => ring(b, (z) => yd(z) + dy, f, 0.0, w, B * 0.4 - (B * 0.33 - w), { r, bow: 1.6 });
  b.loft([cr(-0.3, zF, wT, 1.8), cr(0.62, zF - 0.5, wT - 0.12, 1.7), cr(0.86, zF - 0.95, wT - 0.42, 1.5)], P.white, { smooth: true });
  b.lid(cr(0.86, zF - 0.95, wT - 0.42, 1.5), P.white, 0.22);
  // Sunpad or a long skylight on the coachroof
  const sp = (dy, d) => ring(b, (z) => yd(z) + 0.95 + dy, zF - 1.9 - d, zW + 1.0 + d, wT * 0.62 - d, wT * 0.74 - d, { r: 0.7, bow: 0.7 });
  if (hi) { b.loft([sp(-0.1, 0), sp(0.24, 0), sp(0.36, 0.14)], P.cushion, { smooth: true }); b.lid(sp(0.36, 0.14), P.cushion, 0.06); } else { b.loft([sp(-0.1, 0), sp(0.36, 0.1)], P.cushion); b.lid(sp(0.36, 0.1), P.cushion); }
  // Windscreen
  const yS = ys(uW) + 0.55, yR = sole + 6.75;
  const w = (y, f, kz, wf, wk) => ring(b, y, f, kz, wf, wk, { r: 1.3, bow: 1.25, open: true });
  const lo = w((z) => lerp(yS + 0.2, yS + 0.75, smooth(-0.06 * L, zW, z)), zW, -0.1 * L, B * 0.385, B * 0.43), hiR = w(yR + 0.05, zW - (yR - yS) * 1.12, -0.13 * L, B * 0.31, B * 0.37);
  b.loft([lo, hiR], P.glass, { open: true, both: true });
  // The lip the screen sits on, closing down to the deck
  const foot = w((z) => yS - 0.7, zW + 0.12, -0.1 * L, B * 0.39, B * 0.435);
  b.loft([foot, lo], P.white, { open: true, both: true });
  // Hardtop and its swept side frames
  const zH0 = zW - (yR - yS) * 0.98, zH1 = -0.29 * L;
  b.slab((y, d) => ring(b, y, zH0 - d, zH1 + d, B * 0.345 - d, B * 0.38 - d, { r: 1.2, rk: 0.7, bow: 0.95 }), yR, 0.42, P.white, { crown: 0.22, under: P.pale });
  if (hi) { const sr = (y, d) => ring(b, y, zH0 - 1.4 - d, zH0 - 5.4 + d, B * 0.2 - d, B * 0.2 - d, { r: 0.35 }); b.loft([sr(yR + 0.4, 0), sr(yR + 0.62, 0.1)], P.glass); b.lid(sr(yR + 0.62, 0.1), P.glass, 0.06); }
  for (const x of [1, -1]) {
    const X = x * B * 0.385, T = x * 0.2;
    b.prism([[-0.27 * L, ys(0.1) - 0.05], [-0.13 * L, ys(0.2) - 0.05], [-0.105 * L, ys(0.2) + 0.6], [-0.2 * L, yR + 0.2], [-0.285 * L, yR + 0.25], [-0.268 * L, yR - 0.5]], X, X + T, P.white);
    if (hi) b.wire([x * B * 0.16, yS + 0.7, zW + 0.85], [x * B * 0.13, yR + 0.1, zH0 + 0.35], 0.09, P.dark, { sides: 5 });
  }
  // Helm, seats, table
  b.box(-B * 0.17, sole, -0.005 * L, B * 0.3, 2.9, 1.9, P.white, { bevel: 0.15 });
  b.box(-B * 0.17, sole + 2.75, -0.02 * L, B * 0.3, 0.5, 1.5, P.dark, { bevel: 0.15, rx: 0.25 });
  wheelAt(b, P, -B * 0.17, sole + 2.75, -0.02 * L - 1.05, 0.62, -0.45);
  chair(b, P, -B * 0.17, sole, -0.115 * L, 2.6);
  bench(b, P, B * 0.24, sole, -0.075 * L, 2.0, 0.11 * L, 'left');
  const zB = h.z(uA, h.ys(0)) + 1.15;
  bench(b, P, 0, sole, zB, B * 0.62, 1.9, 'aft');
  if (hi) {
    bench(b, P, B * 0.24, sole, zB + 3.0, 1.9, 4.0, 'left');
    b.lathe([[0.5, 0], [0.45, 0.08], [0.1, 0.15], [0.1, 1.8]], 0.2, sole, zB + 2.9, P.metal, 8);
    b.box(0.2, sole + 1.8, zB + 2.9, 1.7, 0.12, 2.6, P.teak, { bevel: 0.05 });
  }
  if (o.crew) { crew(b, P, -B * 0.17, sole, -0.02 * L - 2.35, P.shirtA, { reach: true, hat: P.trim }); crew(b, P, B * 0.22, sole + 1.75, -0.08 * L, P.shirtB, { sit: true, yaw: -1.2 }); }
  // Swim platform
  const pl = (y, d) => ring(b, y, h.aft + 0.7, -L / 2 + d, B * 0.44 - d, B * 0.4 - d, { r: 0.1, rk: 0.9 });
  if (hi) { b.loft([pl(0.5, 0.35), pl(0.75, 0), pl(1.08, 0)], P.white); b.lid(pl(1.08, 0), P.white); b.lid(pl(0.5, 0.35), P.white, 0, true); } else b.loft([pl(0.6, 0), pl(1.1, 0)], P.white);
  const pt = ring(b, 1.1, h.aft + 0.5, -L / 2 + (hi ? 0.25 : 0), B * 0.415, B * 0.375, { r: 0.1, rk: 0.7 }); b.lid(pt, P.teak);
  // Rails and mast gear
  bowRail(b, h, P, uW + 0.02, 0.22, 2.0, { posts: 7, base: 0.12 });
  radome(b, P, 0, yR + 0.95, -0.2 * L, 0.9);
  if (hi) b.box(0, yR + 0.45, -0.2 * L, 0.7, 0.5, 0.9, P.white, { top: 0.8 });
  b.wire([B * 0.27, yR + 0.4, -0.25 * L], [B * 0.29, yR + 8.4, -0.25 * L - 2.4], 0.035, P.whip);
  if (hi) {
    b.wire([-B * 0.27, yR + 0.4, -0.25 * L], [-B * 0.29, yR + 6, -0.25 * L - 1.8], 0.03, P.whip);
    b.wire([0, yR + 1.5, -0.2 * L - 0.8], [0, yR + 3.4, -0.2 * L - 1.1], 0.05, P.white);
    anchor(b, P, h);
    for (const u of [0.05, 0.5, 0.9]) for (const x of [1, -1]) { const q = h.deck(u, u > 0.4 ? 0.55 : 0.5, 0.1); cleat(b, P, x * q[0], q[1], q[2]); }
    fenders(b, h, P, [0.12, 0.36, 0.58]);
    for (const [a, c] of [[0.86, 0.36]]) b.lathe([[a, 0], [a, 0.1], [a - 0.12, 0.14], [0, 0.16]], 0, h.ys(0.86) + c, h.z(0.83, h.ys(0.83)), P.glass, 14);
  }
  return finish(h, B, { height: yR + 1.7, cabin: [0, sole + 4, -0.02 * L], uBow: 0.9, uStern: 0.05, inset: 0.45 });
}

/** Bow roller and anchor. */
function anchor(b, P, h) {
  const y = h.ys(1), z = h.bow;
  b.box(0, y + 0.02, z - 0.55, 0.5, 0.16, 2.2, P.metal, { bevel: 0.04 });
  b.prism([[z + 0.55, y + 0.02], [z + 0.35, y - 0.55], [z - 0.25, y - 0.85], [z + 0.1, y - 0.35], [z + 0.2, y + 0.02]], -0.09, 0.09, P.galv);
  b.prism([[z + 0.1, y - 0.3], [z - 0.35, y - 1.0], [z + 0.45, y - 0.6]], -0.34, 0.34, P.galv);
}

/** Motor yacht with a second helm on the roof. */
function flybridge(b, P, L) {
  const hi = b.hi, B = clamp(L * 0.285 + 0.3, 13, 17.4), plat = 0.07 * L, k = L / 54;
  const h = new Hull({ aft: -L / 2 + plat, bow: L / 2 - 0.3, beam: B, transom: 0.93, um: 0.43, full: 2.7, fbS: 4.5 * k ** 0.5, fbB: 7.6 * k ** 0.8, draft: 2.8, flare: 0.62, rake: L * 0.15, aftRake: 0.9, sheerPow: 1.5 });
  const sole = 2.35 * k ** 0.5, ys = (u) => h.ys(u);
  shell(b, h, P, { boot: 0.45 });
  const zBack = -0.235 * L, uC = h.uAt(zBack), wh = B / 2 - 1.75, uA = 0.04;
  hullWindow(b, h, P, 0.5, 0.75, 0.5, 0.76);
  hullWindow(b, h, P, 0.25, 0.44, 0.54, 0.74);
  // Bulwark all round, cockpit sole aft, side decks and foredeck forward
  const dk = -1.05;
  band(b, h, 0, 1, hi ? [[0, -0.07], [0.04, 0.1], [0.34, 0.12], [0.4, 0.02]] : [[0, -0.07], [0.4, 0.08]], P.white, { soft: true });
  band(b, h, uA, uC, [[0.4, 0.02], [0.5, { y: sole }]], P.white, { face: [-1, 0, 0] });
  band(b, h, uC, 1, [[0.4, 0.02], [0.5, dk]], P.white, { face: [-1, 0, 0] });
  deck(b, h, uA, uC, 0.5, { y: sole }, P.teak);
  deck(b, h, 0, uA, 0.35, 0.08, P.white);
  bulkhead(b, h, uA, 0.4, sole, 0.08, P.white, [0, 0, 1]);
  bulkhead(b, h, uC, 0.5, sole, dk, P.white, [0, 0, -1]);
  deck(b, h, uC, 1, 0.5, dk, P.pale, { crown: 0.3 });

  // Saloon: skirt, wraparound glass, frieze
  const y0 = (z) => h.ys(clamp(h.uAt(z), uC, 1)) + dk - 0.12, y1 = ys(0.4) + 0.35, y2 = sole + 6.35, zf = 0.2 * L;
  const st = [0.02, 0.06, 0.36, 0.385, 0.68, 0.705, 0.965, 1], fr = [0.44, 0.5];
  const hs = (y, d, w, o = {}) => ring(b, y, zf - d, zBack, w, wh, { r: 1.5, rk: 0.35, bow: 2.0, ...o });
  const g0 = (z) => lerp(y1, y1 + 0.9, smooth(-0.05 * L, zf, z));
  b.loft([hs(y0, 0, wh - 0.3), hs(g0, 0.5, wh - 0.35)], P.white);
  b.loft([hs(g0, 0.6, wh - 0.4, { st, fr }), hs(y2, 0.6 + (y2 - y1) * 1.25, wh - 0.95, { st, fr })], P.glass, { pillar: P.white });
  if (hi) for (const s of [1, -1]) { b.wire([s * 0.85, sole + 0.1, zBack - 0.05], [s * 0.85, sole + 6.2, zBack - 0.05], 0.07, P.metal, { sides: 4 }); b.wire([s * 2.6, sole + 0.1, zBack - 0.05], [s * 2.6, sole + 6.2, zBack - 0.05], 0.07, P.metal, { sides: 4 }); }
  b.poly([[-wh + 0.9, sole, zBack - 0.03], [wh - 0.9, sole, zBack - 0.03], [wh - 0.9, y2, zBack - 0.03], [-wh + 0.9, y2, zBack - 0.03]], P.glass, [0, 0, -1]);
  // Foredeck trunk and sunpad
  const yF = (dy) => (z) => h.ys(clamp(h.uAt(z), 0, 0.98)) + dk + dy;
  const tr = (dy, f, w) => ring(b, yF(dy), f, zf - 2.0, w, wh - 0.5, { r: 1.6, bow: 1.4 });
  const zT = 0.345 * L;
  b.loft([tr(0, zT, wh * 0.66), tr(1.05, zT - 0.5, wh * 0.64), tr(1.3, zT - 0.9, wh * 0.58)], P.white, { smooth: true });
  b.lid(tr(1.3, zT - 0.9, wh * 0.58), P.white, 0.2);
  const sp = (dy, d) => ring(b, yF(1.42 + dy), zT - 1.5 - d, zf + 1.4 + d, wh * 0.48 - d, wh * 0.56 - d, { r: 0.6, bow: 0.8 });
  b.loft([sp(-0.1, 0), sp(0.36, 0.08)], P.cushion); b.lid(sp(0.36, 0.08), P.cushion, 0.08);

  // Fly deck, overhanging the cockpit
  const zAft = -0.405 * L, zFly = zf - 0.6 - (y2 - y1) * 1.1, wf = B / 2 - 0.85;
  b.slab((y, d) => ring(b, y, zFly - d, zAft + d, wh - 0.55 - d, wf - d, { r: 1.7, rk: 1.0, bow: 1.8 }), y2 - 0.06, 0.55, P.white, { under: P.pale });
  const yD = y2 + 0.5;
  // Coaming with a low dark screen
  const co = (y, d, kz = -0.2 * L) => ring(b, y, zFly - 0.7 - d, kz, wh - 1.0 - d * 0.35, wf - 0.45 - d * 0.35, { r: 1.7, bow: 1.7, open: true });
  b.loft([co(yD, 0), co((z) => yD + lerp(2.5, 1.5, smooth(0.02 * L, -0.2 * L, z)), 1.05)], P.white, { open: true, both: true });
  b.loft([co((z) => yD + lerp(2.45, 1.45, smooth(0.02 * L, -0.2 * L, z)), 1.05), co((z) => yD + lerp(3.6, 1.7, smooth(0.0, -0.19 * L, z)), 1.95)], P.screen, { open: true, both: true });
  const fl = ring(b, yD + 0.02, zFly - 1.2, zAft + 0.5, wh - 1.3, wf - 0.6, { r: 1.5, rk: 0.8, bow: 1.4 }); b.lid(fl, P.teak);
  // Fly furniture
  b.box(-wh * 0.42, yD, zFly - 3.4, 2.6, 2.9, 1.5, P.white, { bevel: 0.2, top: 0.86 });
  if (hi) b.box(-wh * 0.42, yD + 2.7, zFly - 3.5, 2.2, 0.35, 1.1, P.dark, { bevel: 0.1, rx: 0.3 });
  wheelAt(b, P, -wh * 0.42, yD + 2.55, zFly - 4.3, 0.65, -0.5);
  chair(b, P, -wh * 0.42, yD, zFly - 6.0, 2.6);
  bench(b, P, wh * 0.52, yD, -0.12 * L, 2.0, 0.16 * L, 'left');
  if (hi) { bench(b, P, wh * 0.1, yD, -0.195 * L, wh * 0.7, 2.0, 'aft'); b.box(wh * 0.12, yD, -0.125 * L, 0.3, 1.8, 0.3, P.metal); b.box(wh * 0.12, yD + 1.8, -0.125 * L, 2.0, 0.12, 3.4, P.teak, { bevel: 0.05 }); }
  // Hardtop on a raked arch
  const yH = yD + 6.7, zH0 = zFly - 2.6, zH1 = -0.31 * L;
  b.slab((y, d) => ring(b, y, zH0 - d, zH1 + d, wh - 1.3 - d, wh - 0.75 - d, { r: 1.4, rk: 0.8, bow: 1.2 }), yH, 0.45, P.white, { crown: 0.2, under: P.pale });
  for (const s of [1, -1]) {
    const X = s * (wh - 0.75), T = -s * 0.26;
    b.prism([[-0.315 * L, yD - 0.1], [-0.225 * L, yD - 0.1], [-0.205 * L, yD + 1.6], [-0.22 * L, yH + 0.2], [-0.3 * L, yH + 0.25], [-0.27 * L, yD + 2.6]], X, X + T, P.white);
    b.wire([s * (wh - 1.45), yD + 1.9, zH0 - 1.0], [s * (wh - 1.6), yH + 0.05, zH0 - 1.9], 0.1, P.metal, { sides: hi ? 6 : 3 });
    // Posts under the overhang
    b.prism([[zAft + 0.9, ys(0.02) - 0.1], [zAft + 2.1, ys(0.02) - 0.1], [zAft + 2.9, y2 + 0.05], [zAft + 1.6, y2 + 0.05]], s * (wf - 0.15), s * (wf - 0.42), P.white);
  }
  radome(b, P, -1.3, yH + 1.05, -0.24 * L, 1.0);
  b.lathe(hi ? [[0.6, 0], [0.95, 0.25], [1.0, 0.7], [0.85, 1.25], [0.5, 1.6], [0, 1.75]] : [[0.8, 0], [0.95, 0.9], [0, 1.7]], 1.5, yH + 0.45, -0.255 * L, P.white);
  if (hi) b.box(-1.3, yH + 0.4, -0.24 * L, 0.6, 0.6, 0.8, P.white, { top: 0.8 });
  b.wire([wh - 1.4, yH + 0.3, -0.28 * L], [wh - 1.2, yH + 10, -0.28 * L - 3], 0.045, P.whip);
  b.wire([-wh + 1.4, yH + 0.3, -0.28 * L], [-wh + 1.2, yH + 8, -0.28 * L - 2.4], 0.045, P.whip);
  // Rails, cockpit seat, platform
  if (hi) {
    const e = ring(b, yD, zFly, zAft + 0.35, wh - 1.3, wf - 0.4, { r: 1.5, rk: 0.8 }).filter((q) => q[2] < -0.21 * L);
    // Corner points sit close together; split the long runs so posts stand about 3 ft apart.
    const run = [];
    e.forEach((q, i) => { if (i) { const o = e[i - 1], m = Math.ceil(Math.hypot(q[0] - o[0], q[2] - o[2]) / 3.4); for (let k = 1; k <= m; k++) run.push(o.map((v, c) => lerp(v, q[c], k / m))); } else run.push(q); });
    rail(b, P, run, 2.7, { mid: 2, every: 2.4 });
  } else rail(b, P, [[-wf + 0.4, yD, -0.2 * L], [-wf + 0.4, yD, zAft + 0.4], [wf - 0.4, yD, zAft + 0.4], [wf - 0.4, yD, -0.2 * L]], 2.7);
  bowRail(b, h, P, 0.36, 0.2, 1.9, { posts: 9, base: 0.1 });
  const zS = h.z(uA, ys(0)) + 1.2;
  bench(b, P, 0, sole, zS, B * 0.56, 2.0, 'aft');
  if (hi) {
    b.box(0, sole, zS + 2.6, 0.3, 1.9, 0.3, P.metal); b.box(0, sole + 1.9, zS + 2.6, 4.4, 0.13, 2.2, P.teak, { bevel: 0.05 });
    for (const x of [-1.6, 0, 1.6]) { b.box(x, sole + 1.3, zS + 4.4, 1.3, 0.2, 1.3, P.cushion); b.box(x, sole, zS + 4.4, 1.1, 1.3, 1.1, P.pipe, { top: 0.8 }); b.box(x, sole + 1.5, zS + 5.0, 1.3, 1.2, 0.18, P.cushion); }
  }
  const pl = (y, d) => ring(b, y, h.aft + 1.0, -L / 2 + d, B * 0.45 - d, B * 0.42 - d, { r: 0.1, rk: 1.2 });
  if (hi) { b.loft([pl(0.45, 0.6), pl(0.85, 0), pl(1.25, 0)], P.white); b.lid(pl(1.25, 0), P.white); b.lid(pl(0.45, 0.6), P.white, 0, true); } else b.loft([pl(0.7, 0), pl(1.28, 0)], P.white);
  b.lid(ring(b, 1.28, h.aft + 0.75, -L / 2 + (hi ? 0.3 : 0), B * 0.43, B * 0.395, { r: 0.1, rk: 1.0 }), P.teak);
  if (hi) {
    // Transom steps to the cockpit, both sides
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) b.box(s * B * 0.36, 1.25, h.aft - 0.2 - 0.75 * (2 - i), 2.0, 0.72 * (i + 1), 0.78, P.white, { bevel: 0.05 });
    anchor(b, P, h);
    for (const u of [0.05, 0.3, 0.55, 0.9]) for (const x of [1, -1]) { const q = h.deck(u, 0.22, 0.12); cleat(b, P, x * q[0], q[1], q[2]); }
    fenders(b, h, P, [0.1, 0.28, 0.46, 0.62]);
  }
  return finish(h, B, { height: yH + 2.2, cabin: [0, sole + 4.5, -0.03 * L], uBow: 0.9, uStern: 0.05, inset: 0.22 });
}

/** Long-range displacement cruiser: high bow, wheelhouse, boat deck, mast and boom. */
function trawler(b, P, L) {
  const hi = b.hi, B = clamp(L * 0.31 + 0.6, 11.4, 15.5), k = L / 42;
  const h = new Hull({ aft: -L / 2 + 1.9, bow: L / 2 - 0.25, beam: B, transom: 0.86, um: 0.45, full: 2.9, fbS: 4.0 * k ** 0.6, fbB: 7.9 * k ** 0.8, draft: 3.6, flare: 0.75, rake: L * 0.085, aftRake: 0.2, sheerPow: 2.1, chineBow: 0.3, chineIn: 0.93, dip: 0.2 });
  const ys = (u) => h.ys(u), sole = 2.0 * k ** 0.5;
  shell(b, h, P, { boot: 0.45, strake: P.wood });
  if (hi) band(b, h, 0, 0.93, [[0, -1.45], [-0.12, -1.4], [-0.12, -1.22], [0, -1.17]], P.wood, { face: [1, 0, 0] });
  // Teak cap over a solid bulwark
  band(b, h, 0, 1, hi ? [[-0.12, -0.06], [-0.14, 0.06], [0, 0.13], [0.36, 0.13], [0.44, 0.02]] : [[-0.06, -0.05], [0.42, 0.1]], P.wood, { soft: true });
  const zA = -0.245 * L, uC = h.uAt(zA), dk = -2.0;
  band(b, h, 0.02, uC, [[0.4, 0.04], [0.46, { y: sole }]], P.white, { face: [-1, 0, 0] });
  band(b, h, uC, 1, [[0.4, 0.04], [0.5, dk]], P.white, { face: [-1, 0, 0] });
  deck(b, h, 0.02, uC, 0.42, { y: sole }, P.teak);
  bulkhead(b, h, uC, 0.48, sole, dk, P.white, [0, 0, -1]);
  { const q = h.deck(0, 0.3, 0.05); b.box(0, sole, q[2] + 0.42, q[0] * 2, q[1] - sole + 0.02, 0.3, P.white); b.box(0, q[1] - 0.02, q[2] + 0.24, q[0] * 2 + 0.5, 0.13, 0.7, P.wood); }
  deck(b, h, uC, 1, 0.5, dk, P.teak, { crown: 0.18 });

  // Saloon with separate square windows
  const wh = B / 2 - 1.75, y0 = (z) => h.ys(clamp(h.uAt(z), uC, 1)) + dk - 0.12, yT = sole + 6.7, zP0 = 0.215 * L, zP1 = -0.015 * L;
  const st = seq(3, (t, i) => [t * 0.96 + 0.0, Math.min(1, t * 0.96 + 0.05)]).flat();
  const sal = (y, w, o = {}) => ring(b, y, zP1 + 1, zA, w, w, { r: 0.35, st, corner: 'p', ...o });
  const yw0 = ys(0.35) + 0.35, yw1 = yT - 0.75;
  b.loft([sal(y0, wh), sal(yw0, wh)], P.white); b.loft([sal(yw0, wh), sal(yw1, wh - 0.12)], P.glass, { pillar: P.white }); b.loft([sal(yw1, wh - 0.12), sal(yT, wh - 0.15)], P.white);
  b.poly([[-wh, sole - 0.05, zA + 0.02], [wh, sole - 0.05, zA + 0.02], [wh, yw1 + 0.1, zA - 0.02], [-wh, yw1 + 0.1, zA - 0.02]], P.white, [0, 0, -1]);
  // Varnished companion doors with glass uppers
  if (hi) for (const s of [1, -1]) { b.box(s * 1.32, sole, zA - 0.08, 2.5, 6.2, 0.14, P.wood, { bevel: 0.04 }); b.box(s * 1.32, sole + 2.6, zA - 0.13, 1.9, 3.2, 0.1, P.glass, { bevel: 0.02 }); }
  // Boat deck: covers the saloon, the side decks and the cockpit
  const wB = B / 2 - 0.55, zBd = -0.45 * L;
  b.slab((y, d) => ring(b, y, zP1 + 0.6 - d, zBd + d, wB - d, wB * 0.93 - d, { r: 0.3, rk: 0.9 }), yT - 0.02, 0.36, P.white, { crown: 0.1, under: P.pale });
  for (const s of [1, -1]) { b.prism([[zBd + 0.8, ys(0.02)], [zBd + 1.7, ys(0.02)], [zBd + 1.7, yT + 0.05], [zBd + 0.4, yT + 0.05]], s * (wB * 0.93 - 0.1), s * (wB * 0.93 - 0.35), P.white); }
  // Wheelhouse, a step higher, with the forward-leaning screen of a workboat
  const yP = yT + 2.3, wp = wh - 0.1, wq = Math.min(wp, h.breadth(zP0 - 0.4, h.ys(h.uAt(zP0)) + dk) - 0.7), stP = [0, 0.06, 0.46, 0.53, 0.93, 1], frP = [0.3, 0.36, 0.95, 1];
  const ph = (y, f, w, o = {}) => ring(b, y, zP0 + f, zP1 - 0.2, w - wp + wq, w, { r: 0.5, bow: 0.8, st: stP, fr: frP, corner: 'p', ...o });
  b.loft([ph(y0, 0, wp), ph(yT - 0.95, 0, wp - 0.03)], P.white); b.loft([ph(yT - 0.95, 0, wp - 0.03), ph(yP - 0.45, 0.5, wp - 0.08)], P.glass, { pillar: P.white }); b.loft([ph(yP - 0.45, 0.5, wp - 0.08), ph(yP, 0.5, wp - 0.08)], P.white);
  b.slab((y, d) => ring(b, y, zP0 + 1.5 - d, zP1 - 1.2 + d, wq + 0.35 - d, wp + 0.3 - d, { r: 0.7, bow: 0.9 }), yP - 0.02, 0.34, P.white, { crown: 0.22, under: P.pale });
  // Trunk cabin forward with portholes and a hatch
  const yF = (dy) => (z) => h.ys(clamp(h.uAt(z), 0, 0.97)) + dk + dy;
  const tk = (dy, f, w) => ring(b, yF(dy), f, zP0 - 0.6, w, Math.min(wh - 0.5, wq - 0.3), { r: 1.2, bow: 0.9 });
  b.loft([tk(-0.1, 0.32 * L, wh * 0.44), tk(1.55, 0.315 * L, wh * 0.42)], P.white); b.lid(tk(1.55, 0.315 * L, wh * 0.42), P.pale, 0.2);
  if (hi) { b.box(0, yF(1.62)(0.29 * L), 0.29 * L, 2.0, 0.22, 2.0, P.wood); b.box(0, yF(1.8)(0.29 * L), 0.29 * L, 1.6, 0.1, 1.6, P.glass); }
  // Stack, mast and boom, dinghy
  const zM = zP1 - 2.4, yB = yT + 0.36;
  const f = (y, d, kz) => ring(b, y, zM - 1.2 - kz, zM - 3.8 - kz + d, 1.0 - d * 0.3, 0.8 - d * 0.3, { r: 0.5 });
  b.loft([f(yB, 0, 0), f(yB + 2.6, 0.2, 0.5)], P.accentGel); b.loft([f(yB + 2.6, 0.2, 0.5), f(yB + 3.2, 0.3, 0.62)], P.dark); b.lid(f(yB + 3.2, 0.3, 0.62), P.dark);
  const yM = yB + 0.31 * L;
  b.tube([[0, yB, zM], [0, yM, zM - 1.0]], [0.24, 0.13], P.wood, { sides: hi ? 7 : 4 });
  b.tube([[0, yB + 3.4, zM - 0.2], [0, yB + 6.4, zBd + 2.2]], [0.13, 0.1], P.wood, { sides: hi ? 6 : 3 });
  b.wire([0, yM - 0.4, zM - 1], [0, yB + 6.4, zBd + 2.2], 0.03, P.wire);
  if (!b.lite) for (const s of [1, -1]) b.wire([0, yM - 1.2, zM - 0.9], [s * (wB - 0.4), yB, zM - 3], 0.03, P.wire);
  b.wire([0, yM - 0.6, zM - 0.9], [0, yP + 0.4, zP0 + 0.6], 0.03, P.wire);
  if (hi) { b.wire([-1.6, yM - 2.2, zM - 0.8], [1.6, yM - 2.2, zM - 0.8], 0.06, P.wood, { sides: 5 }); }
  radome(b, P, 0, yP + 0.75, zP0 - 1.4, 0.95);
  if (hi) b.box(0, yP + 0.4, zP0 - 1.4, 0.8, 0.35, 0.8, P.white);
  dinghy(b, P, 0, yB, zBd + 0.31 * L * 0.55 + 0.6, clamp(L * 0.21, 7.5, 10));
  // Rails round the boat deck and up the bow
  const e = wB - 0.25;
  rail(b, P, hi ? [[-e, yB, zP1 - 2], [-e, yB, zP1 - 6], [-e * 0.97, yB, (zP1 + zBd) / 2 - 3], [-e * 0.95, yB, zBd + 1.2], [-e * 0.8, yB, zBd + 0.4], [0, yB, zBd + 0.35], [e * 0.8, yB, zBd + 0.4], [e * 0.95, yB, zBd + 1.2], [e * 0.97, yB, (zP1 + zBd) / 2 - 3], [e, yB, zP1 - 6], [e, yB, zP1 - 2]] : [[-e, yB, zP1 - 2], [-e * 0.93, yB, zBd + 0.4], [e * 0.93, yB, zBd + 0.4], [e, yB, zP1 - 2]], 2.6);
  bowRail(b, h, P, 0.52, 0.12, 1.3, { posts: 6, mid: false, base: 0.12, lean: 0 });
  // Swim platform, lifebuoy, ground tackle
  b.box(0, 0.75, -L / 2 + 1.0, B * 0.7, 0.28, 2.0, P.teak, { bevel: 0.08 });
  if (hi) {
    for (const s of [1, -1]) b.at({ x: s * (wh + 0.14), y: yw0 + 1.3 - 1.7, z: zP1 - 1.0, ry: Math.PI / 2 }, () => b.tube(seq(13, (t) => [0.95 * Math.cos(t * 2 * Math.PI * (13 / 14)), 0.95 * Math.sin(t * 2 * Math.PI * (13 / 14)), 0]), 0.22, P.lifebuoy, { closed: true, sides: 6 }));
    anchor(b, P, h);
    b.lathe([[0.45, 0], [0.45, 0.5], [0.6, 0.6], [0.35, 1.1], [0, 1.2]], 0, h.ys(0.93) + dk, h.z(0.9, 5), P.galv, 10);
    for (const u of [0.06, 0.45, 0.88]) for (const x of [1, -1]) { const q = h.deck(u, 0.18, 0.13); cleat(b, P, x * q[0], q[1], q[2]); }
    fenders(b, h, P, [0.15, 0.4, 0.6]);
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) { const u = 0.77 + i * 0.045, q = h.side(u, 0.55, 0.03); b.at({ x: s * q[0], y: q[1], z: q[2], ry: s * (Math.PI / 2 - 0.3), rx: 0.25 }, () => { b.at({ rx: Math.PI / 2 }, () => { b.lathe([[0.44, -0.03], [0.44, 0.05], [0.33, 0.07]], 0, 0, 0, P.metal, 12); b.lathe([[0.33, 0.04], [0, 0.04]], 0, 0, 0, P.glass, 12); }); }); }
  }
  return finish(h, B, { height: yM, cabin: [0, sole + 4, -0.08 * L], mast: [0, yM + 0.2, zM - 1.0], uBow: 0.88, uStern: 0.06, inset: 0.18 });
}

/** Cruising yacht. `sailing` leaves off the boom and furled sails; see sailGeometry. */
function sloop(b, P, L, o) {
  const hi = b.hi, B = clamp(L * 0.3 + 0.9, 9.3, 15), k = L / 40;
  const h = new Hull({ kind: 'round', aft: -L / 2 + 0.3, bow: L / 2, beam: B, transom: 0.8, um: 0.4, full: 2.15, tip: 1.05, fbS: 3.35 * k ** 0.7, fbB: 4.75 * k ** 0.75, draft: 1.75 * k, rake: 0.05 * L, aftRake: -0.7, sheerPow: 1.6, dip: 0.12 });
  const ys = (u) => h.ys(u), sole = 1.25 * k ** 0.5 + 0.1;
  shell(b, h, P, { boot: 0.38, strake: null });
  if (hi) band(b, h, 0.03, 0.985, [[-0.02, -0.62], [-0.025, -0.42]], P.stripe, { face: [1, 0, 0] });
  hullWindow(b, h, P, 0.5, 0.66, 0.7, 0.8, { n: hi ? 6 : 1 });
  const zC1 = -0.05 * L, uC1 = h.uAt(zC1), uT = 0.035;
  // Toe rail and decks
  const Dk = L > 38 ? P.teak : P.pale;
  band(b, h, 0, 1, hi ? [[0, -0.02], [0, 0.14], [0.12, 0.14], [0.13, 0.0]] : [[0, -0.02], [0.05, 0.12]], hi ? P.wood : P.white, { face: [0.3, 1, 0] });
  deck(b, h, uC1, 1, 0.12, 0, Dk, { crown: 0.25 });
  // Side decks run aft outside the cockpit coaming
  const wc = B * 0.5 - B * 0.3;
  const zEnd = h.z(uT, ys(0));
  const cx = (z) => B * lerp(0.235, 0.3, smooth(-0.42 * L, zC1, z));
  const nC = hi ? 8 : b.lite ? 2 : 3, zs = seq(nC, (t) => lerp(zEnd, zC1, t));
  b.patch(zs.map((z, i) => { const u = h.uAt(z), q = h.deck(u, 0.12); return [[q[0], q[1], z], [cx(z) + 0.35, q[1] + (i ? 0.12 : 0), z]]; }), Dk, { face: [0, 1, 0], mirror: true });
  const coam = (dx, dy) => zs.map((z) => [cx(z) + dx, h.ys(h.uAt(z)) + dy, z]);
  const strip = (a, c, paint, face) => b.patch(a.map((q, i) => [q, c[i]]), paint, { face, mirror: true });
  strip(coam(0.36, -0.05), coam(0.22, 0.82), P.white, [1, 0, 0]); strip(coam(0.22, 0.82), coam(-0.1, 0.84), P.white, [0, 1, 0]);
  const ySeat = sole + 1.5;
  const fixed = (dx, y) => zs.map((z) => [cx(z) + dx, y, z]);
  strip(coam(-0.1, 0.84), fixed(-0.28, ySeat), P.white, [-1, 0, 0]);
  strip(fixed(-0.28, ySeat), fixed(-1.75, ySeat), hi || L > 34 ? P.teak : P.white, [0, 1, 0]);
  strip(fixed(-1.75, ySeat), fixed(-1.82, sole), P.white, [-1, 0, 0]);
  b.patch(zs.map((z) => [[-cx(z) + 1.82, sole, z], [cx(z) - 1.82, sole, z]]), P.teak, { face: [0, 1, 0] });
  for (const s of [1, -1]) { // close the after ends of coaming and lockers
    const q = coam(0, 0)[0], [x, y] = q;
    b.poly([[x + 0.35, y + 0.1], [x + 0.22, y + 0.82], [x - 0.1, y + 0.84], [x - 0.28, ySeat], [x - 0.28, ySeat - 0.6], [x + 0.35, ySeat - 0.6]].map(([a, h2]) => [s * a, h2, zEnd]), P.white, [0, 0, -1]);
  }
  // Aft end: low sugar scoop, helm seat
  b.poly([[-cx(zEnd) + 1.8, sole, zEnd], [cx(zEnd) - 1.8, sole, zEnd], [cx(zEnd) - 1.8, sole + 0.3, zEnd], [-cx(zEnd) + 1.8, sole + 0.3, zEnd]], P.white, [0, 0, 1]);
  deck(b, h, 0, uT, 0.1, 0, P.white, { n: 1 });
  bulkhead(b, h, uT, 0.4, sole, 0, P.white, [0, 0, 1]);
  b.box(0, ySeat - 0.02, zEnd + 0.75, cx(zEnd) * 2 - 0.4, 0.2, 1.4, P.teak, { bevel: 0.05 });

  // Coachroof with slim windows
  const zf = 0.255 * L, wr = B * 0.27, yCr = (dy) => (z) => h.ys(clamp(h.uAt(z), 0, 1)) + dy;
  const cr = (dy, d, w = 0) => ring(b, yCr(dy), zf - d * 2.2, zC1, wr * 0.62 - w, wr + 0.3 - w, { r: 1.2, rk: 0.3, bow: 1.5 });
  const top = 1.5 * k ** 0.4;
  b.loft([cr(0, 0), cr(top * 0.34, 0.25, 0.06)], P.white);
  b.loft([cr(top * 0.34, 0.25, 0.06), cr(top * 0.76, 0.75, 0.24)], P.glass, { pillar: P.white });
  b.loft([cr(top * 0.76, 0.75, 0.24), cr(top, 1.05, 0.44)], P.white); b.lid(cr(top, 1.05, 0.44), P.white, 0.28);
  const bh = yCr(top)(zC1);
  b.poly([[-0.95, sole, zC1 - 0.12], [0.95, sole, zC1 - 0.12], [0.8, bh - 0.05, zC1 - 0.12], [-0.8, bh - 0.05, zC1 - 0.12]], P.glass, [0, 0, -1]);
  b.poly([[-cx(zC1) + 0.3, sole, zC1 - 0.06], [cx(zC1) - 0.3, sole, zC1 - 0.06], [cx(zC1) - 0.1, bh - 0.12, zC1 - 0.06], [-cx(zC1) + 0.1, bh - 0.12, zC1 - 0.06]], P.white, [0, 0, -1]);
  if (hi) {
    for (const [z, w] of [[0.36, 1.7], [0.16, 1.5]]) b.box(0, (z > 0.3 ? h.ys(h.uAt(z * L)) + 0.22 : yCr(top + 0.22)(z * L)), z * L, w, 0.16, w, P.glass, { bevel: 0.05 });
    for (const s of [1, -1]) b.tube([[s * wr * 0.72, yCr(top + 0.12)(0), 0.15 * L], [s * wr * 0.75, yCr(top + 0.35)(0), 0.12 * L], [s * wr * 0.8, yCr(top + 0.35)(0), 0.0], [s * wr * 0.8, yCr(top + 0.12)(0), -0.03 * L]], 0.045, P.wood, { sides: 5 });
  }

  // Spray hood over the companionway
  const yh = yCr(top)(zC1), hw = wr + 0.05;
  const hood = (z, w, rise, n = hi ? 10 : 4) => seq(n, (t) => { const a = t * Math.PI; return [w * Math.cos(a) * (1 - 0.0 * Math.sin(a)), yh - 0.75 + (rise + 0.75) * Math.sin(a) ** 0.55, z]; });
  if (o.hood !== false) {
    const rows = [hood(zC1 + 3.1, hw * 0.9, 0.15), hood(zC1 + 1.6, hw * 0.98, 1.75), hood(zC1 + 0.2, hw, 2.15), hood(zC1 - 1.1, hw * 1.02, 2.05)];
    b.patch(rows, P.canvas, { face: [0, 1, 0], both: true, paintAt: (i, j) => (i === 0 && (hi ? j > 1 && j < 8 : j === 1 || j === 2) ? P.screen : P.canvas) });
  }
  // Mast, spreaders, standing rigging
  const zm = 0.075 * L, yFoot = yCr(top)(zm), yM = 1.32 * L + 3.2, rm = 0.0065 * L + 0.02;
  b.tube([[0, yFoot - 0.3, zm], [0, yM * 0.7, zm - 0.1], [0, yM, zm - 0.3]], [rm, rm, rm * 0.6], P.spar, { sides: hi ? 8 : 4 });
  const zCh = 0.035 * L, uCh = h.uAt(zCh), xCh = h.bd(uCh) - 0.35, yCh = ys(uCh);
  const spr = L > 36 ? [0.38, 0.68] : [0.52];
  const wide = [B * 0.21, B * 0.15];
  const at = (t) => [0, lerp(yFoot, yM, t), zm - 0.25 * t];
  for (const s of [1, -1]) {
    let from = [s * xCh, yCh, zCh];
    spr.forEach((t, i) => { const m = at(t), tip = [s * wide[i], m[1] + 0.35, m[2] - 0.9]; b.tube([m, tip], [0.13, 0.07], P.spar, { sides: 4 }); b.wire(from, tip, 0.032, P.wire); from = tip; });
    b.wire(from, at(0.965), 0.032, P.wire);
    if (!b.lite) b.wire([s * xCh, yCh, zCh - 0.3], at(spr[0] - 0.015), 0.03, P.wire);
    b.wire([s * B * 0.3, ys(0.02) + 0.1, -L / 2 + 0.9], [0, yM * 0.62, -0.32 * L], 0.03, P.wire);
  }
  b.wire([0, yM * 0.62, -0.32 * L], at(0.995), 0.03, P.wire);
  const stem = [0, ys(1) + 0.3, L / 2 - 0.55], head = at(0.955);
  if (hi) { b.wire([0, yM, zm - 0.3], [0, yM + 1.6, zm - 0.3], 0.02, P.wire); b.wire([-0.05, yM + 0.35, zm - 0.3], [-0.05, yM + 0.35, zm - 1.5], 0.025, P.wire); radome(b, P, 0, lerp(yFoot, yM, 0.3), zm + 1.0, 0.62); }
  const yBm = yFoot + 3.15, zBm = -0.3 * L;
  if (!o.sailing) {
    // Furled genoa round the forestay, with its coloured sun strip
    const q = (t) => [0, lerp(stem[1], head[1], t), lerp(stem[2], head[2], t)];
    if (b.lite) b.tube([q(0), q(0.12), q(1)], [0.05, 0.27, 0.05], P.furl, { sides: 3 });
    else b.tube([q(0), q(0.05), q(0.12), q(0.5), q(0.85), q(0.95), q(1)], [0.05, 0.12, 0.27, 0.23, 0.13, 0.07, 0.05], P.furl, { sides: hi ? 7 : 3 });
    // Boom and the sail stacked on it under a cover
    b.tube([[0, yBm, zm - 0.35], [0, yBm + 0.25, zBm]], [0.2, 0.17], P.spar, { sides: hi ? 6 : 3 });
    const sk = (t, w, up) => ({ z: lerp(zm - 0.4, zBm + 0.7, t), y: yBm + 0.25 * t + 0.2 + up / 2, w, h: up, k: 0.9 });
    b.pod(hi ? [sk(0, 0.3, 1.8), sk(0.03, 0.75, 2.3), sk(0.3, 0.85, 1.75), sk(0.6, 0.75, 1.25), sk(0.93, 0.55, 0.85), sk(1, 0.12, 0.5)] : [sk(0, 0.6, 2.2), sk(0.5, 0.8, 1.45), sk(1, 0.4, 0.7)], P.canvas, { seg: hi ? 10 : 5 });
    if (hi) for (const s of [1, -1]) for (const t of [0.35, 0.8]) b.wire([s * 0.3, yBm + 1.0, lerp(zm, zBm, t)], [0, lerp(yFoot, yM, 0.6), zm - 0.2], 0.018, P.wire); // lazy jacks
    b.wire([0, yBm + 0.1, zBm + 0.2], at(0.99), 0.02, P.wire);
  } else b.wire(stem, head, 0.035, P.wire);

  // Wheel, pedestal, winches
  const zW = lerp(zEnd, zC1, 0.32);
  if (L > 38 && hi) for (const s of [1, -1]) { b.box(s * 1.6, sole, zW, 0.5, 2.4, 0.5, P.white, { top: 0.8 }); wheelAt(b, P, s * 1.6, sole + 2.7, zW - 0.4, 1.35, -0.15, P.metal); } else { b.box(0, sole, zW, 0.55, 2.5, 0.6, P.white, { top: 0.8 }); wheelAt(b, P, 0, sole + 2.6, zW - 0.45, 1.55, -0.15, P.metal); }
  if (hi) {
    b.box(0, sole, lerp(zEnd, zC1, 0.62), 0.5, 1.9, 2.6, P.teak);
    for (const s of [1, -1]) for (const t of [0.25, 0.6]) { const q = coam(0.06, 0.84)[Math.round(t * nC)]; b.lathe([[0.24, 0], [0.17, 0.18], [0.2, 0.45], [0.26, 0.5], [0, 0.55]], s * q[0], q[1], q[2], P.metal, 9); }
  }
  if (o.crew) { crew(b, P, L > 38 ? 1.6 : 0, sole, zW - 1.75, P.shirtB, { reach: true, hat: P.furl }); crew(b, P, -cx(zW) + 0.85, ySeat, lerp(zEnd, zC1, 0.72), P.shirtA, { sit: true, yaw: 1.3 }); crew(b, P, -cx(zW) + 0.85, ySeat, lerp(zEnd, zC1, 0.5), P.shirtC, { sit: true, yaw: 1.75 }); }
  // Pulpit, pushpit, lifelines
  const yR = 2.05, uP = 0.86, pin = 0.2;
  const p = (u, dy) => h.deck(u, pin, dy);
  if (hi) {
    const e = h.end(pin) - 0.004, nose = seq(5, (t) => p(lerp(uP, e, t), yR)), loop = [p(uP, 0.1), ...nose, ...nose.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z]), p(uP, 0.1).map((v, i) => (i ? v : -v))];
    b.tube(loop, 0.045, P.metal);
    b.wire(p(0.94, 0), p(0.94, yR), 0.04, P.metal, { mirror: true, sides: 4 });
    for (const s of [1, -1]) { const m = (q) => [s * q[0], q[1], q[2]]; b.tube([m(p(0.14, 0)), m(p(0.13, yR)), m(p(0.012, yR)), [s * B * 0.22, ys(0) + yR, h.aft + 0.5], [s * B * 0.22, ys(0), h.aft + 0.5]], 0.045, P.metal); }
    const posts = [0.24, 0.36, 0.48, 0.6, 0.73];
    for (const u of posts) b.wire(p(u, 0.05), p(u, yR), 0.035, P.metal, { mirror: true, sides: 4 });
    for (const dy of [yR - 0.05, yR * 0.52]) b.tube([0.13, ...posts, uP].map((u) => p(u, dy)), 0.016, P.wire, { mirror: true, sides: 3 });
    for (const u of [0.05, 0.42, 0.9]) for (const x of [1, -1]) { const q = h.deck(u, 0.4, 0.05); cleat(b, P, x * q[0], q[1], q[2]); }
    fenders(b, h, P, [0.25, 0.45, 0.62]);
    b.at({ x: B * 0.3, y: ys(0) + 1.3, z: h.aft + 0.45, rx: 0.15 }, () => b.tube(seq(11, (t) => { const a = lerp(-2.4, 2.4, t); return [0.75 * Math.sin(a), 0.8 * Math.cos(a), 0]; }), 0.2, P.lifebuoy, { sides: 6, cap: true }));
  } else {
    b.tube([p(uP, yR), p(0.97, yR), p(0.97, yR).map((v, i) => (i ? v : -v)), p(uP, yR).map((v, i) => (i ? v : -v))], 0.045, P.metal);
    b.tube([p(0.02, yR), p(0.4, yR), p(uP, yR)], 0.018, P.wire, { mirror: true });
  }
  // Fin keel and rudder, for the yard and the lift
  const d = 0.135 * L + 0.6;
  if (!b.lite) b.prism([[0.09 * L, -h.draft * 0.8], [0.055 * L, -d], [-0.075 * L, -d], [-0.05 * L, -h.draft * 0.8]], -0.22, 0.22, P.antifoul);
  if (hi) { b.pod([{ z: 0.085 * L, y: -d, w: 0.1, h: 0.1 }, { z: 0.05 * L, y: -d, w: 1.0, h: 0.9 }, { z: -0.04 * L, y: -d, w: 0.9, h: 0.8 }, { z: -0.1 * L, y: -d, w: 0.1, h: 0.1 }], P.antifoul); b.prism([[-0.4 * L, -0.2], [-0.405 * L, -d * 0.82], [-0.44 * L, -d * 0.82], [-0.45 * L, -0.1]], -0.12, 0.12, P.antifoul); }
  return { ...finish(h, B, { height: yM, cabin: [0, 3.2, 0.05 * L], mast: [0, yM + 0.3, zm - 0.3], uBow: 0.9, uStern: 0.05, inset: 0.4 }), draft: d, rig: { zMast: zm - 0.3, yBoom: yBm, zBoom: zBm, yHead: lerp(yFoot, yM, 0.955), stem, head, beam: B } };
}

/** Cruising catamaran: two slim hulls, one wide deck, a net between the bows. */
function cat(b, P, L) {
  const hi = b.hi, B = L * 0.52, hb = 0.072 * L, cxh = B / 2 - hb;
  const fbS = 3.7 * (L / 38) ** 0.6, fbB = 5.0 * (L / 38) ** 0.6;
  const H = [1, -1].map((s) => new Hull({ cx: s * cxh, aft: -L / 2 + 0.2, bow: L / 2, beam: hb * 2, transom: 0.86, um: 0.45, full: 2.4, fbS, fbB, draft: 2.0, flare: 0.1, rake: -0.15, aftRake: 0.2, sheerPow: 1.2, chineBow: 0.2, chineIn: 0.74, scoop: { u: 0.15, y: 0.95 } }));
  const h = H[0], yD = fbS + 0.35, uS = 0.15, sole = 3.0, zA = -0.12 * L, zF = 0.13 * L;
  for (const q of H) {
    shell(b, q, P, { boot: 0.4, strake: null });
    band(b, q, 0, 1, hi ? [[0, -0.05], [0.12, 0.08], [0.3, 0.1]] : [[0, -0.05], [0.2, 0.1]], P.white, { soft: true });
    band(b, q, 0, uS + 0.01, [[0.29, 0.06], [0.33, { y: 0.8 }]], P.white, { face: [-1, 0, 0], n: hi ? 6 : 2 });
    deck(b, q, uS, 1, 0.28, 0.08, P.pale, { crown: 0.12, cols: 2 });
    // Steps down to the water on each stern
    const run = (q.z(uS, fbS) - q.aft) / 4, rise = (q.ys(uS) - 0.75) / 4;
    for (let i = 0; i < 4; i++) {
      const z = q.aft + run * (i + 0.5) + 0.06, y = 0.75 + rise * i, w = 2 * Math.min(q.breadth(z - run / 2, 0.9), q.breadth(z, y)) - 0.36;
      b.box(q.cx, 0.55, z, w, y - 0.55, run + (i < 3 ? 0.02 : 0.12), P.white, { bevel: 0.05 });
      if (hi || i === 0) b.box(q.cx, y - 0.01, z - 0.04, w - 0.35, 0.05, run - 0.25, P.teak, { bevel: 0.02 });
    }
    // Landing and last riser, closing the stairs against the side deck
    const [dx, dy, dz] = q.deck(uS, 0.28, 0.08), zs = q.aft + run * 4 - 0.1, top = 0.75 + rise * 3, k = dx - q.cx, crown = 0.12 * Math.min(1, k / (q.half * 0.6));
    if (dz > zs) b.box(q.cx, top - 0.5, (zs + dz) / 2 + 0.05, 2 * Math.min(k, q.breadth(dz, top - 0.5)) - 0.1, 0.5, dz - zs + 0.1, P.white);
    b.poly([[q.cx - k, top - 0.1, dz], [q.cx + k, top - 0.1, dz], [dx, dy, dz], [q.cx, dy + crown, dz], [q.cx - k, dy, dz]], P.white, [0, 0, -1]);
  }
  for (const s of [1, -1]) {
    const q = H[s > 0 ? 0 : 1], m = (u, v, d) => { const a = h.side(u, v, d); return [s * a[0], a[1], a[2]]; };
    b.patch(seq(hi ? 7 : 2, (t) => { const u = lerp(0.36, 0.72, t), tip = hi ? Math.min(1, t * 5 + 0.3, (1 - t) * 3 + 0.2) : 1; return [m(u, 0.68 - 0.1 * tip, 0.035), m(u, 0.68 + 0.1 * tip, 0.035)]; }), P.glass, { face: [s, 0, 0] });
    if (hi) band(b, q, 0.02, 0.98, [[-0.02, -0.75], [-0.025, -0.5]], P.stripe, { face: [1, 0, 0] });
  }
  // Bridge deck between the hulls
  const wi = cxh + 0.2;
  b.box(0, 2.35, (zF + 1.5 - 0.42 * L) / 2, wi * 2, 0.7, zF + 1.5 + 0.42 * L, P.white, { bevel: 0.2 });
  b.box(0, 2.8, (zF + 1.6 + zA) / 2, wi * 2, yD - 2.8, zF + 1.6 - zA, P.white, { bevel: 0.15 });
  b.poly([[-wi, sole + 0.07, zA], [wi, sole + 0.07, zA], [wi, sole + 0.07, -0.415 * L], [-wi, sole + 0.07, -0.415 * L]], P.teak, [0, 1, 0]);
  for (const s of [1, -1]) b.box(s * (cxh - hb + 0.55), sole, (zA - 0.41 * L) / 2, 1.7, yD - sole + 0.35, 0.41 * L + zA, P.white, { bevel: 0.15 });
  // Forward beam, spine and net
  const zX = 0.415 * L, yX = lerp(fbS, fbB, 0.85) - 0.55;
  b.tube([[-cxh, yX, zX], [cxh, yX, zX]], 0.24, P.spar, { sides: hi ? 8 : 4 });
  b.at({ x: 0, y: (yD - 0.62 + yX) / 2, z: (zF + 1 + zX) / 2, rx: -Math.atan2(yX - yD + 0.62, zX - zF - 1) }, () => b.box(0, -0.22, 0, 0.8, 0.4, zX - zF - 0.6, P.white, { bevel: 0.12 }));
  for (const s of [1, -1]) b.poly([[s * 0.45, yD - 0.42, zF + 1.5], [s * (cxh - hb * 0.72), yD - 0.42, zF + 1.5], [s * (cxh - hb * 0.45), yX + 0.05, zX], [s * 0.45, yX + 0.05, zX]], P.net, [0, 1, 0]), b.poly([[s * 0.45, yD - 0.45, zF + 1.5], [s * (cxh - hb * 0.72), yD - 0.45, zF + 1.5], [s * (cxh - hb * 0.45), yX + 0.02, zX], [s * 0.45, yX + 0.02, zX]], P.net, [0, -1, 0]);
  // Saloon: one ribbon of glass under a visor
  const ws = B * 0.355, yT = sole + 6.75;
  const st = [0.02, 0.07, 0.47, 0.52, 0.95, 1], fr = [0.42, 0.46];
  const c = (y, d, w, e = {}) => ring(b, y, zF - d, zA, w, ws, { r: 2.2, rk: 0.4, bow: 1.9, ...e });
  b.loft([c(yD - 0.2, 0, ws), c(yD + 0.8, 0.25, ws - 0.08)], P.white);
  b.loft([c(yD + 0.8, 0.3, ws - 0.12, { st, fr }), c(yT - 0.1, 1.9, ws - 0.65, { st, fr })], P.glass, { pillar: P.white });
  b.poly([[-ws + 0.9, sole, zA - 0.03], [ws - 0.9, sole, zA - 0.03], [ws - 0.9, yT, zA - 0.03], [-ws + 0.9, yT, zA - 0.03]], P.glass, [0, 0, -1]);
  // Roof runs aft over the cockpit
  const zR = -0.4 * L;
  b.slab((y, d) => ring(b, y, zF - 0.9 - d, zR + d, ws - 0.25 - d, ws + 0.1 - d, { r: 2.3, rk: 1.0, bow: 1.9 }), yT - 0.12, 0.5, P.white, { crown: 0.25, under: P.pale });
  for (const s of [1, -1]) b.prism([[zR + 0.7, yD - 0.3], [zR + 1.7, yD - 0.3], [zR + 2.6, yT], [zR + 1.2, yT]], s * (ws - 0.05), s * (ws - 0.32), P.white);
  for (const x of [-1, 1]) b.box(x * ws * 0.46, yT + 0.62, zR + 3.4, ws * 0.8, 0.07, 4.6, P.solar, { bevel: 0.02 });
  // Raised helm on the roof edge
  b.box(-ws * 0.62, yT + 0.3, zA + 1.3, 2.3, 1.7, 1.0, P.white, { bevel: 0.18, top: 0.86 });
  wheelAt(b, P, -ws * 0.62, yT + 1.7, zA + 0.55, 0.95, -0.2, P.metal);
  if (hi) chair(b, P, -ws * 0.62, yT + 0.25, zA - 1.2, 2.2, { h: 1.1 });
  // Rig
  const zm = 0.055 * L, yF = yT + 0.4, yM = 1.4 * L + 4, at = (t) => [0, lerp(yF, yM, t), zm - 0.3 * t];
  b.tube([at(0), at(0.7), at(1)], [0.3, 0.28, 0.18], P.spar, { sides: hi ? 8 : 4 });
  for (const s of [1, -1]) { const tip = [s * 2.6, lerp(yF, yM, 0.52), zm - 1.4]; b.tube([at(0.52), tip], [0.14, 0.08], P.spar, { sides: 4 }); b.wire([s * (B / 2 - 0.5), fbS + 0.2, -0.1 * L], at(0.9), 0.034, P.wire); b.wire(at(0.12), tip, 0.028, P.wire); b.wire(tip, at(0.9), 0.028, P.wire); }
  const stem = [0, yX + 0.4, zX], head = at(0.92), q = (t) => [0, lerp(stem[1], head[1], t), lerp(stem[2], head[2], t)];
  b.tube([q(0), q(0.05), q(0.12), q(0.5), q(0.85), q(1)], [0.05, 0.14, 0.28, 0.24, 0.13, 0.05], P.furl, { sides: hi ? 7 : 3 });
  const yB = yF + 3.3, zB = -0.36 * L, sk = (t, w, u) => ({ z: lerp(zm - 0.4, zB + 0.6, t), y: yB + 0.2 * t + 0.2 + u / 2, w, h: u, k: 0.9 });
  b.tube([[0, yB, zm - 0.3], [0, yB + 0.2, zB]], 0.24, P.spar, { sides: hi ? 6 : 3 });
  b.pod(hi ? [sk(0, 0.4, 2.0), sk(0.03, 0.95, 2.6), sk(0.4, 1.0, 1.9), sk(0.9, 0.7, 1.1), sk(1, 0.15, 0.6)] : [sk(0, 0.7, 2.4), sk(0.5, 0.9, 1.7), sk(1, 0.4, 0.8)], P.canvas, { seg: hi ? 10 : 5 });
  b.wire([0, yB + 0.1, zB + 0.2], at(0.99), 0.022, P.wire);
  // Cockpit, davits and dinghy, rails
  bench(b, P, 0, sole, -0.385 * L, wi * 1.5, 1.9, 'aft'); 
  if (hi) { bench(b, P, wi * 0.55, sole, -0.27 * L, 2.0, 0.15 * L, 'left'); b.box(wi * 0.1, sole, -0.27 * L, 0.3, 1.8, 0.3, P.metal); b.box(wi * 0.1, sole + 1.8, -0.27 * L, 2.6, 0.12, 4.0, P.teak, { bevel: 0.05 }); }
  for (const s of [1, -1]) b.tube([[s * 3.0, sole, -0.41 * L], [s * 3.0, yD + 2.3, -0.43 * L], [s * 3.0, yD + 2.5, -0.5 * L + 0.4]], 0.11, P.metal, { sides: hi ? 6 : 3 });
  dinghy(b, P, 0, yD - 0.2, -0.5 * L + 0.55, 8.5, { ry: Math.PI / 2, s: 0.86, motor: false });
  for (const s of [1, -1]) {
    const e = (u, dy) => { const a = h.deck(u, 0.22, dy); return [s * a[0], a[1], a[2]]; };
    if (hi) { const us = [0.16, 0.28, 0.4, 0.52, 0.64, 0.76, 0.86, 0.95]; for (const u of us) b.wire(e(u, 0.05), e(u, 2.1), 0.035, P.metal, { sides: 4 }); for (const dy of [2.05, 1.05]) b.tube(us.map((u) => e(u, dy)), 0.018, P.wire, { sides: 3 }); } else b.tube([e(0.16, 2.05), e(0.55, 2.05), e(0.95, 2.05)], 0.018, P.wire);
  }
  if (hi) { for (const u of [0.18, 0.5, 0.92]) for (const s of [1, -1]) { const a = h.deck(u, 0.35, 0.12); cleat(b, P, s * a[0], a[1], a[2]); } fenders(b, h, P, [0.3, 0.55]); }
  return finish(h, B, { height: yM, cabin: [0, sole + 4, 0], mast: [0, yM + 0.3, zm - 0.3], uBow: 0.92, uStern: 0.18, inset: 0.35 });
}

/** Facts the rest of the marina needs about a finished boat. */
function finish(h, beam, { height, cabin, mast = null, uBow, uStern, inset }) {
  const at = (u) => h.deck(u, inset, 0.18);
  return { beam, draft: h.draft, height, cabin, mast, cleats: { bow: at(uBow), mid: at(0.46), stern: at(uStern) } };
}

const TYPES = { centre, express, flybridge, trawler, sloop, cat };
export const BOAT_TYPES = Object.keys(TYPES);

/** Shortest and longest boat each type is drawn for, in feet. */
export const LENGTHS = { centre: [22, 30], express: [28, 40], flybridge: [42, 64], trawler: [34, 48], sloop: [28, 50], cat: [34, 42] };

let nextPaint = 1;
function paints(o) {
  const mk = (color, part = PART.gel) => ({ c: new THREE.Color(color), part, id: nextPaint++ });
  const hull = o.hull || COLOR.hull, accent = o.accent || COLOR.canvas;
  return {
    hull: mk(hull, PART.hull), accent: mk(accent, PART.accent), accentGel: mk(accent, PART.accent),
    white: mk('#f4f1e9'), pale: mk('#e4dfd2'), dark: mk('#2a3134'), glass: mk('#10191e', PART.glass), screen: mk('#10191e', PART.screen), // screens have open air behind them and never light up
   
    boot: mk(COLOR.boot, PART.matte), antifoul: mk(COLOR.antifoul, PART.matte),
    metal: mk('#c4cbce', PART.metal), galv: mk('#9aa3a6', PART.metal), pipe: mk('#d5dadb', PART.metal), spar: mk('#dcdfde', PART.metal),
    wire: mk('#8b9294', PART.wire), whip: { ...mk('#eceae2', PART.wire), thin: true }, stripe: mk(accent, PART.accent),
    teak: mk('#a67f58', PART.teak), wood: mk('#8e5a2f', PART.gel), cushion: mk('#e8dfcd', PART.fabric), trim: mk(accent, PART.accentFabric),
    canvas: mk(accent, PART.accentFabric), furl: mk('#e9e4d5', PART.fabric), top: mk(o.top || '#f4f1e9', o.top ? PART.gel : PART.hull), cowl: mk(o.cowl || '#2b3235'),
    fender: mk('#eceae3', PART.fabric), net: mk('#3a4447', PART.net), solar: mk('#16263a', PART.screen), dinghy: mk('#c9cbc6', PART.fabric), lifebuoy: mk('#e2512f', PART.fabric),
    skin: mk('#b98a6a', PART.fabric), hair: mk('#3b2a20', PART.fabric), trousers: mk('#3a4652', PART.fabric), shirtA: mk('#e9e3d3', PART.fabric), shirtB: mk('#c4513b', PART.fabric), shirtC: mk('#2f6f8a', PART.fabric),
  };
}

/**
 * @param {'centre'|'express'|'flybridge'|'trawler'|'sloop'|'cat'} type
 * @param {{length?: number, hull?: string, accent?: string, detail?: 'high'|'low'|'lite', sailing?: boolean, crew?: boolean}} o
 * @returns {{geometry: THREE.BufferGeometry, length: number, beam: number, draft: number, height: number, cabin: number[], mast: number[]|null, cleats: {bow: number[], mid: number[], stern: number[]}}}
 * Origin: centre of the boat at the water line. Bow points to +z. y up. Feet.
 * Geometry carries vertex colours; draw it with ctx.mats.gloss.
 * detail: 'high' for standing beside it (7–9k triangles), 'low' for a crowd (700–1100),
 * 'lite' for a crowd on a phone (500–900).
 * cleats are on the +x side; mirror x for the other.
 */
export function boatGeometry(type, o = {}) {
  const length = o.length || 28;
  const b = new Builder(o.detail || 'high');
  b.underWay = !!(o.crew || o.sailing); // fenders come in when she leaves
  const info = (TYPES[type] || centre)(b, paints(o), length, o);
  return { geometry: b.geometry(), length, ...info };
}

/**
 * Mainsail with its boom, and genoa, set for a beam reach, for a sloop built
 * with { sailing: true }. Set to the +x side; scale x by -1 for the other tack.
 */
export function sailGeometry(rig, { detail = 'high', color = COLOR.sail, accent = COLOR.canvas } = {}) {
  const hi = detail === 'high', b = new Builder(detail), P = paints({ accent });
  const cloth = { ...P.furl, c: new THREE.Color(color) };
  const { zMast, yBoom, zBoom, yHead, stem, head } = rig, foot = zMast - zBoom;
  const n = hi ? 16 : 7, m = hi ? 12 : 5;
  // One sail as rows from foot to head. leech(t): width aft at height t. off: angle from the centreline.
  const sail = (luff, width, off, twist, camber) => seq(n, (t) => {
    const [x, y, z] = luff(t), w = width(t), a = off + twist * t;
    return seq(m, (s) => { const c = w * s, d = w * camber * 4 * s * (1 - s) * (1.25 - 0.5 * s) * smooth(-0.05, 0.12, t); return [x + c * Math.sin(a) + d * Math.cos(a), y + (t < 0.02 ? 0.02 * w * s : 0), z - c * Math.cos(a) + d * Math.sin(a)]; });
  });
  const offM = 0.42, offG = 0.3;
  const main = sail((t) => [0, lerp(yBoom + 0.3, yHead, t), zMast - 0.1], (t) => foot * (1 - t) ** 0.86 * (1 + 0.16 * Math.sin(Math.PI * t)) + 0.55 * (1 - 0.2 * t), offM, 0.16, 0.085);
  const fz = stem[2] - zMast;
  const jib = sail((t) => [lerp(stem[0], head[0], t * 0.97), lerp(stem[1] + 1.2, head[1], t * 0.97), lerp(stem[2] - 0.25, head[2] + 0.2, t * 0.97)], (t) => fz * 1.18 * (1 - t) ** 1.04 + 0.12, offG, 0.2, 0.12);
  for (const rows of [main, jib]) b.patch(rows, cloth, { face: [1, 0, 0] });
  if (hi) for (const t of [3, 6, 9, 12]) b.tube(main[t].map((q) => [q[0], q[1], q[2]]), 0.035, P.stripe, { sides: 3 });
  const s = Math.sin(offM), c = Math.cos(offM);
  b.tube([[0, yBoom, zMast - 0.2], [s * foot, yBoom + 0.25, zMast - 0.2 - c * foot]], 0.18, P.spar, { sides: 6, cap: true });
  return b.geometry();
}
