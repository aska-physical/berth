// The investor calculator from docs/investor-pitch.md, exactly as written there,
// plus the questions that document asks but the simple calculator cannot answer.

import { CALC_DEFAULTS, CALC_RANGES, BANDS } from './reference.js';

/** The pitch calculator. Same formulas, same rounding, nothing hidden. */
export function calculate(input = {}) {
  const v = { ...CALC_DEFAULTS, ...input };
  const boatRent = v.spaces * v.filled * v.rent * 12;
  const income = boatRent + v.other;
  const running = income * v.costShare;
  const net = income - running;
  return {
    ...v, boatRent, income, running, net,
    returnOnBuild: net / v.build,
    payback: net > 0 ? v.build / net : Infinity,
    buildPerSpace: v.build / v.spaces,
  };
}

/**
 * Which input moves the return most? Two honest ways to ask it:
 * `even` nudges every input by the same 10%, `range` runs each input across the
 * whole range the pitch says it was tested over.
 */
export function sensitivity(base = {}) {
  const v = { ...CALC_DEFAULTS, ...base };
  const mid = calculate(v).returnOnBuild;
  const names = { filled: 'Filled share', rent: 'Monthly rent', other: 'Other income', costShare: 'Running-cost share', build: 'Build cost' };
  const at = (k, x) => calculate({ ...v, [k]: x }).returnOnBuild;
  const rows = Object.keys(names).map((k) => {
    const lo = at(k, v[k] * 0.9);
    const hi = at(k, Math.min(v[k] * 1.1, k === 'filled' ? 1 : Infinity));
    const r = CALC_RANGES[k];
    const capped = k === 'filled' && v.filled * 1.1 > 1; // a marina cannot be more than full
    return { key: k, name: names[k], capped, even: { lo, hi, swing: Math.abs(hi - lo) }, range: { lo: at(k, r.min), hi: at(k, r.max), swing: Math.abs(at(k, r.max) - at(k, r.min)) } };
  });
  return { mid, rows };
}

/** Level yearly payment on a loan. */
export function annuity(principal, rate, years) {
  if (principal <= 0) return 0;
  return rate === 0 ? principal / years : (principal * rate) / (1 - Math.pow(1 + rate, -years));
}

export const LOAN_DEFAULTS = { loanShare: 0.6, rate: 0.075, years: 20, reserveShare: 0.05 };

/** Adds a loan and a repair reserve to the simple model. Tax is still out. */
export function withLoan(calc, loan = {}) {
  const l = { ...LOAN_DEFAULTS, ...loan };
  const debt = calc.build * l.loanShare;
  const equity = calc.build - debt;
  const service = annuity(debt, l.rate, l.years);
  const reserve = calc.income * l.reserveShare;
  const afterReserve = calc.net - reserve;
  const cash = afterReserve - service;
  // Filled share at which cash after loan and reserve is exactly zero.
  const keep = 1 - calc.costShare - l.reserveShare;
  const needIncome = keep > 0 ? service / keep : Infinity;
  const breakEvenFilled = (needIncome - calc.other) / (calc.spaces * calc.rent * 12);
  return { ...l, debt, equity, service, reserve, afterReserve, cash, cover: service ? afterReserve / service : Infinity, cashOnEquity: equity ? cash / equity : 0, breakEvenFilled };
}

/** Rent needed to reach a target return, everything else held. */
export function rentFor(target, base = {}) {
  const v = { ...CALC_DEFAULTS, ...base };
  const income = (target * v.build) / (1 - v.costShare);
  return (income - v.other) / (v.spaces * v.filled * 12);
}

/** Filled share at which the return on build cost hits a target. */
export function filledFor(target, base = {}) {
  const v = { ...CALC_DEFAULTS, ...base };
  const income = (target * v.build) / (1 - v.costShare);
  return (income - v.other) / (v.spaces * v.rent * 12);
}

/**
 * "Every berth has to earn its place", taken literally. If the $850 average is
 * charged by boat length, what does each size of berth earn for the water it
 * uses? Water used = the berth, half the finger beside it, its share of the
 * main walk and its half of the fairway.
 */
export function berthYield({ rent = CALC_DEFAULTS.rent, factor = 1.5, bands = BANDS, mainWalk = 8 } = {}) {
  const boats = bands.reduce((t, b) => t + b.count, 0);
  const feet = bands.reduce((t, b) => t + b.count * b.slip, 0);
  const perFoot = (rent * boats) / feet; // $ per foot of boat per month
  return bands.map((b) => {
    const frontage = b.width + b.finger / 2;
    const depth = b.slip + mainWalk / 2 + (factor * b.slip) / 2;
    const water = frontage * depth;
    const monthly = perFoot * b.slip;
    return { ...b, perFoot, monthly, water, frontage, perSqFtYear: (monthly * 12) / water, perPierFoot: monthly / frontage };
  });
}

/** Move `n` berths from one size to another and re-price, same rate per foot. */
export function shiftMix(from, to, n, opts = {}) {
  const bands = BANDS.map((b) => ({ ...b, count: b.count + (b.id === from ? -n : 0) + (b.id === to ? n : 0) }));
  const base = berthYield(opts);
  const perFoot = base[0].perFoot;
  const sum = (list) => list.reduce((t, b) => t + b.count * b.slip * perFoot * 12 * CALC_DEFAULTS.filled, 0);
  const water = (list) => list.reduce((t, b) => t + b.count * base.find((q) => q.id === b.id).water, 0);
  return { bands, rentChange: sum(bands) - sum(BANDS), waterChange: water(bands) - water(BANDS) };
}

export const money = (n, digits = 0) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const moneyShort = (n) => {
  const a = Math.abs(n);
  const s = n < 0 ? '−$' : '$';
  if (a >= 1e6) return s + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.0$/, '') + 'm';
  if (a >= 1e3) return s + Math.round(a / 1e3) + 'k';
  return s + Math.round(a);
};
export const pct = (n, d = 1) => (n * 100).toFixed(d) + '%';
