// The panel that belongs to the way you are looking round: the tour's note,
// where you are on foot, or the instruments of the boat you are steering.

import { STATION } from '../model/stations.js';
import { ASSUMED } from '../model/reference.js';
import { flag } from '../shared/ui.js';
import { el, esc, fit2d, clamp, lerp, segments } from './ui-kit.js';

const BOATS = [30, 40, 60];

// ── Tour ──────────────────────────────────────────────────────────
export function createTourNote(host, app) {
  const node = el(`<section class="slip note" id="tour-note" aria-label="Tour" hidden>
    <div class="note-bar" aria-hidden="true"><i></i></div>
    <div class="note-head"><h2></h2><span class="num note-n"></span></div>
    <p class="note-text"></p>
    <div class="note-go"><button type="button" class="btn line" data-t="prev">Back</button><button type="button" class="btn line" data-t="pause">Pause</button><button type="button" class="btn" data-t="next">Next stop</button><button type="button" class="linkish" data-t="stay">Stop here and look round</button></div>
  </section>`);
  host.append(node);
  const q = (s) => node.querySelector(s);
  let was = '', built = true, paused = null;
  node.addEventListener('click', (e) => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (!t) return;
    const s = app.modes.status() || {};
    if (t === 'stay') app.pickStation(s.id || 'whole');
    else if (t === 'pause') (s.paused ? app.modes.tour.resume() : app.modes.tour.pause());
    else app.modes.tour[t]();
    if (t !== 'stay' && e.detail) app.modes.rig.canvas.focus({ preventScroll: true }); // after a mouse click, Space goes back to pausing the tour
  });
  return {
    node,
    update() {
      const s = app.modes.status() || {};
      const st = STATION[s.id];
      if (s.paused !== paused) { paused = s.paused; q('[data-t="pause"]').textContent = paused ? 'Carry on' : 'Pause'; }
      if (!st || (s.id === was && s.built === built)) return;
      was = s.id; built = s.built;
      const later = built ? '' : 'Comes in Phase 2. Not built yet.';
      q('h2').innerHTML = `${st.pier ? flag(st.pier) : ''}<span class="${st.water ? 'wet' : 'dry'}">${esc(st.name)}</span>`;
      q('.note-n').textContent = `Stop ${s.index + 1} of ${s.total}`;
      q('.note-text').innerHTML = `${later && `<b>${later}</b> `}${esc(st.plain)}`;
      q('[data-t="prev"]').disabled = s.index === 0;
      q('[data-t="next"]').textContent = s.index === s.total - 1 ? 'Finish' : 'Next stop';
      node.querySelector('.note-bar i').style.transform = `scaleX(${(s.index + 1) / s.total})`;
      app.announce(`Stop ${s.index + 1} of ${s.total}. ${st.name}. ${later && `${later} `}${st.plain}`);
    },
    reset() { was = ''; },
  };
}

// ── On foot ───────────────────────────────────────────────────────
export function createWalkNote(host, app) {
  const node = el(`<section class="walk-note" id="walk-note" aria-label="Where you are" hidden><p class="walk-place"></p><button type="button" class="walk-near" hidden></button></section>`);
  host.append(node);
  const place = node.querySelector('.walk-place'), near = node.querySelector('.walk-near');
  let id = null, was = '';
  near.addEventListener('click', () => id && app.openStation(id, { from: 'walk' }));
  return {
    node,
    get near() { return near.hidden ? null : id; },
    setNear(n) {
      id = n;
      near.hidden = !n || app.openId === n;
      if (!n) return;
      const name = esc(STATION[n].short).replace(/^The /, 'the ');
      near.innerHTML = `<span>About ${STATION[n].water ? `<em class="wet">${name}</em>` : name}</span>${app.touch ? '' : '<kbd>Enter</kbd>'}`;
    },
    refresh() { this.setNear(id); },
    update() {
      const s = app.modes.status() || {};
      if (!s.place || s.place === was) return;
      was = s.place;
      const wet = /pier|dock|finger|gangway|berth/i.test(s.place) && !/promenade|gate/i.test(s.place);
      place.innerHTML = `<span class="soft">You are on</span> <b class="${wet ? 'wet' : 'dry'}">${esc(s.place)}</b>`;
    },
  };
}

