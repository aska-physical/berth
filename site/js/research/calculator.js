// The investor calculator exactly as docs/investor-pitch.md writes it, then the
// questions that document asks next: what moves the return, what published
// evidence does to it, and what a loan and a repair reserve leave over.

import { $, $$, trackFill, esc } from '../shared/ui.js';
import { CALC_DEFAULTS, CALC_RANGES } from '../model/reference.js';
import { calculate, sensitivity, withLoan, LOAN_DEFAULTS, money, moneyShort, pct } from '../model/finance.js';
import { verdict, estimate } from '../model/sizer.js';
import { chartTable, sources } from './chart.js';

// The number in what someone typed. No digits means no number, so the old value stays.
const num = (s) => (/\d/.test(s) ? Number(s.replace(/[^\d.]/g, '')) : NaN);
const usd = { show: (v) => money(v), read: (s) => num(s) * (/[\d.]\s*m(il(lion)?s?|l?n)?\b/i.test(s) ? 1e6 : /[\d.]\s*(k|thousand)\b/i.test(s) ? 1e3 : 1) };
// 0.85 typed without a % sign means 85%, where `fraction` says so
const share = (d = 0, fraction = (n) => n < 1) => ({ show: (v) => `${Number((v * 100).toFixed(d + 1))}%`, read: (s) => num(s) / (fraction(num(s)) && !s.includes('%') ? 1 : 100) });
const count = (unit = '') => ({ show: (v) => Math.round(v).toLocaleString('en-US') + unit, read: (s) => Math.round(num(s)) });
const LOAN_RANGES = { loanShare: { min: 0, max: 0.8 }, rate: { min: 0.02, max: 0.14 }, years: { min: 8, max: 30 }, reserveShare: { min: 0, max: 0.15 } };
const FIELDS = {
  spaces: count(), filled: share(0, (n) => n <= 1), rent: usd, other: usd, costShare: share(), build: usd,
  loanShare: share(), rate: share(1), years: count(' years'), reserveShare: share(0, (n) => n <= .15),
};
const LOW = Math.round(estimate().total.low / 1e5) * 1e5; // open coast, low case, rounded as it is shown

