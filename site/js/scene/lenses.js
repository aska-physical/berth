// Research overlays painted on the marina: 'fairways' (the layout check drawn on
// the water), 'yield' (what each berth earns for the water it uses) and 'proof'
// (how far each part has been proved). 'services' lives in docks.js, because it
// opens the trench.

import { BANDS, BAND, DOCK, ASSUMED } from '../model/reference.js';
import { berthYield } from '../model/finance.js';
import { STATIONS } from '../model/stations.js';

export const YIELD_RAMP = ['#12505f', '#1f7186', '#2fa9c4', '#7cd3e3', '#d8f5fa']; // low to high, one hue
const HUE = { line: '#8fdbe8', watch: '#ffc05a', ok: '#4fd696', assumed: '#ff69ae', calculated: '#8fdbe8' };

export async function create(ctx) {
  const { THREE, layout, scene } = ctx;
  try { await document.fonts?.load('700 40px Archivo'); } catch { /* falls back to the next font */ }

  const mats = [];
  const tmp = new THREE.Vector3();
  const flat = (color, opacity) => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    m.userData.full = opacity; mats.push(m); return m;
  };
  const groups = {};
  const lens = (name) => { const g = new THREE.Group(); g.name = `lens-${name}`; g.visible = false; g.userData = { k: 0, mats: [], wet: [] }; scene.add(g); groups[name] = g; return g; };
  const plane = (g, x0, z0, x1, z1, mat, y = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0), Math.abs(z1 - z0)), mat);
    m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.renderOrder = 20; m.userData.noReflect = true; g.add(m); return m;
  };
  /** Double-headed measuring arrow along x or z, thick enough to read from the air. */
  const arrow = (g, ax, az, bx, bz, mat, w = 3.4, y = 0.4) => {
    const L = Math.hypot(bx - ax, bz - az), h = Math.min(13, L * 0.3);
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(h, w * 1.7); s.lineTo(h, w / 2); s.lineTo(L - h, w / 2); s.lineTo(L - h, w * 1.7); s.lineTo(L, 0); s.lineTo(L - h, -w * 1.7); s.lineTo(L - h, -w / 2); s.lineTo(h, -w / 2); s.lineTo(h, -w * 1.7); s.closePath();
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat);
    m.rotation.set(-Math.PI / 2, 0, -Math.atan2(bz - az, bx - ax)); m.position.set(ax, y, az); m.renderOrder = 22; m.userData.noReflect = true; g.add(m);
  };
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
    m.userData.full = 1; mats.push(m);
    const s = new THREE.Sprite(m);
    const h = size * (c.height / 74);
    s.userData.h = h; s.userData.r = c.width / c.height; s.position.set(x, y, z); s.center.set(0.5, 0); s.renderOrder = 40; s.userData.noReflect = true; g.add(s);
    return s;
  };

  // ── Fairways: the lanes boats move in, measured ─────────────────
  {
    const g = lens('fairways');
    const fill = flat(HUE.line, 0.2), edge = flat(HUE.line, 0.95), mark = flat(HUE.watch, 1), ok = flat(HUE.ok, 1), okFill = flat(HUE.ok, 0.16);
    for (const f of layout.fairways) {
      plane(g, f.x0, f.z0, f.x1, f.z1, fill, 0.3);
      for (const x of [f.x0 + 0.8, f.x1 - 0.8]) plane(g, x - 0.8, f.z0, x + 0.8, f.z1, edge, 0.35);
      const z = f.z0 + (f.z1 - f.z0) * 0.56;
      arrow(g, f.x0 + 2, z, f.x1 - 2, z, mark);
      label(g, (f.x0 + f.x1) / 2, 10, z, [`${Math.round(f.width * 10) / 10} ft`, `${layout.factor} × a ${f.longest} ft boat`], HUE.watch);
    }
    const E = layout.breakwater.entrance;
    const ux = (E.b.x - E.a.x) / E.gap, uz = (E.b.z - E.a.z) / E.gap, cut = (E.gap - E.width) / 2;
    arrow(g, E.a.x + ux * cut, E.a.z + uz * cut, E.b.x - ux * cut, E.b.z - uz * cut, ok);
    label(g, E.mid.x, 14, E.mid.z, [`${Math.round(E.width)} ft`, 'Two boats can pass'], HUE.ok);
    const R = (ASSUMED.turningFactor * ASSUMED.designBoatMax) / 2;
    const D = layout.piers.at(-1);
    const tx = D.x - 60, tz = D.z1 + DOCK.tHead + BAND.s60.width + R + 2;
    for (const [m, a, b] of [[okFill, 0, R], [ok, R - 2, R]]) { const q = new THREE.Mesh(new THREE.RingGeometry(a, b, 64), m); q.rotation.x = -Math.PI / 2; q.position.set(tx, 0.4, tz); q.renderOrder = 21; q.userData.noReflect = true; g.add(q); }
    label(g, tx, 10, tz, [`${R * 2} ft circle`, 'The biggest boat turns here'], HUE.ok);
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
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pad, layout.berths.length);
    const m = new THREE.Matrix4();
    layout.berths.forEach((b, i) => { m.makeScale(b.length - 0.6, 1, b.width - 0.8).setPosition(b.x, 0.45, b.z); im.setMatrixAt(i, m); im.setColorAt(i, color(y.find((q) => q.id === b.band).perSqFtYear)); });
    im.renderOrder = 20; im.frustumCulled = false; im.userData.noReflect = true; g.add(im);
    const at = { s30: ['A', 0.3], s35: ['B', 0.62], s40: ['C', 0.5], s50: ['D', 0.3], s60: ['D', 0.82] };
    for (const b of y) { const p = layout.piers.find((q) => q.id === at[b.id][0]); label(g, p.x, 30, p.z0 + (p.z1 - p.z0) * at[b.id][1], [`$${b.perSqFtYear.toFixed(2)} a sq ft`, `${b.label}, per year`], '#f6f0dc'); }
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
      const sub = new THREE.Group(); g.add(sub); if (s.water) g.userData.wet.push(sub);
      plane(sub, r.x0, r.z0, r.x1, r.z1, fills[s.proof], y);
      for (const e of [[r.x0, r.z0, r.x1, r.z0 + 2.4], [r.x0, r.z1 - 2.4, r.x1, r.z1], [r.x0, r.z0, r.x0 + 2.4, r.z1], [r.x1 - 2.4, r.z0, r.x1, r.z1]]) plane(sub, ...e, edges[s.proof], y + 0.08);
      label(sub, (r.x0 + r.x1) / 2, s.anchor.y + 6, (r.z0 + r.z1) / 2, [s.short, s.proof === 'assumed' ? 'Assumed' : 'Calculated'], HUE[s.proof]);
    }
    // Pier C has no station of its own. Its geometry is checked like the others.
    const c = layout.piers[2];
    const r = { x0: c.x - c.longest - 6, x1: c.x + c.longest + 6, z0: c.z0 - 4, z1: c.z1 + 34 };
    const sub = new THREE.Group(); g.add(sub); g.userData.wet.push(sub);
    plane(sub, r.x0, r.z0, r.x1, r.z1, fills.calculated, 0.5);
    for (const e of [[r.x0, r.z0, r.x1, r.z0 + 2.4], [r.x0, r.z1 - 2.4, r.x1, r.z1], [r.x0, r.z0, r.x0 + 2.4, r.z1], [r.x1 - 2.4, r.z0, r.x1, r.z1]]) plane(sub, ...e, edges.calculated, 0.58);
    label(sub, c.x, 30, (c.z0 + c.z1) / 2, ['Pier C', 'Calculated'], HUE.calculated);
  }

  for (const g of Object.values(groups)) { g.userData.labels = []; g.traverse((o) => { if (o.material) g.userData.mats.push(o.material); if (o.isSprite) g.userData.labels.push(o); }); }

  /** Where two labels would sit on top of each other, the nearer one stays and the other fades. */
  const kept = [];
  function spread(labels, dt, k) {
    const cam = ctx.camera, tan = Math.tan((cam.fov * Math.PI) / 360);
    kept.length = 0;
    for (const o of labels) {
      const u = o.userData;
      tmp.setFromMatrixPosition(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
      u.far = -tmp.z;
      if (u.far < 1) { u.box = null; continue; }
      const px = 1 / (u.far * tan); // one foot there, in units of half the picture height
      const hw = (o.scale.x * px) / 2;
      u.box = [tmp.x * px - hw, tmp.x * px + hw, tmp.y * px, tmp.y * px + o.scale.y * px];
    }
    labels.sort((a, b) => a.userData.far - b.userData.far);
    for (const o of labels) {
      const u = o.userData, b = u.box;
      // a label already showing may touch a little, so two of them never flicker in turn
      const slack = (u.seen ?? 1) > 0.5 ? 0.02 : -0.01;
      const free = !b || !kept.some((q) => b[0] < q[1] - slack && b[1] > q[0] + slack && b[2] < q[3] - slack && b[3] > q[2] + slack);
      if (free && b) kept.push(b);
      const to = free ? 1 : 0;
      u.seen = ctx.state.motion && u.seen !== undefined ? u.seen + (to - u.seen) * (1 - Math.exp(-dt * 8)) : to;
      o.material.opacity = k * u.seen;
      o.visible = u.seen > 0.02;
    }
  }

  return {
    update(dt) {
      for (const [name, g] of Object.entries(groups)) {
        const to = ctx.state.lens === name ? 1 : 0;
        const k = (g.userData.k = ctx.state.motion ? g.userData.k + (to - g.userData.k) * (1 - Math.exp(-dt * 6)) : to);
        g.visible = k > 0.01;
        if (!g.visible) continue;
        for (const m of g.userData.mats) m.opacity = m.userData.full * k;
        // Labels grow with distance, so they read from the air and do not shout up close.
        for (const o of g.userData.labels) { const q = o.userData.h * Math.max(0.3, Math.min(3, ctx.camera.position.distanceTo(o.getWorldPosition(tmp)) / 430)); o.scale.set(q * o.userData.r, q, 1); }
        spread(g.userData.labels, dt, k);
        const y = ctx.waterY();
        if (name === 'proof') g.userData.wet.forEach((s) => (s.position.y = y)); else g.position.y = y;
      }
    },
  };
}
