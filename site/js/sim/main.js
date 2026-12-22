// The simulation page starts here. The plan is drawn at once from the layout,
// which is small; the 3D marina and everything on it load behind the drawing.

import { LAYOUT } from '../model/layout.js';
import { view } from '../shared/ui.js';
import { createPlan } from './ui-plan.js';

view.init();

/** Turn a failure into an honest page that still leads somewhere. */
function sorry(plan, why) {
  document.body.classList.add('no-3d');
  plan.fail(`
    <h2 class="load-title">The 3D marina cannot open here</h2>
    <p>${why} The plan still works, and it is all to scale.</p>
    <p class="load-ways"><a class="btn" href="research.html#plan">Open the plan</a><a class="btn line" href="index.html">Back to the start</a></p>
    <figure class="load-still"><img src="assets/shots/hero.jpg" alt="The marina from the air: four piers of boats inside a curved breakwater." width="1920" height="1080"><figcaption>A still from our own model.</figcaption></figure>
    <p class="concept">Concept only. No site is fixed. Test figures.</p>`);
  const img = plan.node.querySelector('img');
  img.addEventListener('error', () => img.closest('figure').remove());
}

const hasWebGL = () => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext(); // this one was only to ask
    return !!gl;
  } catch { return false; }
};

/** @param {object} [keep] what to go back to when the picture is rebuilt at another quality */
async function boot(keep) {
  const plan = createPlan(document.body, LAYOUT);
  if (!hasWebGL()) { sorry(plan, 'This browser has 3D graphics switched off, or does not have them.'); return; }
  plan.set(0.04);
  try {
    const { openDesk } = await import('./ui-desk.js');
    plan.set(0.1);
    await openDesk(plan, boot, keep);
  } catch (e) {
    console.error(e);
    sorry(plan, 'Something in the 3D view failed to start on this device.');
  }
}

boot();
