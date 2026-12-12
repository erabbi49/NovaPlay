/* NovaReel cards: pictures, video cards, tag / model / channel tiles, pager, error views and the paged list that
   every page with videos on it (home, tags, models, channels, search, related, library) is built from. */
(function (G) {
  'use strict';
  var NR = G.NR, h = NR.h, doc = G.document, D = NR.D, Nav = NR.Nav, N = NR.N, Site = G.Site;

  /* ---------- pictures: loaded when they are near the screen, retried when the network drops them ---------- */
  var Img = NR.Img = (function () {
    var io = null;
    if ('IntersectionObserver' in G) {
      io = new G.IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); load(e.target); } });
      }, { rootMargin: '1000px 0px' });
    }
    function load(img) {
      var u = img._u;
      if (!u || img._set === u) return;
      img._set = u;
      img.onload = function () { img.classList.add('ok'); img.classList.remove('bad'); };
      img.onerror = function () {
        img._try = (img._try || 0) + 1;
        if (img._try <= 3) {
          img.removeAttribute('src');
          setTimeout(function () { if (img._u === u) { img._set = null; load(img); } }, 600 * img._try);
        } else { img.classList.add('bad'); }
      };
      img.src = u;
    }
    return {
      /** Shows [url] in [img] (nothing is requested until the picture is near the screen). */
      set: function (img, url) {
        img.decoding = 'async';
        if (!url) { img.classList.add('bad'); return img; }
        img._u = url; img._try = 0; img._set = null;
        img.classList.remove('ok', 'bad');
        if (io) io.observe(img); else load(img);
        return img;
      }
    };
  })();

  /* ---------- video cards ---------- */
  function avatar(ch, other) {
    var name = (ch && ch.name) || (other && other.name) || '';
    var link = ch || other;
    var a = h(link ? 'a.av' : 'span.av', link ? { 'data-go': link.path, 'aria-label': name } : {}, h('i', NR.initial(name)));
    a.style.background = 'hsl(' + NR.hue(name) + ',40%,30%)';
    if (link) a._e = link;
    var rec = link && Site.lookup(link.type, link.slug);
    var pic = (rec && rec.thumb) || (link && link.thumb);
    if (pic) { var im = h('img', { alt: '' }); Img.set(im, pic); a.appendChild(im); }
    return a;
  }
  NR.avatar = avatar;
  function entLink(e, cls) {
    var a = h('a' + (cls || ''), { 'data-go': e.path }, e.name);
    a._e = e;
    return a;
  }
  function inlineControls() {
    return h('div.ic', { 'data-act': 'ic' },
      h('div.icb',
        h('button.ib.cp', { type: 'button', 'data-act': 'ipause', 'aria-label': 'Pause', html: NR.ic('pause') }),
        h('span.ct', '0:00'),
        h('span.sp'),
        h('button.ib.cm', { type: 'button', 'data-act': 'imute', 'aria-label': 'Sound', html: NR.ic('mute') })),
      h('div.sk', h('div.sk-l', h('div.sk-b'), h('div.sk-p')), h('div.sk-k'), h('div.sk-t')));
  }

  /** One video: its picture (with the small play icon on it), then channel, title, models, views. */
  NR.videoCard = function (v, o) {
    o = o || {};
    var ch = v.channel || null, ms = v.models || [];
    var img = h('img.vt', { alt: '', draggable: 'false' });
    var media = h('div.vm', { 'data-act': 'open' },
      h('div.vph', h('i', NR.initial(v.title))),
      img,
      v.hd ? h('span.vb.hd', v.hd) : null,
      (v.durText || v.dur) ? h('span.vb.dur', v.durText || NR.fmtDur(v.dur)) : null,
      h('button.ib.vp', { type: 'button', 'data-act': 'play', 'aria-label': 'Play here', html: NR.ic('play') }),
      h('div.spin'),
      inlineControls());
    Img.set(img, v.thumb);
    var meta = [];
    if (ch) meta.push(entLink(ch, '.ch'));
    var views = NR.fmtViews(v.views); if (views) meta.push(h('span', views));
    var age = NR.ago(v.added); if (age) meta.push(h('span', age));
    if (v.rating != null) meta.push(h('span.rt', { html: NR.ic('like') + NR.esc(v.rating) + '%' }));
    var sub = h('div.vs');
    meta.forEach(function (m, i) { if (i) sub.appendChild(h('span.dot')); sub.appendChild(m); });
    var mline = null;
    if (ms.length) {
      mline = h('div.vmd');
      ms.slice(0, 3).forEach(function (m, i) { if (i) mline.appendChild(doc.createTextNode(', ')); mline.appendChild(entLink(m, '.md')); });
    }
    var info = h('div.vi', { 'data-act': 'open' },
      avatar(ch, ms[0]),
      h('div.vx', h('h3.vtt', v.title || ''), sub, mline),
      h('button.ib.vmenu', { type: 'button', 'data-act': 'more', 'aria-label': 'More', html: NR.ic('more') }));
    if (o.progress) media.appendChild(h('div.prog', h('i', { style: 'width:' + Math.max(2, Math.min(100, o.progress)) + '%' })));
    var card = h('article.vc', { 'data-id': v.id }, media, info);
    card._v = v;
    return card;
  };
  NR.skeletons = function (n, cls) {
    var f = doc.createDocumentFragment();
    for (var i = 0; i < n; i++) f.appendChild(h('div.vc.skc' + (cls ? '.' + cls : ''), h('div.vm.shim'), h('div.vi', h('span.av.shim'), h('div.vx', h('div.sl.shim'), h('div.sl.s2.shim')))));
    return f;
  };

  /** What happens when a video card is pressed: the small icon plays it right there, the video opens the player. */
  doc.addEventListener('click', function (e) {
    if (e.defaultPrevented) return;
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) return;
    var card = t.closest ? t.closest('.vc') : null;
    if (!card || !card._v) return;
    var act = t.getAttribute('data-act'), v = card._v;
    if (act === 'open') { if (card.classList.contains('skc')) return; Nav.openVideo(v, card); }
    else if (act === 'play') { e.stopPropagation(); NR.Inline.start(card, true); }
    else if (act === 'more') { e.stopPropagation(); NR.videoMenu(v, card); }
    else if (act === 'ipause') { e.stopPropagation(); NR.Inline.toggle(); }
    else if (act === 'imute') { e.stopPropagation(); NR.Inline.toggleMute(); }
  });

  NR.videoMenu = function (v, card) {
    var rows = [];
    rows.push({ icon: 'play', label: 'Open player', fn: function () { Nav.openVideo(v, card); } });
    var inl = NR.inList(v.id);
    rows.push({ icon: inl ? 'check' : 'add', label: inl ? 'Remove from My List' : 'Add to My List', fn: function () { NR.toast(NR.toggleList(v) ? 'Added to My List' : 'Removed from My List'); } });
    if (v.channel) rows.push({ icon: 'tv', label: v.channel.name, sub: 'Channel', fn: function () { Nav.open(v.channel.path, { hint: v.channel }); } });
    (v.models || []).slice(0, 4).forEach(function (m) { rows.push({ icon: 'person', label: m.name, sub: 'Model', fn: function () { Nav.open(m.path, { hint: m }); } }); });
    rows.push({ icon: 'download', label: 'Download', fn: function () { NR.Dl.start(v); } });
    rows.push({ icon: 'share', label: 'Share link', fn: function () { N.share(Site.origin + v.path); } });
    rows.push({ icon: 'open', label: 'Open on the website', fn: function () { N.openSite(Site.origin + v.path); } });
    NR.Sheet.show({ title: v.title, rows: rows });
  };

  /* ---------- tags / models / channels ---------- */
  function entPic(e, cls) {
    var box = h('div.ep' + (cls ? '.' + cls : ''), h('i', NR.initial(e.name)));
    box.style.background = 'hsl(' + NR.hue(e.name) + ',38%,26%)';
    if (e.thumb) { var im = h('img', { alt: '' }); Img.set(im, e.thumb); box.appendChild(im); }
    return box;
  }
  var TYPE_LABEL = { model: 'Model', channel: 'Channel', tag: 'Tag', network: 'Network' };
  NR.typeLabel = function (t) { return TYPE_LABEL[t] || t; };
  /** A round / square picture with the name under it, for the rows on the home page. */
  NR.entTile = function (e) {
    var a = h('a.et.t-' + e.type, { 'data-go': e.path }, entPic(e, e.type === 'model' ? 'round' : 'wide'), h('span.en', e.name));
    a._e = e;
    return a;
  };
  /** A card of the Browse lists. */
  NR.entCard = function (e) {
    var cnt = e.count ? NR.fmtNum(e.count) + ' videos' : '';
    var a = h('a.ec.t-' + e.type, { 'data-go': e.path }, entPic(e, 'card'), h('div.ei', h('b', e.name), cnt ? h('small', cnt) : null));
    a._e = e;
    return a;
  };
  /** A small chip: tag, model or channel names under a video or on a page. */
  NR.entPill = function (e, withIcon) {
    var rec = Site.lookup(e.type, e.slug), pic = (rec && rec.thumb) || e.thumb;
    var a = h('a.pill.p-' + e.type, { 'data-go': e.path });
    if (withIcon && pic) { var im = h('img', { alt: '' }); Img.set(im, pic); a.appendChild(h('span.pa', im)); }
    else if (withIcon) a.appendChild(h('span.pa.ic0', { html: NR.ic(e.type === 'model' ? 'person' : e.type === 'channel' ? 'tv' : 'tag') }));
    a.appendChild(h('span', e.type === 'tag' ? e.name : e.name));
    a._e = e;
    return a;
  };
  NR.rail = function (title, nodes, o) {
    o = o || {};
    return h('section.rail' + (o.cls ? '.' + o.cls : ''),
      h('div.rh', h('h2', title), o.more ? h('button.lnk', { type: 'button', onclick: o.more }, o.moreLabel || 'See all') : null),
      h('div.rs', nodes));
  };

  /* ---------- page numbers: ‹ 1 2 [3] 4 5 … 6181 › ---------- */
  /** The layout setting (one big video per row, or two) takes effect on the lists that are already open. */
  NR.applyLayout = function () {
    var on = D.set.layout === 'grid';
    NR.$$('.pl.vids').forEach(function (e) { e.classList.toggle('grid', on); });
    if (NR.Inline) NR.Inline.sched(300);
  };
  NR.pager = function (cur, last, go, o) {
    o = o || {};
    var hasNext = o.hasNext != null ? !!o.hasNext : cur < last;
    if (hasNext && last <= cur) last = cur + 1;
    if (last <= 1 && !hasNext && cur <= 1) return null;
    var box = h('nav.pg', { 'aria-label': 'Pages' });
    function ask() {
      NR.Sheet.number('Go to page', { min: 1, max: o.exact ? last : 0, value: '', placeholder: o.exact ? '1 – ' + last : 'Page number' }, go);
    }
    var row = h('div.pnr');
    if (cur > 1) row.appendChild(h('button.pn.arr', { type: 'button', 'aria-label': 'Previous page', html: NR.ic('chevl'), onclick: function () { go(cur - 1); } }));
    var nums = [];
    function add(n) { if (n >= 1 && n <= last && nums.indexOf(n) < 0) nums.push(n); }
    add(1);
    for (var i = cur - 2; i <= cur + 2; i++) add(i);
    add(last);
    nums.sort(function (a, b) { return a - b; });
    var prev = 0;
    nums.forEach(function (n) {
      if (prev && n - prev > 1) row.appendChild(h('button.pn.gap', { type: 'button', 'aria-label': 'Go to page', onclick: ask }, '…'));
      row.appendChild(h('button.pn' + (n === cur ? '.cur' : ''), { type: 'button', 'aria-current': n === cur ? 'page' : null, onclick: function () { if (n !== cur) go(n); } }, String(n)));
      prev = n;
    });
    if (hasNext) row.appendChild(h('button.pn.arr', { type: 'button', 'aria-label': 'Next page', html: NR.ic('chev'), onclick: function () { go(cur + 1); } }));
    box.appendChild(row);
    box.appendChild(h('div.pnf', h('span', 'Page ' + cur + (o.exact ? ' of ' + last : '')), h('button.lnk', { type: 'button', onclick: ask }, 'Go to page…')));
    return box;
  };

  /* ---------- errors ---------- */
  var ERR = {
    net: ['Can’t reach the site', 'Check the connection. If the site is blocked on this network, a VPN or a Private DNS (such as 1.1.1.1) usually fixes it.'],
    timeout: ['The site is slow to answer', 'Try again in a moment.'],
    blocked: ['The network sent the request somewhere else', 'Another network (or a VPN) may work.'],
    challenge: ['The site wants to check your browser', 'Open the site once, finish the check, then come back.'],
    notfound: ['Nothing here', 'This page does not exist on the site.'],
    http: ['The site had a problem', 'Try again in a moment.']
  };
  /** A message with Try again (and the site check when that is what is needed). */
  NR.errView = function (err, retry, o) {
    o = o || {};
    var kind = (err && err.kind) || 'net', m = ERR[kind] || ERR.net;
    var box = h('div.err', h('div.ei0', { html: NR.ic(kind === 'notfound' ? 'search' : 'net') }), h('h3', o.title || m[0]), h('p', o.text || m[1]));
    var row = h('div.btnrow');
    if (kind === 'challenge') row.appendChild(h('button.btn', { type: 'button', onclick: function () { N.openSite(Site.origin + (o.path || '/')); } }, 'Open the site'));
    if (retry && kind !== 'notfound') row.appendChild(h('button.btn' + (kind === 'challenge' ? '.ghost' : ''), { type: 'button', onclick: retry }, 'Try again'));
    if (kind !== 'notfound') row.appendChild(h('button.btn.ghost', { type: 'button', onclick: function () { NR.reportSheet(o.path ? [o.path] : null); } }, 'Details'));
    box.appendChild(row);
    return box;
  };

  /* ---------- the paged list ---------- */
  /** The list behind every page of videos (and of tags / models / channels in Browse).
      o.base: the path of page 1; o.fetch(path, page) → Promise(result); o.items(result) → array; o.node(item) → Node;
      o.key(item) → string (to drop repeats); o.videos: true when the items are video cards (they get autoplay);
      o.onRes(result, page, first); o.empty: text for no items; o.inject: [{after, node: function}]; o.sticky: px kept clear of the top. */
  NR.PagedList = function (o) {
    var self = { el: h('section.pl' + (o.cls ? '.' + o.cls : '')) }, token = 0, seen = {}, startPage = o.startPage || 1;
    var items = h('div.pi'), foot = h('div.pf'), sentinel = null, io = null;
    self.el.appendChild(items); self.el.appendChild(foot);
    self.page = startPage; self.last = 1; self.pattern = null; self.res = null; self.loading = false; self.done = false; self.exact = false;
    var mode = o.mode || D.set.paging;
    if (o.videos) self.el.classList.add('vids');
    if (D.set.layout === 'grid' && o.videos) self.el.classList.add('grid');

    function pathFor(n) {
      if (self.res && self.res.next && n === self.page + 1) return self.res.next;
      return Site.pagePath(self.pattern || o.base, n);
    }
    function clear() {
      if (o.videos) NR.$$('.vc', items).forEach(function (c) { NR.Inline.forget(c); });
      NR.empty(items); seen = {};
    }
    function render(list, n, append) {
      var frag = doc.createDocumentFragment(), count = 0, nodes = [];
      list.forEach(function (it) {
        var k = o.key ? o.key(it) : null;
        if (k != null) { if (seen[k]) return; seen[k] = 1; }
        var node = o.node(it, count);
        node._item = it;
        nodes.push(node); count++;
      });
      if (append && mode === 'endless' && !o.nodiv && n > startPage && nodes.length) frag.appendChild(h('div.pdiv', 'Page ' + n));
      var inj = (!append || n === startPage) && o.inject ? o.inject.slice() : [];
      nodes.forEach(function (node, i) {
        frag.appendChild(node);
        inj.forEach(function (x) { if (!x.done && x.after === i + 1) { x.done = true; var nn = x.node(); if (nn) frag.appendChild(nn); } });
        if (o.videos) { /* the card is in the page after the fragment is attached */ }
      });
      inj.forEach(function (x) { if (!x.done && nodes.length) { x.done = true; var nn = x.node(); if (nn) frag.appendChild(nn); } });
      items.appendChild(frag);
      if (o.videos) nodes.forEach(function (node) { if (node.classList && node.classList.contains('vc')) NR.Inline.observe(node); });
      return count;
    }
    function footer() {
      NR.empty(foot);
      if (sentinel && io) { io.disconnect(); sentinel = null; }
      if (self.loading) return;
      if (o.nopager && mode !== 'pages' && self.done) return;
      if (mode === 'pages') {
        var pg = NR.pager(self.page, self.last, function (n) { self.go(n); }, { hasNext: self.hasNext, exact: self.exact });
        if (pg) foot.appendChild(pg);
      } else if (!self.done) {
        sentinel = h('div.sent', h('div.spin.on'));
        foot.appendChild(sentinel);
        if ('IntersectionObserver' in G) {
          /* the page is the scroller: the margin only counts when the page itself is the root, so the next page starts loading well before the end */
          var sc = self.el.closest ? self.el.closest('.page') : null;
          if (io && io._root !== sc) { io.disconnect(); io = null; }
          if (!io) {
            io = new G.IntersectionObserver(function (es) { if (es[0] && es[0].isIntersecting && !self.loading && !self.done) self.more(); }, { root: sc || null, rootMargin: '900px 0px' });
            io._root = sc;
          }
          io.observe(sentinel);
        }
      } else {
        var pg2 = NR.pager(self.page, self.last, function (n) { self.go(n); }, { hasNext: false, exact: self.exact });
        if (pg2) foot.appendChild(pg2);
      }
    }
    function fail(err, n, append) {
      self.loading = false;
      if (!append) { clear(); NR.empty(foot); items.appendChild(NR.errView(err, function () { self.go(n); }, { path: pathFor(n) })); return; }
      NR.empty(foot);
      foot.appendChild(h('div.more-err', h('span', 'Could not load more.'), h('button.lnk', { type: 'button', onclick: function () { self.more(); } }, 'Try again')));
    }
    function apply(res, n, append) {
      self.loading = false; self.res = res; self.page = n;
      if (res.pattern) self.pattern = res.pattern;
      var list = o.items(res) || [];
      self.last = Math.max(self.last || 1, res.last || 1, n);
      self.exact = self.exact || !!res.pattern || (res.last || 0) > n;   /* once the page count is known it stays known (the last page has no pager links of its own) */
      self.hasNext = !!res.next;
      if (!res.next && !res.guessed) { self.last = Math.max(n, self.exact ? self.last : n); }
      var count = render(list, n, append);
      if (!list.length || (append && !count)) {
        self.done = true;
        if (!append) { if (!list.length) { self.hasNext = false; items.appendChild(h('div.none', o.empty || 'Nothing to show here.')); } }
        else { self.hasNext = false; self.last = Math.max(1, n - 1); self.page = n - 1; }
      }
      if (!self.hasNext) { self.done = true; if (mode === 'pages' && !append && list.length) self.last = Math.max(n, self.exact ? self.last : n); }
      if (o.onRes) { try { o.onRes(res, n, !self.firstDone); } catch (e) { NR.err(e, 'list onRes'); } }
      self.firstDone = true;
      footer();
    }
    /** Shows page [n] (pages mode replaces what is shown; endless mode starts again from [n]). */
    self.go = function (n, keep) {
      var tk = ++token; self.loading = true; self.done = false;
      clear(); NR.empty(foot);
      items.appendChild(o.skel ? o.skel() : NR.skeletons(o.skeletons || 4, o.videos && D.set.layout === 'grid' ? 'g' : ''));
      startPage = n;
      var path = pathFor(n);
      if (n === 1 && o.base) path = Site.pagePath(self.pattern || o.base, 1);
      if (!keep) self.scrollTop();
      return o.fetch(path, n).then(function (res) {
        if (tk !== token) return;
        NR.empty(items); seen = {};
        apply(res, n, false);
      }, function (err) { if (tk === token) fail(err, n, false); });
    };
    /** Endless mode: the next page, added below. */
    self.more = function () {
      if (self.loading || self.done) return;
      var tk = ++token, n = self.page + 1; self.loading = true;
      NR.empty(foot); foot.appendChild(h('div.sent', h('div.spin.on')));
      return o.fetch(pathFor(n), n).then(function (res) {
        if (tk !== token) return;
        apply(res, n, true);
      }, function (err) { if (tk === token) fail(err, n, true); });
    };
    self.reload = function () { Site.forget('list:'); Site.forget('index:'); return self.go(self.page, true); };
    self.scrollTop = function () {
      var sc = self.el.closest ? self.el.closest('.page') : null;
      if (!sc) return;
      var top = self.el.getBoundingClientRect().top - sc.getBoundingClientRect().top - (o.sticky || 0);
      if (top < 0) sc.scrollTop = Math.max(0, sc.scrollTop + top - 4);
    };
    self.destroy = function () {
      token++; if (io) io.disconnect();
      if (o.videos) NR.$$('.vc', items).forEach(function (c) { NR.Inline.forget(c); });
    };
    self.setMode = function (m) { mode = m; };
    self.start = function (n) { return self.go(n || startPage, true); };
    return self;
  };
})(window);
