// A made-up KVS-style tube site for the end-to-end tests. Playwright answers every request to the site's origin
// (and to a fake CDN) from here, so the real app files run exactly as in the WebView, without any network.
const fs = require('fs');
const path = require('path');
const F = require('../unit/fixtures.js');

const H = F.H;
const UI = path.join(__dirname, '..', '..', 'app', 'src', 'main', 'assets', 'ui');
const MEDIA = path.join(__dirname, 'media');
const CLIP = fs.readFileSync(path.join(MEDIA, 'clip.mp4'));
const PLACEHOLDER = fs.readFileSync(path.join(MEDIA, 'placeholder.mp4'));
const PER = 24, TOTAL = 288;

const CHANNELS = [['big-studio', 'Big Studio'], ['nova-films', 'Nova Films'], ['red-room', 'Red Room'], ['night-owl', 'Night Owl'], ['city-lights', 'City Lights'], ['studio-x', 'Studio X']]
  .map(([slug, name]) => ({ slug, name, type: 'channel', prefix: 'sites' }));
const MODELS = [{ slug: 'jane-doe', name: 'Jane Doe' }, { slug: 'amy-lee', name: 'Amy Lee' }];
for (let i = 3; i <= 42; i++) MODELS.push({ slug: 'model-' + i, name: 'Model ' + i });
MODELS.forEach(m => { m.type = 'model'; m.prefix = 'models'; });
const TAGS = [{ slug: 'anal', name: 'Anal' }, { slug: 'big-tits', name: 'Big Tits' }];
for (let i = 3; i <= 32; i++) TAGS.push({ slug: 'tag-' + i, name: 'Tag ' + i });
TAGS.forEach(t => { t.type = 'tag'; t.prefix = 'categories'; });
const NETWORKS = [{ slug: 'mega-net', name: 'Mega Net', type: 'network', prefix: 'networks' }, { slug: 'tiny-net', name: 'Tiny Net', type: 'network', prefix: 'networks' }];

function uniq(list) { const s = {}; return list.filter(x => (s[x.slug] ? false : (s[x.slug] = true))); }
const cacheV = {};
function video(id) {
  if (cacheV[id]) return cacheV[id];
  const models = uniq([MODELS[2 + (id % 40)], MODELS[2 + ((id * 3 + 1) % 40)]].concat(id % 3 === 0 ? [MODELS[0]] : [], id % 5 === 0 ? [MODELS[1]] : []));
  const tags = uniq([TAGS[id % 32], TAGS[(id * 7 + 2) % 32], TAGS[(id * 11 + 5) % 32]]);
  const v = {
    id, slug: 'hot-scene-' + id, title: 'Hot Scene ' + id + (id % 7 === 0 ? ' with Jane' : ''),
    channel: CHANNELS[id % 6], models, tags, network: NETWORKS[id % 2],
    dur: 40, durText: '0:40', rating: 60 + (id % 40), days: 1 + (id % 28), views: 5 + (id * 37) % 900
  };
  if (id === 100) { v.dur = 150; v.durText = '2:30'; }   /* long enough (>= 2 min) that a 5 s clip is clearly a placeholder, while the 40 s test clip is not */
  return (cacheV[id] = v);
}
const ALL = []; for (let i = TOTAL; i >= 1; i--) ALL.push(i);
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

