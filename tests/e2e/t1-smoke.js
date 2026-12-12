// Smoke: boot, 18+ gate, Home renders cards with real thumbnails.
const L = require('./lib.js');

(async () => {
  console.log('boot + gate');
  let t = await L.start({ adult: false });
  const { page } = t;
  await L.sleep(1500);
  const gate = await page.evaluate(() => ({ hidden: document.getElementById('gate').hidden, modal: document.body.classList.contains('modal'), boot: !!document.getElementById('boot'), tabs: document.querySelectorAll('#tabs .tb').length }));
  L.check('gate visible on first launch', gate.hidden === false && gate.modal, gate);
  L.check('4 tab buttons', gate.tabs === 4, gate);
  await t.shot('01-gate');
  await page.click('#gateYes');
  await L.sleep(300);
  const after = await page.evaluate(() => ({ hidden: document.getElementById('gate').hidden, adult: NR.D.set.adult }));
  L.check('gate closes after yes', after.hidden && after.adult, after);

  console.log('home');
  await L.until(page, () => document.querySelectorAll('.vc').length >= 4, null, 10000, 'cards on home');
  await L.sleep(1500);
  const home = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.vc')];
    const imgs = [...document.querySelectorAll('.vc img')];
    return {
      cards: cards.length, imgs: imgs.length, loaded: imgs.filter(i => i.complete && i.naturalWidth > 0).length,
      okClass: imgs.filter(i => i.classList.contains('ok')).length,
      titles: cards.slice(0, 3).map(c => (c.querySelector('.tt') || c.querySelector('.title') || {}).textContent),
      chips: [...document.querySelectorAll('.chips button, .chips .chip')].map(b => b.textContent.trim()),
      rails: document.querySelectorAll('.rail').length, pager: !!document.querySelector('.pager'), html: document.querySelector('.vc') && document.querySelector('.vc').outerHTML.slice(0, 900)
    };
  });
  console.log(JSON.stringify(home, null, 1));
  L.check('home has cards', home.cards >= 8, home.cards);
  L.check('thumbnails loaded', home.loaded >= Math.min(4, home.imgs), { loaded: home.loaded, imgs: home.imgs });
  await t.shot('02-home');
  console.log('errors:', t.errors.length ? t.errors : 'none');
  L.check('no page errors', t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e)).length === 0, t.errors);
  console.log('blocked by mock:', t.mock.blocked);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
