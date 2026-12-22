// The picture behind the words whenever the live marina is not there: while it
// loads, on machines without WebGL, with reduced motion and with data saving.
// One picture per leg of the flight, cross-faded as its leg arrives. The same
// pictures sit in the page itself, so this file is an improvement, not a need.

export function createStills({ root, stage, instant = false }) {
  const legs = [...root.querySelectorAll('.leg')].map((el) => ({ el, src: el.querySelector('.still img') }));
  // The page's own picture may not have loaded yet, so read which file it would pick.
  const file = (img) => { const s = img.parentElement.querySelector('source'); return s && matchMedia(s.media).matches ? s.srcset : img.getAttribute('src'); };
  const deck = document.createElement('div');
  deck.className = 'deck';
  deck.setAttribute('aria-hidden', 'true');
  stage.append(deck);
  let now = null, on = true, z = 1, ticking = false;

  function show(leg) {
    if (leg === now) return;
    now = leg;
    if (!leg.copy) { leg.copy = new Image(); leg.copy.alt = ''; leg.copy.decoding = 'async'; leg.copy.src = file(leg.src); }
    const img = leg.copy;
    const put = () => {
      if (now !== leg) return;
      img.style.zIndex = ++z;
      if (!img.isConnected) deck.append(img);
      if (instant || !deck.dataset.shown) img.style.transition = 'none';
      deck.dataset.shown = '1';
      img.getBoundingClientRect(); // start from clear, then fade
      img.classList.add('on');
      for (const o of legs) if (o !== leg && o.copy) setTimeout(() => { if (now === leg) o.copy.classList.remove('on'); }, instant ? 0 : 900);
    };
    (img.decode ? img.decode() : Promise.resolve()).then(put, () => {});
  }
  function pick() {
    ticking = false;
    if (!on) return;
    const line = innerHeight * 0.55;
    let best = legs[0];
    for (const l of legs) if (l.el.getBoundingClientRect().top <= line) best = l;
    show(best);
  }
  const queue = () => { if (!ticking) { ticking = true; requestAnimationFrame(pick); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', () => { // a phone turned on its side needs the other crop
    for (const l of legs) if (l.copy && l.copy.getAttribute('src') !== file(l.src)) l.copy.src = file(l.src);
    queue();
  });
  pick();
  return {
    pause() { on = false; },
    resume() { on = true; pick(); },
  };
}
