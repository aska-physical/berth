// The headline numbers, drawn: one mark for every boat and every car, to scale.

import { flag } from '../shared/ui.js';
import { LAYOUT } from '../model/layout.js';
import { HEADLINE } from '../model/reference.js';

const boat = (x, y, len, beam, cls) => {
  const b = beam / 2;
  return `<path class="${cls}" d="M${(x - b).toFixed(1)} ${y}v${-(len * 0.55).toFixed(1)}Q${(x - b).toFixed(1)} ${(y - len * 0.86).toFixed(1)} ${x.toFixed(1)} ${(y - len).toFixed(1)}Q${(x + b).toFixed(1)} ${(y - len * 0.86).toFixed(1)} ${(x + b).toFixed(1)} ${(y - len * 0.55).toFixed(1)}V${y}z"/>`;
};

export function mountFleet(el) {
  const L = LAYOUT;
  const rows = L.piers.map((p) => {
    const list = L.berths.filter((b) => b.pier === p.id).sort((a, b) => Number(b.guest) - Number(a.guest) || a.length - b.length);
    let x = 0;
    const tall = Math.max(...list.map((b) => b.length));
    const marks = list.map((b) => { x += b.width; return boat(x - b.width / 2, tall, b.length * 0.94, b.width * 0.66, `${b.guest ? 'guest' : 'boat'}${b.phase > 1 ? ' p2' : ''}`); }).join('');
    return { p, n: list.length, x, tall, marks };
  });
  const W = Math.max(...rows.map((r) => r.x));
  const rack = Array.from({ length: HEADLINE.dryStack }, (_, i) => boat((i % 20) * 13 + 7, Math.floor(i / 20) * 34 + 28, 27, 8, 'boat p2')).join('');
  const cars = L.land.parking.rows.map((r, j) => Array.from({ length: r.n }, (_, i) => `<rect class="car${r.phase > 1 ? ' p2' : ''}" x="${i * 9 + 1.4}" y="${j * 21 + 1.4}" width="6.2" height="15" rx="1.6"/>`).join('')).join('');
  el.innerHTML = `
    <div class="fleet-water"><p class="big"><b>${HEADLINE.inWater}</b> <span class="wet">berths on the water</span></p>
      <div class="fleet-rows">${rows.map((r) => `<div class="fleet-row">${flag(r.p.id)}<span>Pier ${r.p.id}<small>${r.n} boats</small></span><svg viewBox="0 0 ${W} ${r.tall + 1}" preserveAspectRatio="xMinYMax meet" role="img" aria-label="${r.n} boats on Pier ${r.p.id}, drawn to scale">${r.marks}</svg></div>`).join('')}</div></div>
    <div class="fleet-land"><p class="big"><b>${HEADLINE.dryStack}</b> <span class="dry">boats in dry stack</span></p><svg viewBox="0 0 262 132" style="--w:262" role="img" aria-label="${HEADLINE.dryStack} boats on racks, four high">${rack}</svg></div>
    <div class="fleet-land"><p class="big"><b>${HEADLINE.carSpaces}</b> <span class="dry">car spaces</span></p><svg viewBox="0 0 343 125" style="--w:343" role="img" aria-label="${HEADLINE.carSpaces} car spaces in six rows">${cars}</svg></div>`;
}

/** 225 spaces, split into the ones boats and staff need and the ones left over. */
export function mountCars(el, need) {
  const per = 45;
  el.innerHTML = `<svg viewBox="0 0 ${per * 12} ${Math.ceil(HEADLINE.carSpaces / per) * 23}" role="img" aria-label="${need} spaces for boats and staff, ${HEADLINE.carSpaces - need} for everyone else">${Array.from({ length: HEADLINE.carSpaces }, (_, i) => `<rect class="${i < need ? 'need' : 'spare'}" x="${(i % per) * 12 + 2}" y="${Math.floor(i / per) * 23 + 2}" width="8" height="18" rx="2"/>`).join('')}</svg>`;
}
