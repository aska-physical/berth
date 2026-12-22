// The shore's drawing board. Every static part of the land side is drawn into a
// handful of buckets, one per material and phase, and each bucket becomes one
// mesh. So a chair, a cope stone and a roof strake cost triangles but no draw
// calls of their own.
//
// The kit also bakes evening light. Each lamp we place is remembered, and when
// the buckets are closed every vertex works out how much lamp light reaches it
// (attribute `glow`). The materials add that light as night falls, so a table
// under a festoon or a rib over a pendant is lit without any real light source.

import * as THREE from '../../vendor/three.bundle.min.js';
import { rng } from './materials.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export { V, rng };

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Shades of the shore that COLOR does not have. All sit between its timber, paving and roof. */
export const SHADE = {
  cope: '#dcd6c6', coping: '#cfc8b6', sett: '#a99a7f', settDark: '#8f8169', gravel: '#c6b897', kerb: '#c4beb0',
  strake: '#a4917a', strakePale: '#b9a68c', strakeDark: '#87745c', soffit: '#c49d6c', glulam: '#cfa974', slat: '#b7976f', slatDark: '#8a6a48',
  metal: '#33393a', metalPale: '#a9afae', plaster: '#ece5d6', floor: '#b88f61', bar: '#5a3a24', linen: '#efe7d3',
  cream: '#efe4c9', coral: '#d9785c', sea: '#3d8293', dune: '#a59d68', meadow: '#8a9253', mown: '#7c9150', pineBark: '#7a553c', bark: '#6f6254',
  buff: '#f7e3a0', magenta: '#ff4fa0', cyan: '#46b7d3', evGreen: '#3f9a63', accessBlue: '#2f6fa8',
};

