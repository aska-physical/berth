// The loading screen: the plan draws itself from the layout while the marina is
// built. When it is done the plan sits exactly over the 3D view seen from
// straight above, so the drawing turns into the place.

import { DOCK } from '../model/reference.js';
import { el } from './ui-kit.js';

const f1 = (n) => Math.round(n * 10) / 10;
const line = (pts, close = false) => `M${pts.map((p) => `${f1(p.x)} ${f1(p.z)}`).join('L')}${close ? 'Z' : ''}`;
const box = (r) => `M${f1(r.x0)} ${f1(r.z0)}H${f1(r.x1)}V${f1(r.z1)}H${f1(r.x0)}Z`;

/** Everything as SVG paths in plan feet: x to the right, z downwards. */
function drawing(L) {
  const land = L.land;
  const arm = (pts) => {
    const side = (s) => pts.map((q) => ({ x: q.x + s * q.nx * L.breakwater.half, z: q.z + s * q.nz * L.breakwater.half }));
    return line([...side(1), ...side(-1).reverse()], true);
  };
  const rows = land.parking.rows.map((r) => Array.from({ length: r.n + 1 }, (_, i) => `M${f1(r.x0 + i * land.parking.stall.w)} ${f1(r.z0)}V${f1(r.z1)}`).join('')).join('');
  const piers = L.piers.map((p) => {
    const fingers = p.fingers.map((f) => {
      const d = f.side === 'W' ? -1 : 1;
      const a = p.x + d * p.half, b = a + d * f.length;
      return box({ x0: Math.min(a, b), x1: Math.max(a, b), z0: f.z - f.width / 2, z1: f.z + f.width / 2 });
    }).join('');
    return `<g class="pl-pier"><path pathLength="1" d="M${p.x} 0V${p.z0}"/><path pathLength="1" d="${box({ x0: p.x - p.half, x1: p.x + p.half, z0: p.z0, z1: p.z1 })}"/><path pathLength="1" d="${box({ x0: p.x - DOCK.tHeadLength / 2, x1: p.x + DOCK.tHeadLength / 2, z0: p.z1, z1: p.z1 + DOCK.tHead })}"/><path class="pl-fine" pathLength="1" d="${fingers}"/></g>`;
  }).join('');
  const u = L.fuel;
  const berths = L.berths.map((b) => {
    const w = b.length - 3, h = b.width - 3.6, x = b.x - w / 2, z = b.z - h / 2;
    const nose = Math.min(9, w * 0.24);
    // a hull seen from above, bow towards the walk
    const d = b.dir < 0
      ? `M${f1(x)} ${f1(z + 0.8)}H${f1(x + w - nose)}Q${f1(x + w - 2)} ${f1(z + 0.8)} ${f1(x + w)} ${f1(b.z)}Q${f1(x + w - 2)} ${f1(z + h - 0.8)} ${f1(x + w - nose)} ${f1(z + h - 0.8)}H${f1(x)}Z`
      : `M${f1(x + w)} ${f1(z + 0.8)}H${f1(x + nose)}Q${f1(x + 2)} ${f1(z + 0.8)} ${f1(x)} ${f1(b.z)}Q${f1(x + 2)} ${f1(z + h - 0.8)} ${f1(x + nose)} ${f1(z + h - 0.8)}H${f1(x + w)}Z`;
    return `<path d="${d}"${b.guest ? ' class="guest"' : ''}/>`;
  }).join('');
  return `
    <g class="pl-land" data-from="0"><path pathLength="1" d="M-150 0H960"/>${[land.clubhouse, land.terrace, land.shop, land.lawn, land.parking, land.stack, land.lane, land.yard].map((r) => `<path pathLength="1" d="${box(r)}"/>`).join('')}<path class="pl-fine" pathLength="1" d="${rows}"/></g>
    <g class="pl-water" data-from="0.08"><path pathLength="1" d="${arm(L.breakwater.main)}"/><path pathLength="1" d="${arm(L.breakwater.spur)}"/><path pathLength="1" d="${box({ x0: u.x - u.width / 2, x1: u.x + u.width / 2, z0: u.z0, z1: u.z1 })}"/><path pathLength="1" d="M${u.x} 0V${u.z0}"/></g>
    <g data-piers>${piers}</g>
    <g class="pl-berths">${berths}</g>`;
}

