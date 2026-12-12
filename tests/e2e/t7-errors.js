// Things going wrong: site down, browser check, page missing, no network, the site's short "placeholder" clip.
const L = require('./lib.js');

async function section(name, fn) {
  console.log(name);
  try { await fn(); } catch (e) { L.check(name + ' (crashed)', false, String(e.message).slice(0, 400)); }
}

const ERRVIEW = () => {
  const e = [...document.querySelectorAll('.page.on .err')].find(x => x.querySelector(':scope > h3'));
  if (!e) return null;
  return { title: (e.querySelector('h3') || {}).textContent, text: (e.querySelector('p') || {}).textContent, buttons: [...e.querySelectorAll('button')].map(b => b.textContent.trim()), cards: document.querySelectorAll('.page.on .vc').length };
};
const clickBtn = (label) => (l) => { const e = [...document.querySelectorAll('.page.on .err')].find(x => x.querySelector(':scope > h3')); const b = e && [...e.querySelectorAll('button')].find(x => x.textContent.trim() === l); if (b) { b.click(); return true; } return false; };

(async () => {
  const t = await L.start({ goto: false });
  const { page, mock } = t;
  const ignore = (s) => /\/categories\/2\/|503|403|404|net::|connectionrefused|requestfailed/.test(s);

  await section('A. the site answers 503 (Home): message + Try again', async () => {
    mock.fail['/latest-updates/'] = 503; mock.fail['/'] = 503;
    await page.goto(L.ORIGIN + '/__nova/index.html', { waitUntil: 'load' });
    const v = await L.until(page, ERRVIEW, null, 15000, 'error view on Home');
    console.log('  ', JSON.stringify(v));
    L.check('a clear message instead of an empty page', /problem/i.test(v.title) && v.cards === 0, v);
    L.check('Try again and Details buttons', v.buttons.indexOf('Try again') >= 0 && v.buttons.indexOf('Details') >= 0 && v.buttons.indexOf('Open the site') < 0, v.buttons);
    L.check('the site was asked more than once (automatic second attempt)', (mock.hits['/latest-updates/'] || 0) >= 2, mock.hits['/latest-updates/']);
    await t.shot('50-err-503');
    delete mock.fail['/latest-updates/']; delete mock.fail['/'];
    await page.evaluate(clickBtn('Try again'), 'Try again');
    await L.until(page, () => document.querySelectorAll('.page.on .vc').length >= 6 && !document.querySelector('.page.on .err'), null, 12000, 'videos after Try again');
    L.check('Try again loads the videos and the message goes away', true);
    // the tab bar and the header are still usable
    const nav = await page.evaluate(() => !!document.querySelector('#tabs button.on'));
    L.check('tab bar still there', nav);
  });

  await section('B. browser check page (Cloudflare style)', async () => {
    mock.challenge['/latest-updates/'] = true; mock.challenge['/'] = true;
    await page.reload({ waitUntil: 'load' });
    const v = await L.until(page, ERRVIEW, null, 15000, 'challenge view');
    console.log('  ', JSON.stringify(v));
    L.check('says the site wants to check the browser', /check your browser/i.test(v.title), v);
    L.check('Open the site is the main button, Try again second', v.buttons[0] === 'Open the site' && v.buttons.indexOf('Try again') === 1, v.buttons);
    await page.evaluate(clickBtn('Open the site'), 'Open the site');
    await L.sleep(200);
    const os = await page.evaluate(() => window.__nn.last('openSite'));
    L.check('Open the site asks the shell to open the real site', os && /^https:\/\/www\.freepornvideos\.xxx\//.test(os[0]), os);
    await t.shot('51-err-challenge');
    // the person finishes the check; the shell tells the page the site window closed
    delete mock.challenge['/latest-updates/']; delete mock.challenge['/'];
    await page.evaluate(() => window.__onSite());
    await L.until(page, () => document.querySelectorAll('.page.on .vc').length >= 6 && !document.querySelector('.page.on .err'), null, 12000, 'videos after the check');
    L.check('after the site window closes the page reloads by itself', true);
  });

  await section('C. a page that does not exist', async () => {
    await page.evaluate(() => NR.Nav.open('/models/nobody-here/'));
    const v = await L.until(page, ERRVIEW, null, 12000, 'not-found view');
    console.log('  ', JSON.stringify(v));
    L.check('"Nothing here" without a pointless Try again', /nothing here/i.test(v.title) && v.buttons.indexOf('Try again') < 0, v);
    const depth = await page.evaluate(() => NR.Nav.depth());
    await page.evaluate(() => NR.Nav.back());
    await L.sleep(500);
    const d2 = await page.evaluate(() => ({ depth: NR.Nav.depth(), cards: document.querySelectorAll('.page.on .vc').length }));
    L.check('back returns to Home', d2.depth === depth - 1 && d2.cards >= 6, d2);

    await page.evaluate(() => NR.Nav.open('/videos/9999/not-there/'));
    await L.until(page, () => document.querySelector('.page.on .wpv'), null, 8000, 'watch page for a missing video');
    const w = await L.until(page, () => { const e = [...document.querySelectorAll('.page.on .err')].find(x => x.querySelector(':scope > h3')); const m = document.querySelector('.page.on .pb .pb-msg.on'); return e && m ? { title: e.querySelector('h3').textContent, msg: m.textContent, btns: [...m.querySelectorAll('button')].length } : null; }, null, 12000, 'missing video message');
    console.log('  ', JSON.stringify(w));
    L.check('a missing video shows "Nothing here"', /nothing here/i.test(w.title), w);
    L.check('the player says it is gone (no useless buttons)', /not on the site/i.test(w.msg) && w.btns === 0, w);
    await page.evaluate(() => NR.Nav.back());
    await L.sleep(500);
    const d3 = await page.evaluate(() => NR.Nav.depth());
    L.check('back from the missing video works', d3 === depth - 1, d3);
  });

  await section('D. no network at all', async () => {
    mock.offline = true;
    await page.evaluate(() => NR.Nav.open('/sites/big-studio/'));
    const v = await L.until(page, ERRVIEW, null, 15000, 'network error view');
    console.log('  ', JSON.stringify(v));
    L.check('"Can’t reach the site" with Try again', /reach the site/i.test(v.title) && v.buttons.indexOf('Try again') >= 0, v);
    L.check('mentions VPN / Private DNS as the way round a block (no built-in VPN)', /VPN|Private DNS/.test(v.text), v.text);
    await t.shot('52-err-offline');
    mock.offline = false;
    await page.evaluate(clickBtn('Try again'), 'Try again');
    await L.until(page, () => document.querySelectorAll('.page.on .vc').length >= 6 && !document.querySelector('.page.on .err'), null, 12000, 'videos after the network came back');
    L.check('Try again works once the network is back', true);
    await page.evaluate(() => NR.Nav.back());
    await L.sleep(400);
  });

  await section('E. the site answers with its short placeholder clip (long video)', async () => {
    mock.placeholderIds['100'] = true;
    await page.evaluate(() => NR.Nav.open('/videos/100/hot-scene-100/'));
    const m = await L.until(page, () => { const e = document.querySelector('.page.on .pb .pb-msg.on'); return e ? { text: e.textContent, buttons: [...e.querySelectorAll('button')].map(b => b.textContent.trim()), busy: document.querySelector('.page.on .pb').classList.contains('busy') } : null; }, null, 25000, 'player message for the placeholder clip');
    console.log('  ', JSON.stringify(m));
    L.check('says plainly the site only gives a short clip', /short clip/i.test(m.text), m);
    L.check('Try again / Find the video / Open on the site offered', ['Try again', 'Find the video', 'Open on the site'].every(b => m.buttons.indexOf(b) >= 0), m.buttons);
    L.check('the spinner is not left running', !m.busy, m);
    await t.shot('53-placeholder-msg');
    // Open on the site
    await page.evaluate(() => { [...document.querySelectorAll('.page.on .pb .pb-msg button')].find(b => /Open on the site/.test(b.textContent)).click(); });
    await L.sleep(150);
    const os = await page.evaluate(() => window.__nn.last('openSite'));
    L.check('Open on the site opens this video on the real site', os && /\/videos\/100\//.test(os[0]), os);
    // Find the video → the shell's hidden page finds a good address → plays
    await page.evaluate(() => { window.__nn.sniffs.length = 0; [...document.querySelectorAll('.page.on .pb .pb-msg button')].find(b => /Find the video/.test(b.textContent)).click(); });
    await L.sleep(250);
    const sn = await page.evaluate(() => window.__nn.sniffs.slice());
    L.check('Find the video asks the shell to look', sn.length === 1 && /\/videos\/100\//.test(sn[0][1]), sn);
    await page.evaluate((id) => window.__onSniff(id, ['https://www.freepornvideos.xxx/get_file/1/abc/101000/5/5_720p.mp4']), sn[0][0]);
    await L.until(page, () => { const p = document.querySelector('.page.on .pb'); return p && p.classList.contains('started') && !document.querySelector('.page.on .pb .pb-msg.on'); }, null, 15000, 'playing the found address');
    L.check('the found address plays and the message is gone', true);
    const pl = await page.evaluate(() => { const e = [...document.querySelectorAll('.page.on video')].find(v => !v.paused); return e ? { t: e.currentTime, d: e.duration } : null; });
    L.check('a real video is playing (40 s clip)', pl && pl.d > 30, pl);
    await page.evaluate(() => NR.Nav.back());
    await L.sleep(500);
  });

  await section('F. the same placeholder inside a feed (autoplay card)', async () => {
    mock.placeholderIds['100'] = true;
    await page.evaluate(() => NR.Nav.open('/latest-updates/8/'));
    await L.until(page, () => document.querySelector('.page.on .vc[data-id="100"]'), null, 12000, 'page 8');
    await page.evaluate(() => { const c = document.querySelector('.page.on .vc[data-id="100"]'); const p = document.querySelector('.page.on'); p.scrollTop = c.getBoundingClientRect().top + p.scrollTop - 220; });
    await L.sleep(2500);
    const s = await page.evaluate(() => { const c = document.querySelector('.page.on .vc[data-id="100"]'); return { cls: c.className, vp: !!c.querySelector('.vp'), vpShown: c.querySelector('.vp') ? getComputedStyle(c.querySelector('.vp')).display !== 'none' : false, vids: [...document.querySelectorAll('.page.on video')].filter(v => !v.paused).length }; });
    console.log('  ', JSON.stringify(s));
    L.check('the card gave up quietly (no spinner stuck)', !/\bbusy\b/.test(s.cls) && !/\bact\b/.test(s.cls), s.cls);
    L.check('nothing else plays in its place', s.vids <= 1, s);
    // pressing it opens the full player which shows the same plain message
    await page.evaluate(() => document.querySelector('.page.on .vc[data-id="100"] .vt, .page.on .vc[data-id="100"] .vm').click());
    const m = await L.until(page, () => { const e = document.querySelector('.page.on .pb .pb-msg.on'); return e ? e.textContent : null; }, null, 25000, 'message in the player');
    L.check('the player shows the message too', /short clip/i.test(m), m);
    await page.evaluate(() => NR.Nav.back());
    await L.sleep(300);
  });

  const bad = t.errors.filter(e => !ignore(e));
  L.check('no script errors', bad.length === 0, bad.slice(0, 4));
  if (bad.length) console.log(bad.slice(0, 6).join('\n'));
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(2); });
