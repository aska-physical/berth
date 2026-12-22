// Thumb controls, only where the main pointer is a finger. On foot: a stick to
// walk with, and the rest of the picture to look round. At the helm: a lever
// that stays where you leave it, and a wheel that comes back to the middle.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createTouch(el, modes) {
  const coarse = matchMedia('(pointer: coarse)');
  const rig = modes.rig;
  let off = [];
  const on = (t, n, f, o) => { t.addEventListener(n, f, o); off.push(() => t.removeEventListener(n, f, o)); };

  /** Follow one finger on a control. fn(dx, dy, rect) in pixels from the control's middle. */
  function hold(node, fn, end) {
    let id = null;
    const at = (e) => { const r = node.getBoundingClientRect(); fn(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, r, e.type === 'pointerdown'); };
    on(node, 'pointerdown', (e) => { if (id !== null) return; id = e.pointerId; e.preventDefault(); try { node.setPointerCapture(id); } catch { /* already lifted */ } node.classList.add('held'); at(e); });
    on(node, 'pointermove', (e) => { if (e.pointerId === id) at(e); });
    const stop = (e) => { if (e.pointerId !== id) return; id = null; node.classList.remove('held'); end?.(); };
    on(node, 'pointerup', stop); on(node, 'pointercancel', stop); on(node, 'lostpointercapture', stop);
    on(node, 'contextmenu', (e) => e.preventDefault());
  }

  let shown = '', raf = 0;
  function build() {
    off.forEach((f) => f()); off = [];
    el.replaceChildren(); shown = '';
    if (!coarse.matches) { cancelAnimationFrame(raf); raf = 0; return; }
    el.innerHTML = `<div class="tc tc-walk" hidden>
        <div class="tc-stick" role="group" aria-label="Walking stick. Drag to walk."><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="55"/><path d="M60 14l10 13H50zM60 106l10-13H50zM14 60l13-10v20zM106 60 93 50v20z"/></svg><i></i></div>
      </div>
      <div class="tc tc-helm" hidden>
        <div class="tc-wheel" role="slider" tabindex="0" aria-label="Wheel" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0"><svg viewBox="-60 -60 120 120" aria-hidden="true"><g><circle r="46"/>${[0, 60, 120, 180, 240, 300].map((a) => `<path d="M0-10V-57" transform="rotate(${a})"${a ? '' : ' class="king"'}/>`).join('')}<circle class="hub" r="11"/></g></svg></div>
        <div class="tc-lever" role="slider" tabindex="0" aria-orientation="vertical" aria-label="Throttle" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0" aria-valuetext="Neutral"><span class="tc-top">Ahead</span><span class="tc-five">5 knots</span><span class="tc-mid"></span><span class="tc-low">Astern</span><i></i></div>
      </div>`;
    const walk = el.querySelector('.tc-walk'), helm = el.querySelector('.tc-helm');
    const stick = el.querySelector('.tc-stick'), knob = stick.querySelector('i'), wheel = el.querySelector('.tc-wheel'), rose = wheel.querySelector('g'), lever = el.querySelector('.tc-lever'), grip = lever.querySelector('i');

    hold(stick, (dx, dy, r) => {
      const max = r.width * 0.36, d = Math.hypot(dx, dy), k = d > max ? max / d : 1, x = (dx * k) / max, y = (dy * k) / max;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      const live = Math.hypot(x, y) < 0.14 ? 0 : 1;
      rig.stick.x = x * live; rig.stick.y = -y * live;
    }, () => { rig.stick.x = rig.stick.y = 0; knob.style.transform = ''; });

    // Wheel: the finger's angle round the hub, or a plain sideways pull
    let from = 0, held = 0;
    hold(wheel, (dx, dy, r, first) => {
      if (first) { from = dx; held = rig.wheel.on ? rig.wheel.value : 0; }
      rig.wheel.on = true; rig.wheel.value = clamp(held + (dx - from) / (r.width * 0.42), -1, 1);
    }, () => { rig.wheel.on = false; rig.wheel.value = 0; });

    const setLever = (v) => { rig.lever.on = true; rig.lever.value = Math.abs(v) < 0.09 ? 0 : clamp(v, -1, 1); };
    hold(lever, (dx, dy, r) => { const y = -dy / (r.height * 0.42); let v = clamp(y, -1, 1); if (Math.abs(v - 0.5) < 0.07) v = 0.5; setLever(v); });
    const step = (e, set) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); set(d); };
    on(lever, 'keydown', (e) => step(e, (d) => setLever((rig.lever.on ? rig.lever.value : modes.helm.throttle) + d * 0.125)));
    on(wheel, 'keydown', (e) => step(e, (d) => { rig.wheel.on = true; rig.wheel.value = d * 0.8; }));
    on(wheel, 'keyup', () => { rig.wheel.on = false; rig.wheel.value = 0; });

    /** An open chart can sit where the lever is: ride above it, or come back down. */
    let looked = 0, lift = '';
    const clear = (now) => {
      if (now - looked < 200) return; looked = now;
      const chart = document.querySelector('.simmap'), b = (chart?.closest('.map') || chart)?.getBoundingClientRect(), h = el.getBoundingClientRect(), l = lever.getBoundingClientRect();
      const inWay = b && b.height && b.right > l.left && b.left < l.right && b.bottom > h.bottom - 60 && b.top - h.top > l.height + 80;
      const want = inWay ? `${Math.round(h.bottom - b.top + 12)}px` : '';
      if (want !== lift) { lift = want; lever.style.bottom = want; }
    };

    let was = '';
    const paint = (now = 0) => {
      raf = requestAnimationFrame(paint);
      const m = modes.enabled ? modes.mode : '';
      const want = m === 'walk' ? 'walk' : m === 'helm' && !modes.helm.berthed ? 'helm' : '';
      if (want !== shown) { shown = want; walk.hidden = want !== 'walk'; helm.hidden = want !== 'helm'; el.dataset.controls = want; if (want !== 'helm') { rig.lever.on = rig.wheel.on = false; } if (want !== 'walk') { rig.stick.x = rig.stick.y = 0; } }
      if (want !== 'helm') return;
      clear(now);
      const t = modes.helm.throttle, w = modes.helm.wheel, key = `${t.toFixed(2)}${w.toFixed(2)}`;
      if (key === was) return; was = key;
      grip.style.transform = `translate(-50%, -50%) translateY(${(-t * 42 * lever.clientHeight) / 100}px)`;
      rose.style.transform = `rotate(${w * 120}deg)`;
      lever.setAttribute('aria-valuenow', Math.round(t * 100)); lever.setAttribute('aria-valuetext', Math.abs(t) < 0.02 ? 'Neutral' : `${t > 0 ? 'Ahead' : 'Astern'} ${Math.round(Math.abs(t) * 100)} percent`);
      wheel.setAttribute('aria-valuenow', Math.round(w * 100));
    };
    cancelAnimationFrame(raf); raf = requestAnimationFrame(paint);
  }
  build();
  coarse.addEventListener('change', build);
  return { get active() { return coarse.matches; }, dispose() { cancelAnimationFrame(raf); off.forEach((f) => f()); coarse.removeEventListener('change', build); el.replaceChildren(); } };
}
