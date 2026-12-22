// The slip for one part of the marina: what it is, the thing to try there, and
// what the layout check says about it.

import { STATION } from '../model/stations.js';
import { STATUS } from '../model/checks.js';
import { berthYield, money } from '../model/finance.js';
import { flag, proofChip } from '../shared/ui.js';
import { el, esc, CLOSE, makeSheet } from './ui-kit.js';
import { createTraces, flexDrawing } from './ui-draw.js';
import { legendHTML, LENS } from './ui-lens.js';
import { opensIn } from './orbit.js';

const small = berthYield().find((b) => b.id === 's30');
const RANK = { change: 0, tight: 1, site: 2, pass: 3 };

let evidence = null;
const loadEvidence = () => (evidence ||= import('../model/evidence.js').then((m) => Object.fromEntries(m.EVIDENCE.map((e) => [e.id, e]))).catch(() => ({})));

/** What each action does, says and shows. on(state) says whether it is running. */
const ACTIONS = {
  storm: {
    on: (s) => s.storm > 0.5,
    run: (app, act, on) => app.set({ storm: on ? 0 : 1 }),
    say: (on) => (on ? 'The sea is calm again.' : 'A storm is coming in. The outside swell grows. The berths stay nearly still.'),
    show: (app) => createTraces(app.world),
  },
  lens: {
    on: (s, act) => s.lens === act.lens,
    run: (app, act, on) => app.setLens(on ? null : act.lens, { quiet: true, lend: true }),
    say: (on, act) => (on ? 'Lens off.' : LENS[act.lens].said),
    show: (app, act) => ({ node: el(legendHTML(act.lens)) }),
  },
  fingers: {
    on: (s) => s.fingersOut > 0.5,
    run: (app, act, on) => app.set({ fingersOut: on ? 0 : 1 }),
    say: (on) => (on ? 'Twenty fingers back. Twenty wide berths become forty small ones.' : 'Twenty fingers out. Forty small berths become twenty wide ones.'),
    show: () => ({
      node: el(`<div class="flex-out"><div data-fig></div><p class="finding">One wide boat takes the place of two rents, so it has to pay for both: about ${money(small.monthly * 2)} a month instead of ${money(small.monthly)}.</p></div>`),
    }),
    always: true,
  },
  hour: {
    on: (s, act) => Math.abs(s.hour - act.hour) < 0.3,
    run: (app, act, on) => app.set({ hour: on ? 18.7 : act.hour }),
    say: (on) => (on ? 'Back to evening.' : 'Night. Look for the edge lights along the walks and the red and green lights at the entrance.'),
    show: () => ({ node: el('<p class="finding">Low lights mark every edge you could step off. The entrance shows red and green, so a boat can find it in the dark.</p>') }),
  },
  helm: { on: () => false, run: (app) => app.go('helm', { length: 40 }) },
  phase: { on: () => false, run: (app) => app.showPhases() },
  launch: { on: () => false, run() {}, show: (app) => createPhone(app), always: true, noButton: true },
};

