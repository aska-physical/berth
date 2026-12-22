// The boat-size mix: how much water each berth takes, what it earns for that
// water and for its length of pier, and what changes if ten berths change size.
// Money and areas come from finance.js; widths and limits from checks.js.

import { BANDS, BAND, CALC_DEFAULTS, CALC_RANGES, HEADLINE } from '../model/reference.js';
import { berthYield, shiftMix, money } from '../model/finance.js';
import { GUIDE_WIDTH, flexLimit } from '../model/checks.js';
import { EV } from '../model/evidence.js';
import { esc, reducedMotion, trackFill } from '../shared/ui.js';
import { hull, dimArrow, r1, commas, statusMark } from './plan.js';

const FACTOR = 1.5, MOVE = 10;
const sqft = (n) => `${commas(Math.abs(n))} sq ft`;
const signed = (n, f) => (n < 0 ? '−' : '+') + f(Math.abs(n));
const HEADS = Object.fromEntries(BANDS.map((b) => [b.id, b.id === 's30' ? 'To 30 ft' : b.id === 's60' ? '51 ft +' : `${b.short} ft`]));

let uid = 0;

export function mountMix(el) {
  const id = `rdm${++uid}`;
  const st = { rent: CALC_DEFAULTS.rent, from: 's30', to: 's60', moved: false, out: false, hot: null };
  const flex = flexLimit();
  const opts = (sel) => BANDS.map((b) => `<option value="${b.id}"${b.id === sel ? ' selected' : ''}>${b.label}</option>`).join('');
  el.classList.add('rd', 'rd-mix');
  el.innerHTML = `
    <div class="rd-mix-main">
      <figure class="rd-line">
        <figcaption>One berth of each size, same scale</figcaption>
        <div class="rd-line-box" data-el="line"></div>
        <p class="soft small">The tinted block is all the water one berth uses: the berth, half the finger, its share of the walk and half the lane. Below it, each mark is one berth. <span data-el="ratio"></span></p>
      </figure>
      <div class="rd-earn">
        <h3 data-el="flip-h"></h3>
        <p data-el="flip-p"></p>
        <div class="rd-slide"><label for="${id}-r">Average rent a month <em>(test figure)</em></label><output class="num" data-el="rent"></output>
          <input type="range" id="${id}-r" min="${CALC_RANGES.rent.min}" max="${CALC_RANGES.rent.max}" step="${CALC_RANGES.rent.step}" value="${st.rent}"></div>
        <div class="rd-flip" data-el="flip"><div class="rd-tip" data-el="tip" hidden></div></div>
        <p class="soft small" data-el="assume"></p>
        <div class="rd-move">
          <h3>Move ten berths</h3>
          <p class="pick"><label>From <select data-sel="from">${opts(st.from)}</select></label> <label>to <select data-sel="to">${opts(st.to)}</select></label> <button type="button" class="btn" data-move></button></p>
          <div class="rd-result" data-el="result" aria-live="polite"></div>
        </div>
      </div>
    </div>
    <div class="rd-mix-sub">
      <div class="rd-flexd">
        <h3>Pull a flex finger</h3>
        <div class="rd-flex-row"><div data-el="flex"></div>
        <div><p data-el="flex-p" aria-live="polite"></p>
          <div class="eng rd-eng"><p>The lane rule alone would let ${flex.byFairway} ft in. The tighter limit is overhang: no more than 3 ft past the finger end.</p><p data-el="flex-e"></p>
          <ul class="rd-src"><li><a href="${esc(EV['overhang-newport-beach'].url)}" target="_blank" rel="noopener">${esc(EV['overhang-newport-beach'].publisher)}</a>, ${EV['overhang-newport-beach'].year}</li></ul></div>
          <button type="button" class="btn line" data-pull></button></div></div>
      </div>
      <div class="rd-widths">
        <h3>Are the berths wide enough?</h3>
        <p>Compared with California’s 2026 minimum widths. Motor boats are wider than sailing boats of the same length.</p>
        <div class="rd-wtx"><table class="rd-wt"><caption class="sr">Berths by boat length, with the width drawn against California’s 2026 minimum for motor and sailing boats</caption>
          <thead><tr><th scope="col">Boat length</th><th scope="col" class="n">Berths</th><th scope="col" class="n">Drawn</th><th scope="col" class="ruler" aria-hidden="true"><span class="kd">drawn</span><span class="kp">motor</span><span class="ks">sail</span></th><th scope="col" class="n">Motor</th><th scope="col" class="n">Sail</th><th scope="col">Result</th></tr></thead>
          <tbody data-el="rows"></tbody></table></div>
        <ul class="rd-src eng">${[['berth-width-california-power', 'motor boat widths'], ['berth-width-california-sail', 'sailing boat widths'], ['berth-width-as3962', 'a second table']].map(([k, what]) => `<li><a href="${esc(EV[k].url)}" target="_blank" rel="noopener">${esc(EV[k].publisher)}: ${what}</a>, ${EV[k].year}</li>`).join('')}</ul>
      </div>
    </div>
    <p class="concept rd-concept">Concept only. The mix, the rent and the lane rule are test figures, to be replaced with local ones.</p>`;
  const part = (n) => el.querySelector(`[data-el="${n}"]`);
  const line = part('line'), flip = part('flip'), tip = part('tip');

  const shift = () => shiftMix(st.from, st.to, MOVE, { rent: st.rent });
  const counts = () => Object.fromEntries((st.moved ? shift().bands : BANDS).map((b) => [b.id, b.count]));

  // ── The five berths, hung from one pier ────────────────────────
  let lineW = 0, G = null;
  function drawLine() {
    const W = line.clientWidth; if (!W) return;
    lineW = W;
    const Y = berthYield({ rent: st.rent });
    const gap = 5, total = Y.reduce((t, b) => t + b.frontage, 0) + gap * 4 + 7;
    const s = W / total, top = 30, walk = 4 * s, y0 = top + walk;
    const deep = Math.max(...Y.map((b) => b.slip * 1.75));
    const capY = y0 + deep * s + 34, tick = 11.5, rows = 8;
    let x = 1, art = '';
    G = { s, cols: {}, capY: capY + 26, tick };
    for (const b of Y) {
      const w = b.frontage * s, bx = x * s, slot = b.width * s, len = b.slip * s, lane = b.slip * 0.75 * s, cx = bx + slot / 2;
      const boatL = b.slip * 0.92, beam = Math.min(b.width - 2.4, boatL * 0.335);
      art += `<g class="col" data-band="${b.id}">
        <rect class="fp" x="${bx}" y="${top}" width="${w}" height="${walk + len + lane}"/>
        <rect class="lanehalf" x="${bx}" y="${y0 + len}" width="${w}" height="${lane}"/>
        <path class="slot2" d="M${bx} ${y0}V${y0 + len}H${bx + slot}V${y0}"/>
        <rect class="fing" x="${bx + slot}" y="${y0}" width="${(b.finger / 2) * s}" height="${len}"/>
        <g transform="translate(${cx} ${y0 + (boatL / 2 + 1) * s}) scale(${s})"><path class="boat2" d="${hull(0, 0, boatL, beam, 'n')}"/><path class="cab" d="${hull(0, boatL * 0.08, boatL * 0.46, beam * 0.58, 'n')}"/></g>
        <text x="${bx + w / 2}" y="${top - 11}" class="len">${W > 440 ? HEADS[b.id] : b.short}</text>
        <text x="${bx + w / 2}" y="${y0 + len + lane / 2 - 1}" class="area">${commas(b.water)}</text><text x="${bx + w / 2}" y="${y0 + len + lane / 2 + 13}" class="unit">sq ft</text>
        <text x="${bx + w / 2}" y="${capY + 14}" class="cnt" data-cnt="${b.id}"></text>
        <text x="${bx + w / 2}" y="${y0 + len + lane + 17}" class="dimw">${b.width} × ${b.slip}</text>
      </g>`;
      G.cols[b.id] = { x: bx, w };
      x += b.frontage + gap;
    }
    const H = G.capY + rows * tick + 6;
    const pitch = Math.min(...Object.values(G.cols).map((c) => c.w)) / 10;
    G.pitch = Math.min(pitch, 7.2);
    line.innerHTML = `<svg class="rd-lineup" viewBox="0 0 ${W} ${H}" style="height:${H}px" role="img" aria-label="${esc(Y.map((b) => `${b.label}: berth ${b.width} by ${b.slip} ft, ${commas(b.water)} square feet of water`).join('. '))}">
      <rect class="walk2" x="0" y="${top}" width="${W}" height="${walk}"/>${art}
      <g class="marks">${Array.from({ length: HEADLINE.inWater }, (_, i) => `<rect data-i="${i}" width="${r1(Math.max(2, G.pitch * 0.62))}" height="8.6" rx="1.4"/>`).join('')}</g></svg>`;
    line.querySelectorAll('.col').forEach((c) => { c.addEventListener('pointerenter', () => heat(c.dataset.band)); c.addEventListener('pointerleave', () => heat(null)); });
    drawMarks(true);
    const a = Y[0], z = Y[Y.length - 1];
    part('ratio').textContent = `One ${HEADS.s60.replace(' +', '')} berth takes the water of ${r1(z.water / a.water)} small ones.`;
  }
  // The same 240 marks always; ten of them change column when berths move
  function drawMarks(quick) {
    if (!G) return;
    const marks = [...line.querySelectorAll('.marks rect')], n = counts();
    let i = 0; const spare = [], place = {};
    for (const b of BANDS) { const own = marks.slice(i, i + b.count); i += b.count; place[b.id] = own; if (st.moved && b.id === st.from) spare.push(...own.splice(b.count - MOVE)); }
    if (st.moved) place[st.to].push(...spare);
    for (const b of BANDS) {
      const c = G.cols[b.id], x0 = c.x + (c.w - 10 * G.pitch) / 2;
      place[b.id].forEach((m, k) => {
        m.style.transition = quick || reducedMotion() ? 'none' : `transform .7s ${((k % 10) * 22) / 1000}s cubic-bezier(.4,0,.2,1)`;
        m.style.transform = `translate(${r1(x0 + (k % 10) * G.pitch)}px, ${r1(G.capY + Math.floor(k / 10) * G.tick)}px)`;
        m.classList.toggle('went', spare.includes(m));
      });
      line.querySelector(`[data-cnt="${b.id}"]`).textContent = n[b.id];
      line.querySelector(`[data-cnt="${b.id}"]`).classList.toggle('changed', n[b.id] !== b.count);
    }
  }

  // ── Two charts, one order each, joined so the flip shows ───────
  function drawFlip() {
    const W = flip.clientWidth; if (!W) return;
    const Y = berthYield({ rent: st.rent }), wide = W >= 520;
    const row = 38, bar = 20, lab = 62, val = 58, head = 46;
    const defs = [{ k: 'perSqFtYear', t: 'Per sq ft of water', u: 'a year', f: (n) => money(n, 2), c: 'c1' }, { k: 'perPierFoot', t: 'Per foot of pier', u: 'a month', f: (n) => money(n, 2), c: 'c2' }];
    const link = 54, pw = wide ? (W - link) / 2 : W, blockH = head + row * 5 + 8;
    let art = ''; const at = [{}, {}];
    defs.forEach((d, i) => {
      const ox = wide ? i * (pw + link) : 0, oy = wide ? 0 : i * (blockH + 22);
      const list = [...Y].sort((a, b) => b[d.k] - a[d.k]), max = list[0][d.k], span = pw - lab - val;
      art += `<text class="ch" x="${ox}" y="${oy + 14}">${d.t}</text><text class="cu" x="${ox}" y="${oy + 32}">${d.u}</text><path class="base" d="M${ox + lab} ${oy + head - 2}V${oy + head + row * 5 - 6}"/>`;
      list.forEach((b, k) => {
        const y = oy + head + k * row, w = Math.max(4, (b[d.k] / max) * span);
        at[i][b.id] = y + bar / 2 + 4;
        art += `<g class="r ${d.c}" data-band="${b.id}" tabindex="0" role="img" aria-label="${esc(`${b.label}: ${d.f(b[d.k])} ${d.t.toLowerCase()} ${d.u}`)}"><rect class="hitr" x="${ox}" y="${y - 5}" width="${pw}" height="${row}"/><text class="rl" x="${ox}" y="${y + bar / 2 + 9}">${HEADS[b.id]}</text><path class="b" d="M${ox + lab} ${y + 4}h${r1(w - 4)}q4 0 4 4v${bar - 8}q0 4 -4 4h${r1(-(w - 4))}z"/><text class="rv" x="${ox + lab + w + 7}" y="${y + bar / 2 + 9}">${d.f(b[d.k])}</text></g>`;
      });
    });
    if (wide) art = `<g class="links">${Y.map((b) => `<path data-band="${b.id}" d="M${pw - 4} ${at[0][b.id]}C${pw + link * 0.5} ${at[0][b.id]} ${pw + link * 0.42} ${at[1][b.id]} ${pw + link - 8} ${at[1][b.id]}"/>`).join('')}</g>` + art;
    const H = wide ? blockH : blockH * 2 + 22;
    flip.querySelector('svg')?.remove();
    flip.insertAdjacentHTML('afterbegin', `<svg class="rd-flipc" viewBox="0 0 ${W} ${H}" style="height:${H}px" role="group" aria-label="Two bar charts of the five berth sizes. The order in the first is the reverse of the order in the second.">${art}</svg>`);
    flip.querySelectorAll('.r').forEach((g) => {
      const on = () => heat(g.dataset.band, g), off = () => heat(null);
      g.addEventListener('pointerenter', on); g.addEventListener('pointerleave', off); g.addEventListener('focus', on); g.addEventListener('blur', off);
    });
  }
  function heat(band, g) {
    st.hot = band;
    el.classList.toggle('hot', !!band);
    el.querySelectorAll('[data-band]').forEach((n) => n.classList.toggle('on', n.dataset.band === band));
    tip.hidden = !g;
    if (!g) return;
    const b = berthYield({ rent: st.rent }).find((k) => k.id === band);
    tip.innerHTML = `<b>${money(b.monthly)} a month</b><span>${b.label}, ${sqft(b.water)} of water, ${r1(b.frontage)} ft of pier</span>`;
    const r = g.querySelector('.b').getBBox(), W = flip.clientWidth;
    tip.style.transform = `translate(${Math.max(0, Math.min(W - tip.offsetWidth, r.x + 10))}px, ${r.y - tip.offsetHeight - 8}px)`;
  }

  function words() {
    const Y = berthYield({ rent: st.rent }), a = Y[0], z = Y[4];
    const more = (p, q) => `${Math.round((p / q - 1) * 100)}%`;
    part('rent').textContent = money(st.rent);
    part('flip-h').textContent = 'Every berth has to earn its place. The order depends on what is scarce.';
    part('flip-p').innerHTML = `The smallest berth earns ${more(a.perSqFtYear, z.perSqFtYear)} more than the largest for each square foot of water. The largest earns ${more(z.perPierFoot, a.perPierFoot)} more for each foot of pier. Short of water, favour small boats. Short of dock, large ones.`;
    part('assume').innerHTML = `Assumes rent is charged by boat length, at a ${money(st.rent)} average. That is ${money(a.perFoot, 2)} a foot a month.<span class="eng"> Water per berth = (width + half a finger) × (length + half the 8 ft walk + half a ${FACTOR}&nbsp;× lane). Pier frontage = width + half a finger.</span>`;
    const same = st.from === st.to, r = shift(), btn = el.querySelector('[data-move]');
    btn.textContent = st.moved ? 'Put them back' : 'Move ten';
    btn.disabled = same;
    const base = Y.reduce((t, b) => t + b.count * b.water, 0), yearly = HEADLINE.inWater * CALC_DEFAULTS.filled * st.rent * 12;
    const res = part('result');
    if (same) res.innerHTML = '<p>Pick two different sizes.</p>';
    else if (!st.moved) res.innerHTML = `<dl><div><dt>Rent a year</dt><dd class="num">${money(yearly)}</dd></div><div><dt>Water used by berths and lanes</dt><dd class="num">${sqft(base)}</dd></div></dl><p class="soft">240 berths, 85% filled.</p>`;
    else {
      const per = Math.abs(r.rentChange / r.waterChange), avg = yearly / base;
      res.innerHTML = `<dl><div><dt>Rent a year</dt><dd class="num">${signed(r.rentChange, money)}</dd></div><div><dt>Water</dt><dd class="num">${signed(r.waterChange, sqft)}</dd></div></dl>
        <p>${r.waterChange > 0 ? `Each extra square foot brings in ${money(per, 2)} a year. The marina averages ${money(avg, 2)}, so this only pays if there is water to spare.` : `Each square foot you free costs ${money(per, 2)} a year in rent. The marina averages ${money(avg, 2)}, so refill the space with small berths and you come out ahead.`}</p>
        <p class="eng rd-eng">${Math.round(Math.abs(r.waterChange) / 435.6) / 100} acres. ${money(Math.abs(r.rentChange))} is ${r1((Math.abs(r.rentChange) / yearly) * 100)}% of berth rent. Same rate per foot, 85% filled, pier length left to follow.</p>`;
    }
    part('flex-e').textContent = `One wide boat replaces two rents, so it has to pay for both: ${money(2 * a.monthly)} a month at these figures, before any charge for the missing finger.`;
    part('rows').innerHTML = rows();
  }

  // ── Widths against guidance ────────────────────────────────────
  function rows() {
    const n = counts(), lo = 10, hi = 23, X = (w) => ((w - lo) / (hi - lo)) * 100;
    return BANDS.map((b) => {
      const p = GUIDE_WIDTH.power[b.id], s = GUIDE_WIDTH.sail[b.id], short = p - b.width;
      return `<tr><th scope="row">${b.label}</th><td class="n">${n[b.id]}</td><td class="n"><strong>${b.width} ft</strong></td>
        <td class="ruler" aria-hidden="true"><svg viewBox="0 0 100 26" preserveAspectRatio="none"><path class="rb" d="M0 13H100"/><path class="rd" d="M0 13H${X(b.width)}"/></svg><i class="tp" style="left:${X(p)}%"></i><i class="ts" style="left:${X(s)}%"></i></td>
        <td class="n">${p} ft</td><td class="n">${s} ft</td><td class="res"><div>${statusMark(short > 0 ? 'tight' : 'pass')}<span class="fulltxt">${short > 0 ? `${short} ft narrow for motor boats` : b.width > p ? `${b.width - p} ft to spare` : 'Holds'}</span><span class="shorttxt" aria-hidden="true">${short > 0 ? 'Narrow' : 'Holds'}</span></div></td></tr>`;
    }).join('') + `<tr class="tot"><th scope="row">Total</th><td class="n">${Object.values(n).reduce((t, k) => t + k, 0)}</td><td colspan="5"></td></tr>`;
  }

  // ── Flex finger ────────────────────────────────────────────────
  const F = { w: BAND.s30.width, f: BAND.s30.finger, l: BAND.s30.slip };
  function drawFlex() {
    const full = flex.width, x0 = 0, xa = F.f / 2, fx = xa + F.w, xb = fx + F.f, x1 = xb + F.w; // berth edges
    const t = (x, y, s, c = '', a = 'middle') => `<text x="${x}" y="${y}" class="${c}" text-anchor="${a}">${s}</text>`;
    const cat = (cx, y, len, beam) => { const h = beam * 0.24; return `${`<path class="boat2" d="${hull(cx - beam / 2 + h / 2, y + len / 2, len, h, 'n')}${hull(cx + beam / 2 - h / 2, y + len / 2, len, h, 'n')}M${cx - beam / 2 + h * 0.4} ${y + len * 0.3}H${cx + beam / 2 - h * 0.4}V${y + len * 0.86}H${cx - beam / 2 + h * 0.4}Z"/>`}<path class="cab" d="M${cx - beam * 0.28} ${y + len * 0.4}Q${cx} ${y + len * 0.3} ${cx + beam * 0.28} ${y + len * 0.4}V${y + len * 0.68}H${cx - beam * 0.28}Z"/>`; };
    const boat = (cx) => `<path class="boat2" d="${hull(cx, 15.5, 27, 9.2, 'n')}"/><path class="cab" d="${hull(cx, 17.5, 12.5, 5.4, 'n')}"/>`;
    part('flex').innerHTML = `<svg class="rd-flexs" viewBox="-11 -9 50 58" role="img" aria-label="Two 12 ft berths with a removable finger between them. Without the finger they make one berth ${full} ft wide and still ${F.l} ft long.">
      <rect class="basin2" x="-11" y="-9" width="50" height="58"/>
      <rect class="walk2" x="-11" y="-8" width="50" height="8"/><rect class="fing" x="${x0 - 2}" y="0" width="4" height="${F.l}"/><rect class="fing" x="${x1}" y="0" width="4" height="${F.l}"/>
      <g class="fl-boats"><g>${boat(xa + F.w / 2)}</g><g>${boat(xb + F.w / 2)}</g></g>
      <g class="fl-cat">${cat((xa + x1) / 2, 0.8, flex.longest - 1, 19)}</g>
      <g class="fl-finger" data-pull><rect class="flexf" x="${fx}" y="0.2" width="${F.f}" height="${F.l}"/><path class="bolt" d="M${fx + 0.9} 1.4h.01M${fx + 3.1} 1.4h.01"/></g>
      <path class="over" d="M-6 ${flex.longest}H34"/><path class="end" d="M-6 ${F.l}H34"/>
      <g class="d-two">${`<path class="dim" d="${dimArrow(xa, 38, fx, 38, 1.3)}"/><path class="dim" d="${dimArrow(xb, 38, x1, 38, 1.3)}"/>`}${t(xa + F.w / 2, 42, `${F.w} ft`)}${t(xb + F.w / 2, 42, `${F.w} ft`)}</g>
      <g class="d-one"><path class="dim" d="${dimArrow(xa, 38, x1, 38, 1.3)}"/>${t((xa + x1) / 2, 42, `${full} ft wide`)}</g>
      <path class="dim" d="${dimArrow(-6, 0.3, -6, F.l, 1.3)}"/><g transform="translate(-7.2 15) rotate(-90)">${t(0, 0, `${F.l} ft`)}</g>
      ${t(39 - 1, 35.7, `${Math.round(flex.longest)} ft limit`, 'lim', 'end')}</svg>`;
  }
  function pull(v) {
    st.out = v;
    part('flex').classList.toggle('out', v);
    const b = el.querySelector('.rd-flexd button[data-pull]');
    b.textContent = v ? 'Put the finger back' : 'Pull the finger';
    part('flex-p').innerHTML = v
      ? `<strong>One berth, ${flex.width} ft wide.</strong> It is still ${F.l} ft long. The longest boat it takes is about ${Math.round(flex.longest)} ft. Wide, not long: right for a catamaran, no use to a bigger yacht.`
      : `<strong>Two berths, ${F.w} ft each.</strong> ${HEADLINE.flexFingers} of the fingers on Pier A unbolt. Take one out and see what you get.`;
  }

  el.querySelector(`#${id}-r`).addEventListener('input', (e) => { st.rent = +e.target.value; e.target.setAttribute('aria-valuetext', `${money(st.rent)} a month`); words(); drawFlip(); });
  trackFill(el.querySelector(`#${id}-r`));
  el.addEventListener('change', (e) => { const k = e.target.dataset?.sel; if (!k) return; st[k] = e.target.value; if (st.from === st.to) st.moved = false; words(); drawMarks(); });
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-move]')) { st.moved = !st.moved; words(); drawMarks(); }
    if (e.target.closest('[data-pull]')) pull(!st.out);
  });
  const relay = () => { drawLine(); drawFlip(); };
  new ResizeObserver(() => { if (line.clientWidth !== lineW) relay(); }).observe(el);
  document.addEventListener('viewchange', () => words());
  drawFlex(); pull(false); words(); relay();
}
