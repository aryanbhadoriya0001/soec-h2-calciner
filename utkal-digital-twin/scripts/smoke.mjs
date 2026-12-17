// Smoke test: serve dist/, load the app in Chromium, exercise every top-level control, take screenshots.
// Usage: node scripts/smoke.mjs <outDir>
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = resolve('dist');
const out = resolve(process.argv[2] ?? 'screenshots');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const p = join(root, decodeURIComponent((req.url ?? '/').split('?')[0]).replace(/\/$/, '/index.html'));
  try { res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(await readFile(p)); }
  catch { res.writeHead(404); res.end(); }
}).listen(4173);

const errors = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
const step = async (name, fn) => { const n0 = errors.length; await fn(); await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/${name}.png` }); console.log(errors.length > n0 ? 'ERR' : 'ok', name); };

await page.goto('http://localhost:4173/');
await page.waitForSelector('canvas', { timeout: 60000 });
await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-testid=loader]')).opacity === '0', null, { timeout: 120000 });
await step('01-overview', async () => {});
await step('02-area-digestion', () => page.click('[data-testid=nav-300]'));
await step('03-equipment-digesters', () => page.click('[data-testid="eq-300-DG-01"]'));
const panel = await page.textContent('[data-testid=equipment-panel]');
if (!panel.includes('Digesters') || !panel.includes('Public information')) errors.push('equipment panel content missing');
await step('04-area-calcination', () => page.click('[data-testid=nav-700]'));
await step('05-gsc', () => page.click('[data-testid="eq-700-CL-01"]'));
await step('06-flow-overview', async () => { await page.click('[data-testid=btn-close-panel]'); await page.click('[data-testid=btn-flow]'); await page.click('[data-testid=btn-overview]'); });
if (!(await page.isVisible('[data-testid=flow-legend]'))) errors.push('flow legend not shown');
await step('07-top', () => page.click('[data-testid=btn-top]'));
await step('08-labels-off-anim-off', async () => { await page.click('[data-testid=btn-labels]'); await page.click('[data-testid=btn-anim]'); await page.click('[data-testid=btn-flow]'); });
if (await page.isVisible('[data-testid=label-500]')) errors.push('labels did not hide');
await page.click('[data-testid=btn-labels]');
await step('09-precipitation-label', () => page.click('[data-testid=label-500]'));
await step('10-bauxite', () => page.click('[data-testid=nav-100]'));
await step('11-reclaimer', () => page.click('[data-testid="eq-100-SR-02"]'));
await step('12-flow-red-side', async () => { await page.click('[data-testid=btn-flow]'); await page.click('[data-testid=nav-400]'); });
await page.click('[data-testid=btn-flow]');

// canvas picking: click the centre of the screen after focusing a large item, expect a selection
await page.click('[data-testid=nav-810]');
await page.click('[data-testid="eq-810-BL-01"]');
await page.waitForTimeout(2500);
await page.click('[data-testid=btn-close-panel]');
await page.mouse.click(800, 450);
await page.waitForTimeout(800);
const picked = await page.isVisible('[data-testid=equipment-panel]');
console.log('canvas pick selects equipment:', picked);
if (!picked) errors.push('clicking the 3D view did not select equipment');

await browser.close();
server.close();
if (errors.length) { console.error('FAILURES:\n' + errors.join('\n')); process.exit(1); }
console.log('smoke test passed');
