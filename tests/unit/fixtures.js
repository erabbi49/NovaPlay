// Synthetic pages in the shapes a KVS-style tube site (and some other themes) uses. They are made up for the tests:
// the real site could not be read from the build sandbox.
const H = 'https://www.freepornvideos.xxx';
const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function page(body, head) {
  return '<!doctype html><html><head><meta charset="utf-8"><title>Site</title>' + (head || '') + '</head><body>' +
    '<header><div class="menu"><a href="/latest-updates/">New</a><a href="/most-popular/">Popular</a><a href="/top-rated/">Top Rated</a>' +
    '<a href="/categories/">Categories</a><a href="/models/">Models</a><a href="/sites/">Sites</a><a href="/networks/">Networks</a>' +
    '<a href="/categories/menu-tag/">Menu Tag</a></div><form data-url="' + H + '/search/%QUERY%/"><input name="q"></form></header>' +
    body + '<footer><a href="/categories/footer-tag/">Footer Tag</a></footer></body></html>';
}

// Variant A: KVS default markup
function cardA(i, o) {
  o = o || {};
  return '<div class="item"><a href="' + H + '/videos/' + i + '/hot-scene-' + i + '/" title="Hot Scene ' + i + '" data-rt="1:x">' +
    '<div class="img"><img class="thumb lazy-load" src="' + GIF + '" data-original="https://cdn.example.net/th/' + i + '.jpg" alt="Hot Scene ' + i + '" data-preview="https://cdn.example.net/pv/' + i + '.mp4">' +
    '<span class="is-hd">HD</span></div><strong class="title">Hot Scene ' + i + '</strong>' +
    '<div class="wrap"><div class="duration">' + (10 + (i % 40)) + ':' + (10 + (i % 50)) + '</div><div class="rating positive">' + (60 + (i % 40)) + '%</div></div>' +
    '<div class="wrap"><div class="added"><em>' + (1 + i % 6) + ' days ago</em></div><div class="views">' + (i * 3) + 'K</div></div></a>' +
    '<div class="meta"><a href="/sites/big-studio/">Big Studio</a> <a href="/models/jane-doe/">Jane Doe</a> <a href="/models/model-' + i + '/">Model ' + i + '</a></div></div>';
}
function listA(from, n, pagerHtml, path) {
  let cards = '';
  for (let i = from; i < from + n; i++) cards += cardA(i);
  return page('<h1>Latest Videos</h1><div class="list-videos"><div class="margin-fix">' + cards + '</div></div>' + (pagerHtml === undefined ?
    '<div class="pagination"><ul><li class="prev"><span>Previous</span></li><li class="page-current"><span>1</span></li>' +
    '<li class="page"><a href="/latest-updates/2/" data-action="ajax" data-parameters="sort_by:post_date;from:2">2</a></li><li class="page"><a href="/latest-updates/3/">3</a></li>' +
    '<li class="next"><a href="/latest-updates/2/">Next</a></li><li class="last"><a href="/latest-updates/6181/">Last</a></li></ul></div>' : pagerHtml));
}

// Variant B: <li><article>, relative links, picture/source, language prefix links, eye icon views
function cardB(i) {
  return '<li class="card"><article><a class="thumb-link" href="/en/videos/' + i + '/some-title-' + i + '/"><picture><source srcset="//img.example.org/t/' + i + '.webp 1x">' +
    '<img src="/static/lazy.gif" data-src="//img.example.org/t/' + i + '.jpg" alt="Some Title ' + i + '"></picture><span class="time">1:0' + (i % 10) + ':03</span></a>' +
    '<h3 class="card-title"><a href="/en/videos/' + i + '/some-title-' + i + '/">Some Title ' + i + '</a></h3>' +
    '<div class="stats"><i class="icon-eye"></i> <span class="views-count">1,2' + (i % 10) + '4</span> <span class="like">88%</span> <time datetime="2024-05-01">3 weeks ago</time></div>' +
    '<a href="/en/models/amy-lee/" class="m">Amy Lee</a> <a href="/channels/studio-x/">Studio X</a></article></li>';
}
function listB(from, n) {
  let c = '';
  for (let i = from; i < from + n; i++) c += cardB(i);
  return page('<h1>Popular</h1><ul class="grid">' + c + '</ul><nav class="pager"><a rel="next" href="/most-popular/?page=2">Next ›</a></nav>',
    '<link rel="next" href="/most-popular/?page=2">');
}

// Variant C: links side by side with no wrapper around a card
function listC(from, n) {
  let c = '';
  for (let i = from; i < from + n; i++) {
    c += '<a href="/videos/' + i + '/flat-' + i + '/"><img data-src="https://cdn.example.net/flat/' + i + '.jpg" alt="Flat ' + i + '"></a>' +
      '<a href="/videos/' + i + '/flat-' + i + '/">Flat ' + i + ' <span>5:0' + (i % 10) + '</span></a>';
  }
  return page('<h1>Flat</h1><div class="content">' + c + '</div>');
}

