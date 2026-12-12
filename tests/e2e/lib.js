// Shared set-up for the end-to-end checks: Chromium as a phone, the mock site, the shell stub.
const path = require('path');
let chromium;
try { chromium = require('playwright').chromium; } catch (e) { chromium = require('/opt/npm-tools/node_modules/playwright').chromium; }
const Mock = require('./mock.js');

const ORIGIN = 'https://www.freepornvideos.xxx';
const SHOTS = process.env.SHOTS || path.join(require('os').tmpdir(), 'novareel-shots');
require('fs').mkdirSync(SHOTS, { recursive: true });

async function start(o) {
  o = o || {};
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const ctx = await browser.newContext({
    viewport: o.viewport || { width: 412, height: 860 }, isMobile: o.isMobile !== false, hasTouch: true, deviceScaleFactor: o.dsf || 1,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'
  });
  await ctx.addInitScript({ path: path.join(__dirname, 'native-stub.js') });
  if (o.init) await ctx.addInitScript(o.init);
  if (o.adult !== false) {
    await ctx.addInitScript(() => {
      try { if (!localStorage.getItem('nr.data.v1')) localStorage.setItem('nr.data.v1', JSON.stringify({ set: { adult: true } })); } catch (e) { /* ignore */ }
    });
  }
  const mock = await Mock.install(ctx, o);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ')));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push('console.' + m.type() + ': ' + m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push('http ' + r.status() + ' ' + r.url()); });
  page.on('requestfailed', r => { if (!/blockedbyclient|aborted/i.test(String(r.failure() && r.failure().errorText))) errors.push('requestfailed: ' + r.url() + ' ' + (r.failure() && r.failure().errorText)); });
  if (o.goto !== false) await page.goto(ORIGIN + '/__nova/index.html', { waitUntil: 'load' });
  return { browser, ctx, page, mock, errors, shot: (name) => page.screenshot({ path: path.join(SHOTS, name + '.png') }) };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Poll fn (run in the page) until it returns something truthy; returns that value. */
async function until(page, fn, arg, timeout, label) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < (timeout || 8000)) {
    try { last = await page.evaluate(fn, arg); if (last) return last; } catch (e) { last = 'ERR ' + e.message; }
    await sleep(120);
  }
  throw new Error('timeout waiting for ' + (label || String(fn).slice(0, 80)) + ' (last: ' + JSON.stringify(last) + ')');
}

/** A real touch drag through DevTools (so pointer events and touch-action behave as on the phone). pts: [{x,y}, ...] */
async function touchDrag(page, pts, gap) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0].x, y: pts[0].y }] });
  for (let i = 1; i < pts.length; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pts[i].x, y: pts[i].y }] }); await sleep(gap || 16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
/** Straight drag from (x1,y) to (x2,y) in n steps. */
function line(x1, y1, x2, y2, n) { const a = []; for (let i = 0; i <= (n || 12); i++) a.push({ x: x1 + (x2 - x1) * i / (n || 12), y: y1 + (y2 - y1) * i / (n || 12) }); return a; }
/** A finger scroll of the page: dy > 0 moves the content up (finger moves up), in strokes that stay on the screen. Waits for the scrolling to settle. */
async function swipe(page, x, y0, dy) {
  const H = await page.evaluate(() => innerHeight);
  let left = Math.abs(dy);
  const up = dy > 0;
  while (left > 0) {
    const d = Math.min(left, Math.round(H * 0.62));
    const y1 = up ? Math.round(H * 0.86) : Math.round(H * 0.2);
    await touchDrag(page, line(x, y1, x, up ? y1 - d : y1 + d, Math.max(6, Math.round(d / 26))), 14);
    left -= d;
    await sleep(120);
  }
  let last = -1, same = 0;
  for (let i = 0; i < 40 && same < 3; i++) {
    await sleep(60);
    const st = await page.evaluate(() => { const p = document.querySelector('.page.on'); return p ? p.scrollTop : 0; });
    if (st === last) same++; else { same = 0; last = st; }
  }
}

let pass = 0, fail = 0; const fails = [];
function check(name, ok, info) {
  if (ok) { pass++; console.log('  ok   ' + name); } else { fail++; fails.push(name); console.log('  FAIL ' + name + (info !== undefined ? '   -> ' + (typeof info === 'string' ? info : JSON.stringify(info)) : '')); }
}
function summary() { console.log('\n' + pass + ' passed, ' + fail + ' failed' + (fail ? ': ' + fails.join(' | ') : '')); return fail; }

module.exports = { start, sleep, until, check, summary, touchDrag, line, swipe, ORIGIN, SHOTS, Mock };
