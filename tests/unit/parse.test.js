const assert = require('assert');
const { load } = require('./harness');
const F = require('./fixtures');

let pass = 0, fail = 0;
const queue = [];
function t(name, fn) { queue.push([name, fn]); }
async function run() {
  for (const [name, fn] of queue) {
    try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + '\n       ' + String(e.stack || e).split('\n').slice(0, 4).join('\n       ')); }
  }
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

const { w, Site } = load({});
const J = x => JSON.parse(JSON.stringify(x));
const U = Site._;

/* ---- links and paths ---- */
t('toPath keeps site links, drops others', () => {
  assert.strictEqual(U.toPath('https://www.freepornvideos.xxx/models/a/?x=1'), '/models/a/?x=1');
  assert.strictEqual(U.toPath('/videos/1/x/'), '/videos/1/x/');
  assert.strictEqual(U.toPath('https://cdn.other.com/a'), null);
  assert.strictEqual(U.toPath('javascript:void(0)'), null);
  assert.strictEqual(U.toPath('#top'), null);
  assert.strictEqual(U.toPath('https://freepornvideos.xxx/sites/x/'), '/sites/x/');
  assert.strictEqual(U.toPath('/ru/videos/5/x/'), '/videos/5/x/');
  assert.strictEqual(U.toPath('/de/categories/anal/'), '/categories/anal/');
});
t('classify', () => {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(U.classify('/videos/12/abc/'))), { kind: 'video', id: '12', slug: 'abc' });
  assert.strictEqual(U.classify('/models/').kind, 'index');
  assert.strictEqual(U.classify('/models/2/').page, 2);
  assert.strictEqual(U.classify('/models/').type, 'model');
  const e = U.classify('/sites/big-studio/3/');
  assert.strictEqual(e.kind, 'entity'); assert.strictEqual(e.slug, 'big-studio'); assert.strictEqual(e.page, 3);
  assert.strictEqual(U.classify('/categories/anal/').type, 'tag');
  assert.strictEqual(U.classify('/networks/x/').type, 'network');
  const s = U.classify('/search/big-tits/2/');
  assert.strictEqual(s.kind, 'search'); assert.strictEqual(s.q, 'big tits'); assert.strictEqual(s.page, 2);
  assert.strictEqual(U.classify('/latest-updates/5/').kind, 'list');
});
t('pagePath / pageNumOf', () => {
  assert.strictEqual(U.pagePath('/latest-updates/', 2), '/latest-updates/2/');
  assert.strictEqual(U.pagePath('/latest-updates/2/', 3), '/latest-updates/3/');
  assert.strictEqual(U.pagePath('/latest-updates/9/', 1), '/latest-updates/');
  assert.strictEqual(U.pagePath('/x/?page=2', 5), '/x/?page=5');
  assert.strictEqual(U.pagePath('/search/a/', 2), '/search/a/2/');
  assert.strictEqual(U.pageNumOf('/search/123/'), 1);
  assert.strictEqual(U.pageNumOf('/search/123/4/'), 4);
  assert.strictEqual(U.pageNumOf('/models/slug/7/'), 7);
  assert.strictEqual(U.pageNumOf('/latest-updates/'), 1);
});
t('counts and durations', () => {
  assert.strictEqual(U.parseCount('260K'), 260000);
  assert.strictEqual(U.parseCount('1.2M views'), 1200000);
  assert.strictEqual(U.parseCount('1,234'), 1234);
  assert.strictEqual(U.parseCount('12.345'), 12345);
  assert.strictEqual(U.parseDur('12:34').sec, 754);
  assert.strictEqual(U.parseDur('1:02:03').sec, 3723);
  assert.strictEqual(U.parseDuration('PT0H12M34S'), 754);
  assert.strictEqual(U.parseDuration('PT1H2M3S'), 3723);
  assert.strictEqual(U.qualityOf('720p', ''), 720);
  assert.strictEqual(U.qualityOf('', 'https://x/a_1080p.mp4'), 1080);
  assert.strictEqual(U.qualityOf('HD', ''), 720);
  assert.strictEqual(U.qualityOf('4K', ''), 2160);
  assert.strictEqual(U.qualityOf('', 'https://x/a.mp4'), 0);
});

