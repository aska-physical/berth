// Research overlays painted on the marina: 'fairways' (the layout check drawn on
// the water), 'yield' (what each berth earns for the water it uses) and 'proof'
// (how far each part has been proved). 'services' lives in docks.js, because it
// opens the trench.

import { BANDS, BAND, DOCK, ASSUMED } from '../model/reference.js';
import { berthYield } from '../model/finance.js';
import { STATIONS } from '../model/stations.js';

// Low to high in even steps of brightness, so the order holds for colour-blind
// eyes too. The lowest is still twice as bright as the sea it lies on.
export const YIELD_RAMP = ['#5c8ff0', '#62abf2', '#80c8f4', '#b0e0f8', '#ecfaff'];
const HUE = { line: '#8fdbe8', watch: '#ffc05a', ok: '#4fd696', assumed: '#ff69ae', calculated: '#8fdbe8' };

export async function create(ctx) {
  const { THREE, layout, scene } = ctx;
  try { await document.fonts?.load('700 40px Archivo'); } catch { /* falls back to the next font */ }

  const tmp = new THREE.Vector3();
  const flat = (color, opacity) => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    m.userData.full = opacity; return m;
  };
  const groups = {};
  /** One overlay. It shows while on() says so. */
  const lens = (name, on = () => ctx.state.lens === name) => { const g = new THREE.Group(); g.name = `lens-${name}`; g.visible = false; g.userData = { on, k: 0, mats: null, labels: null, wet: [], noReflect: true }; scene.add(g); groups[name] = g; return g; };
  /** Marks what draw() adds as part of a later phase, so it waits until that is built. */
  const since = (phase, g, draw) => { const n = g.children.length; draw(); for (const o of g.children.slice(n)) o.userData.from = phase; };
  const pierPhase = (id) => layout.piers.find((p) => p.id === id)?.phase || 1;
  const plane = (g, x0, z0, x1, z1, mat, y = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0)), mat);
    m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.renderOrder = 20; g.add(m); return m;
  };
  /** Double-headed measuring arrow along x or z, thick enough to read from the air. */
  const arrow = (g, ax, az, bx, bz, mat, w = 3.4, y = 0.4) => {
    const L = Math.hypot(bx - ax, bz - az), h = Math.min(13, L * 0.3);
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(h, w * 1.7); s.lineTo(h, w / 2); s.lineTo(L - h, w / 2); s.lineTo(L - h, w * 1.7); s.lineTo(L, 0); s.lineTo(L - h, -w * 1.7); s.lineTo(L - h, -w / 2); s.lineTo(h, -w / 2); s.lineTo(h, -w * 1.7); s.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat);
    m.rotation.set(-Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax)); m.position.set(ax, y, az); m.renderOrder = 22; g.add(m);
  };
  /** A circle boats turn in: r0 = 0 for the water inside it. */
  const ring = (g, x, z, r0, r1, mat) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 64), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.4, z); m.renderOrder = 21; g.add(m); };
  const label = (g, x, y, z, lines, color = HUE.line, size = 15) => {
    const c = document.createElement('canvas');
    const d = c.getContext('2d');
    const fs = [46, 32];
    const font = (i) => `${i ? 560 : 740} ${fs[Math.min(i, 1)]}px Archivo, Arial, sans-serif`;
    let w = 0;
    lines.forEach((t, i) => { d.font = font(i); w = Math.max(w, d.measureText(t).width); });
    c.width = Math.ceil(w + 48); c.height = 34 + lines.reduce((t, _, i) => t + fs[Math.min(i, 1)] * 1.22, 0);
    d.fillStyle = 'rgba(7,29,34,.9)'; d.beginPath(); d.roundRect(0, 0, c.width, c.height, 10); d.fill();
    let yy = 17;
    lines.forEach((t, i) => { d.font = font(i); d.fillStyle = i ? '#cfe3e1' : color; d.textBaseline = 'top'; d.fillText(t, 24, yy + 4); yy += fs[Math.min(i, 1)] * 1.22; });
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
    const m = new THREE.SpriteMaterial({ map: tx, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
    m.userData.full = 1;
    const s = new THREE.Sprite(m);
    const h = size * (c.height / 74);
    s.userData.h = h; s.userData.r = c.width / c.height; s.position.set(x, y, z); s.center.set(0.5, 0); s.renderOrder = 40; g.add(s);
    return s;
  };

  // ── Fairways: the lanes boats move in, measured ─────────────────
  {
    const g = lens('fairways');
    const fill = flat(HUE.line, 0.2), edge = flat(HUE.line, 0.95), mark = flat(HUE.watch, 1), ok = flat(HUE.ok, 1), okFill = flat(HUE.ok, 0.16);
    layout.fairways.forEach((f, i) => since(Math.max(...f.between.map(pierPhase)), g, () => {
      plane(g, f.x0, f.z0, f.x1, f.z1, fill, 0.3);
      for (const x of [f.x0 + 0.8, f.x1 - 0.8]) plane(g, x - 0.8, f.z0, x + 0.8, f.z1, edge, 0.35);
      const z = f.z0 + (f.z1 - f.z0) * (i % 2 ? 0.68 : 0.42); // in turn, so neighbours do not touch
      arrow(g, f.x0 + 2, z, f.x1 - 2, z, mark);
      label(g, (f.x0 + f.x1) / 2, 10, z, [`${Math.round(f.width * 10) / 10} ft`, `${layout.factor} × a ${f.longest} ft boat`], HUE.watch).userData.slides = true;
    }));
    const E = layout.breakwater.entrance;
    const ux = (E.b.x - E.a.x) / E.gap, uz = (E.b.z - E.a.z) / E.gap, cut = (E.gap - E.width) / 2;
    arrow(g, E.a.x + ux * cut, E.a.z + uz * cut, E.b.x - ux * cut, E.b.z - uz * cut, ok);
    label(g, E.mid.x, 14, E.mid.z, [`${Math.round(E.width)} ft`, 'Two boats pass at low water'], HUE.ok);
    const R = (ASSUMED.turningFactor * ASSUMED.designBoatMax) / 2;
    const D = layout.piers.at(-1);
    const tx = D.x - 60, tz = D.z1 + DOCK.tHead + BAND.s60.width + R + 2;
    since(D.phase, g, () => {
      ring(g, tx, tz, 0, R, okFill); ring(g, tx, tz, R - 2, R, ok);
      label(g, tx, 0, tz + R * 0.3, [`${R * 2} ft circle`, 'The biggest boat turns here'], HUE.ok).userData.slides = true;
    });
    const u = layout.fuel;
    plane(g, u.x - u.width / 2 - u.queueWidth, u.z0, u.x - u.width / 2, u.z1, okFill, 0.3);
    label(g, u.x - u.width / 2 - u.queueWidth / 2, 9, u.z1 + 6, ['Fuel queue', 'Clear of the lane'], HUE.ok, 12);
  }

  // ── Yield: rent per square foot of water used ───────────────────
  {
    const g = lens('yield');
    const y = berthYield();
    const lo = Math.min(...y.map((b) => b.perSqFtYear)), hi = Math.max(...y.map((b) => b.perSqFtYear));
    const color = (v) => { const t = ((v - lo) / (hi - lo)) * (YIELD_RAMP.length - 1); const i = Math.min(YIELD_RAMP.length - 2, Math.floor(t)); return new THREE.Color(YIELD_RAMP[i]).lerp(new THREE.Color(YIELD_RAMP[i + 1]), t - i); };
    const pad = flat('#ffffff', 0.93);
    const m = new THREE.Matrix4(), one = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (const phase of new Set(layout.berths.map((b) => b.phase))) since(phase, g, () => {
      const list = layout.berths.filter((b) => b.phase === phase), im = new THREE.InstancedMesh(one, pad, list.length);
      list.forEach((b, i) => { m.makeScale(b.length - 0.6, 1, b.width - 0.8).setPosition(b.x, 0.45, b.z); im.setMatrixAt(i, m); im.setColorAt(i, color(y.find((q) => q.id === b.band).perSqFtYear)); });
      im.renderOrder = 20; im.frustumCulled = false; g.add(im);
    });
    const at = { s30: ['A', 0.3], s35: ['B', 0.62], s40: ['C', 0.55], s50: ['D', 0.22], s60: ['D', 0.74] };
    for (const b of y) { const p = layout.piers.find((q) => q.id === at[b.id][0]); since(p.phase, g, () => label(g, p.x, 30, p.z0 + (p.z1 - p.z0) * at[b.id][1], [`$${b.perSqFtYear.toFixed(2)} a sq ft`, `${b.label}, per year`], '#f6f0dc')); }
  }

  // ── Proof: how far each part has got up the ladder ──────────────
  {
    const g = lens('proof');
    const L = layout.land;
    const wet = { entrance: null, pierD: 'D', pierA: 'A', guest: 'B' };
    const zone = (s) => {
      if (s.id === 'entrance') return { x0: layout.breakwater.entrance.mid.x - 70, x1: layout.breakwater.entrance.mid.x + 90, z0: layout.breakwater.entrance.mid.z - 90, z1: layout.breakwater.entrance.mid.z + 90 };
      const p = layout.piers.find((q) => q.id === wet[s.id]);
      if (p) return { x0: p.x - p.longest - 6, x1: p.x + p.longest + 6, z0: p.z0 - 4, z1: p.z1 + 34 };
      if (s.id === 'fuel') return { x0: layout.fuel.x - 48, x1: layout.fuel.x + 24, z0: layout.fuel.z0 - 6, z1: layout.fuel.z1 + 6 };
      return { clubhouse: L.clubhouse, parking: L.parking, stack: L.stack, yard: L.yard }[s.id];
    };
    const fills = { assumed: flat(HUE.assumed, 0.24), calculated: flat(HUE.calculated, 0.26) };
    const edges = { assumed: flat(HUE.assumed, 1), calculated: flat(HUE.calculated, 1) };
    for (const s of STATIONS) {
      const r = zone(s); if (!r) continue;
      const y = s.water ? 0.5 : ctx.quayY + 0.35;
      const sub = new THREE.Group(); g.add(sub); sub.userData.from = wet[s.id] ? pierPhase(wet[s.id]) : L[s.id]?.phase || 1; if (s.water) g.userData.wet.push(sub);
      plane(sub, r.x0, r.z0, r.x1, r.z1, fills[s.proof], y);
      for (const e of [[r.x0, r.z0, r.x1, r.z0 + 2.4], [r.x0, r.z1 - 2.4, r.x1, r.z1], [r.x0, r.z0, r.x0 + 2.4, r.z1], [r.x1 - 2.4, r.z0, r.x1, r.z1]]) plane(sub, ...e, edges[s.proof], y + 0.08);
      label(sub, (r.x0 + r.x1) / 2, s.anchor.y + 6, (r.z0 + r.z1) / 2, [s.short, s.proof === 'assumed' ? 'Assumed' : 'Calculated'], HUE[s.proof]);
    }
    // Pier C has no station of its own. Its geometry is checked like the others.
    const c = layout.piers[2];
    const r = { x0: c.x - c.longest - 6, x1: c.x + c.longest + 6, z0: c.z0 - 4, z1: c.z1 + 34 };
    const sub = new THREE.Group(); g.add(sub); sub.userData.from = c.phase; g.userData.wet.push(sub);
    plane(sub, r.x0, r.z0, r.x1, r.z1, fills.calculated, 0.5);
    for (const e of [[r.x0, r.z0, r.x1, r.z0 + 2.4], [r.x0, r.z1 - 2.4, r.x1, r.z1], [r.x0, r.z0, r.x0 + 2.4, r.z1], [r.x1 - 2.4, r.z0, r.x1, r.z1]]) plane(sub, ...e, edges.calculated, 0.58);
    label(sub, c.x, 30, (c.z0 + c.z1) / 2, ['Pier C', 'Calculated'], HUE.calculated);
  }

  const gather = (g) => { const u = g.userData; u.mats = []; u.labels = []; g.traverse((o) => { if (o.material) u.mats.push(o.material); if (o.isSprite) u.labels.push(o); }); };

  // Boxes on the screen that labels stay out of, such as the words on a page.
  // [left, top, right, bottom] as shares of the picture, from its top left corner.
  const keepOut = [];
  const labels = [], kept = [];
  /**
   * A label shows whole or not at all: it fades where the edge of the picture, a
   * panel or a keep-out box would cut it, and where two would sit on top of each
   * other the nearer one stays. One that `slides` first moves in from the edge, by
   * up to half its width.
   */
  function spread(dt) {
    const cam = ctx.camera, P = cam.projectionMatrix.elements, v = cam.view?.enabled ? cam.view : null;
    // Whoever covers a side of the picture moves the middle of the view over by half
    // of what they cover, so the shift tells how much is left.
    const ox = v ? (2 * v.offsetX) / v.fullWidth : 0, oy = v ? (2 * v.offsetY) / v.fullHeight : 0;
    const x0 = Math.max(0, -ox), x1 = 1 - Math.max(0, ox), y0 = Math.max(0, -oy), y1 = 1 - Math.max(0, oy);
    for (const o of labels) {
      const u = o.userData;
      tmp.setFromMatrixPosition(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      u.far = -tmp.z;
      if (u.far < 1) { u.box = null; continue; }
      const w = (o.scale.x * P[0]) / u.far / 2, h = (o.scale.y * P[5]) / u.far / 2;
      tmp.applyMatrix4(cam.projectionMatrix);
      let x = 0.5 + tmp.x / 2 - w / 2;
      const y = 0.5 - tmp.y / 2;
      if (u.slides) {
        const by = Math.max(-w / 2, Math.min(w / 2, Math.max(x0 + 0.01, Math.min(x1 - 0.01 - w, x)) - x));
        o.center.x = 0.5 - by / w; x += by;
      }
      u.box = [x, y - h, x + w, y];
    }
    labels.sort((a, b) => a.userData.far - b.userData.far);
    kept.length = 0;
    for (const o of labels) {
      const u = o.userData, b = u.box;
      // A label already showing may touch a little, so it never flickers. It may
      // lose some of its empty margin that way, never a letter.
      const slack = (u.seen ?? 1) > 0.5 ? 0.04 : -0.01;
      const sx = b && slack * (b[2] - b[0]), sy = b && slack * (b[3] - b[1]);
      const hits = (q) => b[0] < q[2] - sx && b[2] > q[0] + sx && b[1] < q[3] - sy && b[3] > q[1] + sy;
      const free = !!b && b[0] > x0 - sx && b[2] < x1 + sx && b[1] > y0 - sy && b[3] < y1 + sy && !keepOut.some(hits) && !kept.some(hits);
      if (free) kept.push(b);
      const to = free ? 1 : 0;
      u.seen = ctx.state.motion && u.seen !== undefined ? u.seen + (to - u.seen) * (1 - Math.exp(-dt * 8)) : to;
      o.material.opacity = u.k * u.seen;
      o.visible = u.seen > 0.02;
    }
  }

  return {
    keepOut, lens, flat, ring, label,
    update(dt) {
      ctx.camera.updateMatrixWorld(); // so labels are judged from where the picture is taken
      const y = ctx.waterY();
      labels.length = 0;
      for (const [name, g] of Object.entries(groups)) {
        const u = g.userData, to = u.on() ? 1 : 0;
        const k = (u.k = ctx.state.motion ? u.k + (to - u.k) * (1 - Math.exp(-dt * 6)) : to);
        g.visible = k > 0.01;
        if (!g.visible) continue;
        if (name === 'proof') u.wet.forEach((s) => (s.position.y = y)); else g.position.y = y;
        if (!u.labels) gather(g);
        for (const m of u.mats) m.opacity = m.userData.full * k;
        for (const o of g.children) if (o.userData.from) o.visible = o.userData.from <= ctx.state.phase;
        // Labels grow with distance, so they read from the air and do not shout up close.
        for (const o of u.labels) { if (!o.parent.visible || o.userData.from > ctx.state.phase) continue; const q = o.userData.h * Math.max(0.3, Math.min(3, ctx.camera.position.distanceTo(o.getWorldPosition(tmp)) / 430)); o.scale.set(q * o.userData.r, q, 1); o.userData.k = k; labels.push(o); }
      }
      if (labels.length) spread(dt);
    },
  };
}
