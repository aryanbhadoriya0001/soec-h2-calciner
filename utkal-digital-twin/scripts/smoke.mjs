// Smoke test: serve dist/, load the app in Chromium (software WebGL), exercise every mode and
// major control, take screenshots, and fail on any page error, console error or missing element.
// Usage: node scripts/smoke.mjs <outDir>
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = resolve('dist');
const out = resolve(process.argv[2] ?? 'screenshots');
await mkdir(out, { recursive: true });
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
const wait = (ms) => page.waitForTimeout(ms);
const step = async (name, fn, ms = 2200) => { const n0 = errors.length; await fn(); await wait(ms); await page.screenshot({ path: `${out}/${name}.png` }); console.log(errors.length > n0 ? 'ERR' : 'ok ', name); };
const expectVisible = async (sel, what) => { if (!(await page.isVisible(sel))) errors.push(`missing: ${what} (${sel})`); };
const text = (sel) => page.textContent(sel);

await page.goto('http://localhost:4173/');
await page.waitForSelector('canvas', { timeout: 60000 });
await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-testid=loader]')).opacity === '0', null, { timeout: 120000 });

// --- simulation is alive
const t0 = await text('[data-testid=sim-clock]');
await wait(2500);
const t1 = await text('[data-testid=sim-clock]');
console.log('sim clock', t0, '->', t1);
if (t0 === t1) errors.push('simulation clock did not advance');

await step('01-overview', async () => {});
await step('02-area-digestion', () => page.click('[data-testid=nav-300]'));
await step('03-equipment-digesters', () => page.click('[data-testid="eq-300-DG-01"]'));
const panel = await text('[data-testid=equipment-panel]');
if (!panel.includes('Digesters') || !panel.includes('Live values')) errors.push('equipment panel content missing');
await step('04-gsc', async () => { await page.click('[data-testid=nav-700]'); await page.click('[data-testid="eq-700-CL-01"]'); });

// --- process flow mode
await step('05-process-flow', async () => { await page.click('[data-testid=mode-process]'); await page.click('[data-testid=btn-close-panel]').catch(() => {}); await page.click('[data-testid=btn-overview]'); });
await expectVisible('[data-testid=flow-legend]', 'flow legend');
await expectVisible('[data-testid=process-panel]', 'process panel');

// --- simulation mode: change feed, speed x600, trends
await step('06-simulation', async () => {
  await page.click('[data-testid=mode-simulation]');
  await page.click('[data-testid=speed-600]');
  await page.fill('[data-testid=sp-feedRate]', '800');
  await page.press('[data-testid=sp-feedRate]', 'Enter');
});
await expectVisible('[data-testid=sim-overview]', 'simulation overview');
await step('07-trends', async () => { await page.click('[data-testid=tab-trends]'); }, 4000);
await expectVisible('[data-testid=trend-production]', 'production trend');

// --- troubleshooting: agitator failure
await step('08-troubleshoot-list', () => page.click('[data-testid=mode-troubleshoot]'));
await step('09-scenario-agitator', async () => { await page.click('[data-testid=sc-SC-08]'); await page.click('[data-testid=btn-inject]'); }, 5000);
const alarmsTxt = await text('[data-testid=alarm-summary]');
console.log('alarm summary:', alarmsTxt);
if (!/Agitators|YI-505|settled/i.test(alarmsTxt ?? '')) errors.push('agitator scenario did not raise an alarm');
await step('10-alarm-list', () => page.click('[data-testid=tab-alarms]'));
await expectVisible('[data-testid=alarm-list]', 'alarm list');
await page.click('[data-testid=btn-ack-all]');