export function mountCalculator(root, pressure, saved = {}, onChange = () => {}) {
  const pick = (from, base) => Object.fromEntries(Object.keys(base).map((k) => [k, Number.isFinite(from?.[k]) ? from[k] : base[k]]));
  const calc = pick(saved.calc, CALC_DEFAULTS);
  const loan = pick(saved.loan, LOAN_DEFAULTS);
  const at = (k) => (k in calc ? calc : loan);
  const range = (k) => CALC_RANGES[k] || LOAN_RANGES[k];
  const put = (id, t) => { const e = document.getElementById(id); if (e && e.textContent !== t) e.textContent = t; };

  // ── fields ──
  const fields = [...$$('[data-k]', root), ...$$('[data-k]', pressure)].map((box) => {
    const k = box.dataset.k;
    const slide = $('input[type=range]', box);
    const typed = $('.typed', box);
    const warn = $('.field-note', box);
    const base = warn.textContent;
    const fill = trackFill(slide);
    const sync = (keepTyped) => {
      const v = at(k)[k];
      slide.value = v;
      slide.setAttribute('aria-valuetext', FIELDS[k].show(v));
      fill();
      if (!keepTyped) typed.value = FIELDS[k].show(v);
    };
    slide.addEventListener('input', () => { at(k)[k] = Number(slide.value); warn.textContent = base; warn.classList.remove('hit'); sync(); draw(); });
    typed.addEventListener('change', () => {
      const { min, max } = range(k);
      const v = typed.value.trim() === '' ? NaN : FIELDS[k].read(typed.value);
      const ok = Number.isFinite(v);
      const to = ok ? Math.min(max, Math.max(min, v)) : at(k)[k];
      const changed = !ok || Math.abs(to - v) > 1e-9;
      warn.textContent = !ok ? `${base}. That was not a number, so it stays at ${FIELDS[k].show(to)}.` : changed ? `${base}. Set to ${FIELDS[k].show(to)}.` : base;
      warn.classList.toggle('hit', changed);
      at(k)[k] = to; sync(); draw();
    });
    typed.addEventListener('keydown', (e) => { if (e.key === 'Enter') typed.blur(); });
    typed.addEventListener('focus', () => typed.select());
    return sync;
  });
  const setAll = (o) => { Object.assign(calc, o); fields.forEach((f) => f()); draw(); };

  $('#calc-bad', root).addEventListener('click', () => setAll(calc.filled === 0.6 ? { filled: CALC_DEFAULTS.filled } : { filled: 0.6 }));
  $('#calc-low', root).addEventListener('click', () => setAll(calc.build === LOW ? { build: CALC_DEFAULTS.build } : { build: LOW }));
  $('#calc-reset', root).addEventListener('click', () => setAll({ ...CALC_DEFAULTS }));
  $('#loan-reset', pressure).addEventListener('click', () => { Object.assign(loan, LOAN_DEFAULTS); fields.forEach((f) => f()); draw(); });

  // ── results ──
  let say;
  let saidOnce = false;
  function draw() {
    const c = calculate(calc);
    const pitch = calculate();
    const years = Number.isFinite(c.payback) ? `${c.payback.toFixed(1)} years` : 'Never';
    put('out-return', pct(c.returnOnBuild)); put('out-return-2', pct(c.returnOnBuild)); put('strip-return', pct(c.returnOnBuild)); put('strip-payback', years);
    put('out-boatrent', money(c.boatRent)); put('out-income', money(c.income)); put('out-running', money(c.running)); put('out-net', money(c.net));
    put('out-payback', years); put('out-perspace', money(c.buildPerSpace));
    const d = Math.round((c.returnOnBuild - pitch.returnOnBuild) * 1000) / 10;
    put('out-vs', Math.abs(d) < 0.05 ? 'These are the pitch figures.' : `${Math.abs(d).toFixed(1)} points ${d > 0 ? 'above' : 'below'} the pitch figures (${pct(pitch.returnOnBuild)}).`);
    put('out-low', pct(calculate({ ...calc, build: LOW }).returnOnBuild));
    $('#calc-bad', root).setAttribute('aria-pressed', String(calc.filled === 0.6));
    $('#calc-low', root).setAttribute('aria-pressed', String(calc.build === LOW));

    // money in, money out, on one scale
    const top = [4e6, 8e6, 12e6].find((t) => t >= c.income) || 12e6;
    for (const [id, v, name] of [['f-rent', c.boatRent, 'Berth rent'], ['f-other', c.other, 'Other income'], ['f-run', c.running, 'Running costs'], ['f-net', c.net, 'Net, before loan and tax']]) {
      const s = document.getElementById(id);
      s.style.width = `${(v / top) * 100}%`;
      s.dataset.tip = `${name}|${money(v)} a year|${pct(v / c.income, 0)} of income`;
      s.setAttribute('aria-label', `${name} ${money(v)} a year`);
      $('em', s).textContent = v / top > 0.09 ? moneyShort(v) : '';
      s.hidden = v <= 0;
    }
    put('flow-max', `$${top / 1e6}m`); put('flow-mid', `$${top / 2e6}m`);

    drawSwing(calc);
    drawLoan(c);
    clearTimeout(say);
    if (saidOnce) say = setTimeout(() => put('calc-live', `Return on build cost ${pct(c.returnOnBuild)}. Payback ${years}.`), 700);
    saidOnce = true;
    onChange({ calc: { ...calc }, loan: { ...loan } });
  }

  // ── which input moves the return most ──
  function drawSwing(base) {
    const s = sensitivity(base);
    const show = (k, v) => FIELDS[k].show(v);
    const table = (key, axis, caption) => {
      const rows = [...s.rows].sort((a, b) => b[key].swing - a[key].swing);
      return chartTable({
        caption, first: 'Input', axis, cols: ['Return'], cls: 'swing',
        refs: [{ v: s.mid, label: `Now ${pct(s.mid)}` }],
        rows: rows.map((r) => {
          const [a, b] = [Math.min(r[key].lo, r[key].hi), Math.max(r[key].lo, r[key].hi)];
          const R = CALC_RANGES[r.key];
          const what = key === 'range' ? `${show(r.key, R.min)} to ${show(r.key, R.max)}` : r.capped ? '10% down, or up to full' : '10% down or up';
          return { name: esc(r.name), sub: key === 'range' || r.capped ? what : '', mark: { lo: a, hi: b, tip: `${r.name}, ${what}|Return runs from ${pct(a)} to ${pct(b)}` }, cells: [`${pct(a)} to ${pct(b)}`] };
        }),
      });
    };
    const span = (key) => { const v = s.rows.flatMap((r) => [r[key].lo, r[key].hi]); return [Math.min(...v), Math.max(...v)]; };
    const nice = (lo, hi, step) => { const a = Math.max(0, Math.floor(lo / step) * step); const b = Math.ceil(hi / step) * step; const n = Math.round((b - a) / step); const k = Math.ceil(n / 5); return { min: a, max: a + Math.ceil(n / k) * k * step, ticks: Array.from({ length: Math.ceil(n / k) + 1 }, (_, i) => a + i * k * step), fmt: (v) => `${Math.round(v * 100)}%`, title: 'Return on build cost' }; };
    $('#swing-even', pressure).innerHTML = table('even', nice(...span('even'), 0.01), 'Return when each input moves by the same 10%, largest effect first');
    $('#swing-range', pressure).innerHTML = table('range', nice(...span('range'), 0.05), 'Return across the whole range the pitch tests, largest effect first');
    const rank = [...s.rows].sort((a, b) => b.even.swing - a.even.swing);
    const wide = [...s.rows].sort((a, b) => b.range.swing - a.range.swing);
    put('swing-title', rank[0].key === wide[0].key ? `${rank[0].name} moves the return most` : `${rank[0].name} moves the return most, step for step`);
  }

  // ── loan and reserve ──
  function drawLoan(c) {
    const l = withLoan(c, loan);
    const total = Math.max(c.net, l.reserve + l.service);
    const w = (v) => `${Math.max(0, (v / total) * 100)}%`;
    const short = l.cash < 0;
    const paid = Math.max(0, Math.min(l.service, l.afterReserve));
    for (const [id, v, name] of [['l-reserve', l.reserve, 'Repair reserve'], ['l-loan', paid, 'Loan payment covered'], ['l-cash', Math.abs(l.cash), short ? 'Short' : 'Left over']]) {
      const s = document.getElementById(id);
      s.style.width = w(v);
      s.hidden = v < 1;
      s.dataset.tip = `${name}|${money(v)} a year`;
      s.setAttribute('aria-label', `${name} ${money(v)} a year`);
      $('em', s).textContent = v / total > 0.12 ? moneyShort(v) : '';
    }
    $('#l-cash', pressure).classList.toggle('short', short);
    put('l-cash-key', short ? 'Short' : 'Left over');
    document.getElementById('l-cash-key').previousElementSibling.classList.toggle('short', short);
    put('out-debt', money(l.debt)); put('out-equity', money(l.equity)); put('out-service', money(l.service)); put('out-reserve', money(l.reserve));
    put('out-cash', short ? `${money(l.cash)}, short` : money(l.cash));
    put('out-cover', Number.isFinite(l.cover) ? `${l.cover.toFixed(2)} times` : 'No loan');
    put('out-breakeven', l.breakEvenFilled > 1 ? `${pct(l.breakEvenFilled, 0)}, more than full` : l.breakEvenFilled <= 0 ? 'Covered by other income' : `${pct(l.breakEvenFilled, 0)} filled`);
    put('out-onequity', l.equity > 0 ? pct(l.cashOnEquity).replace('-', '−') : 'None put in');
    put('loan-say', short
      ? `At ${pct(c.filled, 0)} filled this loan cannot be paid from the marina.`
      : `At ${pct(c.filled, 0)} filled the marina pays the loan and the reserve, with ${money(l.cash)} a year left over.`);
    const g = $('#fill-line', pressure);
    g.style.setProperty('--now', `${c.filled * 100}%`);
    g.style.setProperty('--even', `${Math.min(100, Math.max(0, l.breakEvenFilled * 100))}%`);
    put('fill-now', `${pct(c.filled, 0)} filled now`);
    put('fill-even', l.breakEvenFilled > 1 ? 'Cannot break even' : `Breaks even at ${pct(Math.max(0, l.breakEvenFilled), 0)}`);
    g.classList.toggle('bad', l.breakEvenFilled > c.filled);
    g.classList.toggle('flip', l.breakEvenFilled > 0.62);
  }

  drawEvidence($('#evidence-effect', pressure));
  fields.forEach((f) => f());
  draw();
}