function indexTags(n, start) {
  let c = '';
  for (let i = start || 1; i < (start || 1) + n; i++) {
    c += '<a class="item" href="/categories/tag-' + i + '/" title="Tag ' + i + '"><div class="img"><img data-original="https://cdn.example.net/cat/' + i + '.jpg" alt="Tag ' + i + '"></div>' +
      '<strong class="title">Tag ' + i + '</strong><div class="videos">' + (i * 111) + ' videos</div></a>';
  }
  return page('<h1>Categories</h1><div class="list-categories"><div class="margin-fix">' + c + '</div></div>');
}
function indexModels(n, start, pager) {
  let c = '';
  for (let i = start; i < start + n; i++) {
    c += '<div class="item"><a href="/models/model-' + i + '/" title="Model ' + i + '"><img src="' + GIF + '" data-original="https://cdn.example.net/m/' + i + '.jpg"><span class="title">Model ' + i + '</span></a><span class="count">' + (i + 5) + ' videos</span></div>';
  }
  return page('<h1>Models</h1><div class="list-models">' + c + '</div>' + (pager || ''));
}

function related(ids) {
  return '<div class="related"><h2>Related</h2><div class="list-videos"><div class="margin-fix">' + ids.map(i => cardA(i)).join('') + '</div></div></div>';
}

// KVS "function/0/" obfuscation, applied in reverse so that the app's decoder has something real to undo
function kvsToken(license) {
  license = license.replace(/\$/g, '');
  const vals = license.split('').map(Number);
  const mod = license.replace(/0/g, '1'), center = Math.floor(mod.length / 2);
  const d = BigInt(mod.slice(0, center + 1)) - BigInt(mod.slice(center));
  const m = String(4n * (d < 0n ? -d : d)).slice(0, center + 1);
  const out = [];
  for (let i = 0; i < m.length; i++) for (let off = 0; off < 4; off++) out.push((vals[i + off] + Number(m[i])) % 10);
  return out;
}
function obfuscate(hash, license) {
  const tok = kvsToken(license), a = hash.slice(0, 32).split('');
  for (let o = 0; o < 32; o++) { // the decoder swaps for o = 31..0; undo in the opposite order
    let sum = 0;
    for (let k = o; k < tok.length; k++) sum += tok[k];
    const l = (o + sum) % 32, t = a[o]; a[o] = a[l]; a[l] = t;
  }
  return a.join('') + hash.slice(32);
}

const LICENSE = '$123456789012345';
const HASH = '0123456789abcdef0123456789abcdef';
const HASH2 = 'fedcba9876543210fedcba9876543210';
function watchKvs(id, withLd) {
  const real480 = H + '/get_file/1/' + HASH + '/101000/' + id + '/' + id + '_480p.mp4/';
  const real720 = H + '/get_file/1/' + HASH2 + '/101000/' + id + '/' + id + '_720p.mp4/';
  const ld = withLd === false ? '' : '<script type="application/ld+json">' + JSON.stringify({
    '@context': 'http://schema.org', '@type': 'VideoObject', name: 'Hot Scene ' + id, description: 'A description of the scene.',
    thumbnailUrl: 'https://cdn.example.net/th/' + id + '.jpg', uploadDate: '2024-05-01T10:00:00+00:00', duration: 'PT0H12M34S', contentUrl: real480,
    interactionStatistic: { '@type': 'InteractionCounter', interactionType: { '@type': 'WatchAction' }, userInteractionCount: '260000' }
  }) + '</script>';
  const fv = "var flashvars = {video_id: '" + id + "', video_title: 'Hot Scene', license_code: '" + LICENSE + "', rnd: '1', " +
    "video_url: 'function/0/" + H + '/get_file/1/' + obfuscate(HASH, LICENSE) + '/101000/' + id + '/' + id + "_480p.mp4/', video_url_text: '480p', " +
    "video_alt_url: 'function/0/" + H + '/get_file/1/' + obfuscate(HASH2, LICENSE) + '/101000/' + id + '/' + id + "_720p.mp4/', video_alt_url_text: '720p', " +
    "postfix: '.mp4', preview_url: 'https://cdn.example.net/th/" + id + ".jpg'};";
  return {
    html: page('<div class="headline"><h1>Hot Scene ' + id + '</h1></div><div class="block-video"><div class="player"><script>' + fv + '</script></div>' +
      '<div class="info"><div class="item">Site: <a href="/sites/big-studio/">Big Studio</a></div><div class="item">Models: <a href="/models/jane-doe/">Jane Doe</a>, <a href="/models/amy-lee/">Amy Lee</a></div>' +
      '<div class="item">Categories: <a href="/categories/anal/">Anal</a> <a href="/categories/big-tits/">Big Tits</a></div></div></div>' +
      related([201, 202, 203]) + '<div class="comments"><div class="comment"><span class="user">bob</span><div class="comment-text">Great one!</div></div></div>', ld),
    real480, real720
  };
}

module.exports = { H, GIF, page, listA, listB, listC, cardA, indexTags, indexModels, related, watchKvs, obfuscate, kvsToken, LICENSE, HASH, HASH2 };