export function createKit(ctx) {
  const buckets = new Map();
  const defs = new Map();
  const lights = [];
  const stack = [new THREE.Matrix4()];
  const nstack = [new THREE.Matrix3()];
  let plain = true; // true while no transform is set, the common case
  const uniforms = { uNight: { value: 0 }, uInside: { value: 0.4 }, uTime: { value: 0 }, uWarm: { value: new THREE.Color('#ffc283') } };
  const colorCache = new Map();
  const col = (c) => {
    if (c.isColor) return c;
    if (!colorCache.has(c)) colorCache.set(c, new THREE.Color(c));
    return colorCache.get(c);
  };

  function bucket(phase, key) {
    const id = `${phase}|${key}`;
    let b = buckets.get(id);
    if (!b) { b = { phase, key, def: defs.get(key), pos: [], nor: [], uv: [], col: [], idx: [], n: 0 }; if (!b.def) throw new Error(`shore: no material called ${key}`); buckets.set(id, b); }
    return b;
  }

  const v = new THREE.Vector3(), nn = new THREE.Vector3();
  function vert(b, x, y, z, nx, ny, nz, u, w, c) {
    if (kit.solid) u = w = 0.055; // one clean spot of the texture: a plain painted part
    if (!plain) {
      v.set(x, y, z).applyMatrix4(stack[stack.length - 1]);
      nn.set(nx, ny, nz).applyMatrix3(nstack[nstack.length - 1]).normalize();
      b.pos.push(v.x, v.y, v.z); b.nor.push(nn.x, nn.y, nn.z);
    } else { b.pos.push(x, y, z); b.nor.push(nx, ny, nz); }
    b.uv.push(u, w); b.col.push(c.r, c.g, c.b);
    return b.n++;
  }

  const kit = {
    ctx, uniforms, lights,
    solid: false, // set while drawing plain parts into a textured bucket

    /** Name a material. `uv` is how many feet one texture tile covers. */
    define(key, material, { uv = 8, cast = true, receive = true, glow = 'night', order = 0 } = {}) {
      if (glow) kit.glowing(material, glow === 'inside' ? uniforms.uInside : uniforms.uNight);
      defs.set(key, { material, uv, cast, receive, glow, order });
      return material;
    },

    /** Teach a material to add baked lamp light. `extra` lets a caller patch the shader further. */
    glowing(material, level, extra) {
      const tag = level === uniforms.uInside ? 'in' : 'out';
      material.onBeforeCompile = (s) => {
        s.uniforms.uGlowLevel = level; s.uniforms.uWarm = uniforms.uWarm;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow; uniform float uGlowLevel; uniform vec3 uWarm;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWarm * (vGlow * uGlowLevel);');
        extra?.(s);
      };
      material.customProgramCacheKey = () => `shore-${tag}-${extra ? extra.name : ''}`;
      return material;
    },

    /** Draw inside a moved, turned or scaled frame. */
    place(x, y, z, ry, fn, scale = 1) {
      const m = new THREE.Matrix4().makeRotationY(ry);
      if (scale !== 1) m.scale(typeof scale === 'number' ? V(scale, scale, scale) : scale);
      m.setPosition(x, y, z).premultiply(stack[stack.length - 1]);
      stack.push(m); nstack.push(new THREE.Matrix3().getNormalMatrix(m));
      const was = plain; plain = false;
      fn();
      stack.pop(); nstack.pop(); plain = was;
    },
    /** Where a point in the current frame lands in the world. */
    toWorld: (x, y, z) => V(x, y, z).applyMatrix4(stack[stack.length - 1]),

    /** An upright box between two corners. `skip` lists faces to leave out: any of 't','b','n','s','e','w'. */
    block(p, key, x0, y0, z0, x1, y1, z1, color, skip = '') {
      const b = bucket(p, key), c = col(color), s = b.def.uv;
      const face = (a, d, e, f, nx, ny, nz) => {
        const w = (q) => (ny ? [q[0] / s, q[2] / s] : nx ? [q[2] / s, q[1] / s] : [q[0] / s, q[1] / s]);
        const i = b.n;
        for (const q of [a, d, e, f]) { const [u, t] = w(q); vert(b, q[0], q[1], q[2], nx, ny, nz, u, t, c); }
        b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      };
      if (!skip.includes('s')) face([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1);
      if (!skip.includes('n')) face([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1);
      if (!skip.includes('e')) face([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0);
      if (!skip.includes('w')) face([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0);
      if (!skip.includes('t')) face([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0);
      if (!skip.includes('b')) face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0);
    },

    /** A flat piece of ground, facing up. */
    tile(p, key, x0, z0, x1, z1, y, color) {
      if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
      const b = bucket(p, key), c = col(color), s = b.def.uv, i = b.n;
      for (const [x, z] of [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]) vert(b, x, y, z, 0, 1, 0, x / s, z / s, c);
      b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    },

    /** One flat four-sided face, corners counter-clockwise seen from the front. Repeat a corner for a triangle. */
    quad(p, key, a, d, e, f, color, uvs) {
      const b = bucket(p, key), c = col(color), s = b.def.uv, i = b.n;
      const n = V(d[0] - a[0], d[1] - a[1], d[2] - a[2]).cross(V(f[0] - a[0], f[1] - a[1], f[2] - a[2]));
      if (n.lengthSq() < 1e-9) n.set(e[0] - d[0], e[1] - d[1], e[2] - d[2]).cross(V(f[0] - d[0], f[1] - d[1], f[2] - d[2]));
      n.normalize();
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      const map = (q) => (ay >= ax && ay >= az ? [q[0] / s, q[2] / s] : ax >= az ? [q[2] / s, q[1] / s] : [q[0] / s, q[1] / s]);
      [a, d, e, f].forEach((q, k) => { const [u, t] = uvs ? uvs[k] : map(q); vert(b, q[0], q[1], q[2], n.x, n.y, n.z, u, t, c); });
      if (d !== e) b.idx.push(i, i + 1, i + 2);
      if (e !== f) b.idx.push(i, i + 2, i + 3);
    },

    /** A straight round or square bar between two points. */
    bar(p, key, a, d, r, color, sides = 5, r1 = r) {
      const b = bucket(p, key), c = col(color);
      const A = V(...a), D = V(...d), ax = D.clone().sub(A), len = ax.length();
      ax.normalize();
      const e1 = (Math.abs(ax.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).cross(ax).normalize(), e2 = ax.clone().cross(e1);
      const flat = sides <= 4, i0 = b.n;
      for (let i = 0; i < sides; i++) {
        const t0 = ((i + (flat ? 0.5 : 0)) / sides) * Math.PI * 2, t1 = ((i + (flat ? 1.5 : 1)) / sides) * Math.PI * 2, tm = (t0 + t1) / 2;
        const o = (t) => e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t));
        const [o0, o1, om] = [o(t0), o(t1), o(tm)];
        const [n0, n1] = flat ? [om, om] : [o0, o1];
        const i1 = b.n;
        for (const [q, off, rr, n, u, w] of [[A, o0, r, n0, 0, 0], [A, o1, r, n1, 1, 0], [D, o1, r1, n1, 1, len / 4], [D, o0, r1, n0, 0, len / 4]]) vert(b, q.x + off.x * rr, q.y + off.y * rr, q.z + off.z * rr, n.x, n.y, n.z, u * 0.1, w, c);
        b.idx.push(i1, i1 + 1, i1 + 2, i1, i1 + 2, i1 + 3);
      }
      // end caps as small fans
      for (const [q, rr, s] of [[A, r, -1], [D, r1, 1]]) {
        if (rr < 0.03) continue;
        const i1 = b.n;
        for (let i = 0; i < sides; i++) { const t = ((i + (flat ? 0.5 : 0)) / sides) * Math.PI * 2; const o = e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t)); vert(b, q.x + o.x * rr, q.y + o.y * rr, q.z + o.z * rr, ax.x * s, ax.y * s, ax.z * s, 0, 0, c); }
        for (let i = 1; i < sides - 1; i++) s > 0 ? b.idx.push(i1, i1 + i, i1 + i + 1) : b.idx.push(i1, i1 + i + 1, i1 + i);
      }
      return i0;
    },

    /** Push a profile (points in y/z, counter-clockwise seen from +x) along x. Crisp edges. */
    prism(p, key, profile, x0, x1, color, caps = true) {
      const n = profile.length;
      for (let i = 0; i < n; i++) {
        const [y0, z0] = profile[i], [y1, z1] = profile[(i + 1) % n];
        kit.quad(p, key, [x1, y0, z0], [x0, y0, z0], [x0, y1, z1], [x1, y1, z1], color);
      }
      if (!caps) return;
      const b = bucket(p, key), c = col(color), s = b.def.uv;
      for (const [x, dir] of [[x1, 1], [x0, -1]]) {
        const i1 = b.n;
        for (const [y, z] of profile) vert(b, x, y, z, dir, 0, 0, z / s, y / s, c);
        for (let i = 1; i < n - 1; i++) dir > 0 ? b.idx.push(i1, i1 + i, i1 + i + 1) : b.idx.push(i1, i1 + i + 1, i1 + i);
      }
    },

    /** A flat polygon standing in the x/y plane at z, facing `dir` (+1 south, -1 north), or lying in x/z when `lay` is set. */
    poly(p, key, pts, at, color, dir = 1, lay = false) {
      const b = bucket(p, key), c = col(color), s = b.def.uv, i0 = b.n;
      const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
      for (const [x, y] of pts) lay ? vert(b, x, at, y, 0, dir, 0, x / s, y / s, c) : vert(b, x, y, at, 0, 0, dir, x / s, y / s, c);
      // earcut always returns counter-clockwise triangles, whichever way the outline runs
      const flip = dir * (lay ? -1 : 1) < 0;
      for (const [q, r, t] of tris) flip ? b.idx.push(i0 + q, i0 + t, i0 + r) : b.idx.push(i0 + q, i0 + r, i0 + t);
    },

    /**
     * A band between two lines of points, smooth along its length and crisp
     * across it. `side` +1 or -1 picks the face that shows.
     */
    strip(p, key, A, B, color, side = 1, uv = null) {
      const b = bucket(p, key), c = col(color), s = b.def.uv, i0 = b.n, n = A.length;
      const t = V(0, 0, 0), w = V(0, 0, 0);
      let run = 0;
      for (let i = 0; i < n; i++) {
        const a0 = A[Math.max(0, i - 1)], a1 = A[Math.min(n - 1, i + 1)];
        t.set(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]); w.set(B[i][0] - A[i][0], B[i][1] - A[i][1], B[i][2] - A[i][2]);
        const m = t.clone().cross(w).normalize().multiplyScalar(side);
        if (i) run += Math.hypot(A[i][0] - A[i - 1][0], A[i][1] - A[i - 1][1], A[i][2] - A[i - 1][2]);
        const u = run / s, v0 = uv ? uv[0] : 0, v1 = uv ? uv[1] : w.length() / s;
        vert(b, ...A[i], m.x, m.y, m.z, u, v0, c); vert(b, ...B[i], m.x, m.y, m.z, u, v1, c);
      }
      for (let i = 0; i < n - 1; i++) { const a = i0 + i * 2; side > 0 ? b.idx.push(a, a + 2, a + 3, a, a + 3, a + 1) : b.idx.push(a, a + 3, a + 2, a, a + 1, a + 3); }
    },

    /** Any three.js geometry. Uses its own uv when `keepUV`, and its own colours when color is null. */
    add(p, key, geo, color, keepUV = false) {
      const b = bucket(p, key), s = b.def.uv, i0 = b.n;
      const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, C = geo.attributes.color;
      const c = color ? col(color) : new THREE.Color();
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
        let u, w;
        if (keepUV && U) { u = U.getX(i); w = U.getY(i); }
        else { const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz); [u, w] = ay >= ax && ay >= az ? [x / s, z / s] : ax >= az ? [z / s, y / s] : [x / s, y / s]; }
        if (!color && C) c.setRGB(C.getX(i), C.getY(i), C.getZ(i));
        vert(b, x, y, z, nx, ny, nz, u, w, c);
      }
      if (geo.index) for (let i = 0; i < geo.index.count; i++) b.idx.push(i0 + geo.index.getX(i));
      else for (let i = 0; i < P.count; i++) b.idx.push(i0 + i);
    },

    /** Remember a light for baking. reach is where it fades out. */
    light(x, y, z, power = 1, reach = 16, phase = 1) { if (!plain) ({ x, y, z } = kit.toWorld(x, y, z)); lights.push({ x, y, z, power, reach, phase }); },

    /** A visible lamp: glow sprite, ground pool and baked light together. */
    lamp(o) {
      if (!plain) { const q = kit.toWorld(o.x, o.y, o.z); o = { ...o, x: q.x, y: q.y, z: q.z }; }
      ctx.lamp(o);
      lights.push({ x: o.x, y: o.y, z: o.z, power: o.bake ?? 0.8, reach: o.reach ?? Math.max(14, (o.pool || 0) * 1.3), phase: o.phase || 1 });
    },

    /** Lamp light reaching a point, 0 to about 1.6. Without a normal it is an average over all directions. */
    glowAt(x, y, z, nx = 0, ny = 0, nz = 0, list = lights) {
      let g = 0;
      const dir = nx || ny || nz;
      for (const l of list) {
        const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > l.reach * l.reach) continue;
        const d = Math.sqrt(d2) || 1e-3, f = 1 - d / l.reach;
        const face = dir ? Math.max(0.12, 0.25 + (0.75 * (dx * nx + dy * ny + dz * nz)) / d) : 0.6;
        g += l.power * f * f * face;
      }
      return g > 1.6 ? 1.6 + (g - 1.6) * 0.2 : g;
    },

    /** Close the buckets: one mesh each, added to the phase it belongs to. */
    flush() {
      const out = [];
      // Lights in 40 ft cells, so each vertex only looks at the few near it.
      const cell = 40, grid = new Map();
      for (const l of lights) for (let i = Math.floor((l.x - l.reach) / cell); i <= Math.floor((l.x + l.reach) / cell); i++) for (let j = Math.floor((l.z - l.reach) / cell); j <= Math.floor((l.z + l.reach) / cell); j++) { const k = i * 4096 + j; (grid.get(k) || grid.set(k, []).get(k)).push(l); }
      for (const b of buckets.values()) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.nor), 3));
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b.uv), 2));
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.col), 3));
        g.setIndex(b.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.idx), 1) : new THREE.BufferAttribute(new Uint16Array(b.idx), 1));
        if (b.def.glow) {
          const a = new Float32Array(b.n);
          for (let i = 0; i < b.n; i++) {
            const x = b.pos[i * 3], z = b.pos[i * 3 + 2];
            const near = grid.get(Math.floor(x / cell) * 4096 + Math.floor(z / cell));
            if (!near) continue;
            a[i] = kit.glowAt(x, b.pos[i * 3 + 1], z, b.nor[i * 3], b.nor[i * 3 + 1], b.nor[i * 3 + 2], near);
          }
          g.setAttribute('glow', new THREE.BufferAttribute(a, 1));
        }
        const m = new THREE.Mesh(g, b.def.material);
        m.name = `shore-${b.key}-${b.phase}`;
        m.castShadow = b.def.cast; m.receiveShadow = b.def.receive; m.renderOrder = b.def.order;
        ctx.land[b.phase].add(m);
        out.push(m);
      }
      buckets.clear();
      return out;
    },
  };
  return kit;
}
