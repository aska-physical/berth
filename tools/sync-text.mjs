// The pages carry their figures twice: as plain text, for readers without
// script, and live from the model. This compares the two.
//   node tools/sync-text.mjs           reports any that differ, and fails
//   node tools/sync-text.mjs --write   updates the plain text
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const site = fileURLToPath(new URL('../site', import.meta.url));
const { server, port } = await serve(site);
const browser = await chromium.launch();
let differ = 0;
for (const [file, attr] of [['research.html', 'data-v'], ['index.html', 'data-fig']]) {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/${file}`);
  await page.waitForTimeout(2500);
  const live = await page.evaluate((a) => Object.fromEntries([...document.querySelectorAll(`[${a}]`)].reverse().map((e) => [e.getAttribute(a), e.textContent])), attr);
  await page.close();
  const old = await readFile(`${site}/${file}`, 'utf8');
  const next = old.replace(new RegExp(`(${attr}="([^"]+)"[^>]*>)([^<]*)(<)`, 'g'), (all, open, key, text, end) => {
    if (!(key in live) || live[key] === text) return all;
    differ++;
    console.log(`${file} ${key}: ${text} -> ${live[key]}`);
    return open + live[key] + end;
  });
  if (process.argv.includes('--write') && next !== old) await writeFile(`${site}/${file}`, next);
}
await browser.close();
server.close();
console.log(differ ? `${differ} figures ${process.argv.includes('--write') ? 'updated' : 'out of step'}` : 'all figures in step');
if (differ && !process.argv.includes('--write')) process.exitCode = 1;