function card(v) {
  return '<div class="item"><a href="' + H + '/videos/' + v.id + '/' + v.slug + '/" title="' + esc(v.title) + '" data-rt="1:x">' +
    '<div class="img"><img class="thumb lazy-load" src="' + F.GIF + '" data-original="https://cdn.example.net/th/' + v.id + '.jpg" alt="' + esc(v.title) + '" data-preview="https://cdn.example.net/pv/' + v.id + '.mp4">' +
    '<span class="is-hd">HD</span></div><strong class="title">' + esc(v.title) + '</strong>' +
    '<div class="wrap"><div class="duration">' + v.durText + '</div><div class="rating positive">' + v.rating + '%</div></div>' +
    '<div class="wrap"><div class="added"><em>' + v.days + ' days ago</em></div><div class="views">' + v.views + 'K</div></div></a>' +
    '<div class="meta"><a href="/sites/' + v.channel.slug + '/">' + v.channel.name + '</a> ' +
    v.models.map(m => '<a href="/models/' + m.slug + '/">' + m.name + '</a>').join(' ') + '</div></div>';
}
function entItem(e, pic) {
  return '<div class="item"><a href="/' + e.prefix + '/' + e.slug + '/" title="' + esc(e.name) + '"><img src="' + F.GIF + '" data-original="https://cdn.example.net/' + pic + '/' + e.slug + '.jpg" alt="' + esc(e.name) + '"><span class="title">' + esc(e.name) + '</span></a><span class="count">' + (e.n || (e.slug.length * 7)) + ' videos</span></div>';
}
function pager(base, qs, p, T) {
  if (T <= 1) return '';
  const href = n => (n === 1 ? base : base + n + '/') + qs;
  let li = p > 1 ? '<li class="prev"><a href="' + href(p - 1) + '">Previous</a></li>' : '<li class="prev"><span>Previous</span></li>';
  for (let n = Math.max(1, p - 2); n <= Math.min(T, p + 2); n++) {
    li += n === p ? '<li class="page-current"><span>' + n + '</span></li>' : '<li class="page"><a href="' + href(n) + '">' + n + '</a></li>';
  }
  if (p < T) li += '<li class="next"><a href="' + href(p + 1) + '">Next</a></li><li class="last"><a href="' + href(T) + '">Last</a></li>';
  return '<div class="pagination"><ul>' + li + '</ul></div>';
}
function sidebar() {
  return '<aside class="side"><h3>Top Models</h3><div class="list-models">' + MODELS.slice(0, 10).map(m => entItem(m, 'm')).join('') + '</div>' +
    '<h3>Top Sites</h3><div class="list-sites">' + CHANNELS.map(c => entItem(c, 'sites')).join('') + '</div>' +
    '<h3>Popular Categories</h3><div class="list-categories">' + TAGS.slice(0, 12).map(t => entItem(t, 'cat')).join('') + '</div></aside>';
}

function sorted(ids, sort) {
  if (sort === 'video_viewed') return ids.slice().sort((a, b) => video(b).views - video(a).views || b - a);
  if (sort === 'rating') return ids.slice().sort((a, b) => video(b).rating - video(a).rating || b - a);
  return ids;
}

/** A page of videos. head: extra header html, base: the page's own path (for the pager), qs: the sort query. */
function listHtml(o) {
  const ids = sorted(o.ids, o.sort), T = Math.max(1, Math.ceil(ids.length / PER)), p = Math.min(o.page, T);
  const slice = ids.slice((p - 1) * PER, p * PER);
  const qs = o.sort ? '?sort_by=' + o.sort : '';
  const meta = (o.ent && o.ent.desc ? '<meta name="description" content="' + esc(o.ent.desc) + '">' : '') +
    (o.ent && o.ent.thumb ? '<meta property="og:image" content="https://cdn.example.net/' + o.ent.thumb + '">' : '');
  const sorts = o.sorts ? '<div class="sort"><span>Sort by:</span><a' + (!o.sort ? ' class="active"' : '') + ' href="' + o.base + '">Latest</a>' +
    '<a' + (o.sort === 'video_viewed' ? ' class="active"' : '') + ' href="' + o.base + '?sort_by=video_viewed">Most Viewed</a>' +
    '<a' + (o.sort === 'rating' ? ' class="active"' : '') + ' href="' + o.base + '?sort_by=rating">Top Rated</a></div>' : '';
  return F.page('<h1>' + esc(o.h1) + '</h1>' + (o.head || '') + sorts + '<div class="list-videos"><div class="margin-fix">' + slice.map(i => card(video(i))).join('') + '</div></div>' +
    pager(o.base, qs, p, T) + sidebar(), meta);
}

const MODEL_BIO = { 'jane-doe': 'Jane Doe is a made-up performer used to test the app. She appears in many scenes.', 'amy-lee': 'Amy Lee is another made-up performer.' };

