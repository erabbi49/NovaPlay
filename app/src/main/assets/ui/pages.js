/* NovaReel pages: Home, Browse, Library (My List, Following, History, Downloads), the tag / model / channel / search
   pages, Settings and the page report. The Watch page lives in watch.js, the search box in search.js. */
(function (G) {
  'use strict';
  var NR = G.NR, h = NR.h, doc = G.document, D = NR.D, Nav = NR.Nav, N = NR.N, Site = G.Site, reg = Nav.reg;

  /* ---------- small building blocks ---------- */
  function ibtn(icon, label, fn, cls) {
    return h('button.ib' + (cls ? '.' + cls : ''), { type: 'button', 'aria-label': label, html: NR.ic(icon), onclick: fn });
  }
  NR.ibtn = ibtn;

  /** The bar on top of a page: back button, logo or title, then o.actions (icon buttons) and Search. */
  function topBar(o) {
    o = o || {};
    var kids = [];
    if (o.back) kids.push(ibtn('back', 'Back', function () { Nav.back(); }, 'bk'));
    kids.push(o.logo ? h('span.logo', 'Nova', h('b', 'Reel')) : h('h1.bt', o.title || ''));
    kids.push(h('span.sp'));
    (o.actions || []).forEach(function (a) { kids.push(a); });
    if (!o.nosearch) kids.push(ibtn('search', 'Search', function () { NR.Search.open(); }));
    return h('header.bar', kids);
  }
  NR.topBar = topBar;

  /** A row of choices (sections of Home, sorts, the Library tabs). cls 'seg' makes them equal-width. */
  function chips(items, cur, cb, cls) {
    var el = h('div.chips' + (cls ? '.' + cls : '')), btns = [];
    var api = {
      el: el, cur: cur,
      set: function (i) {
        api.cur = i;
        btns.forEach(function (b, k) { b.classList.toggle('on', k === i); });
        var b = btns[i];
        if (b && cls !== 'seg') { try { el.scrollLeft = Math.max(0, b.offsetLeft - 24); } catch (e) { /* not shown yet */ } }
      }
    };
    items.forEach(function (it, i) {
      var b = h('button.chip' + (i === cur ? '.on' : ''), { type: 'button' }, it.label);
      b.addEventListener('click', function () { if (i === api.cur) return; api.set(i); cb(i, it); });
      btns.push(b); el.appendChild(b);
    });
    return api;
  }
  NR.chips = chips;

  function emptyBox(icon, title, text, btn) {
    var box = h('div.empty', h('div.ei0', { html: NR.ic(icon) }), h('h3', title), text ? h('p', text) : null);
    if (btn) box.appendChild(h('div.btnrow', h('button.btn', { type: 'button', onclick: btn.fn }, btn.label)));
    return box;
  }
  NR.emptyBox = emptyBox;

  function noSkel() { return doc.createDocumentFragment(); }
  function entSkel() {
    var f = doc.createDocumentFragment();
    for (var i = 0; i < 6; i++) f.appendChild(h('div.ec.skc', h('div.ep.card.shim'), h('div.ei', h('div.sl.shim'), h('div.sl.s2.shim'))));
    return f;
  }
  function confirmSheet(title, label, fn) {
    NR.Sheet.show({ title: title, rows: [{ icon: 'trash', label: label, danger: true, fn: fn }, { icon: 'close', label: 'Cancel' }] });
  }
  var TYPE_PLURAL = { model: 'Models', channel: 'Channels', tag: 'Tags', network: 'Networks' };
  var TYPE_ORDER = ['model', 'channel', 'tag', 'network'];
  function indexPath(type) {
    var ix = Site.indexes.filter(function (x) { return x.type === type; })[0];
    return ix ? ix.path : '';
  }
  function indexList() {
    var list = Site.indexes.slice();
    list.sort(function (a, b) { return TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type); });
    return list;
  }
  function prefixOf(path) { var m = /^\/([^\/?#]+)\//.exec(path); return m ? m[1] : ''; }
  function titleOfSlug(s) { return String(s || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function cleanName(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    var c = t.replace(/\s+(?:porn\s+)?(?:videos?|movies?|clips|porn)$/i, '').trim();
    return c.length >= 2 ? c : t;
  }

  /** Reads the site's own lists in the background a few seconds after the first page showed (feeds search suggestions). */
  var crawlT = 0;
  NR.crawlSoon = function () {
    if (crawlT) return;
    crawlT = setTimeout(function () { Site.ready().then(function () { Site.crawl(); }); }, 3000);
  };

  /* ---------- tags / models / channels shown on Home ---------- */
  /** Up to [n] entities of a kind: those the page itself showed, topped up from what the app has learned so far. */
  function pickEnts(res, type, n) {
    var own = (res && res.related && res.related[type]) || [], out = own.slice(0, n), have = {};
    out.forEach(function (e) { have[e.slug] = 1; });
    if (out.length < Math.min(n, 8)) {
      var loc = (Site.localEntities()[type] || []).slice().sort(function (a, b) {
        return (b.thumb ? 1 : 0) - (a.thumb ? 1 : 0) || (b.count || 0) - (a.count || 0);
      });
      loc.forEach(function (e) { if (out.length < n && !have[e.slug]) { have[e.slug] = 1; out.push(e); } });
    }
    return out;
  }
  function railOf(res, type, title, n) {
    var ents = pickEnts(res, type, n);
    if (ents.length < 3) return null;
    var p = indexPath(type);
    return NR.rail(title, ents.map(function (e) { return NR.entTile(e); }), { more: p ? function () { Nav.open(p); } : null });
  }
  function tagsBlock(res) {
    var ents = pickEnts(res, 'tag', 18);
    if (ents.length < 4) return null;
    var p = indexPath('tag');
    return h('section.rail.tags',
      h('div.rh', h('h2', 'Browse by tag'), p ? h('button.lnk', { type: 'button', onclick: function () { Nav.open(p); } }, 'See all') : null),
      h('div.pills', ents.map(function (e) { return NR.entPill(e, false); })));
  }

  /* ---------- Home ---------- */
  reg.home = function () {
    var bar = topBar({ logo: true });
    var chipHost = h('div.stk'), followHost = h('div.fh'), listHost = h('div.lh');
    var el = h('div.p-home', bar, chipHost, followHost, listHost);
    var secs = Site.sections.slice(), cur = 0, pl = null, ch = null, sig = '', dead = false;

    function mount(i) {
      cur = i;
      if (pl) pl.destroy();
      NR.empty(listHost);
      var sec = secs[i] || secs[0], first = i === 0, me;
      me = pl = NR.PagedList({
        base: sec.path, videos: true, skeletons: 3, sticky: 100,
        fetch: function (path, n) {
          return Site.list(path).then(null, function (e) {
            if (e && e.kind === 'notfound' && first && n === 1) return Site.list('/');
            throw e;
          });
        },
        items: function (res) { return res.videos; },
        node: function (v) { return NR.videoCard(v); },
        key: function (v) { return v.id; },
        onRes: function (res, n, firstRes) { if (firstRes) NR.crawlSoon(); },
        inject: [
          { after: 2, node: function () { return railOf(me.res, 'model', 'Models', 16); } },
          { after: 7, node: function () { return railOf(me.res, 'channel', 'Channels', 16); } },
          { after: 12, node: function () { return tagsBlock(me.res); } }
        ]
      });
      listHost.appendChild(me.el);
      me.go(1, true);
    }
    function showChips(list, at) {
      NR.empty(chipHost);
      ch = chips(list.map(function (s) { return { label: s.label }; }), at, function (i) { mount(i); });
      chipHost.appendChild(ch.el);
    }
    function follows() {
      var s = D.follow.map(function (e) { return e.type + e.slug; }).join(',');
      if (s === sig) return;
      sig = s; NR.empty(followHost);
      if (D.follow.length) followHost.appendChild(NR.rail('Following', D.follow.slice(0, 24).map(function (e) { return NR.entTile(e); })));
    }

    showChips(secs, 0);
    mount(0);
    /* the site's own menu may name other sections: the chips follow it once it has been read */
    Site.home().then(function () {
      if (dead) return;
      var learned = Site.sections;
      if (!learned || !learned.length) return;
      var same = learned.length === secs.length && learned.every(function (s, k) { return s.path === secs[k].path; });
      if (same) return;
      var here = secs[cur], list = learned.slice(), at = -1;
      list.forEach(function (s, k) { if (s.path === here.path) at = k; });
      if (at < 0) { list.unshift(here); at = 0; }
      secs = list; cur = at;
      showChips(secs, at);
    }, function () { /* the list shows the error itself */ });

    return {
      el: el,
      ctl: {
        show: function () { follows(); },
        hide: function () { /* nothing to stop: lists pause by themselves when they are not on screen */ },
        destroy: function () { dead = true; if (pl) pl.destroy(); },
        reselect: function () { if (el.scrollTop > 160) el.scrollTop = 0; else if (pl) pl.reload(); },
        reload: function () { if (pl) pl.reload(); }
      }
    };
  };

  /* ---------- Browse: every tag, model, channel and network of the site ---------- */
  function entList(ix, o) {
    o = o || {};
    return NR.PagedList({
      base: ix.path, cls: 'ents', skel: entSkel, sticky: o.sticky || 56,
      fetch: function (path) { return Site.index(ix.type, path); },
      items: function (res) { return res.entities; },
      node: function (e) { return NR.entCard(e); },
      key: function (e) { return e.type + ':' + e.slug; },
      empty: 'Nothing was found on this page.'
    });
  }

  reg.browse = function () {
    var ixs = indexList(), cur = 0, pl = null, tmr = 0, tok = 0;
    var bar = topBar({ title: 'Browse' });
    var fin = h('input.fin', { type: 'search', placeholder: 'Filter ' + ixs[0].label.toLowerCase(), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search' });
    var seg = chips(ixs.map(function (x) { return { label: x.label }; }), 0, function (i) {
      cur = i; fin.value = ''; fin.placeholder = 'Filter ' + ixs[i].label.toLowerCase(); filter(); mount();
    }, 'seg');
    var sh = h('div.stk.bh', seg.el, h('div.fil', h('span.fi', { html: NR.ic('search') }), fin));
    var listHost = h('div.lh'), resHost = h('div.lh.fres');
    resHost.hidden = true;
    var el = h('div.p-browse', bar, sh, listHost, resHost);

    function mount() {
      if (pl) pl.destroy();
      NR.empty(listHost);
      pl = entList(ixs[cur], { sticky: 112 });
      listHost.appendChild(pl.el);
      pl.go(1, true);
    }
    function filter() {
      var q = fin.value.trim(), t = ++tok;
      if (!q) { resHost.hidden = true; listHost.hidden = false; NR.empty(resHost); return; }
      var type = ixs[cur].type;
      function show(list) {
        if (t !== tok) return;
        NR.empty(resHost);
        if (!list.length) resHost.appendChild(h('div.none', 'Nothing saved with that name yet. Try Search, or clear the filter and browse the pages.'));
        else resHost.appendChild(h('div.pi.ents', list.map(function (e) { return NR.entCard(e); })));
      }
      var local = Site.suggest(q, 400).filter(function (e) { return e.type === type; });
      listHost.hidden = true; resHost.hidden = false;
      show(local);
      if (!local.length && q.length >= 3) {
        Site.probe(q).then(function (r) { show((r || []).filter(function (e) { return e.type === type; })); }, function () { /* no match */ });
      }
    }
    fin.addEventListener('input', function () { clearTimeout(tmr); tmr = setTimeout(filter, 140); });
    mount();

    return {
      el: el,
      ctl: {
        show: function () { /* nothing */ },
        destroy: function () { tok++; if (pl) pl.destroy(); },
        reselect: function () { if (el.scrollTop > 160) el.scrollTop = 0; else if (pl && listHost.hidden === false) pl.reload(); },
        reload: function () { if (pl) pl.reload(); }
      }
    };
  };

  /** One index (all models, all tags ...) as a page of its own: reached from "See all" and from the site's own links. */
  reg.index = function (route) {
    var ix = { type: route.type, path: route.path };
    var known = Site.indexes.filter(function (x) { return x.path === route.path; })[0];
    var label = (known && known.label) || TYPE_PLURAL[route.type] || 'All';
    var pl = entList(ix, { sticky: 56 });
    var el = h('div.p-index', topBar({ back: true, title: label }), h('div.lh', pl.el));
    pl.go(1, true);
    return { el: el, ctl: { destroy: function () { pl.destroy(); }, reselect: function () { el.scrollTop = 0; }, reload: function () { pl.reload(); } } };
  };

  /* ---------- a list of videos: a tag, model or channel page, a search, or any other page of videos ---------- */
  function listPage(route, kind) {
    var info = Site.classify(route.path), q = route.q || info.q || '';
    var hint = route.hint || null, ent = null;
    if (kind === 'entity') {
      var rec = Site.lookup(info.type, info.slug) || {};
      ent = {
        type: info.type, slug: info.slug, prefix: info.prefix || rec.prefix || (hint && hint.prefix) || prefixOf(route.path),
        name: (hint && hint.name) || rec.name || titleOfSlug(info.slug),
        thumb: (hint && hint.thumb) || rec.thumb || null, count: (hint && hint.count) || rec.count || 0
      };
      ent.path = Site.entPath(ent.type, ent.slug, ent.prefix);
    }
    var title = ent ? ent.name : (route.title || (kind === 'search' ? '“' + q + '”' : 'Videos'));
    var bar = topBar({ back: true, title: title });
    var head = h('div.eh'), matchHost = h('div.mh'), sortHost = h('div.stk.sorts'), listHost = h('div.lh');
    var el = h('div.p-list', bar, head, matchHost, sortHost, listHost);
    var base = route.path, pl = null, dead = false, nameEl = null, cntEl = null, picEl = null, desc = null, fol = null, relData = null;

    function paintFollow() {
      if (!fol) return;
      var on = NR.following(ent) >= 0;
      fol.className = 'fol' + (on ? ' on' : '');
      fol.innerHTML = NR.ic(on ? 'check' : 'add') + '<span>' + (on ? 'Following' : 'Follow') + '</span>';
    }
    function paintCount() {
      if (!cntEl) return;
      cntEl.textContent = NR.typeLabel(ent.type) + (ent.count ? ' · ' + NR.fmtNum(ent.count) + ' videos' : '');
    }
    function paintPic() {
      if (!picEl || !ent.thumb || NR.$('img', picEl)) return;
      var im = h('img', { alt: '' });
      NR.Img.set(im, ent.thumb);
      picEl.appendChild(im);
    }
    if (ent) {
      picEl = h('div.ehp' + (ent.type === 'model' ? '.round' : ''), h('i', NR.initial(ent.name)));
      picEl.style.background = 'hsl(' + NR.hue(ent.name) + ',38%,26%)';
      nameEl = h('h2.ehn', ent.name); cntEl = h('small.ehc');
      fol = h('button.fol', { type: 'button', onclick: function () { NR.toast(NR.toggleFollow(ent) ? 'Following ' + ent.name : 'Unfollowed'); paintFollow(); } });
      desc = h('p.ehd', { onclick: function () { desc.classList.toggle('open'); } });
      desc.hidden = true;
      head.appendChild(h('div.ehr', picEl, h('div.ehx', nameEl, cntEl), fol));
      head.appendChild(desc);
      paintPic(); paintCount(); paintFollow();
    } else if (kind === 'search') {
      head.appendChild(h('div.sh', h('small', 'Results for'), h('h2', '“' + q + '”')));
    }

    function showSorts(list) {
      if (sortHost.firstChild || !list || list.length < 2) return;
      var at = 0;
      list.forEach(function (s, k) { if (s.active) at = k; });
      var c = chips(list.map(function (s) { return { label: s.label }; }), at, function (i) { base = list[i].path; mount(); });
      sortHost.appendChild(c.el);
    }
    /* the related models / channels / tags of the page sit between the videos (the first screen is the header and the videos) */
    function relRail(t) {
      return function () {
        var list = (relData && relData[t]) || [];
        if (list.length < 2) return null;
        return h('section.rail.rel',
          h('div.rh', h('h2', (ent ? 'Related ' : '') + (ent ? TYPE_PLURAL[t].toLowerCase() : TYPE_PLURAL[t]))),
          h('div.pills.row', list.slice(0, 30).map(function (e) { return NR.entPill(e, t !== 'tag'); })));
      };
    }
    function showMatches() {
      if (kind !== 'search') return;
      function draw(list) {
        if (dead) return;
        NR.empty(matchHost);
        if (!list.length) return;
        matchHost.appendChild(h('section.rail.rel', h('div.rh', h('h2', 'Models, channels and tags')),
          h('div.pills.row', list.slice(0, 16).map(function (e) { return NR.entPill(e, e.type !== 'tag'); }))));
      }
      draw(Site.suggest(q, 14));
      Site.probe(q).then(function (found) {
        if (!found || !found.length) return;
        var all = found.concat(Site.suggest(q, 14)), seen = {}, out = [];
        all.forEach(function (e) { var k = e.type + e.slug; if (!seen[k]) { seen[k] = 1; out.push(e); } });
        draw(out);
      }, function () { /* no extra match */ });
    }
    function onRes(res, n, first) {
      if (dead || !first) return;
      if (ent) {
        var nm = cleanName(res.title);
        if (nm && nm.length < 90) { ent.name = nm; nameEl.textContent = nm; if (bar._t) bar._t.textContent = nm; }
        if (res.thumb && !ent.thumb) { ent.thumb = res.thumb; paintPic(); }
        if (res.count) { ent.count = res.count; paintCount(); }
        if (res.desc) { desc.textContent = res.desc; desc.hidden = false; }
        Site.indexAdd([{ type: ent.type, prefix: ent.prefix, slug: ent.slug, name: ent.name, path: ent.path, thumb: ent.thumb, count: ent.count }]);
        if (NR.following(ent) >= 0) { var i = NR.following(ent); D.follow[i] = NR.slimEnt(ent); NR.save(); }
      } else if (res.title && !route.title && kind !== 'search' && bar._t) {
        bar._t.textContent = res.title;
      }
      showSorts(res.sorts);
    }
    function mount() {
      if (pl) pl.destroy();
      NR.empty(listHost);
      relData = null;
      var firstFetch = true;
      var me = pl = NR.PagedList({
        base: base, videos: true, skeletons: 3, sticky: 56,
        fetch: function (path) {
          return Site.list(path).then(function (res) { if (firstFetch) { firstFetch = false; relData = res.related; } return res; });
        },
        items: function (res) { return res.videos; },
        node: function (v) { return NR.videoCard(v); },
        key: function (v) { return v.id; },
        inject: [{ after: 2, node: relRail('model') }, { after: 8, node: relRail('channel') }, { after: 14, node: relRail('tag') }, { after: 20, node: relRail('network') }],
        empty: kind === 'search' ? 'Nothing was found for “' + q + '”. Try another word.' : 'No videos here.',
        onRes: onRes
      });
      listHost.appendChild(me.el);
      me.go((Site._.pageNumOf && Site._.pageNumOf(base)) || 1, true);   /* a link to "/x/8/" opens page 8 */
    }
    bar._t = NR.$('.bt', bar);
    showMatches();
    mount();

    return {
      el: el,
      ctl: {
        show: function () { if (ent) paintFollow(); },
        destroy: function () { dead = true; if (pl) pl.destroy(); },
        reselect: function () { el.scrollTop = 0; },
        reload: function () { if (pl) pl.reload(); }
      }
    };
  }
  reg.entity = function (route) { return listPage(route, 'entity'); };
  reg.list = function (route) { return listPage(route, route.search ? 'search' : 'list'); };

  /* ---------- Library ---------- */
  function pct(v) {
    var d = v.dur || 0, t = D.pos[v.id] || 0;
    return d && t ? Math.round(t / d * 100) : 0;
  }
  /** Saved videos (My List, History) in pages of 24, with the same cards (and autoplay) as everywhere. */
  function videoPane(get, o) {
    var per = 24, all = get();
    if (!all.length) return { el: emptyBox(o.icon, o.title, o.text), sig: o.sig };
    var pl = NR.PagedList({
      base: '/library/', videos: true, skel: noSkel, sticky: 112,
      fetch: function (p, n) {
        var list = get(), pages = Math.max(1, Math.ceil(list.length / per));
        n = Math.min(Math.max(1, n), pages);
        return Promise.resolve({ items: list.slice((n - 1) * per, n * per), last: pages, current: n, next: n < pages ? '/library/' + (n + 1) + '/' : null, pattern: '/library/' });
      },
      items: function (res) { return res.items; },
      node: function (v) { return NR.videoCard(v, o.progress ? { progress: pct(v) } : null); },
      key: function (v) { return v.id; },
      empty: o.text
    });
    var clear = h('button.lnk', { type: 'button', onclick: function () { confirmSheet(o.clearTitle, o.clearLabel, o.clear); } }, 'Clear');
    var el = h('div.vpane', h('div.lbar', h('span', all.length + (all.length === 1 ? ' video' : ' videos')), clear), pl.el);
    return { el: el, start: function () { pl.go(1, true); }, destroy: function () { pl.destroy(); }, sig: o.sig };
  }
  function listSig() { return 'l' + D.list.length + ':' + (D.list[0] ? D.list[0].id : ''); }
  function histSig() { return 'h' + D.hist.length + ':' + (D.hist[0] ? D.hist[0].id + '/' + D.hist[0].at : ''); }
  function followSig() { return 'f' + D.follow.map(function (e) { return e.type + e.slug; }).join(','); }

  function followPane() {
    var s = followSig;
    if (!D.follow.length) return { el: emptyBox('person', 'Not following anything yet', 'Tap Follow on a tag, model or channel page. What you follow shows on Home and here.'), sig: s };
    var grid = h('div.pi.ents', D.follow.map(function (e) { return NR.entCard(e); }));
    return { el: h('div.fpane', h('div.lbar', h('span', D.follow.length + ' following')), grid), sig: s };
  }

  function fmtBytes(n) {
    n = +n || 0;
    if (n >= 1073741824) return (n / 1073741824).toFixed(1) + ' GB';
    if (n >= 1048576) return (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
  /** Downloads: what the phone's download manager holds for this app, with the titles and pictures saved at start. */
  function dlPane() {
    var wrap = h('div.dls'), list = h('div.dll'), els = {}, timer = 0, live = true, empty = null;
    wrap.appendChild(list);
    function status(r) {
      switch (r.status) {
        case 1: return 'Waiting to start…';
        case 2: return r.total > 0 ? Math.floor(r.bytes * 100 / r.total) + '% · ' + fmtBytes(r.bytes) + ' of ' + fmtBytes(r.total) : fmtBytes(r.bytes) + ' downloaded';
        case 4: return 'Paused';
        case 8: return 'Downloaded · ' + fmtBytes(r.total || r.bytes);
        case 16: return 'Failed';
        default: return '';
      }
    }
    function playIt(el) {
      var r = el._r;
      if (r.status !== 8 || !r.uri) { NR.toast(r.status === 16 ? 'This download failed' : 'Still downloading…'); return; }
      Nav.push({ name: 'watch', path: 'local:' + r.id, full: true, local: { id: r.id, uri: r.uri, title: el._title, video: el._meta.video || null } });
    }
    function drop(el) {
      var id = String(el._r.id);
      N.removeDownload(id); delete D.dl[id]; NR.save();
      if (el.parentNode) el.parentNode.removeChild(el);
      delete els[id];
      refresh();
    }
    function create(r) {
      var meta = D.dl[String(r.id)] || {}, v = meta.video || null, title = (v && v.title) || r.title || 'Video';
      var th = h('div.dlt', h('i', NR.initial(title)));
      if (v && v.thumb) { var im = h('img', { alt: '' }); NR.Img.set(im, v.thumb); th.appendChild(im); }
      var tx = h('div.dlx', h('b.dtt', title), h('small.dst'), h('div.dpr', h('i')));
      var act = h('button.ib.dact', { type: 'button' });
      var del = h('button.ib.ddel', { type: 'button', 'aria-label': 'Remove', html: NR.ic('trash') });
      var el = h('div.dli', th, tx, act, del);
      el._r = r; el._meta = meta; el._title = title;
      th.addEventListener('click', function () { playIt(el); });
      tx.addEventListener('click', function () { playIt(el); });
      act.addEventListener('click', function () {
        if (el._r.status === 8) playIt(el);
        else if (el._r.status === 16 && el._meta.video) { var vid = el._meta.video; drop(el); NR.Dl.start(vid); }
      });
      del.addEventListener('click', function () { confirmSheet('Remove this download?', 'Remove from this phone', function () { drop(el); }); });
      return el;
    }
    function update(el, r) {
      el._r = r;
      NR.$('.dst', el).textContent = status(r);
      var pr = NR.$('.dpr', el), p = r.status === 2 && r.total > 0 ? Math.floor(r.bytes * 100 / r.total) : 0;
      pr.hidden = !(r.status === 1 || r.status === 2 || r.status === 4);
      NR.$('i', pr).style.width = p + '%';
      var a = NR.$('.dact', el), k = r.status === 8 ? 'play' : (r.status === 16 ? 'refresh' : '');
      a.hidden = !k;
      if (k && a._k !== k) { a._k = k; a.innerHTML = NR.ic(k); a.setAttribute('aria-label', k === 'play' ? 'Play' : 'Try again'); }
      el.classList.toggle('done', r.status === 8);
      el.classList.toggle('bad', r.status === 16);
    }
    function refresh() {
      clearTimeout(timer);
      if (!live) return;
      var raw = N.downloads(), rows = null;
      try { rows = raw ? JSON.parse(raw) : null; } catch (e) { rows = null; }
      if (!rows) {
        if (!empty) { empty = emptyBox('download', 'Downloads', N.ok ? 'The download list is not available right now.' : 'Downloads work inside the NovaReel app.'); wrap.appendChild(empty); }
        timer = setTimeout(refresh, 4000);
        return;
      }
      rows.sort(function (a, b) { return b.id - a.id; });
      var seen = {}, running = false;
      rows.forEach(function (r) {
        var k = String(r.id); seen[k] = 1;
        var el = els[k] || (els[k] = create(r));
        update(el, r);
        if (r.status === 1 || r.status === 2) running = true;
      });
      Object.keys(els).forEach(function (k) {
        if (seen[k]) return;
        if (els[k].parentNode) els[k].parentNode.removeChild(els[k]);
        delete els[k]; delete D.dl[k];
      });
      rows.forEach(function (r, i) {
        var el = els[String(r.id)];
        if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null);
      });
      if (!rows.length && !empty) { empty = emptyBox('download', 'No downloads yet', 'Use the download button under a video. Files stay on this phone and play without internet.'); wrap.appendChild(empty); }
      if (rows.length && empty) { wrap.removeChild(empty); empty = null; }
      timer = setTimeout(refresh, running ? 1200 : 4000);
    }
    return {
      el: wrap, sig: null,
      start: function () { live = true; refresh(); },
      show: function () { live = true; refresh(); },
      hide: function () { clearTimeout(timer); },
      destroy: function () { live = false; clearTimeout(timer); }
    };
  }

  reg.library = function () {
    var tabs = [{ key: 'list', label: 'My List' }, { key: 'follow', label: 'Following' }, { key: 'hist', label: 'History' }, { key: 'dl', label: 'Downloads' }];
    var panes = {
      list: function () {
        return videoPane(function () { return D.list; }, {
          icon: 'markb', title: 'Your list is empty', text: 'Add videos with “My List” on a video or from its ⋮ menu. They wait here for later.',
          sig: listSig, clearTitle: 'Clear My List?', clearLabel: 'Remove every video from My List', clear: function () { D.list.length = 0; NR.save(); mount(); }
        });
      },
      follow: followPane,
      hist: function () {
        return videoPane(function () { return D.hist; }, {
          icon: 'history', title: 'Nothing watched yet', text: 'Videos you open are listed here, with how far you got.', progress: true,
          sig: histSig, clearTitle: 'Clear history?', clearLabel: 'Clear watch history', clear: function () { D.hist.length = 0; D.pos = {}; NR.save(); mount(); }
        });
      },
      dl: dlPane
    };
    var pane = null, curKey = NR.S.libTab || 'list', at = 0;
    tabs.forEach(function (t, i) { if (t.key === curKey) at = i; });
    var bar = topBar({ title: 'Library', actions: [ibtn('gear', 'Settings', function () { Nav.push({ name: 'settings' }); })] });
    var seg = chips(tabs, at, function (i) { curKey = NR.S.libTab = tabs[i].key; mount(); }, 'seg');
    var host = h('div.lh');
    var el = h('div.p-lib', bar, h('div.stk', seg.el), host);
    function mount() {
      if (pane && pane.destroy) pane.destroy();
      NR.empty(host);
      pane = panes[curKey]();
      pane._s = typeof pane.sig === 'function' ? pane.sig() : null;
      host.appendChild(pane.el);
      if (pane.start) pane.start();
    }
    mount();
    return {
      el: el,
      ctl: {
        show: function () {
          if (!pane) return;
          if (typeof pane.sig === 'function' && pane.sig() !== pane._s) mount();
          else if (pane.show) pane.show();
        },
        hide: function () { if (pane && pane.hide) pane.hide(); },
        destroy: function () { if (pane && pane.destroy) pane.destroy(); },
        reselect: function () { el.scrollTop = 0; }
      }
    };
  };

  /* ---------- Settings ---------- */
  function srow(o) {
    var b = h('button.row', { type: 'button' },
      o.icon ? h('span.ri', { html: NR.ic(o.icon) }) : null,
      h('span.rt', h('b', o.label), o.sub ? h('small', o.sub) : null),
      o.toggle != null ? h('i.sw' + (o.toggle ? '.on' : '')) : (o.value != null ? h('span.rv', String(o.value)) : null));
    b.addEventListener('click', function () {
      var out;
      try { out = o.fn ? o.fn(b) : undefined; } catch (e) { NR.err(e, 'setting'); }
      if (o.toggle != null && typeof out === 'boolean') NR.$('.sw', b).classList.toggle('on', out);
      else if (o.value != null && typeof out === 'string') NR.$('.rv', b).textContent = out;
    });
    return b;
  }
  function setSub(row, text) {
    var s = NR.$('small', row);
    if (!s) { s = h('small'); NR.$('.rt', row).appendChild(s); }
    s.textContent = text;
  }
  function group(title, rows) { return h('section.sgrp', h('h2', title), h('div.rows', rows.filter(Boolean))); }
  var Q_FEED = [{ value: '240', label: '240p (saves data)' }, { value: '360', label: '360p' }, { value: '480', label: '480p' }, { value: '720', label: '720p' }];
  var Q_WATCH = [{ value: 'best', label: 'Best available' }, { value: '1080', label: '1080p' }, { value: '720', label: '720p' }, { value: '480', label: '480p' }, { value: '360', label: '360p' }];
  function qLabel(v) { return v === 'best' ? 'Best' : v + 'p'; }
  function optLabel(opts, v) { for (var i = 0; i < opts.length; i++) if (String(opts[i].value) === String(v)) return opts[i].label; return String(v); }

  reg.settings = function () {
    function tog(icon, label, key, sub, after) {
      return srow({ icon: icon, label: label, sub: sub, toggle: !!D.set[key], fn: function () {
        D.set[key] = !D.set[key]; NR.save();
        if (after) after(D.set[key]);
        return D.set[key];
      } });
    }
    function choice(icon, label, key, opts, sub, short, after) {
      var shown = function () { return short ? short(D.set[key]) : optLabel(opts, D.set[key]); };
      var row = srow({ icon: icon, label: label, sub: sub, value: shown(), fn: function () {
        NR.Sheet.choose(label, opts, D.set[key], function (v) {
          D.set[key] = v; NR.save();
          NR.$('.rv', row).textContent = shown();
          if (after) after(v);
        });
      } });
      return row;
    }
    var info = N.json('appInfo') || {};
    var idxRow = srow({ icon: 'search', label: 'Names for search suggestions', sub: idxText(Site.indexCounts()), fn: function () {
      if (Site.crawlRunning()) { NR.toast('Already reading the site’s lists…'); return; }
      NR.toast('Reading the site’s lists. It carries on in the background.');
      Site.kvSet('crawl', {}).then(function () {
        return Site.crawl(function (c) { setSub(idxRow, idxText(c) + ' …'); });
      }).then(function () { setSub(idxRow, idxText(Site.indexCounts())); NR.toast('Names updated'); });
    } });
    function idxText(c) { return c.models + ' models · ' + c.channels + ' channels · ' + c.tags + ' tags saved'; }

    var rows = [
      group('Playback', [
        tog('play', 'Autoplay in lists', 'autoplay', 'Videos play by themselves while they are on screen'),
        tog('mute', 'Start with the sound off', 'muted', 'Tap the speaker on a playing video for sound', function (on) { NR.S.muted = on; }),
        choice('tune', 'Quality in lists', 'feedQ', Q_FEED, 'Lower is lighter on mobile data', qLabel),
        choice('tune', 'Quality in the player', 'watchQ', Q_WATCH, null, qLabel),
        tog('next', 'Play the next video', 'autonext', 'When a video ends, a related one starts after 5 seconds'),
        tog('history', 'Continue where I left off', 'resume'),
        tog('pip', 'Small window when I leave the app', 'pip', 'The video stays in a small window', function (on) { N.setAutoPip(on); }),
        tog('vol', 'Keep playing with the screen off', 'bg', 'Sound carries on in the background')
      ]),
      group('Lists', [
        choice('grid', 'Layout', 'layout', [{ value: 'big', label: 'One big video per row' }, { value: 'grid', label: 'Two videos per row' }], null, null, function () { NR.applyLayout(); }),
        choice('list', 'Pages', 'paging', [{ value: 'pages', label: 'Page numbers (1 2 3 …)' }, { value: 'endless', label: 'Endless scrolling' }], 'Applies to the next list you open')
      ]),
      group('Ad block', [
        srow({ icon: 'shield', label: 'Ad block is on', sub: (info.adblockHosts ? info.adblockHosts + ' ad hosts in the list · ' : '') + (info.blocked != null ? info.blocked + ' requests blocked so far' : 'works inside the app') })
      ]),
      group('Website', [
        srow({ icon: 'open', label: 'Open the website', sub: 'For a browser check or a login the site asks for', fn: function () { N.openSite(Site.origin + '/'); } }),
        idxRow
      ]),
      group('Your data', [
        srow({ icon: 'history', label: 'Clear history', fn: function () { confirmSheet('Clear history?', 'Clear watch history', function () { D.hist.length = 0; D.pos = {}; NR.save(); NR.toast('History cleared'); }); } }),
        srow({ icon: 'markb', label: 'Clear My List', fn: function () { confirmSheet('Clear My List?', 'Remove every video from My List', function () { D.list.length = 0; NR.save(); NR.toast('My List cleared'); }); } }),
        srow({ icon: 'person', label: 'Clear following', fn: function () { confirmSheet('Clear following?', 'Unfollow everything', function () { D.follow.length = 0; NR.save(); NR.toast('Unfollowed all'); }); } }),
        srow({ icon: 'refresh', label: 'Refresh pages', sub: 'Forget what was loaded so far', fn: function () { Site.forget(); NR.toast('Pages will load fresh'); } })
      ]),
      group('Help', [
        NR.feedbackReady() ? srow({ icon: 'chat', label: 'Send feedback', sub: 'Tell us what works and what does not', fn: function () { NR.openFeedback({ source: 'settings' }); } }) : null,
        srow({ icon: 'info', label: 'Page report', sub: 'Shows what the app found on the site’s pages. Send it when something is missing', fn: function () { NR.reportSheet(); } }),
        srow({ icon: 'net', label: 'Video log', sub: 'What the video connection did lately', fn: function () { NR.Sheet.text('Video log', N.mediaLog() || '(empty)'); } }),
        srow({ icon: 'lock', label: 'Last problem report', sub: 'Written when the app had a problem', fn: function () {
          var c = N.json('crashReport');
          if (!c || !c.text) { NR.toast('No problem has been recorded'); return; }
          NR.Sheet.text('Problem report', c.text);
        } }),
        srow({ icon: 'info', label: 'About NovaReel', sub: 'Version ' + (info.version || '?'), fn: function () { NR.Sheet.text('About', aboutText()); } })
      ])
    ];
    function aboutText() {
      var i = N.json('appInfo') || {};
      return ['NovaReel ' + (i.version || '?') + (i.code ? ' (' + i.code + ')' : ''), i.net || '', 'Ad block: ' + (i.adblockHosts || 0) + ' hosts, ' + (i.blocked || 0) + ' blocked', 'Site: ' + Site.origin,
        'Saved: ' + D.list.length + ' in My List, ' + D.hist.length + ' in history, ' + D.follow.length + ' followed'].filter(Boolean).join('\n');
    }
    var el = h('div.p-set', topBar({ back: true, title: 'Settings', nosearch: true }), h('div.setb', rows));
    return { el: el, ctl: { reselect: function () { el.scrollTop = 0; } } };
  };

  /* ---------- the page report (what the parsers saw), shown in a sheet ---------- */
  NR.reportSheet = function (paths) {
    var info = N.json('appInfo') || {};
    var head = ['NovaReel ' + (info.version || '?') + (info.code ? ' (' + info.code + ')' : ''), info.net || ('browser ' + G.navigator.userAgent),
      'cookies: ' + (N.cookieNames() || 'none'), 'settings: ' + JSON.stringify(D.set), 'names: ' + JSON.stringify(Site.indexCounts())].join('\n');
    var pre = h('pre.rep'), body, txt = '', ready = false;
    function set(t) { txt = t; pre.textContent = t; }
    set(head + '\n\nChecking the site… this can take a minute.\n\n— log —\n' + Site.logText());
    var fbBtn = NR.feedbackReady() ? h('button.btn.ghost', { type: 'button', disabled: true, onclick: function () {
      if (!ready) return;
      NR.Sheet.close();
      NR.openFeedback({ source: 'report', attach: txt, kind: 'problem' });
    } }, 'Send feedback') : null;
    body = h('div.repbox', pre, h('div.btnrow',
      h('button.btn', { type: 'button', onclick: function () { N.copy(txt); NR.toast('Copied'); } }, 'Copy'),
      h('button.btn.ghost', { type: 'button', onclick: function () { N.share(txt); } }, 'Share'),
      fbBtn));
    function finished() { ready = true; if (fbBtn) fbBtn.disabled = false; }
    NR.Sheet.show({ title: 'Page report', sub: 'Send this if something is missing or does not load', body: body });
    Site.report(paths || []).then(function (r) {
      set(head + '\n\n' + r + '\n\n— log —\n' + Site.logText() + '\n\n— video —\n' + N.mediaLog());
      finished();
    }, function (e) {
      set(head + '\n\nThe check failed: ' + (e && e.message) + '\n\n— log —\n' + Site.logText() + '\n\n— video —\n' + N.mediaLog());
      finished();
    });
  };
})(window);
