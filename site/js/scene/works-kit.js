// Shared tools for the working parts of the marina (works-*.js).
//
// The idea: everything built from steel, concrete, timber and paint goes into
// one mesh per parent group. Each vertex carries its colour and a small
// "surface" value (how rough, how metallic, how much it glows, how grainy), so
// a galvanised beam, a painted hull stand and a lit lamp strip can share one
// draw call and still look like different things.

import * as THREE from '../../vendor/three.bundle.min.js';

/**
 * Surface presets: [roughness, metalness, glow, grain].
 * glow > 0 lights up with the night. glow < 0 is an interior that is always lit
 * a little and gets brighter at night. grain is the strength of the soft
 * blotches that stop large plain faces looking like plastic.
 */
export const SURF = {
  paint: [0.5, 0.0, 0, 0.1],
  gloss: [0.3, 0.05, 0, 0.05],
  matt: [0.85, 0.0, 0, 0.16],
  galv: [0.46, 0.45, 0, 0.22],
  steel: [0.4, 0.55, 0, 0.1],
  concrete: [0.92, 0.0, 0, 0.34],
  timber: [0.82, 0.0, 0, 0.3],
  rubber: [0.9, 0.0, 0, 0.12],
  glass: [0.07, 0.25, 0, 0],
  window: [0.06, 0.62, 0.62, 0], // reflective by day, a lit room behind it at night
  lamp: [0.4, 0.0, 3.2, 0],
  strip: [0.4, 0.0, 1.7, 0],
  interior: [0.95, 0.0, -0.85, 0.1],
};

const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();
const Y = new THREE.Vector3(0, 1, 0);

/** Matrix from a position, a turn about y (or full Euler) and a scale. */
export function place(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) {
  const e = new THREE.Euler(rx, ry, rz, 'YXZ');
  const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(e), sc);
}

/**
 * The convex solid left when a set of half-spaces is cut away.
 * planes: [[nx, ny, nz, d], ...] keeps the points where n·p <= d.
 * Used for chamfered blocks and for quarried stone, which really does break
 * into a few flat faces. Returns flat-shaded, non-indexed geometry.
 */