export function createPlan(host, L) {
  const node = el(`<div class="load">
    <svg class="load-plan" aria-hidden="true"><g class="pl">${drawing(L)}</g></svg>
    <div class="load-text">
      <p class="load-title">Drawing the marina</p>
      <p class="load-count num"><b>0</b> of ${L.berths.length} berths</p>
      <p class="load-next">When it opens, pick a way in. Then ${matchMedia('(pointer: coarse)').matches ? 'tap' : 'click'} any tag to see how that part works.</p>
    </div>
  </div>`);
  host.append(node);
  const svg = node.querySelector('svg'), root = svg.querySelector('.pl');
  const count = node.querySelector('b');
  const piers = [...node.querySelectorAll('.pl-pier')];
  const boats = [...node.querySelectorAll('.pl-berths path')];
  const stages = [...node.querySelectorAll('[data-from]')];
  // berths fill pier by pier from the shore out, as a real marina is let
  const order = L.berths.map((b, i) => ({ b, i })).sort((p, q) => p.b.pier.localeCompare(q.b.pier) || p.b.z - q.b.z).map((o) => o.i);

  const view = { k: 1, cx: 0, cz: 0 };
  function place() {
    const w = innerWidth, h = innerHeight;
    const phone = w < 760;
    const B = { x0: L.bounds.x0 - 10, x1: L.bounds.x1 + 10, z0: L.land.parking.z0 - 20, z1: L.bounds.z1 + 10 };
    const area = phone ? { x: 14, y: 20, w: w - 28, h: h - 236 } : { x: Math.max(380, w * 0.36), y: 34, w: 0, h: h - 68 };
    if (!phone) area.w = w - area.x - 40;
    const k = Math.min(area.w / (B.x1 - B.x0), area.h / (B.z1 - B.z0));
    const sx = area.x + area.w / 2, sy = area.y + area.h / 2; // where the plan's middle lands on screen
    view.k = k;
    view.cx = (B.x0 + B.x1) / 2 + (w / 2 - sx) / k; // plan point under the middle of the screen
    view.cz = (B.z0 + B.z1) / 2 + (h / 2 - sy) / k;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    root.setAttribute('transform', `translate(${w / 2 - view.cx * k} ${h / 2 - view.cz * k}) scale(${k})`);
    root.style.setProperty('--px', 1 / k);
  }
  place();
  addEventListener('resize', place);

  let target = 0, now = 0, raf = 0, last = 0, filled = 0, onFull = null;
  const paint = () => {
    stages.forEach((g) => g.classList.toggle('on', now >= Number(g.dataset.from)));
    piers.forEach((g, i) => g.classList.toggle('on', now > 0.16 + i * 0.13));
    const n = Math.round(Math.max(0, Math.min(1, (now - 0.2) / 0.8)) * order.length);
    for (; filled < n; filled++) boats[order[filled]].classList.add('in');
    count.textContent = n;
  };
  const tick = (t) => {
    const dt = last ? Math.min(0.12, (t - last) / 1000) : 0.016;
    last = t;
    // creep a little past the last real step, so a long step never looks stuck
    const goal = target >= 1 ? 1 : Math.min(target + 0.1, 0.97);
    now += Math.max(0, goal - now) * (1 - Math.exp(-dt * (target >= 1 ? 7 : 1.5)));
    if (target >= 1 && now > 0.995) now = 1;
    paint();
    if (now >= 1) { raf = 0; onFull?.(); return; }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    node, view,
    set(p) { target = Math.max(target, p); },
    /** Resolves when all 240 berths are drawn. */
    full() { target = 1; return new Promise((ok) => { if (now >= 1) ok(); else { onFull = ok; setTimeout(ok, 1800); } }); },
    /** Freeze the drawing and swap the words for a message with a way on. */
    fail(html) {
      cancelAnimationFrame(raf); now = 1; paint();
      node.classList.add('failed');
      node.querySelector('.load-text').innerHTML = html;
    },
    remove() { cancelAnimationFrame(raf); removeEventListener('resize', place); node.remove(); },
  };
}