/** A small phone slip: the owner's end of a dry-stack launch, with the live stage from the yard. */
function createPhone(app) {
  const node = el(`<div class="phone">
    <div class="phone-top"><span>Berth</span><span class="num">Dry stack</span></div>
    <p class="phone-say">Your boat is on the rack. Ready when you are.</p>
    <div class="phone-bar" role="progressbar" aria-label="Launch" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></div>
    <button type="button" class="phone-go">Launch my boat</button>
  </div>`);
  const say = node.querySelector('.phone-say'), bar = node.querySelector('.phone-bar'), go = node.querySelector('.phone-go');
  let was = '', sent = 0;
  go.addEventListener('click', () => {
    const early = app.world.state.phase < 2;
    app.set({ phase: Math.max(2, app.world.state.phase), launch: app.world.state.launch + 1 });
    sent = performance.now();
    app.announce(`${early ? 'Phase 2 is built. ' : ''}Launch booked. Watch the forklift at the dry stack.`);
    app.followLaunch();
    setTimeout(() => node.scrollIntoView({ block: 'nearest', behavior: app.world.state.motion ? 'smooth' : 'auto' }), 320); // once a phone's sheet has settled
  });
  return {
    node,
    update() {
      const s = app.world.modules.works?.launchState?.();
      if (!s) return;
      const waiting = sent && !s.running && s.progress < 1 && performance.now() - sent < 1500;
      const early = app.world.state.phase < 2 && !s.running; // no racks yet, so no boat on them
      const text = early ? 'The dry stack comes in Phase 2.' : s.running ? s.stage : waiting ? 'Booked. The yard has your call.' : s.progress >= 1 ? `${s.stage}. Step aboard.` : 'Your boat is on the rack. Ready when you are.';
      const share = early ? 0 : s.progress, pc = Math.round(share * 100);
      if (text !== was) {
        was = text; say.textContent = text;
        if (s.running || pc >= 100) app.announce(text);
      }
      node.classList.toggle('busy', s.running || waiting);
      go.disabled = s.running || waiting;
      go.textContent = early ? 'Build Phase 2 and launch' : s.running || waiting ? 'On its way' : s.progress >= 1 ? 'Launch it again' : 'Launch my boat';
      bar.setAttribute('aria-valuenow', pc);
      bar.firstElementChild.style.transform = `scaleX(${share})`;
    },
  };
}

const checkHTML = (c) => {
  const st = STATUS[c.status];
  return `<details class="chk" data-s="${c.status}" data-id="${c.id}">
    <summary><span class="st"><i aria-hidden="true">${st.icon}</i>${st.label}</span><span class="chk-name">${esc(c.name)}</span><span class="chk-val">${esc(c.value)}</span></summary>
    <p>${esc(c.plain)}</p>${c.fix ? `<p><b>What to do.</b> ${esc(c.fix)}</p>` : ''}
    <div class="eng"><p><b>Guidance asks for.</b> ${esc(c.need)}.</p><p>${esc(c.eng)}</p><ul class="srcs" data-src="${c.evidence.join(',')}"></ul></div>
  </details>`;
};