/** One pitch input at a time, swapped for what published sources say. */
function drawEvidence(el) {
  const v = verdict();
  const R = (o) => calculate(o).returnOnBuild;
  const base = calculate();
  const lease = (g) => (base.net - g * base.boatRent) / base.build;
  const [calm, open] = [v.by.calm.low, v.by.open.mid];
  const rows = [
    ['Build cost', `${moneyShort(calm.build)} on calm water in the low case, to ${moneyShort(open.build)} on an open coast in the middle case`, calm.returnOnBuild, open.returnOnBuild, 'Our estimate, from published US unit prices.', ['elmwood-whole-marina-replacement-2023', 'clearwater-beach-marina-total-2024']],
    ['Running costs', '37% of income across 138 marinas under one owner, 43 to 45% at the closest match to our model, 54 to 63% at one public port', R({ costShare: 0.37 }), R({ costShare: 0.63 }), 'The 37% leaves out head-office costs. The pitch uses 38%.', ['opex-safe-harbor-2024', 'running-costs-port-denarau-2025', 'opex-port-of-edmonds-2024']],
    ['Monthly rent', 'Our mix at Miami-Dade rates, about $1,000 at the top, down to the Bay Area average, about $500', R({ rent: 1000 }), R({ rent: 500 }), 'Rents by the foot applied to our own mix of sizes. The pitch uses $850.', ['rent-miami-dade-2025', 'rent-puget-sound-2026', 'rent-bay-area-2023']],
    ['Rent for the water or land', '20 to 25% of berth rent paid to the owner, as four Southern California leases charge', lease(0.2), lease(0.25), 'The calculator leaves this out.', ['ground-rent-on-slips-california-2026']],
    ['Filled share', '85% average in Australia, 92% median in the United States', R({ filled: 0.92 }), R({ filled: 0.85 }), 'Established marinas. A new one starts lower. The pitch uses 85%.', ['occupancy-us-survey-2025', 'occupancy-staffing-australia-2025']],
  ];
  el.innerHTML = chartTable({
    caption: 'Return on build cost when one pitch input at a time is replaced by published evidence', first: 'Input',
    axis: { min: 0, max: 0.1, ticks: [0, 0.02, 0.04, 0.06, 0.08, 0.1], fmt: (n) => `${Math.round(n * 100)}%`, title: 'Return on build cost' },
    refs: [{ v: base.returnOnBuild, label: `Pitch ${pct(base.returnOnBuild)}` }], cols: ['Return'], cls: 'effect',
    rows: rows.map(([name, sub, a, b, eng, ev]) => ({ name: esc(name), sub: `${esc(sub)}. ${sources(ev)}`, eng: esc(eng), mark: { lo: Math.min(a, b), hi: Math.max(a, b), tip: `${name}|Return ${pct(Math.min(a, b))} to ${pct(Math.max(a, b))}|Pitch ${pct(base.returnOnBuild)}` }, cells: [`${pct(Math.min(a, b))} to ${pct(Math.max(a, b))}`] })),
  });
}
