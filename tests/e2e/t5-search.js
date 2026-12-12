// Search: live suggestions (models and channels above tags), opening a page directly, text search, recent searches, fresh install learning.
const L = require('./lib.js');

async function section(name, fn) {
  console.log(name);
  try { await fn(); } catch (e) { L.check(name + ' (crashed)', false, String(e.message).slice(0, 300)); }
}
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('#search .sres > *')].map(r => ({ k: r.className.split(' ')[0], t: r.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) })));

(async () => {
  const t = await L.start({});
  const { page } = t;
  await L.until(page, () => document.querySelectorAll('.vc').length >= 6, null, 12000, 'home cards');
  await L.sleep(4500);   // the names of the site are learned in the background

  await section('A. open search', async () => {
    await page.click('.page.on .bar [aria-label="Search"]');
    await L.sleep(500);
    const s = await page.evaluate(() => ({ open: !document.getElementById('search').hidden, body: document.body.classList.contains('searching'), focus: document.activeElement && document.activeElement.className, ph: document.querySelector('#search .sin').placeholder, inl: !!document.querySelector('.vc.act'), cards: document.querySelectorAll('.vc.act').length }));
    console.log('  ', JSON.stringify(s));
    L.check('search opens with the keyboard field focused', s.open && s.body && /sin/.test(s.focus), s);
    await L.sleep(800);
    const act = await page.evaluate(() => document.querySelectorAll('.vc.act').length);
    L.check('feed videos stop while searching', act === 0, act);
    await t.shot('30-search-idle');
  });

  await section('B. live suggestions: models and channels above tags', async () => {
    await page.type('#search .sin', 'ja', { delay: 60 });
    await L.sleep(500);
    let r = await rows(page);
    console.log('  ja ->', JSON.stringify(r.map(x => x.t)));
    L.check('"ja" suggests Jane Doe as a model', r.some(x => /Jane Doe/.test(x.t) && /Model/.test(x.t)), r);
    await page.fill('#search .sin', '');
    await page.type('#search .sin', 'big', { delay: 60 });
    await L.sleep(600);
    r = await rows(page);
    console.log('  big ->', JSON.stringify(r.map(x => x.k + ':' + x.t)));
    const iCh = r.findIndex(x => /Big Studio/.test(x.t)), iTag = r.findIndex(x => /Big Tits/.test(x.t));
    L.check('channel "Big Studio" is listed above tag "Big Tits"', iCh > 0 && iTag > iCh, { iCh, iTag });
    const heads = r.filter(x => x.k === 'sgh').map(x => x.t);
    L.check('sections: Models and channels, then Tags', heads.join('|') === 'Models and channels|Tags', heads);
    await t.shot('31-search-big');
    await page.fill('#search .sin', '');
    await page.type('#search .sin', 'model', { delay: 40 });
    await L.sleep(600);
    r = await rows(page);
    const ents = r.filter(x => x.k === 'sg' && !/^model$/i.test(x.t)).length;
    console.log('  model -> rows', r.length);
    L.check('at most 16 suggestions', ents <= 17 && ents >= 10, ents);
    // typo-tolerant / words in any order
    await page.fill('#search .sin', '');
    await page.type('#search .sin', 'doe jane', { delay: 40 });
    await L.sleep(600);
    r = await rows(page);
    console.log('  "doe jane" ->', JSON.stringify(r.map(x => x.t)));
    L.check('words in any order still find Jane Doe', r.some(x => /Jane Doe/.test(x.t)), r);
  });

  await section('C. a suggestion opens that page directly', async () => {
    await page.fill('#search .sin', '');
    await page.type('#search .sin', 'jane', { delay: 50 });
    await L.sleep(500);
    await page.evaluate(() => { [...document.querySelectorAll('#search .sg')].find(b => /Jane Doe/.test(b.textContent) && b.querySelector('.sgp')).click(); });
    await L.until(page, () => NR.Nav.top().route.name === 'entity' && document.querySelector('.page.on .vc'), null, 8000, 'model page');
    const s = await page.evaluate(() => ({ route: NR.Nav.top().route.name, path: NR.Nav.top().route.path, name: document.querySelector('.page.on .ehn').textContent, closed: document.getElementById('search').hidden, body: document.body.classList.contains('searching') }));
    console.log('  ', JSON.stringify(s));
    L.check('Jane Doe model page opened in the app, search closed', s.name === 'Jane Doe' && /^\/models\/jane-doe\//.test(s.path) && s.closed && !s.body, s);
    await page.evaluate(() => window.__nativeBack());
    await L.sleep(600);
  });

  await section('D. text search', async () => {
    await page.click('.page.on .bar [aria-label="Search"]');
    await L.sleep(400);
    await page.type('#search .sin', 'hot scene 12', { delay: 30 });
    await page.keyboard.press('Enter');
    await L.until(page, () => NR.Nav.top().route.name === 'list' && document.querySelector('.page.on .vc'), null, 8000, 'results');
    await L.sleep(700);
    const s = await page.evaluate(() => ({ path: NR.Nav.top().route.path, head: (document.querySelector('.page.on .sh') || {}).textContent, cards: [...document.querySelectorAll('.page.on .vc')].map(c => c.getAttribute('data-id')), closed: document.getElementById('search').hidden }));
    console.log('  ', JSON.stringify(s));
    L.check('results page for the typed words', /\/search\/hot-scene-12\//.test(s.path) && /hot scene 12/.test(s.head || '') && s.closed, s);
    L.check('lists the matching videos (Hot Scene 12 and 120-129)', s.cards.length === 11 && s.cards.indexOf('12') >= 0 && s.cards.indexOf('120') >= 0, s.cards);
    await t.shot('32-results');
    await page.evaluate(() => window.__nativeBack());
    await L.sleep(500);
    await page.click('.page.on .bar [aria-label="Search"]');
    await L.sleep(500);
    const r = await rows(page);
    console.log('  idle ->', JSON.stringify(r.map(x => x.k + ':' + x.t)));
    L.check('the search is remembered under Recent', r.some(x => /hot scene 12/.test(x.t) && x.k === 'sg'), r);
    await page.evaluate(() => document.querySelector('#search .sgx').click());
    await L.sleep(300);
    const r2 = await rows(page);
    L.check('a recent search can be removed', !r2.some(x => /hot scene 12/.test(x.t)), r2);
    await page.evaluate(() => NR.Search.close());
  });

  await section('E. a fresh install learns names while the person types', async () => {
    const t2 = await L.start({ adult: true });
    const p2 = t2.page;
    await L.until(p2, () => document.querySelectorAll('.vc').length >= 4, null, 12000, 'home cards');
    await p2.click('.page.on .bar [aria-label="Search"]');
    await L.sleep(300);
    const t0 = Date.now();
    await p2.type('#search .sin', 'model 35', { delay: 40 });
    let found = false, r;
    for (let i = 0; i < 30 && !found; i++) { await L.sleep(150); r = await rows(p2); found = r.some(x => /Model 35/.test(x.t) && /Model/.test(x.t) && x.k === 'sg'); }
    console.log('   learned in', Date.now() - t0, 'ms', JSON.stringify(r.map(x => x.t)));
    L.check('"Model 35" appears although it was not in the app yet', found, r);
    console.log('   requests:', t2.mock.log.filter(l => /search|models\/model-35|sites\/model|categories\/model/.test(l)).join(' | '));
    await p2.fill('#search .sin', '');
    await p2.type('#search .sin', 'city', { delay: 40 });
    await L.sleep(1500);
    r = await rows(p2);
    L.check('"City Lights" channel suggested for "city"', r.some(x => /City Lights/.test(x.t)), r.map(x => x.t));
    await t2.browser.close();
  });

  const probes = t.errors.filter(e => /http 404 .*\/(models|sites|categories)\/[a-z0-9-]+\/$/.test(e) && !/categories\/2\//.test(e));
  L.check('no name probes once the whole index is known', probes.length === 0, probes);
  console.log('errors:', t.errors.length ? t.errors.length + ' (' + t.errors.slice(0, 4).join(' | ') + ' ...)' : 'none');
  const real = t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e) && !probes.includes(e));
  L.check('no page errors', real.length === 0, real);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