export function convex(planes) {
  const P = planes.map(([x, y, z, d]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, d / l]; });
  const faces = P.map(() => []);
  const eps = 1e-5;
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) for (let k = j + 1; k < P.length; k++) {
    const a = P[i], b = P[j], c = P[k];
    const bc = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]];
    const det = a[0] * bc[0] + a[1] * bc[1] + a[2] * bc[2];
    if (Math.abs(det) < 1e-6) continue;
    const ca = [c[1] * a[2] - c[2] * a[1], c[2] * a[0] - c[0] * a[2], c[0] * a[1] - c[1] * a[0]];
    const ab = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const p = [0, 1, 2].map((q) => (a[3] * bc[q] + b[3] * ca[q] + c[3] * ab[q]) / det);
    if (P.some((h) => h[0] * p[0] + h[1] * p[1] + h[2] * p[2] > h[3] + eps)) continue;
    for (const f of [i, j, k]) if (!faces[f].some((o) => Math.hypot(o[0] - p[0], o[1] - p[1], o[2] - p[2]) < 1e-4)) faces[f].push(p);
  }
  const pos = [], nor = [];
  faces.forEach((pts, f) => {
    if (pts.length < 3) return;
    const n = P[f];
    const c = [0, 1, 2].map((q) => pts.reduce((t, p) => t + p[q], 0) / pts.length);
    const u = [pts[0][0] - c[0], pts[0][1] - c[1], pts[0][2] - c[2]];
    const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const ang = (p) => { const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; return Math.atan2(d[0] * w[0] + d[1] * w[1] + d[2] * w[2], d[0] * u[0] + d[1] * u[1] + d[2] * u[2]); };
    pts.sort((p, q) => ang(p) - ang(q));
    for (let i = 1; i + 1 < pts.length; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) { pos.push(...p); nor.push(n[0], n[1], n[2]); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Box with bevelled edges, centred on the origin. `c` is the bevel in feet. */
export function chamferBox(w, h, d, c = 0.1) {
  const s = [w / 2, h / 2, d / 2];
  const planes = [];
  for (let a = 0; a < 3; a++) for (const e of [-1, 1]) { const n = [0, 0, 0, s[a]]; n[a] = e; planes.push(n); }
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) for (const e of [-1, 1]) for (const f of [-1, 1]) {
    const n = [0, 0, 0, s[a] + s[b] - c]; n[a] = e; n[b] = f; planes.push(n);
  }
  return convex(planes);
}

/** Extrude a flat outline [[x, y], ...] (counter-clockwise) along z, with both ends capped. */
export function prism(outline, depth) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** Collects parts, then bakes them into one mesh. */
export class Parts {
  /** On phones small bevels and I-sections are drawn as plain bars, and thin rounds get fewer sides. works.js sets this. */
  static simple = false;

  constructor() { this.pos = []; this.nor = []; this.col = []; this.srf = []; this.idx = []; }

  /** Add any geometry. `m` is an optional matrix, `surf` one of SURF. */
  add(geo, color, surf = SURF.paint, m = null) {
    const p = geo.attributes.position, n = geo.attributes.normal;
    const base = this.pos.length / 3;
    const vc = color === 'vertex' ? geo.attributes.color : null; // keep the geometry's own colours
    const list = vc ? null : _c.set(color);
    const flip = m && m.determinant() < 0;
    if (m) _nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i); _n.fromBufferAttribute(n, i);
      if (m) { _v.applyMatrix4(m); _n.applyMatrix3(_nm).normalize(); }
      this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z);
      if (vc) this.col.push(vc.getX(i), vc.getY(i), vc.getZ(i)); else this.col.push(list.r, list.g, list.b);
      this.srf.push(surf[0], surf[1], surf[2], surf[3]);
    }
    const ix = geo.index, count = ix ? ix.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const a = ix ? ix.getX(i) : i, b = ix ? ix.getX(i + 1) : i + 1, c = ix ? ix.getX(i + 2) : i + 2;
      if (flip) this.idx.push(base + a, base + c, base + b); else this.idx.push(base + a, base + b, base + c);
    }
    return this;
  }

  /** Box by size and centre. Pass `c` for bevelled edges. */
  box(w, h, d, x, y, z, color, surf, { ry = 0, rx = 0, rz = 0, c = 0 } = {}) {
    return this.add(c && !(Parts.simple && c < 0.35) ? chamferBox(w, h, d, c) : new THREE.BoxGeometry(w, h, d), color, surf, place(x, y, z, ry, 1, rx, rz));
  }

  /** Upright cylinder or cone whose base sits at y. */
  cyl(r0, r1, h, x, y, z, color, surf, seg = 12, open = false) {
    if (Parts.simple) { const r = Math.max(r0, r1); seg = Math.min(seg, r < 0.45 ? 7 : r < 1.2 ? 11 : 16); }
    return this.add(new THREE.CylinderGeometry(r1, r0, h, seg, 1, open), color, surf, place(x, y + h / 2, z));
  }

  /** Square or rectangular bar from a to b. */
  bar(a, b, w, h, color, surf) {
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = _v.length();
    if (L < 1e-4) return this;
    const dir = _v.clone().divideScalar(L);
    // keep the bar's top face up: build a frame from the direction and world up
    const side = Math.abs(dir.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(Y, dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, side);
    _m.makeBasis(side, up, dir).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(new THREE.BoxGeometry(w, h, L), color, surf, _m);
  }

  /** Round rod from a to b. */
  rod(a, b, r, color, surf, seg = 6) {
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = _v.length();
    if (L < 1e-4) return this;
    if (Parts.simple && r < 0.15) seg = Math.min(seg, 4);
    _q.setFromUnitVectors(Y, _v.divideScalar(L));
    _m.compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), _q, new THREE.Vector3(1, 1, 1));
    return this.add(new THREE.CylinderGeometry(r, r, L, seg, 1, true), color, surf, _m);
  }

  /** Flat four-sided face, corners counter-clockwise seen from the front. */
  quad(a, b, c, d, color, surf = SURF.concrete) {
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    _n.set(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]).normalize();
    _c.set(color);
    const k = this.pos.length / 3;
    for (const p of [a, b, c, d]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(_n.x, _n.y, _n.z); this.col.push(_c.r, _c.g, _c.b); this.srf.push(surf[0], surf[1], surf[2], surf[3]); }
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    return this;
  }

  /**
   * A flat wall split into a grid so its corners can be darker than its middle.
   * shade(u, v) returns a brightness; u runs a→b, v runs a→d.
   */
  wall(a, b, c, d, color, surf, nu, nv, shade) {
    const at = (u, v) => [0, 1, 2].map((k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v);
    const base = new THREE.Color(color), from = this.pos.length / 3;
    const e1 = [0, 1, 2].map((k) => b[k] - a[k]), e2 = [0, 1, 2].map((k) => d[k] - a[k]);
    _n.set(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]).normalize();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const k = shade(i / nu, j / nv);
      this.pos.push(...at(i / nu, j / nv)); this.nor.push(_n.x, _n.y, _n.z); this.col.push(base.r * k, base.g * k, base.b * k); this.srf.push(...surf);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = from + j * (nu + 1) + i; this.idx.push(q, q + 1, q + nu + 2, q, q + nu + 2, q + nu + 1); }
    return this;
  }

  /** Smooth hose or bent rail through a list of points. */
  hose(points, r, color, surf, seg = 24, sides = 6) {
    if (Parts.simple) { seg = Math.ceil(seg / 2); sides = 4; }
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(curve, seg, r, sides, false), color, surf);
  }

  /** Steel I-section from a to b, standing `d` deep and `w` wide. Upright members turn their web along `web`. */
  ibeam(a, b, w, d, color, surf, web = [0, 0, 1]) {
    const t = Math.min(w, d) * 0.12, h = d / 2, k = w / 2;
    const o = [[-k, -h], [k, -h], [k, -h + t], [t / 2, -h + t], [t / 2, h - t], [k, h - t], [k, h], [-k, h], [-k, h - t], [-t / 2, h - t], [-t / 2, -h + t], [-k, -h + t]];
    _v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = _v.length();
    const dir = _v.clone().divideScalar(L);
    const upHint = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(...web) : Y.clone();
    const side = new THREE.Vector3().crossVectors(upHint, dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, side);
    const m = new THREE.Matrix4().makeBasis(side, up, dir).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(Parts.simple ? new THREE.BoxGeometry(w, d, L) : prism(o, L), color, surf, m);
  }

  /** Copy in everything from another Parts, moved by a matrix. */
  merge(other, m) {
    const g = other.geometry();
    const base = this.pos.length / 3;
    if (m) g.applyMatrix4(m);
    const push = (arr, a) => { for (let i = 0; i < a.length; i++) arr.push(a[i]); };
    push(this.pos, g.attributes.position.array); push(this.nor, g.attributes.normal.array); push(this.col, g.attributes.color.array); push(this.srf, g.attributes.aSurf.array);
    for (const i of other.idx) this.idx.push(base + i);
    return this;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.srf, 4));
    g.setIndex(this.idx);
    return g;
  }

  mesh(material, { cast = true, receive = true, name = '' } = {}) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = cast; m.receiveShadow = receive; m.name = name;
    return m;
  }

  get triangles() { return this.idx.length / 3; }
}

