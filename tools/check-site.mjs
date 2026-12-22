// Opens every page at phone, tablet and desktop widths and fails on console
// errors, requests that leave the site, missing files, sideways scroll, pictures
// without alt text, unnamed controls or duplicate ids.
//   node tools/check-site.mjs [--pages=index,research,simulation] [--widths=360,1440] [--shots=/some/dir]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)=?([\s\S]*)$/); return [m[1], m[2] || true]; }));
const pages = (args.pages || 'index,research,simulation').split(',');
const widths = (args.widths || '360,390,768,1440').split(',').map(Number);
if (args.shots) await mkdir(args.shots, { recursive: true });
const { server, port } = await serve(fileURLToPath(new URL('../site', import.meta.url)));
const origin = `http://127.0.0.1:${port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = 0;

async function look(name, width) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 780 : 900 }, hasTouch: width < 900, isMobile: width < 600, reducedMotion: args.still ? 'reduce' : 'no-preference' });
  if (!args.full3d) await ctx.addInitScript(() => { try { localStorage.setItem('berth-quality', 'low'); } catch {} }); // software rendering is slow
  const page = await ctx.newPage();
  const bad = [];
  page.on('console', (m) => m.type() === 'error' && bad.push(`console: ${m.text().slice(0, 300)}`));
  page.on('pageerror', (e) => bad.push(`uncaught: ${String(e.stack || e).slice(0, 400)}`));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !/^(data|blob):/.test(u)) bad.push(`outside request: ${u}`); });
  page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()}: ${r.url()}`));
  await page.goto(`${origin}/${name}.html`, { waitUntil: 'load' });
  await page.waitForTimeout(name === 'simulation' ? 6000 : 1500);
  bad.push(...await page.evaluate(() => {
    const out = [];
    const over = document.documentElement.scrollWidth - innerWidth;
    if (over > 1) {
      const wide = [...document.body.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 && r.width > 0 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ')[0]}`);
      out.push(`sideways scroll by ${over}px: ${wide.join(', ')}`);
    }
    for (const i of document.images) { if (!i.hasAttribute('alt')) out.push(`no alt: ${i.src}`); if (i.complete && !i.naturalWidth && i.currentSrc) out.push(`broken image: ${i.currentSrc}`); }
    const seen = new Set();
    for (const e of document.querySelectorAll('[id]')) { if (seen.has(e.id)) out.push(`duplicate id: ${e.id}`); seen.add(e.id); }
    for (const e of document.querySelectorAll('button, a[href], input, select, [role=button], [role=slider]')) {
      if (e.closest('[hidden]') || !e.getClientRects().length) continue;
      const label = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.textContent.trim() || e.title || (e.labels && e.labels.length) || e.querySelector('title, img[alt]');
      if (!label) out.push(`unnamed control: ${e.outerHTML.slice(0, 120)}`);
    }
    for (const a of document.querySelectorAll('a[href^="#"]')) { const id = a.getAttribute('href').slice(1); if (id && !document.getElementById(id)) out.push(`link to nowhere: #${id}`); }
    if (document.querySelectorAll('h1').length !== 1) out.push(`${document.querySelectorAll('h1').length} h1 elements`);
    if (!/concept only/i.test(document.body.innerText)) out.push('no visible "Concept only" label');
    return out;
  }));
  if (args.shots) await page.screenshot({ path: `${args.shots}/${name}-${width}.png`, fullPage: name !== 'simulation' && !!args.full, timeout: 60000 });
  await ctx.close();
  const list = [...new Set(bad)];
  console.log(`${list.length ? 'FAIL' : 'ok  '} ${name} ${width}${list.length ? '\n   ' + list.slice(0, 12).join('\n   ') : ''}`);
  if (list.length) failed++;
}
for (const name of pages) {
  if (name === 'simulation') for (const w of widths) await look(name, w); // one at a time: each one draws the whole marina
  else await Promise.all(widths.map((w) => look(name, w)));
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);