export function createStation(host, app) {
  const node = el('<section class="slip station" id="station" tabindex="-1" hidden aria-labelledby="station-name"><div class="slip-scroll"></div></section>');
  host.append(node);
  const body = node.querySelector('.slip-scroll');
  const sheet = makeSheet(node, { start: 'half' });
  let st = null, live = null, actBtn = null, actNote = null, region = null, range = null, settle = 0;

  function setSources() {
    if (document.documentElement.dataset.view !== 'engineering' || node.hidden) return;
    node.querySelectorAll('.chk').forEach((d) => (d.open = true));
    const lists = [...node.querySelectorAll('.srcs:empty')].filter((u) => u.dataset.src);
    if (lists.length) loadEvidence().then((E) => lists.forEach((u) => {
      u.innerHTML = u.dataset.src.split(',').map((id) => E[id]).filter((e, i, all) => e && all.findIndex((q) => q?.url === e.url && q.source === e.source) === i).map((e) => `<li><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.source)}</a>, ${esc(e.publisher)}, ${esc(e.year)}</li>`).join('');
    }));
  }
  document.addEventListener('viewchange', (e) => { if (e.detail === 'plain') node.querySelectorAll('.chk').forEach((d) => (d.open = false)); setSources(); }, { signal: app.signal });

  /** Run the check again for a new tide range. Rows stay open, keep their place and keep their sources. */
  function recheck() {
    if (node.hidden) return;
    const now = Object.fromEntries(app.checks().map((c) => [c.id, c]));
    node.querySelectorAll('.chk').forEach((row) => {
      const next = el(checkHTML(now[row.dataset.id])), [head, ...rest] = row.children;
      next.querySelector('.srcs').replaceWith(row.querySelector('.srcs'));
      row.dataset.s = next.dataset.s;
      head.innerHTML = next.firstElementChild.innerHTML;
      rest.forEach((n) => n.remove());
      row.append(...[...next.children].slice(1));
    });
  }
  function sync(state) {
    if (!st) return;
    syncAction(state);
    const built = opensIn(app.layout, st.id) <= state.phase;
    node.querySelector('.later').hidden = built;
    const open = node.querySelector('[data-berth]'); if (open) open.hidden = !built;
    if (range === state.tideRange) return;
    range = state.tideRange;
    clearTimeout(settle); settle = setTimeout(recheck, 250); // once the slider rests
  }

  function syncAction(state) {
    if (!st?.act) return;
    const a = ACTIONS[st.act.kind], on = a.on(state, st.act);
    if (actBtn) {
      actBtn.textContent = on ? st.act.off || st.act.label : st.act.label;
      actBtn.setAttribute('aria-pressed', String(on));
      if (!st.act.off) actBtn.removeAttribute('aria-pressed');
    }
    if (actNote) actNote.hidden = on || !st.act.note;
    if (region) { region.hidden = !(on || a.always); region.querySelector('.flex-fig')?.classList.toggle('out', on); }
  }

  return {
    node, sheet,
    get id() { return node.hidden ? null : st?.id; },
    show(id, { from = 'orbit' } = {}) {
      st = STATION[id];
      if (!st) return;
      const checks = app.checks().filter((c) => st.checks.includes(c.id)).sort((a, b) => RANK[a.status] - RANK[b.status]);
      const act = st.act && ACTIONS[st.act.kind];
      body.innerHTML = `
        <header class="slip-head">${st.pier ? flag(st.pier) : ''}<h2 id="station-name" class="${st.water ? 'wet' : 'dry'}">${esc(st.name)}</h2><button type="button" class="x" aria-label="Close">${CLOSE}</button></header>
        <p class="later finding" hidden>Not built yet. It comes in Phase 2.</p>
        <p class="plain">${esc(st.plain)}</p>
        <dl class="facts">${st.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd class="num">${esc(v)}</dd></div>`).join('')}</dl>
        ${act ? `<div class="act">${act.noButton ? `<h3>${esc(st.act.label)}</h3>` : `<button type="button" class="btn">${esc(st.act.label)}</button>`}${st.act.note ? `<p class="act-note">${esc(st.act.note)}</p>` : ''}<div class="act-region"></div></div>` : ''}
        ${st.pier ? '<button type="button" class="btn line" data-berth>Open a berth on this pier</button>' : ''}
        <div class="eng eng-notes"><h3>For the engineer</h3><ul>${st.eng.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
        ${checks.length ? `<h3 class="chk-title">What our layout check says</h3><div class="chks">${checks.map(checkHTML).join('')}</div>` : ''}
        <footer class="slip-foot">${proofChip(st.proof)}<a href="research.html#${st.link}">Read the research</a>${from === 'walk' ? '<button type="button" class="linkish" data-fly>See it from the air</button>' : ''}</footer>`;
      body.querySelector('.x').addEventListener('click', () => app.close('station'));
      body.querySelector('[data-fly]')?.addEventListener('click', () => app.fly(st.id));
      body.querySelector('[data-berth]')?.addEventListener('click', (e) => app.openBerth(app.layout.berths.find((b) => b.pier === st.pier).id, { fly: true, byKey: e.detail === 0 }));
      actBtn = body.querySelector('.act > .btn'); actNote = body.querySelector('.act-note'); region = body.querySelector('.act-region');
      live = act?.show?.(app, st.act) || null;
      if (live) { region.append(live.node); region.querySelector('[data-fig]')?.append(flexDrawing()); }
      actBtn?.addEventListener('click', () => {
        const on = act.on(app.world.state, st.act);
        const words = act.say?.(on, st.act);
        act.run(app, st.act, on);
        if (words) app.announce(words);
        if (!on && region && !region.hidden) region.scrollIntoView({ block: 'nearest', behavior: app.world.state.motion ? 'smooth' : 'auto' });
      });
      body.scrollTop = 0;
      node.hidden = false;
      range = app.world.state.tideRange; // the rows above were written for it
      sync(app.world.state);
      setSources();
    },
    hide() { node.hidden = true; live = null; },
    sync,
    update(dt) { if (!node.hidden && region && !region.hidden) live?.update?.(dt); },
  };
}
