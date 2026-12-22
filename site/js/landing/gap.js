// One measured line on the water: from the boat tied at the end of Pier A to the
// breakwater, the corner our first drawing got wrong. Shown with the lanes.

import { ASSUMED, BAND, DOCK } from '../model/reference.js';

/** The pier end with the least room, and the nearest point of the breakwater to it. */
export function tightest(layout) {
  let best = null;
  for (const p of layout.piers) {
    const from = { x: p.x, z: p.z1 + DOCK.tHead + BAND.s60.width };
    for (const arm of [layout.breakwater.main, layout.breakwater.spur]) for (const q of arm) {
      const d = Math.hypot(from.x - q.x, from.z - q.z) - layout.breakwater.half;
      if (!best || d < best.feet) best = { feet: d, need: ASSUMED.turningFactor * ASSUMED.designBoatMax, pier: p.id, from, to: q };
    }
  }
  return best;
}

export function measureGap(world) {
  const { THREE, scene, layout, waterY } = world;
  const g = tightest(layout);
  const group = new THREE.Group();
  group.visible = false;
  const ux = (g.to.x - g.from.x) / (g.feet + layout.breakwater.half), uz = (g.to.z - g.from.z) / (g.feet + layout.breakwater.half);
  const end = { x: g.from.x + ux * g.feet, z: g.from.z + uz * g.feet };
  const mats = [];
  const flat = (o) => { const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, ...o }); mats.push(m); return m; };
  const pink = flat({ color: '#ff69ae' });
  const L = g.feet, w = 3.6, a = 13;
  const s = new THREE.Shape();
  [[0, 0], [a, w * 1.8], [a, w / 2], [L - a, w / 2], [L - a, w * 1.8], [L, 0], [L - a, -w * 1.8], [L - a, -w / 2], [a, -w / 2], [a, -w * 1.8]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const line = new THREE.Mesh(new THREE.ShapeGeometry(s), pink);
  line.rotation.set(-Math.PI / 2, 0, -Math.atan2(uz, ux));
  line.position.set(g.from.x, 0.6, g.from.z); line.renderOrder = 23;
  group.add(line);

  const c = document.createElement('canvas'), d = c.getContext('2d');
  const rows = [[`${Math.round(g.feet)} ft`, '740 46px Archivo, Arial, sans-serif', '#f6f0dc'], ['The corner we moved', '560 32px Archivo, Arial, sans-serif', '#cfe3e1']];
  let cw = 0;
  for (const [t, f] of rows) { d.font = f; cw = Math.max(cw, d.measureText(t).width); }
  c.width = Math.ceil(cw + 48); c.height = 130;
  d.fillStyle = 'rgba(7,29,34,.9)'; d.beginPath(); d.roundRect(0, 0, c.width, c.height, 10); d.fill();
  d.textBaseline = 'top';
  rows.forEach(([t, f, col], i) => { d.font = f; d.fillStyle = col; d.fillText(t, 24, 21 + i * 56); });
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const sm = new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
  mats.push(sm);
  const tag = new THREE.Sprite(sm);
  tag.position.set((g.from.x + end.x) / 2, 10, (g.from.z + end.z) / 2); tag.center.set(0.5, 0); tag.renderOrder = 41;
  group.add(tag);
  group.traverse((o) => { o.userData.noReflect = true; });
  scene.add(group);

  let k = 0, to = 0;
  return {
    ...g,
    show(on) { to = on ? 1 : 0; },
    update(dt) {
      k = Math.abs(to - k) < 0.004 ? to : k + (to - k) * (1 - Math.exp(-dt * 6));
      group.visible = k > 0.01;
      if (!group.visible) return;
      for (const m of mats) m.opacity = k;
      group.position.y = waterY();
      const q = 26 * Math.max(0.3, Math.min(3, world.camera.position.distanceTo(tag.position) / 430));
      tag.scale.set((q * c.width) / c.height, q, 1);
    },
  };
}
