// A video the site only offers as an HLS stream (.m3u8). Two ways it can play: natively (Chrome / WebView builds that
// have HLS) and through hls.js (builds that do not: simulated here by saying canPlayType('...mpegurl') is "").
// The stream is cut from the test clip with ffmpeg; without ffmpeg this check is skipped.
const L = require('./lib.js');
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

async function section(name, fn) {
  console.log(name);
  try { await fn(); } catch (e) { L.check(name + ' (crashed)', false, String(e.message).slice(0, 400)); }
}

async function suite(mode, dir) {
  const viaJs = mode === 'hls.js';
  console.log('==== ' + (viaJs ? 'the browser has no HLS of its own (hls.js)' : 'the browser plays HLS itself'));
  const t = await L.start(viaJs ? { init: () => { const o = HTMLMediaElement.prototype.canPlayType; HTMLMediaElement.prototype.canPlayType = function (x) { return /mpegurl/i.test(x) ? '' : o.call(this, x); }; } } : {});
  const { page, mock } = t;
  mock.hlsDir = dir;
  await L.until(page, () => document.querySelectorAll('.vc').length >= 6, null, 12000, 'home cards');
  await page.evaluate(() => { NR.D.set.autoplay = false; });

  await section('A. the player page plays the stream', async () => {
    await page.evaluate(() => NR.Nav.open('/videos/101/hot-scene-101/'));
    await L.until(page, () => { const p = document.querySelector('.page.on .pb'); return p && p.classList.contains('started'); }, null, 20000, 'the stream starts');
    const s = await page.evaluate(() => { const e = NR.Player.mainEl; return { hls: !!e._hls, d: +e.duration.toFixed(1), t: +e.currentTime.toFixed(1), paused: e.paused, msg: !!document.querySelector('.page.on .pb-msg.on'), src: (e.currentSrc || '').slice(0, 5) }; });
    console.log('  ', JSON.stringify(s), mock.hlsLog.slice(0, 4).join(','));
    if (viaJs) L.check('hls.js is driving the player (the source is a blob: MediaSource)', s.hls && s.src === 'blob:', s);
    else L.check('the browser plays the address itself', !s.hls && s.src === 'https', s);
    L.check('the whole 40 s stream is known and it plays', s.d > 36 && s.d < 44 && !s.paused && !s.msg, s);
    L.check('the playlist and segments were fetched from the site', mock.hlsLog.indexOf('index.m3u8') >= 0 && mock.hlsLog.some(x => /^seg\d+\.ts$/.test(x)), mock.hlsLog);
    await L.sleep(2500);
    const t2 = await page.evaluate(() => NR.Player.mainEl.currentTime);
    L.check('time moves on', t2 > s.t + 1.5, { before: s.t, after: t2 });
    await page.evaluate(() => { NR.Player.mainEl.currentTime = 25; });
    await L.sleep(2500);
    const sk = await page.evaluate(() => ({ t: NR.Player.mainEl.currentTime, paused: NR.Player.mainEl.paused }));
    L.check('seeking inside the stream works', sk.t > 25.5 && sk.t < 32 && !sk.paused, sk);
    await t.shot('70-hls-player-' + mode);
  });

  await section('B. download is refused politely (no file address)', async () => {
    await page.evaluate(() => { [...document.querySelectorAll('.page.on .ab')].find(b => /Download/.test(b.textContent)).click(); });
    await L.sleep(700);
    const d = await page.evaluate(() => ({ calls: window.__nn.on('download').length, toast: (document.querySelector('#toast') || {}).textContent }));
    L.check('nothing is sent to the download manager, the person is told why', d.calls === 0 && /can not be downloaded/i.test(d.toast || ''), d);
    await page.evaluate(() => NR.Nav.back());
    await L.sleep(400);
  });

  await section('C. the same stream inside a list', async () => {
    await page.evaluate(() => { NR.D.set.autoplay = true; NR.save(true); });
    await page.evaluate(() => NR.Nav.open('/latest-updates/8/'));
    await L.until(page, () => document.querySelector('.page.on .vc[data-id="101"]'), null, 12000, 'page 8');
    await page.evaluate(() => { const c = document.querySelector('.page.on .vc[data-id="101"]'); const p = document.querySelector('.page.on'); p.scrollTop = c.getBoundingClientRect().top + p.scrollTop - 200; });
    const state = () => page.evaluate(() => { const c = document.querySelector('.page.on .vc[data-id="101"]'); const e = NR.Player.inlineEl, m = NR.Player.mainEl; return { cls: c && c.className, inl: { role: e._role, hls: !!e._hls, paused: e.paused, rs: e.readyState, src: (e.currentSrc || '').slice(0, 12), att: e._att && e._att.map(a => a.s.kind), ai: e._ai, err: e.error && e.error.code }, main: { role: m._role, paused: m.paused, src: (m.currentSrc || '').slice(0, 12) }, st: document.querySelector('.page.on').scrollTop, body: document.body.className }; });
    let s;
    try {
      s = await L.until(page, (js) => { const c = document.querySelector('.page.on .vc[data-id="101"]'); const e = NR.Player.inlineEl; return c && c.classList.contains('on') && !e.paused && (!js || e._hls) ? { t: +e.currentTime.toFixed(1), muted: e.muted, vids: [...document.querySelectorAll('.page.on video')].filter(v => !v.paused).length } : null; }, viaJs, 25000, 'the card plays the stream');
    } catch (e) { console.log('   state:', JSON.stringify(await state())); throw e; }
    console.log('  ', JSON.stringify(s));
    L.check('the card plays the HLS stream by itself, muted, alone', s.muted && s.vids === 1, s);
    await t.shot('71-hls-card-' + mode);
  });

  const real = t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e));
  L.check('no page errors', real.length === 0, real.slice(0, 4));
  if (real.length) console.log(real.slice(0, 6).join('\n'));
  await t.browser.close();
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novareel-hls-'));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(__dirname, 'media', 'clip.mp4'), '-c', 'copy', '-f', 'hls', '-hls_time', '4',
    '-hls_playlist_type', 'vod', '-hls_segment_filename', path.join(dir, 'seg%d.ts'), path.join(dir, 'index.m3u8')]);
  if (r.status !== 0) { console.log('SKIP: ffmpeg is not available, nothing checked'); process.exit(0); }
  if (process.env.MODE !== 'hls.js') await suite('native', dir);
  if (process.env.MODE !== 'native') await suite('hls.js', dir);
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
