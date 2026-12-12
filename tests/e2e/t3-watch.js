// The watch page: details, actions, related feed (endless + autoplay), player controls, fullscreen, quality, download, up next, back.
const L = require('./lib.js');

const wstate = () => {
  const m = NR.Player.mainEl, top = NR.Nav.top();
  return { route: top.route.name, path: top.route.path, t: +(m.currentTime || 0).toFixed(2), paused: m.paused, muted: m.muted, ended: m.ended, d: m.duration, h: m._cur && m._cur.s && m._cur.s.h, src: (m.getAttribute('src') || '').slice(-26), depth: NR.Nav.stack ? NR.Nav.stack.length : -1 };
};

(async () => {
  const t = await L.start({});
  const { page } = t;
  await L.until(page, () => document.querySelectorAll('.vc').length >= 6, null, 12000, 'home cards');
  await page.evaluate(() => { NR.D.set.autoplay = false; NR.Inline.stop(); NR.save(true); });

  console.log('A. open a video by pressing its card (nothing playing before)');
  const tapInfo = await page.evaluate(() => { const c = document.querySelectorAll('.vc')[1]; const i = c.querySelector('.vi') || c.querySelector('.tt'); const r = i.getBoundingClientRect(); return { x: r.left + 140, y: r.top + 14, id: c.getAttribute('data-id') }; });
  await page.touchscreen.tap(tapInfo.x, tapInfo.y);
  await L.until(page, () => NR.Nav.top().route.name === 'watch', null, 5000, 'watch route');
  await L.until(page, () => document.querySelector('.page.on .pb.started') && !NR.Player.mainEl.paused, null, 10000, 'player started');
  await L.sleep(1200);
  let s = await page.evaluate(wstate);
  console.log('  ', JSON.stringify(s));
  L.check('watch page opened for the pressed card', s.route === 'watch' && s.path.indexOf('/' + tapInfo.id + '/') > 0, { s, tapInfo });
  L.check('video plays by itself, from the start', !s.paused && s.t > 0.3 && s.t < 6, s);
  const info = await page.evaluate(() => {
    const q = x => document.querySelector('.page.on ' + x);
    return {
      title: (q('.wt') || {}).textContent, meta: (q('.wm') || {}).textContent, acts: [...document.querySelectorAll('.page.on .wa .ab')].map(b => b.textContent.trim()),
      ch: (q('.wchn b') || {}).textContent, chGo: (q('.wchn') || {}).getAttribute && q('.wchn').getAttribute('data-go'), fol: (q('.fol') || {}).textContent,
      pills: [...document.querySelectorAll('.page.on .pills .pill')].map(p => p.textContent.trim()), desc: (q('.wd') || {}).textContent, cmts: [...document.querySelectorAll('.page.on .cmts .cmi')].length,
      cmtHead: (q('.cmts .rh') || {}).textContent, rel: document.querySelectorAll('.page.on .lh .vc').length, relHead: (q('.wrh') || {}).textContent
    };
  });
  console.log('  ', JSON.stringify(info));
  L.check('title, views, age, rating', /Hot Scene/.test(info.title) && /views/.test(info.meta) && /ago/.test(info.meta) && /%/.test(info.meta), info);
  L.check('four actions: My List, Download, Share, Website', info.acts.join('|') === 'My List|Download|Share|Website', info.acts);
  L.check('channel row with name and Follow', info.ch && /Follow/.test(info.fol) && /^\/sites\//.test(info.chGo || ''), info);
  L.check('model, network and tag pills', info.pills.length >= 5, info.pills);
  L.check('description shown', /description of Hot Scene/.test(info.desc || ''), info.desc);
  L.check('comments folded to one preview', info.cmts === 1 && /Comments/.test(info.cmtHead), info);
  L.check('related videos listed under the player', info.rel >= 8 && /Related/.test(info.relHead), info.rel);
  await L.sleep(800);
  const thumbs = await page.evaluate(() => { const im = [...document.querySelectorAll('.page.on .lh .vc img.vt, .page.on .lh .vc .vt img')]; return { n: im.length, ok: im.filter(i => i.complete && i.naturalWidth > 0).length }; });
  console.log('   related thumbnails', JSON.stringify(thumbs));
  await t.shot('10-watch-top');

  console.log('B. player controls');
  const pbRect = await page.evaluate(() => { const r = document.querySelector('.page.on .pb').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  // centre play/pause button
  await page.click('.page.on .pb [data-p="play"]');
  await L.sleep(500);
  s = await page.evaluate(wstate);
  L.check('centre button pauses', s.paused, s);
  await page.click('.page.on .pb [data-p="play"]');
  await L.sleep(500);
  s = await page.evaluate(wstate);
  L.check('centre button plays again', !s.paused, s);
  // seek bar drag inside the player
  const sk = await page.evaluate(() => { const r = document.querySelector('.page.on .pb .sk').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width, h: r.height }; });
  L.check('player seek bar is finger-sized', sk.h >= 24, sk);
  await L.touchDrag(page, L.line(sk.x + sk.w * 0.1, sk.y, sk.x + sk.w * 0.6, sk.y, 12), 18);
  await L.sleep(500);
  s = await page.evaluate(wstate);
  L.check('drag seeks to ~24 s', s.t > 22 && s.t < 27, s);
  await L.touchDrag(page, L.line(sk.x + sk.w * 0.6, sk.y, sk.x + sk.w * 0.15, sk.y, 12), 18);
  await L.sleep(500);
  s = await page.evaluate(wstate);
  L.check('drag back seeks to ~6 s', s.t > 5 && s.t < 9, s);
  // double tap right side = +10 s
  const before = s.t;
  const tx = pbRect.x + pbRect.w * 0.85, ty = pbRect.y + pbRect.h * 0.4;
  await page.touchscreen.tap(tx, ty); await L.sleep(90); await page.touchscreen.tap(tx, ty);
  await L.sleep(500);
  s = await page.evaluate(wstate);
  L.check('double tap on the right skips +10 s', s.t > before + 8, { before, s });
  const lx = pbRect.x + pbRect.w * 0.15;
  const b2 = s.t;
  await page.touchscreen.tap(lx, ty); await L.sleep(90); await page.touchscreen.tap(lx, ty);
  await L.sleep(500);
  s = await page.evaluate(wstate);
  L.check('double tap on the left skips -10 s', s.t < b2 - 8, { b2, s });
  // mute
  const m0 = (await page.evaluate(wstate)).muted;
  await page.click('.page.on .pb [data-p="mute"]');
  await L.sleep(250);
  s = await page.evaluate(wstate);
  L.check('mute button toggles sound', s.muted === !m0, { m0, s });
  await page.click('.page.on .pb [data-p="mute"]');
  // control size check: all player buttons finger-sized, no borders
  const btns = await page.evaluate(() => [...document.querySelectorAll('.page.on .pb .ib')].map(b => { const r = b.getBoundingClientRect(), cs = getComputedStyle(b); return { p: b.getAttribute('data-p'), w: Math.round(r.width), h: Math.round(r.height), border: cs.borderTopWidth, bg: cs.backgroundColor, shadow: cs.boxShadow, outline: cs.outlineStyle }; }));
  console.log('  ', JSON.stringify(btns));
  L.check('player buttons are finger-sized (>=40 px) with no border', btns.every(b => b.w >= 40 && b.h >= 40 && b.border === '0px'), btns);
  L.check('player buttons have no backgrounds or shadows', btns.every(b => /rgba\(0, 0, 0, 0\)|transparent/.test(b.bg) && b.shadow === 'none'), btns);
  await t.shot('11-player-controls');

  console.log('C. fullscreen');
  await page.click('.page.on .pb [data-p="fs"]');
  await L.sleep(500);
  const fs1 = await page.evaluate(() => { const r = document.querySelector('.page.on .pb').getBoundingClientRect(); return { fs: document.querySelector('.page.on .pb').classList.contains('fs'), body: document.body.classList.contains('fsmode'), r: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }, vw: innerWidth, vh: innerHeight, imm: window.__nn.last('immersive'), ori: window.__nn.last('orientation') }; });
  console.log('  ', JSON.stringify(fs1));
  L.check('fullscreen covers the screen', fs1.fs && fs1.body && fs1.r.w === fs1.vw && fs1.r.h === fs1.vh, fs1);
  L.check('shell told: immersive + landscape', fs1.imm && fs1.imm[0] === true && fs1.ori && fs1.ori[0] === 'landscape', fs1);
  await t.shot('12-fullscreen');
  await page.click('.page.on .pb [data-p="fs"]');
  await L.sleep(400);
  const fs2 = await page.evaluate(() => ({ fs: document.querySelector('.page.on .pb').classList.contains('fs'), body: document.body.classList.contains('fsmode'), imm: window.__nn.last('immersive'), ori: window.__nn.last('orientation') }));
  L.check('leaving fullscreen restores everything', !fs2.fs && !fs2.body && fs2.imm[0] === false && fs2.ori[0] === 'auto', fs2);
  // turning the phone sideways while playing goes fullscreen by itself
  await page.setViewportSize({ width: 860, height: 412 });
  await L.sleep(700);
  const land = await page.evaluate(() => { const r = document.querySelector('.page.on .pb').getBoundingClientRect(); return { fs: document.querySelector('.page.on .pb').classList.contains('fs'), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight, paused: NR.Player.mainEl.paused }; });
  console.log('  ', JSON.stringify(land));
  L.check('landscape turns fullscreen on while playing', land.fs && land.w === land.vw && land.h === land.vh, land);
  await t.shot('13-landscape');
  await page.setViewportSize({ width: 412, height: 860 });
  await L.sleep(700);
  const port = await page.evaluate(() => ({ fs: document.querySelector('.page.on .pb').classList.contains('fs') }));
  L.check('portrait again leaves fullscreen', !port.fs, port);

  console.log('D. quality sheet');
  await page.click('.page.on .pb [data-p="cfg"]');
  await L.sleep(500);
  let rows = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].map(r => r.textContent.trim()));
  console.log('  ', JSON.stringify(rows));
  L.check('player menu: Quality, Speed, Loop, site, copy', rows.length >= 4 && /Quality/.test(rows[0]) && rows.some(r => /Speed/.test(r)), rows);
  await page.evaluate(() => { [...document.querySelectorAll('#sheetBox .row')].find(r => /Quality/.test(r.textContent)).click(); });
  await L.sleep(500);
  rows = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].map(r => r.textContent.trim()));
  console.log('  ', JSON.stringify(rows));
  L.check('quality list has 720p and 480p', rows.some(r => /720/.test(r)) && rows.some(r => /480/.test(r)), rows);
  const tq = (await page.evaluate(wstate)).t;
  await page.evaluate(() => { [...document.querySelectorAll('#sheetBox .row')].find(r => /720/.test(r.textContent)).click(); });
  await L.sleep(2000);
  s = await page.evaluate(wstate);
  console.log('  ', JSON.stringify(s));
  L.check('switched to 720p and kept the position', s.h === 720 && s.t >= tq - 0.5 && !s.paused, { tq, s });
  const sheetOpen = await page.evaluate(() => document.getElementById('sheetBox').children.length);
  console.log('   sheet children after choosing:', sheetOpen);

  console.log('E. actions');
  await page.evaluate(() => { document.querySelector('.page.on').scrollTop = 0; });
  await page.evaluate(() => { [...document.querySelectorAll('.page.on .ab')].find(b => /My List/.test(b.textContent)).click(); });
  await L.sleep(300);
  let st2 = await page.evaluate(() => ({ lab: [...document.querySelectorAll('.page.on .ab')][0].innerHTML.slice(0, 60), inList: NR.D.list.length, toast: (document.getElementById('toast') || {}).textContent }));
  L.check('My List adds the video', st2.inList === 1, st2);
  await page.evaluate(() => { [...document.querySelectorAll('.page.on .ab')].find(b => /My List/.test(b.textContent)).click(); });
  await L.sleep(300);
  st2 = await page.evaluate(() => ({ inList: NR.D.list.length }));
  L.check('and removes it again', st2.inList === 0, st2);
  await page.evaluate(() => { [...document.querySelectorAll('.page.on .ab')].find(b => /Download/.test(b.textContent)).click(); });
  await L.sleep(600);
  rows = await page.evaluate(() => [...document.querySelectorAll('#sheetBox .row')].map(r => r.textContent.trim()));
  console.log('  ', JSON.stringify(rows));
  L.check('download asks for the quality', rows.length === 2 && rows.some(r => /720/.test(r)), rows);
  await page.evaluate(() => { [...document.querySelectorAll('#sheetBox .row')].find(r => /480/.test(r.textContent)).click(); });
  await L.sleep(600);
  const dl = await page.evaluate(() => ({ calls: window.__nn.on('download').map(c => [c[1], c[2], c[3]]), data: Object.keys(NR.D.dl) }));
  console.log('  ', JSON.stringify(dl));
  L.check('download sent to the shell with the real file address and a name', dl.calls.length === 1 && /\/get_file\/1\/[0-9a-f]{32}\/101000\/\d+\/\d+_480p\.mp4/.test(dl.calls[0][0]) && /\.mp4$/.test(dl.calls[0][1]) && dl.data.length === 1, dl);
  await page.evaluate(() => { [...document.querySelectorAll('.page.on .ab')].find(b => /Share/.test(b.textContent)).click(); });
  await L.sleep(200);
  const sh = await page.evaluate(() => window.__nn.last('share'));
  L.check('share sends the page address', sh && /^https:\/\/www\.freepornvideos\.xxx\/videos\/\d+\//.test(sh[0]), sh);
  await page.evaluate(() => { document.querySelector('.page.on .fol').click(); });
  await L.sleep(300);
  const fol = await page.evaluate(() => ({ n: NR.D.follow.length, txt: document.querySelector('.page.on .fol').textContent }));
  L.check('Follow works on the channel row', fol.n === 1 && /Following/.test(fol.txt), fol);

  console.log('F. related feed: autoplay alongside the player, endless');
  const relBefore = await page.evaluate(() => document.querySelectorAll('.page.on .lh .vc').length);
  // autoplay was switched off at the start (so that pressing a card would not hand a playing video over); back on now
  await page.evaluate(() => { NR.D.set.autoplay = true; NR.save(true); NR.Inline.sched(0); });
  // keep the main video away from its end during this part
  await page.evaluate(() => { NR.Player.mainEl.currentTime = 2; });
  await L.swipe(page, 206, 700, 900);
  await L.sleep(1800);
  s = await page.evaluate(() => { const act = document.querySelector('.page.on .vc.act'); const m = NR.Player.mainEl, i = NR.Player.inlineEl; return { main: { paused: m.paused, t: +m.currentTime.toFixed(1), muted: m.muted }, act: act ? { id: act.getAttribute('data-id'), on: act.classList.contains('on'), muted: i.muted, playing: !i.paused } : null, rel: document.querySelectorAll('.page.on .lh .vc').length, st: document.querySelector('.page.on').scrollTop, vids: document.querySelectorAll('.page.on video').length }; });
  console.log('  ', JSON.stringify(s));
  L.check('a related card plays by itself (muted) while the main video plays', s.main.paused === false && s.main.muted === false && s.act && s.act.on && s.act.muted && s.act.playing, s);
  L.check('two videos at most', s.vids === 2, s.vids);
  await t.shot('14-related-autoplay');
  // the card's speaker takes over: main pauses, card gets sound
  await page.evaluate(() => { document.querySelector('.page.on .vc.act .cm').click(); });
  await L.sleep(500);
  s = await page.evaluate(() => ({ mainPaused: NR.Player.mainEl.paused, cardMuted: NR.Player.inlineEl.muted, cardPlaying: !NR.Player.inlineEl.paused, feedMuted: NR.S.muted }));
  L.check('unmuting a related card pauses the main video (one voice)', s.mainPaused && !s.cardMuted && s.cardPlaying, s);
  await page.evaluate(() => { document.querySelector('.page.on .pb [data-p="play"]').click(); });
  await L.sleep(700);
  s = await page.evaluate(() => ({ mainPaused: NR.Player.mainEl.paused, cardMuted: NR.Player.inlineEl.muted, cardPlaying: !NR.Player.inlineEl.paused }));
  L.check('playing the main video again silences the card', !s.mainPaused && s.cardMuted && s.cardPlaying, s);
  const actCard = await page.evaluate(() => { const a = document.querySelector('.page.on .vc.act'); return a ? a.getAttribute('data-id') : null; });
  for (let i = 0; i < 3; i++) { await L.swipe(page, 206, 700, 1500); await L.sleep(1100); }
  // the next batch is fetched when the end comes near: give a slow machine a few seconds to get it
  try { await L.until(page, (b) => document.querySelectorAll('.page.on .lh .vc').length > b + 8, relBefore, 8000, 'more related videos'); } catch (e) { /* reported below */ }
  const relAfter = await page.evaluate(() => document.querySelectorAll('.page.on .lh .vc').length);
  const act2 = await page.evaluate(() => { const a = document.querySelector('.page.on .vc.act'); return a ? a.getAttribute('data-id') : null; });
  console.log('   related cards', relBefore, '->', relAfter, ' active card', actCard, '->', act2);
  const relInfo = await page.evaluate(() => { const p = document.querySelector('.page.on'), se = document.querySelector('.page.on .lh .sent'); const r = se && se.getBoundingClientRect(); return { st: Math.round(p.scrollTop), sh: p.scrollHeight, ch: p.clientHeight, sent: !!se, sentTop: r ? Math.round(r.top) : null, mainPaused: NR.Player.mainEl.paused }; });
  L.check('related list keeps growing while scrolling (endless)', relAfter > relBefore + 8, { relBefore, relAfter, relInfo });
  L.check('autoplay moves along the related list', act2 && act2 !== actCard, { actCard, act2 });
  const dupes = await page.evaluate(() => { const ids = [...document.querySelectorAll('.page.on .lh .vc')].map(c => c.getAttribute('data-id')); return { n: ids.length, uniq: new Set(ids).size, self: ids.indexOf(NR.Nav.top().route.path.split('/')[2]) }; });
  L.check('no duplicates and not the same video', dupes.n === dupes.uniq && dupes.self < 0, dupes);
  // pressing a playing related card opens it and carries on
  const rc = await page.evaluate(() => { const c = document.querySelector('.page.on .vc.act'); const r = c.querySelector('.vm').getBoundingClientRect(); return { id: c.getAttribute('data-id'), x: r.left + r.width / 2, y: r.top + r.height * 0.3, t: NR.Player.inlineEl.currentTime }; });
  await page.touchscreen.tap(rc.x, rc.y);
  await L.until(page, (id) => NR.Nav.top().route.name === 'watch' && NR.Nav.top().route.path.indexOf('/' + id + '/') > 0, rc.id, 5000, 'related video route');
  await L.sleep(1200);
  s = await page.evaluate(() => ({ path: NR.Nav.top().route.path, paused: NR.Player.mainEl.paused, t: +NR.Player.mainEl.currentTime.toFixed(2), muted: NR.Player.mainEl.muted, depth: NR.Nav.depth() }));
  console.log('  ', JSON.stringify(s), 'card was at', rc.t);
  L.check('pressing a playing related card opens it, sound on, no restart', !s.paused && !s.muted && s.t >= rc.t - 0.3, { s, rc });
  await page.evaluate(() => window.__nativeBack());
  await L.sleep(900);
  s = await page.evaluate(() => ({ path: NR.Nav.top().route.path, paused: NR.Player.mainEl.paused, t: +NR.Player.mainEl.currentTime.toFixed(1) }));
  console.log('  back:', JSON.stringify(s));
  L.check('back returns to the first video and plays on', s.path.indexOf('/videos/287/') === 0 && !s.paused, s);

  console.log('G. channel link and back');
  await page.evaluate(() => { document.querySelector('.page.on').scrollTop = 0; NR.Player.mainEl.currentTime = 3; });
  await L.sleep(300);
  const wpath = await page.evaluate(() => NR.Nav.top().route.path);
  await page.evaluate(() => { document.querySelector('.page.on .wchn').click(); });
  await L.until(page, () => NR.Nav.top().route.name !== 'watch', null, 4000, 'channel route');
  await L.until(page, () => document.querySelector('.page.on .vc'), null, 8000, 'channel videos');
  s = await page.evaluate(() => ({ route: NR.Nav.top().route.name, path: NR.Nav.top().route.path, main: !NR.Player.mainEl.paused, owner: !!NR.Player.owner }));
  console.log('  ', JSON.stringify(s));
  L.check('channel name opens the channel page', /^\/sites\//.test(s.path), s);
  L.check('the video stops when leaving the watch page', !s.main && !s.owner, s);
  await t.shot('15-channel-from-watch');
  await page.evaluate(() => window.__nativeBack());
  await L.sleep(900);
  s = await page.evaluate(() => ({ route: NR.Nav.top().route.name, path: NR.Nav.top().route.path, paused: NR.Player.mainEl.paused, t: NR.Player.mainEl.currentTime }));
  console.log('  ', JSON.stringify(s));
  L.check('back returns to the video and plays on', s.route === 'watch' && s.path === wpath && !s.paused, { s, wpath });

  console.log('H. up next');
  await page.evaluate(() => { NR.Player.mainEl.currentTime = 38.8; });
  await L.until(page, () => document.querySelector('.page.on .pb-next.on'), null, 6000, 'up-next card');
  const un = await page.evaluate(() => ({ txt: document.querySelector('.page.on .pb-next').textContent, ended: NR.Player.mainEl.ended }));
  console.log('  ', JSON.stringify(un));
  L.check('"Up next in 5" with Play now / Cancel', /Up next in \d/.test(un.txt) && /Play now/.test(un.txt) && /Cancel/.test(un.txt), un);
  await t.shot('16-upnext');
  const depth0 = await page.evaluate(() => NR.Nav.depth());
  await L.sleep(5600);
  s = await page.evaluate(() => ({ route: NR.Nav.top().route.name, path: NR.Nav.top().route.path, paused: NR.Player.mainEl.paused, depth: NR.Nav.depth(), t: NR.Player.mainEl.currentTime }));
  console.log('  ', JSON.stringify(s), 'depth0', depth0);
  L.check('after 5 s the next video starts by itself', s.route === 'watch' && s.path !== wpath && !s.paused && s.t < 8, { s, wpath });
  L.check('replacing, not stacking, the watch pages', s.depth === depth0, { s, depth0 });
  // cancel works
  await page.evaluate(() => { NR.Player.mainEl.currentTime = 38.8; });
  await L.until(page, () => document.querySelector('.page.on .pb-next.on'), null, 6000, 'up-next card 2');
  const pathNow = await page.evaluate(() => NR.Nav.top().route.path);
  await page.click('.page.on .pb-next [data-p="pn-cancel"]');
  await L.sleep(5600);
  s = await page.evaluate(() => ({ path: NR.Nav.top().route.path, on: !!document.querySelector('.page.on .pb-next.on') }));
  L.check('Cancel keeps the finished video', s.path === pathNow && !s.on, { s, pathNow });

  console.log('I. back button leaves to Home with the list intact');
  await page.evaluate(() => window.__nativeBack());
  await L.sleep(800);
  s = await page.evaluate(() => ({ route: NR.Nav.top().route.name, cards: document.querySelectorAll('.page.on .vc').length, owner: !!NR.Player.owner }));
  console.log('  ', JSON.stringify(s));
  L.check('home is back with its cards', s.route === 'home' && s.cards >= 20 && !s.owner, s);

  console.log('errors:', t.errors.length ? t.errors : 'none');
  const real = t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e));
  L.check('no page errors', real.length === 0, real);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
