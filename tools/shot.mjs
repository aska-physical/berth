// Render the marina from any camera to a PNG, headless. For checking scene work.
//   node tools/shot.mjs --out=/tmp/a.png --pos=1050,260,900 --target=380,0,280 \
//     [--modules=sky,water,docks] [--state='{"hour":21}'] [--size=1280x720]
//     [--quality=low|high] [--fov=48] [--frames=2] [--dt=0.05] [--eval='js run after load, world is __world']
// Several shots in one browser: --shots='[{"out":..,"pos":..,"target":..,"state":{..}}, ...]'
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)=?([\s\S]*)$/); return [m[1], m[2] || true]; }));
const shots = args.shots ? JSON.parse(args.shots) : [{}];
const { server, port } = await serve(fileURLToPath(new URL('..', import.meta.url)));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
for (const s of shots) {
  const o = { ...args, ...s };
  const [w, h] = (o.size || '1280x720').split('x').map(Number);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => !/GPU stall|GL Driver Message/.test(m.text()) && (m.type() === 'error' || /THREE|shader|GL_/i.test(m.text())) && errors.push(m.text().slice(0, 1200)));
  page.on('pageerror', (e) => errors.push(String(e.stack || e)));
  const q = new URLSearchParams();
  for (const k of ['modules', 'pos', 'target', 'quality', 'fov', 'frames', 'dt']) if (o[k]) q.set(k, o[k]);
  if (o.state) q.set('state', typeof o.state === 'string' ? o.state : JSON.stringify(o.state));
  await page.goto(`http://127.0.0.1:${port}/tools/harness.html?${q}`);
  await page.waitForFunction(() => window.__done, null, { timeout: 240000 });
  const done = await page.evaluate(() => window.__done);
  if (o.eval) { const r = await page.evaluate(o.eval); if (r !== undefined) console.log('eval:', JSON.stringify(r)); await page.evaluate(() => { __world.step(0.016); __world.render(); }); }
  await page.evaluate(() => __world.render());
  if (o.out) await page.screenshot({ path: o.out });
  console.log(o.out || '', JSON.stringify(done), errors.length ? '\nERRORS\n' + [...new Set(errors)].slice(0, 6).join('\n') : '');
  if (done.error || errors.length) bad++;
  await page.close();
}
await browser.close();
server.close();
process.exit(bad ? 1 : 0);