// ── At the helm ───────────────────────────────────────────────────
export function createHelmNote(host, app) {
  const node = el(`<section class="slip helm" id="helm-note" aria-label="Boat instruments" hidden>
    <p class="helm-hint"></p>
    <div class="helm-dials">
      <div class="speed"><p><b class="num" data-k></b> knots</p><div class="speed-bar" aria-hidden="true"><i></i><em></em></div><p class="speed-word small"></p></div>
      <figure class="lane"><canvas aria-hidden="true"></canvas><figcaption class="sr"></figcaption></figure>
      <div class="lane-word"><p class="lane-name wet"></p><p class="lane-ratio"></p><div class="ratio" aria-hidden="true"><i></i><em></em></div></div>
      <button type="button" class="btn line h-again">Start again</button>
    </div>
  </section>`);
  host.append(node);
  let len = 0;
  const boats = segments({ label: 'Boat length', cls: 'h-boats', options: BOATS.map((b) => ({ value: b, label: `${b} ft`, title: `Bring in a ${b} ft boat` })), onPick: (b) => { if (b !== len) app.sail(b); } });
  node.querySelector('.h-again').after(boats.node);
  node.querySelector('.h-again').addEventListener('click', () => app.sail(len));
  const result = el('<section class="slip result" id="helm-result" tabindex="-1" aria-labelledby="result-name" hidden></section>');
  host.append(result);
  const q = (s) => node.querySelector(s);
  const cv = q('canvas');
  const say = { hint: '', knots: '', speed: '', lane: '', ratio: '', cap: '' };
  const put = (k, sel, text) => { if (say[k] !== text) { say[k] = text; q(sel).textContent = text; } };
  const eased = { p: 40, s: 40 };
  let clock = 0;
  const FULL = 8; // knots at the right end of the speed bar

  function draw(s, dt) {
    const { g, w, h } = fit2d(cv);
    if (!w) return;
    const L = s.length || 40, beam = s.beam || L * 0.31;
    const seen = 70; // feet of clear water drawn each side
    const cap = (v) => clamp(v ?? seen, 0, seen); // null means nothing within 300 ft
    eased.p = lerp(eased.p, cap(s.port), 1 - Math.exp(-dt * 8)); eased.s = lerp(eased.s, cap(s.starboard), 1 - Math.exp(-dt * 8));
    const k = (w / 2 - 6) / (seen + beam / 2), mid = w / 2, base = h - 6;
    const col = (v) => (v < 6 ? '#ff7d69' : v < 14 ? '#ffc05a' : '#4fd696');
    const side = (dir, v, raw) => {
      const x0 = mid + (dir * beam * k) / 2, x1 = x0 + dir * v * k;
      g.fillStyle = col(v); g.globalAlpha = 0.2; g.fillRect(Math.min(x0, x1), 6, Math.abs(x1 - x0), h - 12); g.globalAlpha = 1;
      if (raw !== null && raw !== undefined && raw < seen) { g.fillStyle = '#f6f0dc'; g.fillRect(x1 - (dir > 0 ? 0 : 3.5), 3, 3.5, h - 6); }
      g.strokeStyle = col(v); g.lineWidth = 2.5;
      const y = h / 2 + 15; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
      g.fillStyle = '#f6f0dc'; g.font = '700 15px Archivo, Arial, sans-serif'; g.textBaseline = 'alphabetic';
      const edge = dir < 0 ? 12 : w - 12; g.textAlign = dir < 0 ? 'left' : 'right';
      g.fillText(raw !== null && raw !== undefined ? `${Math.max(0, Math.round(raw))} ft` : 'Open', edge, h / 2 + 2);
    };
    side(-1, eased.p, s.port); side(1, eased.s, s.starboard);
    // the boat, bow up, to the same scale as the water beside it
    const bw = beam * k, bl = Math.min(base - 8, L * k * 0.9), y0 = h / 2 - bl / 2;
    g.fillStyle = '#f7e3a0'; g.beginPath(); g.moveTo(mid, y0); g.quadraticCurveTo(mid + bw / 2, y0 + bl * 0.3, mid + bw / 2, y0 + bl * 0.55); g.lineTo(mid + bw / 2.3, y0 + bl); g.lineTo(mid - bw / 2.3, y0 + bl); g.lineTo(mid - bw / 2, y0 + bl * 0.55); g.quadraticCurveTo(mid - bw / 2, y0 + bl * 0.3, mid, y0); g.fill();
  }

  const mins = (t) => { t = Math.round(t); return t < 60 ? `${t} s` : `${Math.floor(t / 60)} min ${t % 60} s`; };
  return {
    node, result,
    start() { result.hidden = true; node.hidden = false; },
    update(dt) {
      const s = app.modes.status() || {};
      const f = s.fairway;
      if (s.length !== len) { len = s.length; boats.set(len); }
      const limit = s.limit || 5, kn = Math.abs(s.knots || 0), over = !!s.over;
      put('hint', '.helm-hint', s.hint || '');
      put('knots', '[data-k]', kn.toFixed(1));
      const bar = q('.speed-bar');
      bar.style.setProperty('--v', clamp(kn / FULL, 0, 1)); bar.style.setProperty('--lim', limit / FULL);
      bar.classList.toggle('over', over);
      put('speed', '.speed-word', over ? `Over the limit of ${limit}` : (s.knots || 0) < -0.1 ? 'Going astern' : s.limit ? `Limit ${limit} knots` : `${limit} once inside`);
      put('lane', '.lane-name', f ? `Lane ${f.id}`.replace(/^Lane (West|East)/, '$1') : 'Open water');
      put('ratio', '.lane-ratio', f ? `${Math.round(f.width)} ft wide, ${f.ratio.toFixed(1)} times your boat` : 'No lane here');
      const r = q('.ratio'); r.classList.toggle('off', !f);
      if (f) { r.style.setProperty('--v', clamp(f.ratio / 3, 0, 1)); r.style.setProperty('--rule', ASSUMED.fairwayFactor / 3); }
      clock += dt;
      if (clock > 0.03) { draw(s, clock); clock = 0; }
      const cap = `Clear water: ${s.port == null ? 'over 300' : Math.round(s.port)} ft to port, ${s.starboard == null ? 'over 300' : Math.round(s.starboard)} ft to starboard`;
      if (say.cap !== cap) { say.cap = cap; q('figcaption').textContent = cap; }
    },
    /** Say how it went, and what it says about the lanes. */
    berthed(r) {
      const L = r.length, n = r.touches, q2 = r.lane.ratio;
      const verdict = q2 >= 1.75 ? 'That meets even the stricter 1.75 that sailing boats want.'
        : q2 >= ASSUMED.fairwayFactor - 0.005 ? `That is the minimum for motor boats. Sailing boats want ${(1.75 * L).toFixed(0)} ft here.`
          : `The rule is at least 1.5, so a boat this long does not belong in this lane. That is why the big berths go on Pier D, beside a ${app.layout.fairways.at(-1).width} ft lane.`;
      result.innerHTML = `
        <h2 id="result-name">${n ? `In berth ${esc(r.berth)}` : 'In, without a touch'}</h2>
        <dl class="facts"><div><dt>From sea to berth</dt><dd class="num">${mins(r.time)}</dd></div><div><dt>Touches</dt><dd class="num">${n}</dd></div><div><dt>Closest in the lane</dt><dd class="num">${r.tightest < 1 ? 'Under 1 ft' : `${Math.round(r.tightest)} ft`}</dd></div></dl>
        <p class="plain">Lane ${esc(r.lane.id)} is ${Math.round(r.lane.width)} ft wide, ${q2.toFixed(1)} times your ${L} ft boat. ${verdict}${r.overhang > 3 ? ` Your stern sticks out ${r.overhang} ft, which leaves ${r.laneLeft} ft for everyone else.` : ''}</p>
        <p class="again">Bring in another</p>
        <div class="boats">${BOATS.map((b) => `<button type="button" class="btn ${b === L ? 'line' : ''}" data-len="${b}">${b} ft boat</button>`).join('')}</div>
        <button type="button" class="linkish" data-ashore>Step ashore and walk</button>`;
      result.hidden = false; node.hidden = true;
      result.querySelectorAll('[data-len]').forEach((b) => b.addEventListener('click', () => app.sail(Number(b.dataset.len))));
      result.querySelector('[data-ashore]').addEventListener('click', () => app.stepAshore());
      app.announce(`Berthed in ${mins(r.time)} with ${n} ${n === 1 ? 'touch' : 'touches'}.`);
      result.focus({ preventScroll: true });
      app.reflow();
    },
  };
}