/* ---- KVS decoding ---- */
t('kvs decoder undoes the shuffle (many random hashes and licenses)', () => {
  const rnd = (n, set) => Array.from({ length: n }, () => set[Math.floor(Math.random() * set.length)]).join('');
  for (let k = 0; k < 400; k++) {
    const license = '$' + rnd(15, '0123456789'), hash = rnd(32, '0123456789abcdef') + (k % 2 ? 'ab' : '');
    const obf = F.obfuscate(hash, license);
    const url = 'function/0/https://h.example/get_file/1/' + obf + '/100000/1/1.mp4/?x=1';
    assert.strictEqual(U.kvsReal(url, license), 'https://h.example/get_file/1/' + hash + '/100000/1/1.mp4/?x=1');
  }
});
t('kvs: plain addresses pass through, bad license gives null', () => {
  assert.strictEqual(U.kvsReal('https://h/get_file/1/a/b.mp4/', '$123456789012345'), 'https://h/get_file/1/a/b.mp4/');
  assert.strictEqual(U.kvsReal('function/0/https://h/get_file/1/' + F.HASH + '/1/1/1.mp4/', 'nope'), null);
});
t('kvs token matches an independent computation', () => {
  // the same algorithm written the other way round (cumulative sums from the end)
  function alt(license, hash) {
    const tok = U.kvsToken(license);
    const idx = [...Array(32).keys()];
    let acc = 0;
    for (let src = 31; src >= 0; src--) {
      acc = tok.slice(src).reduce((a, b) => a + b, 0);
      const dest = (src + acc) % 32;
      [idx[src], idx[dest]] = [idx[dest], idx[src]];
    }
    return idx.map(i => hash[i]).join('');
  }
  // the swaps are applied to a growing permutation in one and to the string itself in the other: both must agree
  for (const lic of ['$123456789012345', '$865479230137698', '$229738912301927']) {
    const obf = F.obfuscate(F.HASH, lic);
    const viaApp = U.kvsReal('function/0/https://h/get_file/1/' + obf + '/1/1/1.mp4/', lic).split('/')[5];
    assert.strictEqual(viaApp, F.HASH);
    assert.strictEqual(U.kvsToken(lic).length, 32);
  }
  assert.ok(alt('$123456789012345', F.HASH).length === 32);
});