const NOISE = /* glsl */ `
float wkHash(vec3 p){ p=fract(p*.3183099+vec3(.1,.17,.13)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float wkNoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(mix(mix(wkHash(i),wkHash(i+vec3(1,0,0)),f.x),mix(wkHash(i+vec3(0,1,0)),wkHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(wkHash(i+vec3(0,0,1)),wkHash(i+vec3(1,0,1)),f.x),mix(wkHash(i+vec3(0,1,1)),wkHash(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/**
 * The one material behind every Parts mesh.
 * `joints` (feet) scores a square grid into upward faces, for poured slabs.
 */
export function worksMaterial(ctx, { joints = 0, ...o } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, metalness: 1, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = ctx.lamps.uniforms.uNight; // shared with the lamps, so everything lights together
    s.uniforms.uGrit = { value: ctx.mats.tex.concrete };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSurf; varying vec4 vSurf; varying vec3 vWk; varying vec3 vWkN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf=aSurf; vWk=position; vWkN=normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vSurf; varying vec3 vWk; varying vec3 vWkN; uniform float uNight; uniform sampler2D uGrit;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wkA=abs(vWkN); vec2 wkUv=wkA.y>.6?vWk.xz:(wkA.x>.6?vWk.zy:vWk.xy);
        float wkT=texture2D(uGrit,wkUv*.17).g+texture2D(uGrit,wkUv.yx*.043+.37).g-1.72; // fine speckle, near zero on average
        float wkG=wkNoise(vWk*vec3(.33,.21,.33))*.45+wkNoise(vWk*vec3(.07,.05,.07))*.3+.2+wkT*2.2;
        diffuseColor.rgb*=1.+(wkG-.55)*1.5*vSurf.w;
        ${joints ? `if(vWkN.y>.9){ vec2 q=vWk.xz/${joints.toFixed(2)}; vec2 e=abs(fract(q-.5)-.5)*${joints.toFixed(2)}; vec2 w=fwidth(vWk.xz); float ln=max(1.-smoothstep(.05,.05+w.x*1.4,e.x),1.-smoothstep(.05,.05+w.y*1.4,e.y)); ln*=min(1.,.22/max(w.x,w.y)+.12); diffuseColor.rgb*=1.-.42*ln*step(.3,vSurf.w); vec2 id=floor(q+vec2(.0)); diffuseColor.rgb*=.965+.07*wkHash(vec3(id,3.)); }` : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vSurf.x+(wkG-.5)*.25*vSurf.w,.04,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.y;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // reflective and glowing means a window: the light behind it is warm whatever the tint of the glass
        vec3 wkL=vSurf.y>.6&&vSurf.z>0.?vec3(1.,.66,.33):vColor.rgb;
        totalEmissiveRadiance+=wkL*(vSurf.z>0.?vSurf.z*uNight:-vSurf.z*(.16+.84*uNight));`);
  };
  m.customProgramCacheKey = () => `works-${joints}-${ctx.high}`;
  return m;
}

export const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
/** Ease in and out with a steady middle, for vehicles: `a` is the share spent speeding up. */
export const glide = (t, a = 0.25) => {
  t = Math.max(0, Math.min(1, t));
  const v = 1 / (1 - a);
  if (t < a) return (v * t * t) / (2 * a);
  if (t > 1 - a) return 1 - (v * (1 - t) * (1 - t)) / (2 * a);
  return v * (t - a / 2);
};
export const lerp = (a, b, t) => a + (b - a) * t;
export const span = (a, b, t) => Math.max(0, Math.min(1, (t - a) / (b - a)));