// --- control room
await step('11-dcs-overview', () => page.click('[data-testid=mode-control]'));
await expectVisible('[data-testid=screen-overview]', 'DCS overview');
await step('12-dcs-digestion', () => page.click('[data-testid=dcs-digestion]'));
await step('13-faceplate', async () => { await page.click('[data-testid=pid-digPress]'); await page.fill('[data-testid=fp-sp]', '2.6'); await page.click('[data-testid=fp-apply]'); });
await expectVisible('[data-testid=faceplate]', 'faceplate');
await page.click('[data-testid=fp-close]');
await step('14-dcs-evaporation', () => page.click('[data-testid=dcs-evaporation]'));
await step('15-dcs-precipitation', () => page.click('[data-testid=dcs-precipitation]'));
await step('16-dcs-interlocks', async () => { await page.click('[data-testid=dcs-interlocks]'); await page.click('[data-testid=il-test-IL-07]'); }, 2500);
const ilTxt = await text('[data-testid=il-state-IL-07]');
if (!ilTxt.includes('TRIPPED')) errors.push('interlock test did not trip');
// the forced signal lasts 120 sim s; once it clears, reset must return the interlock to healthy
await wait(4000);
await page.click('[data-testid=il-reset-IL-07]');
await wait(1500);
if (!(await text('[data-testid=il-state-IL-07]')).includes('healthy')) errors.push('interlock reset did not clear IL-07');
// a trip stops the conveyor; after reset the operator restarts it from the equipment screen
await page.click('[data-testid=dcs-equipment]');
await page.click('[data-testid=sw-100-CV-04]');
await wait(1500);
if (!(await text('[data-testid=screen-equipment]')).match(/RUN\s*100-CV-04/)) errors.push('reclaim conveyor did not restart after IL-07 reset');
// return the whole plant to the default point so later screenshots show normal operation
await page.click('[data-testid=tab-controls]');
await page.click('[data-testid=btn-reset-plant]');
await wait(3000);

// --- cutaways
await step('17-cutaway-precipitator', async () => { await page.click('[data-testid=mode-cutaway]'); await page.click('[data-testid="cut-500-PR-01"]'); }, 3000);
await expectVisible('[data-testid=cutaway-viewer]', 'cutaway viewer');
await step('18-cutaway-evaporator', async () => { await page.click('[data-testid="cut-600-EV-01"]'); await wait(1500); await page.click('[data-testid=evap-effect-4]'); }, 3000);
if (!(await text('[data-testid=cutaway-viewer]')).includes('Effect E4')) errors.push('evaporator effect pick failed');
await step('19-cutaway-gsc', () => page.click('[data-testid="cut-700-CL-01"]'), 3000);
await step('20-cutaway-thickener', () => page.click('[data-testid="cut-400-TH-01"]'), 3000);

// --- learning, energy, water, tour
await step('21-learning', async () => { await page.click('[data-testid=mode-learning]'); await page.selectOption('[data-testid=lesson-select]', 'precipitation'); await page.click('[data-testid=quiz-0-1]'); });
await expectVisible('[data-testid=learning-panel]', 'learning panel');
await step('22-energy', () => page.click('[data-testid=mode-energy]'));
await expectVisible('[data-testid=energy-panel]', 'energy panel');
await step('23-water', () => page.click('[data-testid=mode-water]'));
await expectVisible('[data-testid=water-panel]', 'water panel');
await step('24-tour', () => page.click('[data-testid=mode-animation]'), 3500);
await expectVisible('[data-testid=tour-panel]', 'tour panel');
await page.click('[data-testid=btn-tour-play]');

// --- first-person walk
await step('25-walk', async () => {
  await page.click('[data-testid=mode-equipment]');
  await page.click('[data-testid=btn-walk]');
  await page.keyboard.down('KeyW'); await wait(1200); await page.keyboard.up('KeyW');
});
await expectVisible('[data-testid=walk-help]', 'walk help');
await page.click('[data-testid=btn-overview]');

// --- top view, labels, animation toggles
await step('26-top', () => page.click('[data-testid=btn-top]'));
await page.click('[data-testid=btn-labels]');
if (await page.isVisible('[data-testid=label-500]')) errors.push('labels did not hide');
await page.click('[data-testid=btn-labels]');

// --- canvas picking
await page.click('[data-testid=nav-810]');
await page.click('[data-testid="eq-810-BL-01"]');
await wait(2500);
await page.click('[data-testid=btn-close-panel]');
await page.click('[data-testid=btn-bottom-toggle]');
await wait(500);
await page.mouse.click(800, 450);
await wait(800);
const picked = await page.isVisible('[data-testid=equipment-panel]');
console.log('canvas pick selects equipment:', picked);
if (!picked) errors.push('clicking the 3D view did not select equipment');
await page.screenshot({ path: `${out}/27-pick.png` });

await browser.close();
server.close();
if (errors.length) { console.error('FAILURES:\n' + errors.join('\n')); process.exit(1); }
console.log('smoke test passed');