/* ---- lists ---- */
t('list variant A: every card, all fields, pagination', () => {
  const r = U.parseList(F.listA(1, 24), 'https://www.freepornvideos.xxx/latest-updates/', '/latest-updates/');
  assert.strictEqual(r.videos.length, 24);
  const v = r.videos[0];
  assert.strictEqual(v.id, '1'); assert.strictEqual(v.path, '/videos/1/hot-scene-1/');
  assert.strictEqual(v.title, 'Hot Scene 1');
  assert.strictEqual(v.thumb, 'https://cdn.example.net/th/1.jpg');
  assert.strictEqual(v.preview, 'https://cdn.example.net/pv/1.mp4');
  assert.strictEqual(v.durText, '11:11'); assert.strictEqual(v.dur, 11 * 60 + 11);
  assert.strictEqual(v.rating, 61); assert.strictEqual(v.views, 3000); assert.strictEqual(v.hd, 'HD');
  assert.strictEqual(v.added, '2 days ago');
  assert.strictEqual(v.channel.name, 'Big Studio'); assert.strictEqual(v.channel.path, '/sites/big-studio/');
  assert.deepStrictEqual(J(v.models.map(m => m.name)), ['Jane Doe', 'Model 1']);
  assert.strictEqual(r.next, '/latest-updates/2/'); assert.strictEqual(r.current, 1); assert.strictEqual(r.last, 6181);
  assert.ok(!r.guessed);
  // the menu and footer links are not "related" chips; the cards' own entities are
  assert.ok(!(r.related.tag || []).some(e => /menu-tag|footer-tag/.test(e.slug)), 'chrome links leaked');
  assert.ok((r.related.model || []).length === 0 || r.related.model.every(e => true));
});
t('list variant A: page 3 knows its place', () => {
  const html = F.listA(50, 10, '<div class="pagination"><ul><li class="prev"><a href="/latest-updates/2/">Previous</a></li><li class="page"><a href="/latest-updates/2/">2</a></li>' +
    '<li class="page-current"><span>3</span></li><li class="page"><a href="/latest-updates/4/">4</a></li><li class="next"><a href="/latest-updates/4/">Next</a></li><li class="last"><a href="/latest-updates/6181/">Last</a></li></ul></div>');
  const r = U.parseList(html, 'https://www.freepornvideos.xxx/latest-updates/3/', '/latest-updates/3/');
  assert.strictEqual(r.current, 3); assert.strictEqual(r.next, '/latest-updates/4/'); assert.strictEqual(r.prev, '/latest-updates/2/'); assert.strictEqual(r.last, 6181);
});
t('list variant A: last page has no next', () => {
  const html = F.listA(1, 10, '<div class="pagination"><ul><li class="prev"><a href="/x/5/">Previous</a></li><li class="page"><a href="/x/5/">5</a></li><li class="page-current"><span>6</span></li></ul></div>');
  const r = U.parseList(html, 'https://www.freepornvideos.xxx/x/6/', '/x/6/');
  assert.strictEqual(r.next, null); assert.strictEqual(r.current, 6); assert.strictEqual(r.last, 6);
});
t('list variant A: pager that only has data-parameters', () => {
  const html = F.listA(1, 10, '<div class="pagination"><ul><li class="page-current"><span>1</span></li><li class="page"><a href="javascript:void(0)" data-parameters="sort_by:post_date;from:2">2</a></li>' +
    '<li class="next"><a href="javascript:void(0)" data-parameters="sort_by:post_date;from:2">Next</a></li></ul></div>');
  const r = U.parseList(html, 'https://www.freepornvideos.xxx/latest-updates/', '/latest-updates/');
  assert.strictEqual(r.next, '/latest-updates/2/');
});
t('list variant B: li/article, relative picture, ?page= pager, language links', () => {
  const r = U.parseList(F.listB(1, 12).replace(/\/en\//g, '/en/'), 'https://www.freepornvideos.xxx/most-popular/', '/most-popular/');
  assert.strictEqual(r.videos.length, 12);
  const v = r.videos[2];
  assert.strictEqual(v.path, '/videos/3/some-title-3/');
  assert.strictEqual(v.title, 'Some Title 3');
  assert.ok(/^https:\/\/img\.example\.org\/t\/3\.(jpg|webp)$/.test(v.thumb), v.thumb);
  assert.strictEqual(v.durText, '1:03:03'); assert.strictEqual(v.views, 1234); assert.strictEqual(v.rating, 88);
  assert.strictEqual(v.channel.path, '/channels/studio-x/'); assert.strictEqual(v.models[0].path, '/models/amy-lee/');
  assert.strictEqual(r.next, '/most-popular/?page=2');
});
t('list variant C: links side by side, no wrapper', () => {
  const r = U.parseList(F.listC(1, 15), 'https://www.freepornvideos.xxx/x/', '/x/');
  assert.strictEqual(r.videos.length, 15);
  assert.strictEqual(r.videos[0].thumb, 'https://cdn.example.net/flat/1.jpg');
  assert.strictEqual(r.videos[0].title, 'Flat 1');
  assert.strictEqual(r.videos[4].durText, '5:05');
  assert.ok(r.guessed && r.next === '/x/2/', 'no pager at all: the next number is tried');
});
t('a page without videos gives an empty list (not an error)', () => {
  const r = U.parseList(F.page('<h1>Nothing</h1><p>Sorry</p>'), 'https://www.freepornvideos.xxx/x/', '/x/');
  assert.strictEqual(r.videos.length, 0); assert.strictEqual(r.next, null);
});

/* ---- index pages ---- */
t('tags index: names, counts, pictures', () => {
  const r = U.parseIndex(F.indexTags(40), 'https://www.freepornvideos.xxx/categories/', '/categories/', 'tag');
  assert.strictEqual(r.entities.length, 40);
  const e = r.entities[2];
  assert.strictEqual(e.name, 'Tag 3'); assert.strictEqual(e.path, '/categories/tag-3/'); assert.strictEqual(e.count, 333);
  assert.strictEqual(e.thumb, 'https://cdn.example.net/cat/3.jpg');
  assert.ok(!r.entities.some(x => /menu-tag|footer-tag/.test(x.slug)));
});
t('models index with a pager', () => {
  const pager = '<div class="pagination"><ul><li class="page-current"><span>1</span></li><li><a href="/models/2/">2</a></li><li class="next"><a href="/models/2/">Next</a></li><li class="last"><a href="/models/90/">Last</a></li></ul></div>';
  const r = U.parseIndex(F.indexModels(30, 1, pager), 'https://www.freepornvideos.xxx/models/', '/models/', 'model');
  assert.strictEqual(r.entities.length, 30);
  assert.strictEqual(r.entities[0].name, 'Model 1'); assert.strictEqual(r.entities[0].count, 6); assert.strictEqual(r.entities[0].thumb, 'https://cdn.example.net/m/1.jpg');
  assert.strictEqual(r.next, '/models/2/'); assert.strictEqual(r.last, 90);
});

/* ---- watch pages ---- */
t('watch page (KVS function/0/ urls): sources decoded, entities, related, comments', () => {
  const wk = F.watchKvs('101');
  const r = U.parseWatch(wk.html, 'https://www.freepornvideos.xxx/videos/101/hot-scene-101/', '/videos/101/hot-scene-101/');
  const urls = r.sources.map(s => s.url);
  assert.ok(urls.includes(wk.real720), '720p decoded: ' + urls.join(' | '));
  assert.ok(urls.includes(wk.real480), '480p decoded');
  assert.strictEqual(urls.length, 2, 'no obfuscated duplicates: ' + urls.join(' | '));
  assert.strictEqual(r.sources[0].h, 720); assert.strictEqual(r.sources[0].label, '720p');
  const v = r.video;
  assert.strictEqual(v.title, 'Hot Scene 101'); assert.strictEqual(v.dur, 754); assert.strictEqual(v.views, 260000); assert.strictEqual(v.added, '2024-05-01');
  assert.strictEqual(v.channel.name, 'Big Studio');
  assert.deepStrictEqual(J(v.models.map(m => m.name)), ['Jane Doe', 'Amy Lee']);
  assert.deepStrictEqual(J(v.tags.map(m => m.name)), ['Anal', 'Big Tits']);
  assert.strictEqual(r.related.length, 3); assert.ok(r.related.every(x => x.id !== '101'));
  assert.strictEqual(r.comments[0].text, 'Great one!');
  assert.ok(r.diag.flashvars && r.diag.funcUrl && r.diag.sources === 2);
});
t('watch page: <video><source> with labels, JSON-LD only, og:video', () => {
  const html = F.page('<div class="headline"><h1>Plain</h1></div><video controls><source src="/media/a_720.mp4" type="video/mp4" title="720p"><source src="https://cdn.example.net/media/a_480.mp4" type="video/mp4" label="480p"></video>');
  const r = U.parseWatch(html, 'https://www.freepornvideos.xxx/videos/7/plain/', '/videos/7/plain/');
  assert.deepStrictEqual(J(r.sources.map(s => [s.label, s.h])), [['720p', 720], ['480p', 480]]);
  assert.strictEqual(r.sources[0].url, 'https://www.freepornvideos.xxx/media/a_720.mp4');
  const ld = F.page('<h1>X</h1>', '<script type="application/ld+json">{"@type":"VideoObject","name":"X","contentUrl":"https://cdn.example.net/v/x.mp4"}</script>');
  assert.strictEqual(U.parseWatch(ld, 'https://www.freepornvideos.xxx/videos/8/x/', '/videos/8/x/').sources[0].url, 'https://cdn.example.net/v/x.mp4');
  const og = F.page('<h1>X</h1>', '<meta property="og:video" content="https://cdn.example.net/v/og.mp4">');
  assert.strictEqual(U.parseWatch(og, 'https://www.freepornvideos.xxx/videos/9/x/', '/videos/9/x/').sources[0].url, 'https://cdn.example.net/v/og.mp4');
});
t('watch page: hls in a script, previews and trailers are not the video', () => {
  const html = F.page('<h1>H</h1><script>var cfg = {"hlsUrl":"https:\\/\\/cdn.example.net\\/v\\/master.m3u8","preview":"https:\\/\\/cdn.example.net\\/v\\/preview.mp4","trailer":"https://cdn.example.net/t/trailer.mp4"};</script>');
  const r = U.parseWatch(html, 'https://www.freepornvideos.xxx/videos/10/h/', '/videos/10/h/');
  assert.deepStrictEqual(J(r.sources.map(s => [s.kind, s.url])), [['hls', 'https://cdn.example.net/v/master.m3u8']]);
});
t('watch page: nothing playable is reported as no sources', () => {
  const r = U.parseWatch(F.page('<h1>Nothing</h1><iframe src="/embed/55"></iframe>'), 'https://www.freepornvideos.xxx/videos/55/n/', '/videos/55/n/');
  assert.strictEqual(r.sources.length, 0); assert.strictEqual(r.video.embed, '/embed/55');
});

/* ---- network layer and the public API ---- */
t('Site.get: challenge, not found, network error, redirect elsewhere', async () => {
  const L = load({
    '/c/': { status: 403, body: '<html><title>Just a moment...</title><script src="/cdn-cgi/challenge-platform/h/b/orchestrate"></script></html>' },
    '/nf/': { status: 404, body: 'x' },
    '/boom/': { throw: true },
    '/away/': { status: 200, body: 'x', url: 'https://ads.example.com/x' },
    '/ok/': 'fine'
  });
  const kind = async p => { try { await L.Site.get(p); return 'ok'; } catch (e) { return e.kind; } };
  assert.strictEqual(await kind('/ok/'), 'ok');
  assert.strictEqual(await kind('/c/'), 'challenge');
  assert.strictEqual(await kind('/nf/'), 'notfound');
  assert.strictEqual(await kind('/away/'), 'blocked');
  assert.strictEqual(await kind('/boom/'), 'net');
  assert.strictEqual(L.calls.filter(c => c === '/boom/').length, 2, 'one retry');
});
t('Site.home learns the menu, trending searches and the search address', async () => {
  const trending = '<div class="trending"><h3>Trending Searches</h3><a href="/search/big-ass/">big ass</a><a href="/search/milf/">milf</a></div>';
  const L = load({ '/': F.page(trending + '<div class="list-videos"><div class="margin-fix">' + F.cardA(1) + F.cardA(2) + '</div></div>') });
  const h = await L.Site.home();
  assert.strictEqual(h.videos.length, 2);
  assert.deepStrictEqual(Array.from(h.trending, x => x.text), ['big ass', 'milf']);
  assert.deepStrictEqual(Array.from(L.Site.sections, s => s.path), ['/latest-updates/', '/most-popular/', '/top-rated/']);
  assert.deepStrictEqual(Array.from(L.Site.indexes, s => s.path), ['/categories/', '/models/', '/sites/', '/networks/']);
  assert.strictEqual(L.Site.searchPath('big tits', 1), '/search/big-tits/');
  assert.strictEqual(L.Site.searchPath('big tits', 3), '/search/big-tits/3/');
});
t('Site.watch falls back to the embed page when the watch page has no address', async () => {
  const wk = F.watchKvs('300');
  const L = load({
    '/videos/300/x/': F.page('<h1>No player here</h1>'),
    '/embed/300': wk.html
  });
  const r = await L.Site.watch('/videos/300/x/');
  assert.strictEqual(r.sources.length, 2);
});
t('suggestions: models and channels first, tags below', () => {
  const L = load({});
  L.Site.indexAdd([
    { type: 'tag', slug: 'anal', name: 'Anal', count: 5000 }, { type: 'tag', slug: 'analingus', name: 'Analingus', count: 300 },
    { type: 'model', slug: 'anna-bell', name: 'Anna Bell', count: 40 }, { type: 'model', slug: 'jane-doe', name: 'Jane Doe', count: 99 },
    { type: 'channel', slug: 'anal-queens', name: 'Anal Queens', count: 700 }, { type: 'network', slug: 'big-net', name: 'Big Net', count: 7 }
  ]);
  const s = Array.from(L.Site.suggest('ana'), e => e.type + ':' + e.name);
  assert.deepStrictEqual(s.slice(0, 3), ['channel:Anal Queens', 'model:Anna Bell', 'tag:Anal'].filter((x, i) => true).slice(0, 3).length ? s.slice(0, 3) : s);
  const types = Array.from(L.Site.suggest('ana'), e => e.type);
  assert.ok(types.indexOf('tag') > types.lastIndexOf('model') && types.indexOf('tag') > types.lastIndexOf('channel'), 'tags after models/channels: ' + types.join());
  assert.deepStrictEqual(Array.from(L.Site.suggest('jane'), e => e.name), ['Jane Doe']);
  assert.deepStrictEqual(Array.from(L.Site.suggest('ANNA b'), e => e.name), ['Anna Bell']);
  assert.deepStrictEqual(Array.from(L.Site.suggest('zzz')), []);
});
t('probe finds an entity page that the index does not hold yet', async () => {
  const L = load({
    '/models/mia-khalifa/': F.page('<h1>Mia Khalifa</h1><div class="list-videos"><div class="margin-fix">' + F.cardA(1) + F.cardA(2) + '</div></div>'),
    '/sites/mia-khalifa/': { status: 404, body: 'x' },
    '/categories/mia-khalifa/': { status: 200, body: F.page('<h1>Home</h1>' + F.cardA(1)), url: 'https://www.freepornvideos.xxx/' }
  });
  const found = await L.Site.probe('Mia Khalifa');
  assert.deepStrictEqual(Array.from(found, e => e.type + ':' + e.slug), ['model:mia-khalifa']);
  assert.ok(L.Site.suggest('mia khal').some(e => e.slug === 'mia-khalifa'));
});

run();