const HLS_ID = 101;   // this video is only offered as an HLS stream (tests/e2e/t9-hls.js builds the files)
function watchHtml(id) {
  const v = video(id), w = F.watchKvs(id);
  const hls = id === HLS_ID;
  const rel = []; for (let k = 1; k <= 12; k++) rel.push(((id + k * 5) % TOTAL) + 1);
  const html = F.page(
    '<div class="headline"><h1>' + esc(v.title) + '</h1></div><div class="block-video"><div class="player"><script>' +
    "var flashvars = {video_id: '" + id + "', video_title: '" + v.title + "', license_code: '" + F.LICENSE + "', rnd: '1', " +
    (hls ? "hls_url: '" + H + '/hls/' + id + "/index.m3u8', " :
    "video_url: 'function/0/" + H + '/get_file/1/' + F.obfuscate(F.HASH, F.LICENSE) + '/101000/' + id + '/' + id + "_480p.mp4/', video_url_text: '480p', " +
    "video_alt_url: 'function/0/" + H + '/get_file/1/' + F.obfuscate(F.HASH2, F.LICENSE) + '/101000/' + id + '/' + id + "_720p.mp4/', video_alt_url_text: '720p', ") +
    "postfix: '.mp4', preview_url: 'https://cdn.example.net/th/" + id + ".jpg'};</script></div>" +
    '<div class="info"><div class="item">Site: <a href="/sites/' + v.channel.slug + '/">' + v.channel.name + '</a></div>' +
    '<div class="item">Network: <a href="/networks/' + v.network.slug + '/">' + v.network.name + '</a></div>' +
    '<div class="item">Models: ' + v.models.map(m => '<a href="/models/' + m.slug + '/">' + m.name + '</a>').join(', ') + '</div>' +
    '<div class="item">Categories: ' + v.tags.map(t => '<a href="/categories/' + t.slug + '/">' + t.name + '</a>').join(' ') + '</div></div></div>' +
    '<div class="related"><h2>Related</h2><div class="list-videos"><div class="margin-fix">' + rel.map(i => card(video(i))).join('') + '</div></div></div>' +
    '<div class="comments"><div class="comment"><span class="user">bob</span><div class="comment-text">Great one!</div></div>' +
    '<div class="comment"><span class="user">alice</span><div class="comment-text">Loved the second half.</div></div>' +
    '<div class="comment"><span class="user">carl</span><div class="comment-text">More like this please.</div></div>' +
    '<div class="comment"><span class="user">dora</span><div class="comment-text">Fourth comment here.</div></div></div>',
    '<script type="application/ld+json">' + JSON.stringify({
      '@context': 'http://schema.org', '@type': 'VideoObject', name: v.title, description: 'A description of ' + v.title + '. It runs for forty seconds and shows a test pattern.',
      thumbnailUrl: 'https://cdn.example.net/th/' + id + '.jpg', uploadDate: '2024-05-01T10:00:00+00:00', duration: 'PT0H' + Math.floor(v.dur / 60) + 'M' + (v.dur % 60) + 'S', contentUrl: hls ? H + '/hls/' + id + '/index.m3u8' : w.real480,
      interactionStatistic: { '@type': 'InteractionCounter', interactionType: { '@type': 'WatchAction' }, userInteractionCount: String(v.views * 1000) }
    }) + '</script>');
  return html;
}

function homeHtml() {
  return F.page('<h1>Free videos</h1><div class="list-videos"><div class="margin-fix">' + ALL.slice(0, 8).map(i => card(video(i))).join('') + '</div></div>' + sidebar());
}

function svg(label, hue) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="hsl(' + hue + ',60%,35%)"/><stop offset="1" stop-color="hsl(' + ((hue + 60) % 360) + ',60%,18%)"/></linearGradient></defs>' +
    '<rect width="640" height="360" fill="url(#g)"/><text x="320" y="200" font-size="72" font-family="sans-serif" fill="#fff" fill-opacity=".85" text-anchor="middle">' + esc(label) + '</text></svg>';
}

function matchIds(q) {
  q = q.toLowerCase();
  return ALL.filter(id => { const v = video(id); return (v.title + ' ' + v.channel.name + ' ' + v.models.map(m => m.name).join(' ') + ' ' + v.tags.map(t => t.name).join(' ')).toLowerCase().indexOf(q) >= 0; });
}

