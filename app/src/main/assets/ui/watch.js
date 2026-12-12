/* NovaReel watch page: the player on top, the video's details, and an endless list of related videos under it
   (the same cards as everywhere, so they play in place too). */
(function (G) {
  'use strict';
  var NR = G.NR, h = NR.h, D = NR.D, Nav = NR.Nav, N = NR.N, Site = G.Site, Player = NR.Player;

  function titleOfSlug(s) { return String(s || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function startPos(id) { return D.set.resume ? (D.pos[id] || 0) : 0; }
  function inHist(id) { for (var i = 0; i < D.hist.length; i++) if (String(D.hist[i].id) === String(id)) return true; return false; }

  /** The videos offered under a video: its own related list first, then more from its channel, models and tags,
      then the newest ones, one page of each in turn, for as long as the person keeps scrolling. */
  function RelatedFeed(video, first) {
    var seen = {}, srcs = [], rr = 0, f = { list: [] };
    seen[video.id] = 1;
    function add(path) {
      if (!path) return;
      for (var i = 0; i < srcs.length; i++) if (srcs[i].path === path) return;
      srcs.push({ path: path, next: path, done: false });
    }
    f.setVideo = function (v) {
      if (v.channel) add(v.channel.path);
      (v.models || []).slice(0, 3).forEach(function (m) { add(m.path); });
      (v.tags || []).slice(0, 4).forEach(function (t) { add(t.path); });
      if (v.network) add(v.network.path);
      add(Site.sections[0] ? Site.sections[0].path : '/latest-updates/');
    };
    f.fetch = function (path, n) {
      var out = [];
      function take(list) {
        (list || []).forEach(function (v) { if (v && v.id && !seen[v.id]) { seen[v.id] = 1; out.push(v); f.list.push(v); } });
      }
      function finish() {
        var left = srcs.some(function (s) { return !s.done; });
        return { videos: out, next: left ? '/related/' + (n + 1) + '/' : null, last: n + (left ? 1 : 0), current: n, pattern: '/related/' };
      }
      function more(tries) {
        if (out.length >= 8 || tries <= 0) return finish();
        var live = srcs.filter(function (s) { return !s.done; });
        if (!live.length) return finish();
        var s = live[rr++ % live.length];
        return Site.list(s.next).then(function (res) {
          take(res.videos);
          s.next = res.next;
          if (!res.next) s.done = true;
          return more(tries - 1);
        }, function () { s.done = true; return more(tries - 1); });
      }
      if (n === 1) take(first);
      return Promise.resolve(more(6));
    };
    /** The video that plays after this one: the first related one not watched before. */
    f.nextVideo = function () {
      for (var i = 0; i < f.list.length; i++) if (!inHist(f.list[i].id)) return f.list[i];
      return f.list[0] || null;
    };
    return f;
  }

  function abtn(icon, label, fn) {
    var b = h('button.ab', { type: 'button' }, h('span.abi', { html: NR.ic(icon) }), h('small', label));
    b.addEventListener('click', function () { fn(b); });
    return b;
  }
  function setAb(b, icon, label) { NR.$('.abi', b).innerHTML = NR.ic(icon); NR.$('small', b).textContent = label; }

  function followBtn(ent) {
    var b = h('button.fol.sm', { type: 'button' });
    function paint() {
      var on = NR.following(ent) >= 0;
      b.className = 'fol sm' + (on ? ' on' : '');
      b.innerHTML = NR.ic(on ? 'check' : 'add') + '<span>' + (on ? 'Following' : 'Follow') + '</span>';
    }
    b.addEventListener('click', function () { NR.toast(NR.toggleFollow(ent) ? 'Following ' + ent.name : 'Unfollowed'); paint(); });
    paint();
    return b;
  }

  /** Comments, folded like YouTube's: a header with the first comment, and a tap opens them all (the related videos stay near the top). */
  function commentsBlock(list) {
    if (!list || !list.length) return null;
    var open = false;
    var sec = h('section.cmts', { role: 'button', tabindex: '0', 'aria-expanded': 'false' });
    function item(c, clamp) {
      return h('div.cmi' + (clamp ? '.clamp' : ''), h('b.cmu', c.user || 'Guest'), c.date ? h('span.cmd', NR.ago(c.date)) : null, h('p.cmt', c.text));
    }
    function paint() {
      NR.empty(sec);
      sec.className = 'cmts' + (open ? ' open' : '');
      sec.setAttribute('aria-expanded', open ? 'true' : 'false');
      sec.appendChild(h('div.rh', h('h2', 'Comments'), h('small', String(list.length)), h('span.cmx', { html: NR.ic('down') })));
      if (open) list.forEach(function (c) { sec.appendChild(item(c, false)); });
      else sec.appendChild(item(list[0], true));
    }
    sec.addEventListener('click', function (e) {
      if (open && e.target.closest && e.target.closest('.cmi') && !e.target.closest('.rh')) return;
      open = !open; paint();
    });
    paint();
    return sec;
  }

  function infoSkeleton() {
    return h('div.wsk', h('div.sl.shim'), h('div.sl.s2.shim'), h('div.sl.s3.shim'));
  }

  Nav.reg.watch = function (route) {
    var local = route.local || null;
    var info = local ? { id: 'dl' + local.id, slug: '' } : Site.classify(route.path);
    var rec = route.video || (local && local.video) || (info.id && Site.videos[info.id]) || { id: info.id, slug: info.slug, title: titleOfSlug(info.slug) };
    if (!local && !rec.path) rec.path = route.path;
    var vid = null, res = null, feed = null, pl = null, started = false, handed = false, dead = false;

    var box = NR.PlayerBox({
      title: rec.title, thumb: rec.thumb,
      onBack: function () { Nav.back(); },
      onStarted: function () { if (vid && !local) NR.addHistory(vid); },
      onEnded: function () {
        if (!D.set.autonext || !feed) return;
        var nx = feed.nextVideo();
        if (nx) box.showNext(nx);
      },
      onNext: function (v) { Nav.replace({ name: 'watch', path: v.path, full: true, video: v, wantFs: box.isFs() }); }
    });
    var infoEl = h('div.wi'), relHost = h('div.lh'), relBox = h('div.wr', h('h2.wrh', 'Related videos'), relHost);
    relBox.hidden = true;
    var el = h('div.p-watch', h('div.wpv', box.el), infoEl, relBox);

    function fill(r) {
      var v = Site.videos[r.video.id] || r.video;
      vid = v; res = r;
      box.setTitle(v.title); box.setPoster(v.thumb);
      NR.empty(infoEl);
      infoEl.appendChild(h('h1.wt', v.title || ''));
      var meta = h('div.wm'), parts = [];
      if (v.views) parts.push(h('span', NR.fmtViews(v.views)));
      var age = NR.ago(v.added); if (age) parts.push(h('span', age));
      if (v.rating != null) parts.push(h('span.rt', { html: NR.ic('like') + NR.esc(v.rating) + '%' }));
      parts.forEach(function (p, i) { if (i) meta.appendChild(h('span.dot')); meta.appendChild(p); });
      if (parts.length) infoEl.appendChild(meta);

      var listBtn = abtn(NR.inList(v.id) ? 'check' : 'add', 'My List', function (b) {
        var on = NR.toggleList(v);
        setAb(b, on ? 'check' : 'add', 'My List');
        NR.toast(on ? 'Added to My List' : 'Removed from My List');
      });
      infoEl.appendChild(h('div.wa', listBtn,
        abtn('download', 'Download', function () { NR.Dl.start(v, r.sources); }),
        abtn('share', 'Share', function () { N.share(Site.origin + v.path); }),
        abtn('open', 'Website', function () { N.openSite(Site.origin + v.path); })));

      if (v.channel) {
        var ch = v.channel;
        infoEl.appendChild(h('div.wch', NR.avatar(ch),
          (function () { var a = h('a.wchn', { 'data-go': ch.path }, h('b', ch.name), h('small', 'Channel')); a._e = ch; return a; })(),
          followBtn(ch)));
      }
      var pills = [];
      (v.models || []).forEach(function (m) { pills.push(NR.entPill(m, true)); });
      if (v.network) pills.push(NR.entPill(v.network, false));
      (v.tags || []).slice(0, 24).forEach(function (t) { pills.push(NR.entPill(t, false)); });
      if (pills.length) infoEl.appendChild(h('div.pills', pills));
      if (v.desc) {
        var d = h('p.wd', { onclick: function () { d.classList.toggle('open'); } }, v.desc);
        infoEl.appendChild(d);
      }
      var cm = commentsBlock(r.comments);
      if (cm) infoEl.appendChild(cm);
    }

    function mountRelated(r) {
      if (pl) pl.destroy();
      NR.empty(relHost);
      feed = RelatedFeed(vid, r.related);
      feed.setVideo(vid);
      var me = pl = NR.PagedList({
        base: '/related/', mode: 'endless', nodiv: true, nopager: true, videos: true, skeletons: 3,
        fetch: feed.fetch,
        items: function (x) { return x.videos; },
        node: function (v) { return NR.videoCard(v); },
        key: function (v) { return v.id; },
        empty: 'No related videos were found.'
      });
      relBox.hidden = false;
      relHost.appendChild(me.el);
      me.go(1, true);
    }

    function load() {
      NR.empty(infoEl); infoEl.appendChild(infoSkeleton());
      Site.watch(route.path).then(function (r) {
        if (dead) return;
        fill(r);
        if (!handed) box.load(vid, r.sources, { startAt: startPos(vid.id) });
        mountRelated(r);
      }, function (err) {
        if (dead) return;
        NR.empty(infoEl);
        infoEl.appendChild(NR.errView(err, function () { load(); }, { path: route.path }));
        if (err && err.kind === 'notfound') box.showMsg('This video is not on the site any more.');
        else box.showMsg('The video page did not load.', [{ label: 'Try again', fn: function () { load(); } }, { label: 'Open on the site', ghost: true, fn: function () { N.openSite(Site.origin + route.path); } }]);
      });
    }

    function startLocal() {
      var v = { id: 'dl' + local.id, title: local.title, path: '', dur: 0, thumb: rec.thumb || null };
      vid = v;
      NR.empty(infoEl);
      infoEl.appendChild(h('h1.wt', local.title));
      infoEl.appendChild(h('div.wm', h('span', 'Saved on this phone')));
      if (local.video && local.video.path) {
        infoEl.appendChild(h('div.wa', abtn('open', 'Online page', function () { Nav.open(local.video.path, { video: local.video }); })));
      }
      box.load(v, [{ url: local.uri, kind: 'mp4', label: 'Offline', h: 0, from: 'file' }], { startAt: startPos(v.id) });
    }

    function begin() {
      started = true;
      if (local) { startLocal(); return; }
      var st = null;
      if (route.fromCard && rec.id) st = NR.Inline.handoff(route.fromCard, rec.id);
      if (st) { handed = true; box.adopt(rec, st); }
      load();
    }

    return {
      el: el,
      ctl: {
        show: function () {
          box.acquire();
          if (!started) { begin(); if (route.wantFs) box.fs(true); }
          else if (box.hasVideo()) { if (box.wasPlaying) NR.Loader.play(Player.mainEl).catch(function () { /* the person can press play */ }); }
          else if (vid) {
            var srcs = local ? [{ url: local.uri, kind: 'mp4', label: 'Offline', h: 0, from: 'file' }] : (res ? res.sources : []);
            box.load(vid, srcs, { startAt: box.last || startPos(vid.id) });
          }
          NR.Inline.sched(300);
        },
        hide: function () { box.release(); },
        destroy: function () { dead = true; box.destroy(); if (pl) pl.destroy(); },
        back: function () { if (box.isFs()) { box.fs(false); return true; } return false; },
        reload: function () { if (vid) box.retry(); else load(); },
        reselect: function () { el.scrollTop = 0; }
      }
    };
  };
})(window);
