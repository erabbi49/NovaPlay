// The Browse tab: models / channels / tags / networks, their pages, the filter, opening one, tapping the tab again.
const L = require('./lib.js');

async function section(name, fn) {
  console.log(name);
  try { await fn(); } catch (e) { L.check(name + ' (crashed)', false, String(e.message).slice(0, 400)); }
}

(async () => {
  const t = await L.start({});
  const { page, mock } = t;
  await L.until(page, () => document.querySelectorAll('.vc').length >= 6, null, 12000, 'home cards');
  const tiles = () => page.evaluate(() => [...document.querySelectorAll('.page.on .lh:not([hidden]) .ec')].filter(e => e.offsetParent).map(e => ({ n: e.querySelector('b').textContent, c: (e.querySelector('small') || {}).textContent || '', t: e.className.replace(/.*t-(\w+).*/, '$1'), pic: !!e.querySelector('img'), ok: e.querySelector('img') ? e.querySelector('img').naturalWidth > 0 : null, go: e.getAttribute('data-go'), w: Math.round(e.getBoundingClientRect().width), vis: e.getBoundingClientRect().top < innerHeight })));
  const seg = (label) => page.evaluate((l) => { const b = [...document.querySelectorAll('.page.on .seg .chip')].find(x => x.textContent.trim() === l); if (b) b.click(); return !!b; }, label);

  await section('A. Models (3 pages on the site)', async () => {
    await page.evaluate(() => document.querySelector('#tabs [data-tab="browse"]').click());
    await L.until(page, () => document.querySelectorAll('.page.on .ec').length >= 10, null, 12000, 'model tiles');
    await L.sleep(900);
    const list = await tiles();
    console.log('  ', list.length, JSON.stringify(list.slice(0, 3)));
    L.check('20 models on page 1 (as the site shows them)', list.length === 20, list.length);
    L.check('every tile has a name and a video count', list.every(x => x.n && /videos/.test(x.c)), list.filter(x => !x.n || !/videos/.test(x.c)).slice(0, 3));
    L.check('pictures on screen are loaded (the ones further down load when they come near)', list.filter(x => x.vis).length >= 4 && list.filter(x => x.vis).every(x => x.pic ? x.ok : true), list.filter(x => x.vis && x.pic && !x.ok).length);
    L.check('tiles are models', list.every(x => x.t === 'model'), list.map(x => x.t).slice(0, 3));
    const pg = await page.evaluate(() => ({ nums: [...document.querySelectorAll('.page.on nav.pg .pn')].map(b => b.textContent.trim()), of: (document.querySelector('.page.on .pnf') || {}).textContent }));
    console.log('  ', JSON.stringify(pg));
    L.check('page numbers 1 2 3 under the list', ['1', '2', '3'].every(n => pg.nums.indexOf(n) >= 0), pg);
    await t.shot('60-browse-models');
    const first = list[0].n;
    await page.evaluate(() => { const b = [...document.querySelectorAll('.page.on nav.pg .pn')].find(x => x.textContent.trim() === '3'); b.click(); });
    await L.until(page, () => { const e = document.querySelector('.page.on .pnf'); return e && /Page 3 of 3/.test(e.textContent); }, null, 10000, 'page 3');
    const l3 = await tiles();
    L.check('page 3 has the last 2 models', l3.length === 2 && l3[0].n !== first, l3.map(x => x.n));
    L.check('the last page still says "of 3"', await page.evaluate(() => /Page 3 of 3/.test(document.querySelector('.page.on .pnf').textContent)));
    await page.evaluate(() => { const b = [...document.querySelectorAll('.page.on nav.pg .pn')].find(x => x.textContent.trim() === '1'); b.click(); });
    await L.until(page, () => { const e = document.querySelector('.page.on .pnf'); return e && /Page 1 of 3/.test(e.textContent); }, null, 10000, 'page 1');
  });

  await section('B. the other lists', async () => {
    L.check('Channels segment found', await seg('Channels'));
    await L.until(page, () => document.querySelectorAll('.page.on .ec.t-channel').length >= 3, null, 10000, 'channel tiles');
    await L.sleep(500);
    let list = await tiles();
    console.log('  ', JSON.stringify(list.map(x => x.n)));
    L.check('6 channels, all channel tiles', list.length === 6 && list.every(x => x.t === 'channel'), list.length);
    const pager1 = await page.evaluate(() => !!document.querySelector('.page.on nav.pg .pn'));
    L.check('no page numbers when the site has one page', !pager1);
    L.check('Tags segment', await seg('Tags'));
    await L.until(page, () => document.querySelectorAll('.page.on .ec.t-tag').length >= 10, null, 10000, 'tag tiles');
    list = await tiles();
    L.check('32 tags', list.length === 32, list.length);
    L.check('Networks segment', await seg('Networks'));
    await L.until(page, () => document.querySelectorAll('.page.on .ec.t-network').length >= 1, null, 10000, 'network tiles');
    list = await tiles();
    L.check('2 networks', list.length === 2, list.length);
    await t.shot('61-browse-networks');
  });

  await section('C. filter', async () => {
    await seg('Models');
    await L.until(page, () => document.querySelectorAll('.page.on .ec.t-model').length >= 10, null, 10000, 'model tiles again');
    await page.evaluate(() => { const f = document.querySelector('.page.on input.fin'); f.focus(); });
    await page.keyboard.type('jane', { delay: 40 });
    await L.sleep(700);
    let res = await page.evaluate(() => ({ list: document.querySelector('.page.on .lh:not(.fres)').hidden, names: [...document.querySelectorAll('.page.on .fres .ec b')].map(b => b.textContent), types: [...document.querySelectorAll('.page.on .fres .ec')].map(e => e.className.replace(/.*t-(\w+).*/, '$1')) }));
    console.log('  ', JSON.stringify(res));
    L.check('the filter finds Jane Doe among models only', res.list && res.names.indexOf('Jane Doe') >= 0 && res.types.every(x => x === 'model'), res);
    await t.shot('62-browse-filter');
    await page.evaluate(() => { const f = document.querySelector('.page.on input.fin'); f.value = ''; f.dispatchEvent(new Event('input')); });
    await L.sleep(500);
    res = await page.evaluate(() => ({ listHidden: document.querySelector('.page.on .lh:not(.fres)').hidden, resHidden: document.querySelector('.page.on .fres').hidden }));
    L.check('clearing the filter brings the list back', !res.listHidden && res.resHidden, res);
    await seg('Channels');
    await L.sleep(500);
    await page.evaluate(() => { const f = document.querySelector('.page.on input.fin'); f.focus(); f.value = 'big'; f.dispatchEvent(new Event('input')); });
    await L.sleep(700);
    res = await page.evaluate(() => ({ names: [...document.querySelectorAll('.page.on .fres .ec b')].map(b => b.textContent), ph: document.querySelector('.page.on input.fin').placeholder }));
    console.log('  ', JSON.stringify(res));
    L.check('Channels filter: "big" finds Big Studio, not Big Tits (a tag)', res.names.indexOf('Big Studio') >= 0 && res.names.indexOf('Big Tits') < 0, res);
    L.check('the placeholder follows the segment', /channels/i.test(res.ph), res.ph);
    await page.evaluate(() => { const f = document.querySelector('.page.on input.fin'); f.value = 'zzzzqq'; f.dispatchEvent(new Event('input')); });
    await L.sleep(1100);
    res = await page.evaluate(() => (document.querySelector('.page.on .fres .none') || {}).textContent);
    L.check('no match gives a plain message', /Nothing saved/.test(res || ''), res);
    await page.evaluate(() => { const f = document.querySelector('.page.on input.fin'); f.value = ''; f.dispatchEvent(new Event('input')); });
    await L.sleep(400);
  });

  await section('D. opening one', async () => {
    await seg('Models');
    await L.until(page, () => document.querySelectorAll('.page.on .ec.t-model').length >= 10, null, 10000, 'model tiles');
    await L.sleep(400);
    const nm = await page.evaluate(() => { const a = document.querySelectorAll('.page.on .ec.t-model')[2]; const n = a.querySelector('b').textContent, g = a.getAttribute('data-go'); a.click(); return { n, g }; });
    await L.until(page, () => document.querySelector('.page.on .vc') && document.querySelector('.page.on .ehn'), null, 12000, 'model page');
    const h = await page.evaluate(() => ({ route: NR.Nav.top().route.name, path: NR.Nav.top().route.path, name: document.querySelector('.page.on .ehn').textContent, cards: document.querySelectorAll('.page.on .vc').length }));
    console.log('  ', JSON.stringify(nm), JSON.stringify(h));
    L.check('the tile opens the model page in the app with its videos', h.route === 'entity' && h.path === nm.g && h.name === nm.n && h.cards >= 1, h);
    await page.evaluate(() => NR.Nav.back());
    await L.sleep(600);
    const b = await page.evaluate(() => ({ route: NR.Nav.top().route.name, tab: NR.Nav.tab, tiles: document.querySelectorAll('.page.on .ec.t-model').length, seg: (document.querySelector('.page.on .seg .chip.on') || {}).textContent }));
    L.check('back lands on Browse, same list', b.route === 'browse' && b.tiles >= 10 && b.seg === 'Models', b);
  });

  await section('E. tapping the tab again', async () => {
    await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = 600; });
    await L.sleep(300);
    const st1 = await page.evaluate(() => document.querySelector('.page.on').scrollTop);
    await page.evaluate(() => document.querySelector('#tabs [data-tab="browse"]').click());
    await L.sleep(500);
    const st2 = await page.evaluate(() => document.querySelector('.page.on').scrollTop);
    L.check('second tap goes back to the top', st1 > 300 && st2 < 20, { st1, st2 });
  });

  console.log('errors:', t.errors.length ? t.errors : 'none');
  const real = t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e));
  L.check('no page errors', real.length === 0, real);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
