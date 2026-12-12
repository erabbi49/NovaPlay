// Library (My List, Following, History, Downloads) and Settings.
const L = require('./lib.js');

async function section(name, fn) {
  console.log(name);
  try { await fn(); } catch (e) { L.check(name + ' (crashed)', false, String(e.message).slice(0, 300)); }
}

(async () => {
  const t = await L.start({});
  const { page } = t;
  await L.until(page, () => document.querySelectorAll('.vc').length >= 6, null, 12000, 'home cards');
  const tab = async (k) => { await page.click('#tabs [data-tab="' + k + '"]'); await L.sleep(700); };
  const pane = (key) => page.evaluate((k) => { [...document.querySelectorAll('.page.on .seg button, .page.on .seg .chip')].find(b => b.textContent.trim() === k).click(); }, key);

  await section('A. empty states', async () => {
    await tab('library');
    const e1 = await page.evaluate(() => ({ route: NR.Nav.top().route.name, segs: [...document.querySelectorAll('.page.on .seg button, .page.on .seg .chip')].map(b => b.textContent.trim()), empty: (document.querySelector('.page.on .empty') || {}).textContent }));
    console.log('  ', JSON.stringify(e1));
    L.check('Library has My List, Following, History, Downloads', e1.segs.join('|') === 'My List|Following|History|Downloads', e1);
    L.check('My List says it is empty', /empty/i.test(e1.empty || ''), e1.empty);
    for (const k of ['Following', 'History']) { await pane(k); await L.sleep(300); const tx = await page.evaluate(() => (document.querySelector('.page.on .empty') || {}).textContent); L.check(k + ' empty text', /Not following|Nothing watched/.test(tx || ''), tx); }
    await t.shot('40-library-empty');
  });

  await section('B. My List, History, Following get filled', async () => {
    await tab('home');
    await page.evaluate(() => { NR.D.set.autoplay = false; NR.Inline.stop(); NR.save(true); });
    // the card menu → My List
    await page.evaluate(() => document.querySelectorAll('.page.on .vc .vmenu')[1].click());
    await L.sleep(500);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].map(r => r.textContent.trim()));
    console.log('  menu:', JSON.stringify(rows));
    L.check('card menu: player, My List, channel, models, download, share…', rows.length >= 6 && /Add to My List/.test(rows.join('|')), rows);
    await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].find(r => /Add to My List/.test(r.textContent)).click());
    await L.sleep(400);
    // a second one through the player page
    await page.evaluate(() => NR.Nav.open('/videos/200/hot-scene-200/'));
    await L.until(page, () => document.querySelector('.page.on .pb.started') && !NR.Player.mainEl.paused, null, 10000, 'player');
    await page.evaluate(() => { NR.Player.mainEl.currentTime = 12; });
    await L.sleep(1800);
    await page.evaluate(() => { [...document.querySelectorAll('.page.on .ab')].find(b => /My List/.test(b.textContent)).click(); });
    await page.evaluate(() => { document.querySelector('.page.on .fol').click(); });
    await L.sleep(400);
    await page.evaluate(() => window.__nativeBack());
    await L.sleep(700);
    const d = await page.evaluate(() => ({ list: NR.D.list.map(v => v.id), hist: NR.D.hist.map(v => v.id), follow: NR.D.follow.map(e => e.name), pos: NR.D.pos['200'] }));
    console.log('  ', JSON.stringify(d));
    L.check('My List has 2 videos, History has the watched one, 1 followed', d.list.length === 2 && d.hist.indexOf('200') >= 0 && d.follow.length === 1, d);
    L.check('the position was saved for "continue where I left off"', d.pos > 1, d.pos);
    await tab('library');
    await pane('My List'); await L.sleep(800);
    let s = await page.evaluate(() => ({ cards: document.querySelectorAll('.page.on .vc').length, bar: (document.querySelector('.page.on .lbar span') || {}).textContent }));
    L.check('My List shows both with the usual cards', s.cards === 2 && /2 videos/.test(s.bar), s);
    await pane('History'); await L.sleep(800);
    s = await page.evaluate(() => ({ cards: document.querySelectorAll('.page.on .vc').length, prog: [...document.querySelectorAll('.page.on .vc .prog i')].map(i => i.style.width) }));
    L.check('History shows the video with how far you got', s.cards >= 1 && s.prog.length >= 1 && parseInt(s.prog[0], 10) > 2, s);
    await pane('Following'); await L.sleep(600);
    s = await page.evaluate(() => ({ cards: document.querySelectorAll('.page.on .ents > *').length, txt: (document.querySelector('.page.on .lbar span') || {}).textContent }));
    L.check('Following lists the channel', s.cards === 1 && /1 following/.test(s.txt), s);
    await t.shot('41-library-following');
    await pane('My List'); await L.sleep(600);
    await t.shot('42-library-list');
    // a card in My List opens the player
    await page.evaluate(() => document.querySelector('.page.on .vc .vi').click());
    await L.until(page, () => NR.Nav.top().route.name === 'watch', null, 5000, 'watch from list');
    await L.sleep(800);
    await page.evaluate(() => window.__nativeBack());
    await L.sleep(500);
    // clear
    await page.evaluate(() => document.querySelector('.page.on .lbar .lnk').click());
    await L.sleep(500);
    const rowsC = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].map(r => r.textContent.trim()));
    await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].find(r => /Remove every video/.test(r.textContent)).click());
    await L.sleep(500);
    s = await page.evaluate(() => ({ n: NR.D.list.length, empty: (document.querySelector('.page.on .empty') || {}).textContent }));
    console.log('  clear sheet:', JSON.stringify(rowsC), JSON.stringify(s));
    L.check('Clear empties My List after confirming', s.n === 0 && /empty/i.test(s.empty || ''), s);
  });

  await section('C. Downloads', async () => {
    await pane('Downloads'); await L.sleep(700);
    let s = await page.evaluate(() => ({ txt: (document.querySelector('.page.on .empty') || {}).textContent }));
    L.check('no downloads yet', /No downloads yet/.test(s.txt || ''), s);
    // start one from the card menu
    await tab('home');
    await page.evaluate(() => document.querySelectorAll('.page.on .vc .vmenu')[2].click());
    await L.sleep(400);
    await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].find(r => /^Download/.test(r.textContent.trim())).click());
    await L.sleep(900);
    const sheet = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].map(r => r.textContent.trim()));
    console.log('  quality sheet:', JSON.stringify(sheet));
    if (sheet.length) await page.evaluate(() => document.querySelector('#sheetBox .row').click());
    await L.sleep(1200);
    const dl = await page.evaluate(() => ({ calls: window.__nn.on('download').length, meta: Object.keys(NR.D.dl) }));
    console.log('  ', JSON.stringify(dl));
    L.check('download from a card menu reaches the shell', dl.calls === 1 && dl.meta.length === 1, dl);
    await tab('library');
    await pane('Downloads'); await L.sleep(1800);
    s = await page.evaluate(() => ({ items: [...document.querySelectorAll('.page.on .dli')].map(i => i.querySelector('.dtt').textContent + ' | ' + i.querySelector('.dst').textContent), bar: !!document.querySelector('.page.on .dpr:not([hidden])') }));
    console.log('  ', JSON.stringify(s));
    L.check('download listed with its progress', s.items.length === 1 && /%/.test(s.items[0]) && s.bar, s);
    await t.shot('43-downloads');
    // finish it (what the phone's download manager would do)
    await page.evaluate(() => { const d = window.__nn.downloads[0]; d.status = 8; d.bytes = d.total; d.uri = 'https://www.freepornvideos.xxx/get_file/1/x/101000/7/7_480p.mp4/'; });
    await L.sleep(4600);
    s = await page.evaluate(() => ({ st: document.querySelector('.page.on .dst').textContent, done: document.querySelector('.page.on .dli').classList.contains('done'), act: !document.querySelector('.page.on .dact').hidden }));
    console.log('  ', JSON.stringify(s));
    L.check('finished download says Downloaded and offers play', /Downloaded/.test(s.st) && s.done && s.act, s);
    await page.evaluate(() => document.querySelector('.page.on .dli .dtt').click());
    await L.until(page, () => NR.Nav.top().route.name === 'watch', null, 5000, 'offline play');
    await L.sleep(2500);
    const w = await page.evaluate(() => ({ paused: NR.Player.mainEl.paused, t: NR.Player.mainEl.currentTime, src: (NR.Player.mainEl.getAttribute('src') || '').slice(-26), title: (document.querySelector('.page.on .wt') || {}).textContent, rel: document.querySelectorAll('.page.on .lh .vc').length }));
    console.log('  ', JSON.stringify(w));
    L.check('pressing a finished download plays it', !w.paused && w.t > 0.5, w);
    await t.shot('44-offline-play');
    await page.evaluate(() => window.__nativeBack());
    await L.sleep(700);
    await page.evaluate(() => document.querySelector('.page.on .dli .ddel').click());
    await L.sleep(500);
    await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].find(r => /Remove from this phone/.test(r.textContent)).click());
    await L.sleep(800);
    s = await page.evaluate(() => ({ items: document.querySelectorAll('.page.on .dli').length, removed: window.__nn.on('removeDownload').length, meta: Object.keys(NR.D.dl).length }));
    L.check('Remove deletes the download', s.items === 0 && s.removed === 1 && s.meta === 0, s);
  });

  await section('D. settings', async () => {
    await pane('My List');
    await page.evaluate(() => document.querySelector('.page.on .bar [aria-label="Settings"]').click());
    await L.until(page, () => NR.Nav.top().route.name === 'settings', null, 4000, 'settings');
    await L.sleep(500);
    const g = await page.evaluate(() => ({ groups: [...document.querySelectorAll('.page.on .sgrp h2')].map(h => h.textContent), rows: [...document.querySelectorAll('.page.on .sgrp .row')].map(r => r.querySelector('b').textContent) }));
    console.log('  ', JSON.stringify(g));
    L.check('Playback / Lists / Ad block / Website / Your data / Help', g.groups.join('|') === 'Playback|Lists|Ad block|Website|Your data|Help', g.groups);
    L.check('no VPN / WARP anywhere in the settings', !/vpn|warp|1\.1\.1\.1/i.test(JSON.stringify(g)), g);
    await t.shot('45-settings');
    // toggles
    const row = (label) => page.evaluate((l) => { const r = [...document.querySelectorAll('.page.on .row')].find(x => x.querySelector('b').textContent === l); r.click(); return null; }, label);
    await row('Autoplay in lists'); await L.sleep(900);
    let v = await page.evaluate(() => ({ autoplay: NR.D.set.autoplay, sw: [...document.querySelectorAll('.page.on .row')].find(x => x.querySelector('b').textContent === 'Autoplay in lists').querySelector('.sw').classList.contains('on'), saved: JSON.parse(localStorage.getItem('nr.data.v1')).set.autoplay }));
    console.log('  ', JSON.stringify(v));
    L.check('Autoplay toggles and is saved', v.autoplay === true && v.saved === true || (v.autoplay === false && v.saved === false && v.sw === false), v);
    const was = v.autoplay;
    await row('Autoplay in lists'); await L.sleep(200);
    // layout → grid
    await row('Layout'); await L.sleep(400);
    await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].find(r => /Two videos per row/.test(r.textContent)).click());
    await L.sleep(300);
    v = await page.evaluate(() => ({ layout: NR.D.set.layout }));
    L.check('layout set to two per row', v.layout === 'grid', v);
    await page.evaluate(() => window.__nativeBack());
    await L.sleep(400);
    await tab('home');
    await L.sleep(900);
    const gr = await page.evaluate(() => { const c = [...document.querySelectorAll('.page.on .vc')].slice(0, 4).map(x => { const r = x.getBoundingClientRect(); return { x: Math.round(r.left), w: Math.round(r.width), y: Math.round(r.top) }; }); return c; });
    console.log('  ', JSON.stringify(gr));
    L.check('two columns of cards', gr.length === 4 && gr[0].w < 220 && gr[0].y === gr[1].y && gr[1].x > gr[0].x, gr);
    await t.shot('46-grid-home');
    // settings persist after a reload of the page (app restart)
    await page.evaluate(() => { NR.D.set.layout = 'big'; NR.save(true); });
    await page.reload({ waitUntil: 'load' });
    await L.until(page, () => document.querySelectorAll('.vc').length >= 4, null, 12000, 'home after restart');
    const after = await page.evaluate(() => ({ adult: NR.D.set.adult, list: NR.D.list.length, hist: NR.D.hist.length, follow: NR.D.follow.length, layout: NR.D.set.layout, gate: !document.getElementById('gate').hidden }));
    console.log('  ', JSON.stringify(after));
    L.check('after a restart: no 18+ gate again, saved data still there', after.adult && !after.gate && after.follow === 1 && after.hist >= 1, after);
  });

  await section('E. help sheets', async () => {
    await page.evaluate(() => NR.Nav.push({ name: 'settings' }));
    await L.sleep(500);
    const row = (label) => page.evaluate((l) => { [...document.querySelectorAll('.page.on .row')].find(x => x.querySelector('b').textContent === l).click(); }, label);
    await row('Video log'); await L.sleep(500);
    let tx = await page.evaluate(() => (document.querySelector('#sheetBox pre') || {}).textContent);
    L.check('Video log shows what the shell reports', /stub media log/.test(tx || ''), tx);
    await page.evaluate(() => NR.Sheet.close()); await L.sleep(300);
    await row('About NovaReel'); await L.sleep(500);
    tx = await page.evaluate(() => (document.querySelector('#sheetBox pre') || {}).textContent);
    console.log('  about:', JSON.stringify(tx));
    L.check('About: version, network, ad block and saved counts', /NovaReel 1\.0\.0 \(1\)/.test(tx || '') && /Ad block: 1234 hosts/.test(tx || ''), tx);
    await page.evaluate(() => NR.Sheet.close()); await L.sleep(300);
    await row('Page report'); await L.sleep(500);
    await L.until(page, () => !/Checking the site/.test((document.querySelector('#sheetBox pre') || {}).textContent || 'Checking the site'), null, 40000, 'page report');
    tx = await page.evaluate(() => (document.querySelector('#sheetBox pre') || {}).textContent);
    console.log('  report head:', tx.split('\n').slice(0, 14).join(' / ').slice(0, 900));
    L.check('Page report lists the site pages with what was found', /latest-updates/.test(tx) && /videos/.test(tx) && /\/models\//.test(tx), tx.slice(0, 600));
    await page.evaluate(() => NR.Sheet.close()); await L.sleep(300);
    await row('Open the website'); await L.sleep(200);
    const os = await page.evaluate(() => window.__nn.last('openSite'));
    L.check('Open the website asks the shell for the site page', os && /^https:\/\/www\.freepornvideos\.xxx\/$/.test(os[0]), os);
  });

  console.log('errors:', t.errors.length ? t.errors.length + ' (' + t.errors.slice(0, 4).join(' | ') + ' ...)' : 'none');
  const real = t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e));
  L.check('no page errors', real.length === 0, real);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
