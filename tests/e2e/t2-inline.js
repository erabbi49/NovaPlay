// Playing inside the feed: autoplay, one at a time, seek bar (touch drag), mute, pause, the small play icon, hand-over to the player.
const L = require('./lib.js');

const act = () => {
  const c = document.querySelector('.vc.act');
  if (!c) return null;
  const e = NR.Player.inlineEl;
  return { id: c.getAttribute('data-id'), on: c.classList.contains('on'), busy: c.classList.contains('busy'), pa: c.classList.contains('pa'),
    paused: e.paused, muted: e.muted, t: e.currentTime, d: e.duration, rs: e.readyState, videos: document.querySelectorAll('.vc video').length,
    sp: parseFloat(c.querySelector('.sk-p').style.width || '0'), ct: (c.querySelector('.ct') || {}).textContent };
};

(async () => {
  const t = await L.start({});
  const { page } = t;
  await L.until(page, () => document.querySelector('.vc.act.on'), null, 12000, 'first card playing');
  await L.sleep(1800);

  console.log('A. autoplay basics');
  let s = await page.evaluate(act);
  console.log('  ', JSON.stringify(s));
  L.check('card 1 plays in place', s && s.on && !s.paused && s.t > 0.5, s);
  L.check('muted by default', s && s.muted === true);
  L.check('one video element in the feed', s && s.videos === 1, s && s.videos);
  L.check('seek bar progress follows time', s && s.sp > 0 && Math.abs(s.sp - (s.t / s.d) * 100) < 8, s);
  L.check('time label shows', s && /0:0\d \/ 0:40/.test(s.ct || ''), s && s.ct);
  const vis = await page.evaluate(() => {
    const c = document.querySelector('.vc.act');
    const r = el => { const b = el.getBoundingClientRect(), cs = getComputedStyle(el); return { w: Math.round(b.width), h: Math.round(b.height), disp: cs.display, op: cs.opacity, vis: cs.visibility }; };
    return { vp: r(c.querySelector('.vp')), ic: r(c.querySelector('.ic')), sk: r(c.querySelector('.sk')), cp: r(c.querySelector('.cp')), cm: r(c.querySelector('.cm')), hd: r(c.querySelector('.vb.hd') || c.querySelector('.vb')), touchAction: getComputedStyle(c.querySelector('.sk')).touchAction };
  });
  console.log('  ', JSON.stringify(vis));
  L.check('small play icon hidden while playing', vis.vp.disp === 'none', vis.vp);
  L.check('controls visible while playing', vis.ic.op === '1' && vis.cp.w >= 36 && vis.cm.w >= 36, vis);
  L.check('seek bar has a finger-size touch area; sideways drags are its own, vertical swipes still scroll the list', vis.sk.h >= 24 && vis.touchAction === 'pan-y', vis.sk);

  console.log('B. seek bar by touch drag');
  const box = await page.evaluate(() => { const r = document.querySelector('.vc.act .sk').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
  await L.touchDrag(page, L.line(box.x + box.w * 0.10, box.y, box.x + box.w * 0.75, box.y, 14), 18);
  await L.sleep(500);
  s = await page.evaluate(act);
  console.log('  ', JSON.stringify(s));
  L.check('drag forward to 75% seeks to ~30 s', s && s.t > 28 && s.t < 33, s && s.t);
  L.check('keeps playing after a seek', s && !s.paused && s.on, s);
  await L.touchDrag(page, L.line(box.x + box.w * 0.75, box.y, box.x + box.w * 0.20, box.y, 14), 18);
  await L.sleep(500);
  s = await page.evaluate(act);
  L.check('drag back to 20% seeks to ~8 s', s && s.t > 7 && s.t < 11.5, s && s.t);
  // a drag in progress shows the time tip and the knob
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.w * 0.5, y: box.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: box.x + box.w * 0.6, y: box.y }] });
  await L.sleep(120);
  const mid = await page.evaluate(() => { const c = document.querySelector('.vc.act'); return { scrub: c.classList.contains('scrub'), tip: c.querySelector('.sk-t').textContent, op: getComputedStyle(c.querySelector('.sk-t')).opacity, drag: c.querySelector('.sk').classList.contains('drag') }; });
  await t.shot('03-scrub');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  L.check('while dragging: tip shows time at the finger', mid.scrub && mid.drag && /^0:2\d$/.test(mid.tip) && mid.op === '1', mid);
  await L.sleep(400);
  s = await page.evaluate(act);
  L.check('release seeks to ~24 s', s && s.t > 22.5 && s.t < 27, s && s.t);
  // a plain tap on the bar jumps there
  await page.touchscreen.tap(box.x + box.w * 0.9, box.y);
  await L.sleep(500);
  s = await page.evaluate(act);
  console.log('  after tap at 90%:', JSON.stringify(s));
  const openedByTap = await page.evaluate(() => NR.Nav.top().route.name);
  L.check('tap on the bar does not open the player', openedByTap === 'home', openedByTap);
  // a vertical swipe that starts on the bar scrolls the list; it must not be swallowed by the bar
  const sw0 = await page.evaluate(() => { const c = document.querySelector('.vc.act'); const r = c.querySelector('.sk').getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height / 2, st: document.querySelector('.page.on').scrollTop, t: NR.Player.inlineEl.currentTime }; });
  await L.touchDrag(page, L.line(sw0.x, sw0.y, sw0.x, Math.max(120, sw0.y - 280), 16), 16);
  await L.sleep(800);
  const sw1 = await page.evaluate(() => ({ st: document.querySelector('.page.on').scrollTop, t: NR.Player.inlineEl.currentTime, drag: !!document.querySelector('.sk.drag') }));
  L.check('a vertical swipe that starts on the seek bar scrolls the list and does not seek', sw1.st > sw0.st + 120 && !sw1.drag && Math.abs(sw1.t - sw0.t) < 3, { sw0, sw1 });
  await page.evaluate((st) => { document.querySelector('.page.on').scrollTop = st; }, sw0.st);
  await L.until(page, () => !!document.querySelector('.vc.act.on'), null, 8000, 'the card plays again');
  await L.sleep(500);

  console.log('C. mute and pause buttons');
  await page.click('.vc.act .cm');
  await L.sleep(250);
  s = await page.evaluate(act);
  const mset = await page.evaluate(() => NR.S.muted);
  L.check('sound on after pressing the speaker', s && s.muted === false && mset === false, { s, mset });
  const mlabel = await page.evaluate(() => document.querySelector('.vc.act .cm').getAttribute('aria-label'));
  L.check('speaker icon switches', mlabel === 'Sound on', mlabel);
  await page.click('.vc.act .cm');
  await L.sleep(200);
  s = await page.evaluate(act);
  L.check('sound off again', s && s.muted === true, s);
  await page.click('.vc.act .cp');
  await L.sleep(400);
  s = await page.evaluate(act);
  L.check('pause button pauses (card stays active)', s && s.paused && s.pa, s);
  const t0 = s.t;
  await L.sleep(700);
  s = await page.evaluate(act);
  L.check('paused video does not advance', s && Math.abs(s.t - t0) < 0.2, { t0, t: s && s.t });
  await page.click('.vc.act .cp');
  await L.sleep(600);
  s = await page.evaluate(act);
  L.check('play button resumes', s && !s.paused && !s.pa && s.t > t0, s);
  await t.shot('04-inline-playing');

  console.log('D. scrolling hands autoplay to the next card, one at a time');
  const first = (await page.evaluate(act)).id;
  const seen = [first];
  let maxVideos = 1;
  for (let i = 0; i < 4; i++) {
    await L.swipe(page, 206, 600, 330);
    await L.sleep(1500);
    const a = await page.evaluate(act);
    if (a) { maxVideos = Math.max(maxVideos, a.videos); if (seen.indexOf(a.id) < 0) seen.push(a.id); }
    console.log('   scroll', i + 1, JSON.stringify(a));
  }
  L.check('autoplay moved on while scrolling', seen.length >= 3, seen);
  L.check('never more than one video element', maxVideos === 1, maxVideos);
  const cur = await page.evaluate(act);
  L.check('the card in view is the one playing', cur && cur.on && !cur.paused, cur);
  const inView = await page.evaluate(() => { const c = document.querySelector('.vc.act'); const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight }; });
  L.check('playing card is on screen', inView.bottom > 150 && inView.top < inView.vh - 150, inView);
  await t.shot('05-after-scroll');

  console.log('E. small icon plays in place (autoplay off)');
  await page.evaluate(() => { NR.D.set.autoplay = false; NR.Inline.stop(); NR.save(true); });
  await L.sleep(600);
  s = await page.evaluate(act);
  L.check('autoplay off: nothing plays by itself', s === null, s);
  await L.swipe(page, 206, 300, -2000);
  await L.sleep(1200);
  const icons = await page.evaluate(() => [...document.querySelectorAll('.vc .vp')].filter(b => { const r = b.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight - 50 && r.width > 0; }).map(b => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: b.closest('.vc').getAttribute('data-id') }; }));
  console.log('  visible play icons:', JSON.stringify(icons));
  L.check('play icon on cards in view', icons.length >= 1, icons);
  const target = icons[0];
  await page.touchscreen.tap(target.x, target.y);
  await L.sleep(1800);
  s = await page.evaluate(act);
  console.log('  ', JSON.stringify(s));
  L.check('pressing the icon plays right there', s && s.id === target.id && s.on && !s.paused, s);
  const stillHome = await page.evaluate(() => NR.Nav.top().route.name);
  L.check('no extra player opened', stillHome === 'home', stillHome);
  const vpGone = await page.evaluate(() => getComputedStyle(document.querySelector('.vc.act .vp')).display);
  L.check('icon hides while playing', vpGone === 'none', vpGone);
  // pause and the icon comes back? (pause state keeps controls; the icon returns only when the card is not active)
  await page.evaluate(() => { NR.D.set.autoplay = true; NR.save(true); });

  console.log('F. pressing the video opens the player and carries on');
  const before = await page.evaluate(act);
  const mb = await page.evaluate(() => { const r = document.querySelector('.vc.act .vm').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.3 }; });
  await page.touchscreen.tap(mb.x, mb.y);
  await L.until(page, () => NR.Nav.top().route.name === 'watch', null, 5000, 'watch page');
  await L.sleep(1200);
  const w = await page.evaluate(() => {
    const m = NR.Player.mainEl, root = document.querySelector('.page.on .pb');
    const r = root && root.getBoundingClientRect();
    return { route: NR.Nav.top().route.name, t: m.currentTime, paused: m.paused, muted: m.muted, src: (m.getAttribute('src') || '').slice(-40), role: m._role, pb: r && { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top) }, owner: !!NR.Player.owner };
  });
  console.log('  before', JSON.stringify(before), '\n  after ', JSON.stringify(w));
  L.check('player page opened', w.route === 'watch' && w.pb, w);
  L.check('playback carried over (no restart)', w.t >= before.t - 0.3 && !w.paused, { before: before.t, after: w.t });
  L.check('player is 16:9 at the top', w.pb && Math.abs(w.pb.h - w.pb.w * 9 / 16) < 3 && w.pb.top <= 2, w.pb);
  await t.shot('06-watch');

  console.log('errors:', t.errors.length ? t.errors : 'none');
  L.check('no page errors', t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e)).length === 0, t.errors);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