function install(ctx, opts) {
  opts = opts || {};
  const m = { log: [], delay: 0, fail: {}, failOnce: {}, challenge: {}, offline: false, hits: {}, blocked: [], placeholderIds: {}, rangeLog: [], hlsDir: null, hlsLog: [] };
  m.reset = () => { m.log.length = 0; m.hits = {}; m.rangeLog.length = 0; };
  m.fulfillHtml = (route, body, status) => route.fulfill({ status: status || 200, contentType: 'text/html; charset=utf-8', body });

  async function handle(route) {
    const req = route.request(), url = new URL(req.url()), p = decodeURIComponent(url.pathname), qs = url.search;
    const key = p + qs;
    m.log.push(req.method() + ' ' + url.host + key);
    m.hits[p] = (m.hits[p] || 0) + 1;
    if (m.offline && p.indexOf('/__nova/') !== 0) return route.abort('connectionrefused');

    if (url.host === 'cdn.example.net') {
      const mm = /^\/(th|m|cat|sites|pv)\/([^/]+?)(?:\.\w+)?$/.exec(p);
      if (mm && mm[1] === 'pv') return route.fulfill({ status: 200, contentType: 'video/mp4', body: CLIP });
      if (mm) {
        const label = mm[2].replace(/^model-/, 'M').replace(/^tag-/, 'T').replace(/-/g, ' ');
        let hue = 0; for (const c of mm[2]) hue = (hue * 31 + c.charCodeAt(0)) % 360;
        if (m.delay) await new Promise(r => setTimeout(r, Math.min(m.delay, 300)));
        return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: svg(label, hue), headers: { 'Cache-Control': 'max-age=3600' } });
      }
      return route.fulfill({ status: 404, body: 'x' });
    }
    if (url.host !== 'www.freepornvideos.xxx') { m.blocked.push(req.url()); return route.abort('blockedbyclient'); }

    if (p.indexOf('/__nova/') === 0) {
      const name = p.slice(8) || 'index.html';
      const file = path.join(UI, name);
      if (!file.startsWith(UI) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'no' });
      const ext = path.extname(file);
      return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }[ext] || 'application/octet-stream', headers: { 'Cache-Control': 'no-store' } });
    }
    if (p.indexOf('/hls/') === 0 && m.hlsDir) {
      const f = path.join(m.hlsDir, path.basename(p));
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'no' });
      m.hlsLog.push(path.basename(p));
      return route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'Content-Type': f.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t', 'Cache-Control': 'no-store' } });
    }
    if (p.indexOf('/get_file/') === 0) {
      const id = (/\/(\d+)_\d+p\.mp4/.exec(p) || [])[1];
      const buf = m.placeholderIds[id] ? PLACEHOLDER : CLIP;
      const range = req.headers()['range'];
      m.rangeLog.push(range || '(none)');
      if (opts.mediaDelay) await new Promise(r => setTimeout(r, opts.mediaDelay));
      if (range) {
        const mr = /bytes=(\d*)-(\d*)/.exec(range);
        const a = mr[1] ? +mr[1] : 0, b = mr[2] ? Math.min(+mr[2], buf.length - 1) : buf.length - 1;
        return route.fulfill({ status: 206, body: buf.subarray(a, b + 1), headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + a + '-' + b + '/' + buf.length } });
      }
      return route.fulfill({ status: 200, body: buf, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes' } });
    }

    // site pages
    if (m.delay) await new Promise(r => setTimeout(r, m.delay));
    if (m.challenge[key] || m.challenge[p]) return route.fulfill({ status: 403, contentType: 'text/html', body: '<!DOCTYPE html><html><head><title>Just a moment...</title></head><body><div id="challenge-platform"></div><script>window._cf_chl_opt={cvId:"3"};</script><noscript>Enable JavaScript and cookies to continue</noscript></body></html>' });
    if (m.fail[key] || m.fail[p]) return route.fulfill({ status: m.fail[key] || m.fail[p], contentType: 'text/html', body: '<html><body>Service unavailable</body></html>' });
    if (m.failOnce[key]) { const s = m.failOnce[key]; delete m.failOnce[key]; return route.fulfill({ status: s, contentType: 'text/html', body: '<html><body>Service unavailable</body></html>' }); }

    const sort = url.searchParams.get('sort_by') || '';
    let mm;
    if (p === '/') return m.fulfillHtml(route, homeHtml());
    if ((mm = /^\/(latest-updates|most-popular|top-rated)\/(?:(\d+)\/)?$/.exec(p))) {
      let ids = ALL;
      if (mm[1] === 'most-popular') ids = ALL.slice().sort((a, b) => (b * 7919) % 997 - (a * 7919) % 997);
      if (mm[1] === 'top-rated') ids = ALL.slice().sort((a, b) => video(b).rating - video(a).rating || b - a);
      const h1 = { 'latest-updates': 'Latest Videos', 'most-popular': 'Most Popular Videos', 'top-rated': 'Top Rated Videos' }[mm[1]];
      return m.fulfillHtml(route, listHtml({ h1, ids, page: +(mm[2] || 1), base: '/' + mm[1] + '/' }));
    }
    if (p === '/categories/') return m.fulfillHtml(route, F.page('<h1>Categories</h1><div class="list-categories"><div class="margin-fix">' + TAGS.map(t =>
      '<a class="item" href="/categories/' + t.slug + '/" title="' + esc(t.name) + '"><div class="img"><img data-original="https://cdn.example.net/cat/' + t.slug + '.jpg" alt="' + esc(t.name) + '"></div><strong class="title">' + esc(t.name) + '</strong><div class="videos">' + (t.slug.length * 11) + ' videos</div></a>').join('') + '</div></div>'));
    if ((mm = /^\/models\/(?:(\d+)\/)?$/.exec(p))) {
      const pg = +(mm[1] || 1), per = 20, T = Math.ceil(MODELS.length / per);
      return m.fulfillHtml(route, F.page('<h1>Models</h1><div class="list-models">' + MODELS.slice((pg - 1) * per, pg * per).map(e => entItem(Object.assign({ n: (e.slug.length * 3) + 4 }, e), 'm')).join('') + '</div>' + pager('/models/', '', pg, T)));
    }
    if (p === '/sites/') return m.fulfillHtml(route, F.page('<h1>Channels</h1><div class="list-sites">' + CHANNELS.map(c => entItem(Object.assign({ n: 48 }, c), 'sites')).join('') + '</div>'));
    if (p === '/networks/') return m.fulfillHtml(route, F.page('<h1>Networks</h1><div class="list-networks">' + NETWORKS.map(c => entItem(c, 'sites')).join('') + '</div>'));
    if ((mm = /^\/(categories|models|sites|networks)\/([^/]+)\/(?:(\d+)\/)?$/.exec(p))) {
      const list = { categories: TAGS, models: MODELS, sites: CHANNELS, networks: NETWORKS }[mm[1]];
      const e = list.find(x => x.slug === mm[2]);
      if (!e) return m.fulfillHtml(route, F.page('<h1>Not found</h1>'), 404);
      const ids = ALL.filter(id => { const v = video(id); return mm[1] === 'categories' ? v.tags.some(t => t.slug === e.slug) : mm[1] === 'models' ? v.models.some(x => x.slug === e.slug) : mm[1] === 'sites' ? v.channel.slug === e.slug : v.network.slug === e.slug; });
      const type = { categories: 'tag', models: 'model', sites: 'channel', networks: 'network' }[mm[1]];
      const ent = { desc: MODEL_BIO[e.slug] || (e.name + ' collects every ' + type + ' video of this test site.'), thumb: (type === 'model' ? 'm' : type === 'tag' ? 'cat' : 'sites') + '/' + e.slug + '.jpg' };
      return m.fulfillHtml(route, listHtml({ h1: e.name, ids, page: +(mm[3] || 1), base: '/' + mm[1] + '/' + e.slug + '/', sort, sorts: true, ent,
        head: '<div class="info"><span class="count">' + ids.length + ' videos</span></div><div class="description">' + esc(ent.desc) + '</div>' }));
    }
    if ((mm = /^\/search\/([^/]+)\/(?:(\d+)\/)?$/.exec(p))) {
      const q = mm[1].replace(/-/g, ' ');
      const ids = matchIds(q);
      return m.fulfillHtml(route, listHtml({ h1: 'Search results for ' + q, ids, page: +(mm[2] || 1), base: '/search/' + mm[1] + '/' }));
    }
    if ((mm = /^\/videos\/(\d+)\/([^/]+)\/$/.exec(p))) {
      const id = +mm[1];
      if (id < 1 || id > TOTAL) return m.fulfillHtml(route, F.page('<h1>Not found</h1>'), 404);
      return m.fulfillHtml(route, watchHtml(id));
    }
    return route.fulfill({ status: 404, contentType: 'text/html', body: '<html><body>Not found</body></html>' });
  }
  return ctx.route('**/*', handle).then(() => m);
}

module.exports = { install, video, ALL, TOTAL, PER, MODELS, TAGS, CHANNELS, H };
