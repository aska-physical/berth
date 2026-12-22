// Landing page. The page is complete without this file: pictures, words, links
// and numbers are all in the HTML. This adds the live marina behind them.

import { fillFigures, fillSources } from './figures.js';
import { createStills } from './stills.js';

const root = document.getElementById('flight');
const head = document.getElementById('head');
const doc = document.documentElement;

fillFigures();

// The header sits on the sky until the page moves, then becomes a solid bar so
// words never slide behind words.
const bar = () => head.classList.toggle('on-sky', scrollY < 24);
bar();
addEventListener('scroll', bar, { passive: true });

// A box pinned to the window for the length of the flight. It takes up no room.
const stage = document.createElement('div');
stage.className = 'stage';
root.prepend(stage);

const still = matchMedia('(prefers-reduced-motion: reduce)');
const saving = navigator.connection?.saveData === true;
const stills = createStills({ root, stage, instant: still.matches });

const webgl = () => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // this one was only to ask
    return !!gl;
  } catch { return false; }
};
const live = !still.matches && !saving && webgl();
if (!live) doc.classList.add('stills');

async function takeOff() {
  const canvas = document.createElement('canvas');
  canvas.className = 'sea';
  canvas.setAttribute('aria-hidden', 'true');
  stage.append(canvas);
  const back = () => {
    canvas.classList.remove('on'); doc.classList.remove('flying'); stills.resume();
    // Once the picture has faded in, hand the graphics memory back too
    setTimeout(() => { canvas.remove(); globalThis.berthFlight?.world.dispose(); globalThis.berthFlight = null; }, 1300);
  };
  try {
    const { startFlight } = await import('./flight.js');
    globalThis.berthFlight = await startFlight({
      root, stage, canvas,
      onReady() {
        canvas.classList.add('on');
        setTimeout(() => { if (canvas.isConnected && canvas.classList.contains('on')) { doc.classList.add('flying'); stills.pause(); } }, 1300);
      },
      onGiveUp(why) { console.info(`Berth: showing pictures instead of the live marina (${why}).`); back(); },
    });
    still.addEventListener?.('change', () => still.matches && globalThis.berthFlight?.stop());
  } catch (e) {
    console.info('Berth: the live marina could not start, showing pictures.', e);
    back();
  }
}

const idle = globalThis.requestIdleCallback || ((f) => setTimeout(f, 200));
const settled = () => idle(() => { if (live) takeOff(); idle(fillSources); });
if (document.readyState === 'complete') settled(); else addEventListener('load', settled, { once: true });
