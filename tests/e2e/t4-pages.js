// Channel / model / tag pages, the page numbers, sorting, endless mode, Browse and search.
const L = require('./lib.js');

async function section(name, fn) {
  console.log(name);
  try { await fn(); } catch (e) { L.check(name + ' (crashed)', false, String(e.message).slice(0, 300)); }
}

(async () => {
  const t = await L.start({});
  const { page } = t;
  await L.until(page, () => document.querySelectorAll('.vc').length >= 6, null, 12000, 'home cards');
  const open = async (path, hint) => { await page.evaluate(([p, hnt]) => NR.Nav.open(p, hnt ? { hint: hnt } : undefined), [path, hint || null]); await L.until(page, () => document.querySelector('.page.on .vc'), null, 10000, 'cards on ' + path); await L.sleep(900); };
  const cards = () => page.evaluate(() => [...document.querySelectorAll('.page.on .vc')].map(c => c.getAttribute('data-id')));

  await section('A. channel page', async () => {
    await open('/sites/big-studio/');
    const h = await page.evaluate(() => {
      const q = x => document.querySelector('.page.on ' + x);
      return { route: NR.Nav.top().route.name, title: (q('.bt') || {}).textContent, name: (q('.ehn') || {}).textContent, cnt: (q('.ehc') || {}).textContent, desc: (q('.ehd') || {}).textContent, descHidden: q('.ehd') && q('.ehd').hidden,
        pic: !!q('.ehp img'), picOk: q('.ehp img') && q('.ehp img').naturalWidth > 0, fol: (q('.fol') || {}).textContent, sorts: [...document.querySelectorAll('.page.on .sorts .chip, .page.on .sorts button')].map(b => b.textContent.trim()),
        rails: [...document.querySelectorAll('.page.on .lh .rail.rel .rh h2')].map(x => x.textContent), cards: document.querySelectorAll('.page.on .vc').length };
    });
    console.log('  ', JSON.stringify(h));
    L.check('entity page with name, type and count', h.route === 'entity' && h.name === 'Big Studio' && /Channel/.test(h.cnt) && /48/.test(h.cnt), h);
    L.check('description from the site', /collects every channel video/.test(h.desc || '') && !h.descHidden, h);
    L.check('picture from the site loaded', h.pic && h.picOk, h);
    L.check('Follow button', /Follow/.test(h.fol), h.fol);
    L.check('sort chips from the site', h.sorts.join('|') === 'Latest|Most Viewed|Top Rated', h.sorts);
    L.check('related models / channels / tags sit between the videos', h.rails.join('|') === 'Related models|Related channels|Related tags', h.rails);
    L.check('24 videos on the first page', h.cards === 24, h.cards);
    await L.until(page, () => document.querySelector('.page.on .vc.act.on'), null, 8000, 'autoplay on the channel page');
    L.check('first video in view autoplays on this page too', true);
    const ids = await cards();
    const chans = await page.evaluate(() => [...new Set([...document.querySelectorAll('.page.on .vc')].map(c => (c.querySelector('.vs .ch') || {}).textContent))]);
    console.log('   channel names on cards:', JSON.stringify(chans));
    L.check('channel name shown under every video', chans.length === 1 && chans[0] === 'Big Studio', chans);
    L.check('every video belongs to this channel (ids multiple of 6)', ids.every(i => +i % 6 === 0), ids.slice(0, 5));
    await t.shot('20-channel');
    // follow
    await page.evaluate(() => document.querySelector('.page.on .fol').click());
    await L.sleep(300);
    const f = await page.evaluate(() => ({ n: NR.D.follow.length, txt: document.querySelector('.page.on .fol').textContent, name: NR.D.follow[0] && NR.D.follow[0].name }));
    L.check('Follow saves the channel', f.n === 1 && /Following/.test(f.txt) && f.name === 'Big Studio', f);
  });

  await section('B. page numbers at the end of a page (channel with 2 pages)', async () => {
    await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = p.scrollHeight; });
    await L.sleep(900);
    const pg = await page.evaluate(() => { const n = document.querySelector('.page.on .pg'); return n ? { nums: [...n.querySelectorAll('.pn')].map(b => b.textContent.trim() || b.getAttribute('aria-label')), cur: (n.querySelector('.pn.cur') || {}).textContent, foot: n.querySelector('.pnf').textContent } : null; });
    console.log('  ', JSON.stringify(pg));
    L.check('pager shown with page numbers', pg && pg.nums.indexOf('1') >= 0 && pg.nums.indexOf('2') >= 0 && pg.cur === '1', pg);
    const first = (await cards())[0];
    await page.evaluate(() => { [...document.querySelectorAll('.page.on .pg .pn')].find(b => b.textContent.trim() === '2').click(); });
    await L.until(page, (f) => { const c = document.querySelector('.page.on .vc'); return c && c.getAttribute('data-id') !== f; }, first, 8000, 'page 2');
    await L.sleep(800);
    const s = await page.evaluate(() => ({ cards: document.querySelectorAll('.page.on .vc').length, first: document.querySelector('.page.on .vc').getAttribute('data-id'), st: document.querySelector('.page.on').scrollTop, top: document.querySelector('.page.on .vc').getBoundingClientRect().top }));
    console.log('  ', JSON.stringify(s), 'first of page 1 was', first);
    L.check('page 2 shows the next 24 videos', s.cards === 24 && +s.first < +first, s);
    L.check('list is back at the top after switching page', s.top < 700, s);
    await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = p.scrollHeight; });
    await L.sleep(800);
    const pg2 = await page.evaluate(() => { const n = document.querySelector('.page.on .pg'); return n ? { cur: (n.querySelector('.pn.cur') || {}).textContent, hasPrev: !!n.querySelector('[aria-label="Previous page"]'), hasNext: !!n.querySelector('[aria-label="Next page"]') } : null; });
    L.check('last page: current 2, Previous but no Next', pg2 && pg2.cur === '2' && pg2.hasPrev && !pg2.hasNext, pg2);
    await page.evaluate(() => document.querySelector('.page.on .pg [aria-label="Previous page"]').click());
    await L.sleep(1200);
    L.check('Previous goes back to page 1', (await cards())[0] === first, await cards());
  });

  await section('C. sort chips', async () => {
    await page.evaluate(() => { document.querySelector('.page.on').scrollTop = 0; });
    await L.sleep(300);
    const before = await cards();
    await page.evaluate(() => { [...document.querySelectorAll('.page.on .sorts button, .page.on .sorts .chip')].find(b => /Most Viewed/.test(b.textContent)).click(); });
    await L.until(page, (f) => { const c = document.querySelector('.page.on .vc'); return c && c.getAttribute('data-id') !== f; }, before[0], 8000, 'sorted list');
    await L.sleep(700);
    const after = await cards();
    const req = t.mock.log.filter(l => /sort_by=video_viewed/.test(l)).slice(-1)[0];
    console.log('   first ids', before.slice(0, 4), '->', after.slice(0, 4), 'request', req);
    L.check('Most Viewed re-orders the list (site sort link used)', after[0] !== before[0] && /\/sites\/big-studio\/\?sort_by=video_viewed/.test(req || ''), { before: before.slice(0, 3), after: after.slice(0, 3), req });
    const act = await page.evaluate(() => [...document.querySelectorAll('.page.on .sorts button, .page.on .sorts .chip')].map(b => b.className + ':' + b.textContent.trim()));
    console.log('  ', JSON.stringify(act));
  });

  await section('D. model page and tag page', async () => {
    await page.evaluate(() => NR.Nav.back && NR.Nav.back());
    await L.sleep(500);
    await open('/models/jane-doe/');
    const m = await page.evaluate(() => { const q = x => document.querySelector('.page.on ' + x); return { name: (q('.ehn') || {}).textContent, cnt: (q('.ehc') || {}).textContent, round: !!q('.ehp.round'), desc: (q('.ehd') || {}).textContent, cards: document.querySelectorAll('.page.on .vc').length }; });
    console.log('  ', JSON.stringify(m));
    L.check('model page: round picture, name, bio, 96 videos', m.name === 'Jane Doe' && m.round && /made-up performer/.test(m.desc) && /96/.test(m.cnt) && m.cards === 24, m);
    await t.shot('21-model');
    await open('/categories/anal/');
    const g = await page.evaluate(() => { const q = x => document.querySelector('.page.on ' + x); return { name: (q('.ehn') || {}).textContent, cnt: (q('.ehc') || {}).textContent, cards: document.querySelectorAll('.page.on .vc').length }; });
    console.log('  ', JSON.stringify(g));
    L.check('tag page lists its videos', g.name === 'Anal' && /Tag/.test(g.cnt) && g.cards >= 20, g);
  });

  await section('E. numbered pages on a long list (Latest: 12 pages) and Go to page', async () => {
    await page.evaluate(() => NR.Nav.open('/latest-updates/'));
    await L.until(page, () => document.querySelector('.page.on .vc'), null, 8000, 'latest');
    await L.sleep(600);
    await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = p.scrollHeight; });
    await L.sleep(900);
    let pg = await page.evaluate(() => { const n = document.querySelector('.page.on .pg'); return n ? { nums: [...n.querySelectorAll('.pn')].map(b => b.textContent.trim() || b.getAttribute('aria-label')), foot: n.querySelector('.pnf').textContent } : null; });
    console.log('  ', JSON.stringify(pg));
    L.check('1 2 3 … 12 like the website', pg && pg.nums.join(' ') === '1 2 3 … 12 Next page' && /Page 1 of 12/.test(pg.foot), pg);
    await page.evaluate(() => { [...document.querySelectorAll('.page.on .pg .pn')].find(b => b.textContent.trim() === '3').click(); });
    await L.until(page, () => { const c = document.querySelector('.page.on .vc'); return c && c.getAttribute('data-id') === '240'; }, null, 8000, 'page 3');
    await L.sleep(500);
    await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = p.scrollHeight; });
    await L.sleep(900);
    pg = await page.evaluate(() => { const n = document.querySelector('.page.on .pg'); return n ? { nums: [...n.querySelectorAll('.pn')].map(b => b.textContent.trim() || b.getAttribute('aria-label')), cur: (n.querySelector('.pn.cur') || {}).textContent } : null; });
    console.log('  ', JSON.stringify(pg));
    L.check('page 3: ‹ 1 2 3 4 5 … 12 ›', pg && pg.cur === '3' && pg.nums.join(' ') === 'Previous page 1 2 3 4 5 … 12 Next page', pg);
    await t.shot('22-pager');
    // Go to page…
    await page.evaluate(() => { document.querySelector('.page.on .pg .pnf .lnk').click(); });
    await L.sleep(500);
    const sh = await page.evaluate(() => ({ open: !!document.querySelector('#sheetBox .numin'), title: (document.querySelector('#sheetBox .sh-t, #sheetBox h3, #sheetBox .st') || {}).textContent }));
    L.check('"Go to page" box opens', sh.open, sh);
    await page.fill('#sheetBox .numin', '9');
    await page.click('#sheetBox .numrow .btn');
    await L.until(page, () => { const c = document.querySelector('.page.on .vc'); return c && c.getAttribute('data-id') === '96'; }, null, 8000, 'page 9');
    await L.sleep(400);
    L.check('Go to page 9 shows page 9 (ids 96..73)', true);
    await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = p.scrollHeight; });
    await L.sleep(800);
    pg = await page.evaluate(() => { const n = document.querySelector('.page.on .pg'); return { cur: (n.querySelector('.pn.cur') || {}).textContent, foot: n.querySelector('.pnf').textContent }; });
    L.check('pager now at 9 of 12', pg.cur === '9' && /Page 9 of 12/.test(pg.foot), pg);
    // bad numbers are refused
    await page.evaluate(() => { document.querySelector('.page.on .pg .pnf .lnk').click(); });
    await L.sleep(400);
    await page.fill('#sheetBox .numin', '99');
    await page.click('#sheetBox .numrow .btn');
    await L.sleep(300);
    const still = await page.evaluate(() => ({ sheet: !!document.querySelector('#sheetBox .numin'), toast: (document.getElementById('toast') || {}).textContent }));
    L.check('a page that does not exist is refused', still.sheet && /1 to 12/.test(still.toast || ''), still);
    await page.evaluate(() => NR.Sheet.close());
  });

  await section('F. endless mode', async () => {
    await page.evaluate(() => { NR.D.set.paging = 'endless'; NR.save(true); });
    await page.evaluate(() => NR.Nav.open('/models/amy-lee/'));
    await L.until(page, () => document.querySelector('.page.on .vc'), null, 8000, 'amy');
    await L.sleep(800);
    const n0 = await page.evaluate(() => document.querySelectorAll('.page.on .vc').length);
    for (let i = 0; i < 3; i++) { await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = p.scrollHeight; }); await L.sleep(1300); }
    const e = await page.evaluate(() => ({ n: document.querySelectorAll('.page.on .vc').length, divs: [...document.querySelectorAll('.page.on .pdiv')].map(d => d.textContent), pg: !!document.querySelector('.page.on .pg') }));
    console.log('  ', n0, JSON.stringify(e));
    L.check('endless: more videos load by themselves, with "Page n" dividers', e.n > n0 && e.divs.length >= 1 && e.divs[0] === 'Page 2', e);
    for (let i = 0; i < 4; i++) { await page.evaluate(() => { const p = document.querySelector('.page.on'); p.scrollTop = p.scrollHeight; }); await L.sleep(1300); }
    const e2 = await page.evaluate(() => ({ n: document.querySelectorAll('.page.on .vc').length, sent: !!document.querySelector('.page.on .sent'), pg: !!document.querySelector('.page.on .pg') }));
    console.log('  ', JSON.stringify(e2));
    L.check('endless: stops at the last page (amy-lee has 57 videos)', e2.n === 57 && !e2.sent, e2);
    await page.evaluate(() => { NR.D.set.paging = 'pages'; NR.save(true); });
  });

  await section('G. Browse', async () => {
    await page.evaluate(() => NR.Nav.tab && NR.Nav.switchTab ? NR.Nav.switchTab('browse') : document.querySelector('#tabs [data-tab="browse"]').click());
    await L.sleep(1200);
    const b = await page.evaluate(() => ({ route: NR.Nav.top().route.name, tab: NR.Nav.tab, segs: [...document.querySelectorAll('.page.on .seg button, .page.on .seg .chip')].map(x => x.textContent.trim()), tiles: document.querySelectorAll('.page.on .et, .page.on .tile, .page.on .ent').length, html: (document.querySelector('.page.on') || {}).className }));
    console.log('  ', JSON.stringify(b));
    await t.shot('23-browse');
    L.check('Browse tab opened with the index types', b.tab === 'browse' && b.segs.length >= 3, b);
  });

  console.log('errors:', t.errors.length ? t.errors : 'none');
  const real = t.errors.filter(e => !/favicon/.test(e) && !/categories\/2\//.test(e) && !/Failed to load resource/.test(e));
  L.check('no page errors', real.length === 0, real);
  await t.browser.close();
  process.exit(L.summary() ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
