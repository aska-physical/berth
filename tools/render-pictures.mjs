// Every picture on the site comes from our own 3D model. This redraws them after
// the layout, the scene or the landing page's camera path changes.
//   npm run pictures              all of them (about ten minutes without a graphics card)
//   npm run pictures -- hero,stack,flight-night   only these
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = fileURLToPath(new URL('..', import.meta.url)), out = `${root}site/assets/shots/`;
const only = process.argv[2]?.split(',');
const want = (n) => !only || only.includes(n);

// ── Stills: a camera, a target and an hour ────────────────────────
const STILLS = {
  hero: { pos: '1060,300,960', target: '400,0,300', fov: 40, state: { hour: 17.5 } },
  dock: { pos: '254,15,64', target: '196,0,116', fov: 52, state: { hour: 16 } },
  restaurant: { pos: '372,24,52', target: '292,12,-48', fov: 46, state: { hour: 18.6 } },
  stack: { pos: '748,42,-204', target: '624,8,-288', fov: 47, state: { hour: 16 } },
};
const stills = Object.entries(STILLS).filter(([n]) => want(n)).map(([n, s]) => ({ ...s, out: `${out}${n}.jpg`, size: '1920x1080', quality: 'high', frames: 6 }));
if (stills.length) execFileSync(process.execPath, [`${root}tools/shot.mjs`, `--shots=${JSON.stringify(stills)}`], { stdio: 'inherit' });

// ── The landing page: each picture is the exact frame it stands in for ──
const FLIGHT = { hero: ['hero', 0], entrance: ['entrance', 0.6], empty: ['empty', 0.12], phase1: ['phase1', 0.1], phase3: ['phase3', 0.1], phase2: ['phase2', 0.1], earnings: ['earns', 0.35], lanes: ['checked', 0.02], night: ['cost', 0.8] };
const SIZES = [['', 1920, 1080], ['-tall', 900, 1948]];
const chart = want('flight-chart');
if (chart || SIZES.some(([tail]) => Object.keys(FLIGHT).some((n) => want(`flight-${n}${tail}`)))) {
  const { server, port } = await serve(`${root}site`);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 16 }); // ask for the full picture
      const mm = window.matchMedia; window.matchMedia = (q) => (q.includes('coarse') ? { matches: false, addEventListener() {} } : mm.call(window, q));
    });
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(() => globalThis.berthFlight, null, { timeout: 400000 });
    await page.addStyleTag({ content: '.site-head,.pass,.hero-copy,.ground{visibility:hidden!important}.sea{transition:none!important;opacity:1!important}' });
    await page.evaluate(() => { berthFlight.hold = true; berthFlight.world.start = () => {}; berthFlight.world.stop(); });
    return page;
  };
  const stand = (page, pass, at, steps) => page.evaluate(([n, d, s]) => {
    const el = document.querySelector(`[data-pass="${n}"]`);
    scrollTo({ top: el.getBoundingClientRect().top + scrollY + d * innerHeight, behavior: 'instant' });
    berthFlight.world.stop(); berthFlight.snap(scrollY, s); berthFlight.world.stop();
  }, [pass, at, steps]);
  const save = async (page, name, quality) => { await page.waitForTimeout(500); await page.screenshot({ path: `${out}${name}.jpg`, type: 'jpeg', quality, timeout: 300000 }); console.log('drew', name); };
  for (const [tail, w, h] of SIZES) {
    const names = Object.keys(FLIGHT).filter((n) => want(`flight-${n}${tail}`));
    if (!names.length) continue;
    const page = await open(w, h);
    for (const n of names) { await stand(page, ...FLIGHT[n]); await save(page, `flight-${n}${tail}`, 82); }
    await page.close();
  }
  if (chart) { // straight down with the lanes measured, for the door to the research page
    const page = await open(1500, 1200);
    await stand(page, 'checked', 0.4, 14);
    await page.evaluate(() => {
      const w = berthFlight.world, c = w.camera;
      c.clearViewOffset(); c.fov = 34; c.aspect = 1.25; c.updateProjectionMatrix();
      c.position.set(405, 1420, 352); c.up.set(0, 0, -1); c.lookAt(405, 0, 352);
      w.step(0.03); w.scene.traverse((o) => { if (o.isSprite && o.renderOrder === 41) o.scale.multiplyScalar(2.05); }); w.render(); w.stop();
    });
    await save(page, 'flight-chart', 84);
  }
  await browser.close(); server.close();
}
